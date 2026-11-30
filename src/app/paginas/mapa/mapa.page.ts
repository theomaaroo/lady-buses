import { Component, ElementRef, NgZone, OnDestroy, ViewChild, effect, inject } from '@angular/core';
import { Router } from '@angular/router';
import { Geolocation } from '@capacitor/geolocation';
import { IonicModule, ToastController } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeCircle, locate, bus } from 'ionicons/icons';
import L from 'leaflet';
import 'leaflet.markercluster';

import { DatosService, decodificarPolyline } from '../../core/datos.service';
import { MapaEstadoService } from '../../core/mapa-estado.service';
import { MODOS, Modo, Parada } from '../../core/modelos';

const MADRID: L.LatLngTuple = [40.416775, -3.70379];

function icono(url: string, tam = 30): L.Icon {
  return L.icon({ iconUrl: url, iconSize: [tam, tam], iconAnchor: [tam / 2, tam], popupAnchor: [0, -tam] });
}

function iconoTexto(texto: string, color: string): L.DivIcon {
  return L.divIcon({
    className: 'icono-modo',
    html: `<span style="background:${color}">${texto}</span>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    popupAnchor: [0, -14],
  });
}

@Component({
  selector: 'app-mapa',
  standalone: true,
  imports: [IonicModule],
  templateUrl: './mapa.page.html',
  styleUrls: ['./mapa.page.scss'],
})
export class MapaPage implements OnDestroy {
  @ViewChild('mapa', { static: true }) contenedor!: ElementRef<HTMLDivElement>;

  readonly estado = inject(MapaEstadoService);
  private datos = inject(DatosService);
  private router = inject(Router);
  private zone = inject(NgZone);
  private toast = inject(ToastController);

  private mapa?: L.Map;
  private grupoParadas = L.markerClusterGroup({
    chunkedLoading: true,
    maxClusterRadius: 50,
    disableClusteringAtZoom: 17,
    showCoverageOnHover: false,
    spiderfyOnMaxZoom: false,
  });
  private capaRecorrido = L.featureGroup();
  private capaVehiculos = L.layerGroup();
  private capaUbicacion = L.layerGroup();

  private iconos: Record<Modo, L.Icon | L.DivIcon> = {
    [Modo.EMT]: icono('assets/img/emt.png'),
    [Modo.Interurbano]: icono('assets/img/bus.png'),
    [Modo.Urbano]: icono('assets/img/bus.png'),
    [Modo.Cercanias]: icono('assets/img/renfe.png'),
    [Modo.Metro]: L.icon({ iconUrl: 'assets/img/metro.svg', iconSize: [30, 30], iconAnchor: [15, 15], popupAnchor: [0, -15] }),
    [Modo.MetroLigero]: iconoTexto('ML', MODOS[Modo.MetroLigero].color),
  };
  /** Tren de Metro/Cercanías: círculo con el color y número de la línea. */
  private iconoTren(color: string, numero: string, sentido: number): L.DivIcon {
    const span = document.createElement('span');
    span.textContent = numero;
    span.style.background = color;
    return L.divIcon({
      className: `icono-tren sentido-${sentido === 2 ? 2 : 1}`,
      html: span.outerHTML + '<i></i>',
      iconSize: [32, 32],
      iconAnchor: [16, 16],
    });
  }

  /** Bus con una etiqueta de color según el sentido (1 = azul, 2 = naranja). */
  private iconoBus(sentido: number): L.DivIcon {
    return L.divIcon({
      className: `icono-bus sentido-${sentido === 2 ? 2 : 1}`,
      html: '<img src="assets/img/cochesito.png" alt=""><span></span>',
      iconSize: [34, 30],
      iconAnchor: [17, 30],
    });
  }
  private iconoYo = icono('assets/img/actual.png', 24);
  cargando = true;

  constructor() {
    addIcons({ closeCircle, locate, bus });

    effect(() => this.dibujarRecorrido(this.estado.recorrido()));
    effect(() => this.dibujarVehiculos());
    effect(() => {
      const c = this.estado.centrar();
      if (c && this.mapa) this.mapa.setView([c.lat, c.lon], c.zoom);
    });
  }

  ionViewDidEnter(): void {
    if (!this.mapa) {
      this.crearMapa();
    }
    // Leaflet necesita recalcular el tamaño al mostrar la pestaña.
    this.mapa!.invalidateSize();
    const c = this.estado.centrar();
    if (c) {
      this.mapa!.setView([c.lat, c.lon], c.zoom);
      this.estado.centrar.set(null);
    } else if (this.encuadrePendiente) {
      this.encuadrar();
    }
  }

  private encuadrePendiente = false;

  /** Ajusta la vista al recorrido; si el mapa está oculto, lo deja para cuando se muestre. */
  private encuadrar(): void {
    const limites = this.capaRecorrido.getBounds();
    if (!this.mapa || !limites.isValid()) return;
    if (!this.contenedor.nativeElement.clientWidth) {
      this.encuadrePendiente = true;
      return;
    }
    this.encuadrePendiente = false;
    this.mapa.fitBounds(limites, { padding: [30, 30] });
  }

  ngOnDestroy(): void {
    this.mapa?.remove();
  }

  private crearMapa(): void {
    this.zone.runOutsideAngular(() => {
      const m = L.map(this.contenedor.nativeElement, { zoomControl: false, preferCanvas: true })
        .setView(MADRID, 13);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · Datos: CRTM, EMT',
      }).addTo(m);
      L.control.zoom({ position: 'topright' }).addTo(m);
      // Panel propio para vehículos y ubicación, por encima de las paradas.
      m.createPane('vehiculos').style.zIndex = '650';
      m.addLayer(this.grupoParadas);
      this.capaRecorrido.addTo(m);
      this.capaUbicacion.addTo(m);
      this.capaVehiculos.addTo(m);
      this.mapa = m;
    });
    this.cargarParadas();
    this.dibujarRecorrido(this.estado.recorrido());
    this.dibujarVehiculos();
  }

  private async cargarParadas(): Promise<void> {
    const paradas = await this.datos.paradas();
    this.zone.runOutsideAngular(() => {
      const marcadores = paradas.map(p => {
        const mk = L.marker([p.lat, p.lon], { icon: this.iconos[p.modo], title: p.nombre });
        // El contenido del popup se crea solo al abrirlo.
        mk.bindPopup(() => this.popup(p), { minWidth: 180 });
        return mk;
      });
      this.grupoParadas.addLayers(marcadores);
    });
    this.cargando = false;
  }

  private popup(p: Parada): HTMLElement {
    const div = document.createElement('div');
    div.className = 'popup-parada';
    const titulo = document.createElement('strong');
    titulo.textContent = p.nombre;
    const codigo = document.createElement('div');
    codigo.className = 'popup-codigo';
    codigo.textContent = `${MODOS[p.modo].nombre} · ${p.codigo.split('_').pop()}`;
    const lineas = document.createElement('div');
    lineas.className = 'popup-lineas';
    lineas.textContent = p.numeros.length ? `Líneas: ${p.numeros.join(', ')}` : '';
    const boton = document.createElement('button');
    boton.textContent = 'Ver tiempos';
    boton.addEventListener('click', () => this.zone.run(() => this.verParada(p)));
    div.append(titulo, codigo, lineas, boton);
    return div;
  }

  private verParada(p: Parada): void {
    this.estado.seleccionar(p);
    this.router.navigateByUrl('/parada');
  }

  private dibujarRecorrido(r = this.estado.recorrido()): void {
    if (!this.mapa) return;
    this.capaRecorrido.clearLayers();
    // Con un recorrido activo las paradas pasan a segundo plano.
    this.contenedor.nativeElement.classList.toggle('con-recorrido', !!r);
    if (!r) return;
    for (const it of r.itinerarios) {
      if (!it.trazado) continue;
      L.polyline(decodificarPolyline(it.trazado), { color: '#fff', weight: 9, opacity: 0.9, interactive: false })
        .addTo(this.capaRecorrido);
      L.polyline(decodificarPolyline(it.trazado), { color: r.linea.color, weight: 5, opacity: 0.95 })
        .bindTooltip(`${r.linea.numero} → ${it.destino}`, { sticky: true })
        .addTo(this.capaRecorrido);
    }
    this.encuadrar();
  }

  private dibujarVehiculos(): void {
    const vehiculos = this.estado.vehiculos();
    const linea = this.estado.siguiendo()?.linea;
    if (!this.mapa) return;
    this.capaVehiculos.clearLayers();
    const esTren = !!linea && [Modo.Metro, Modo.MetroLigero, Modo.Cercanias].includes(linea.modo);
    for (const v of vehiculos) {
      const destino = v.destino ? ` → ${v.destino}` : '';
      const retraso = v.retraso ? ` · +${v.retraso} min` : '';
      const icono = esTren ? this.iconoTren(linea!.color, v.numeroLinea, v.sentido) : this.iconoBus(v.sentido);
      L.marker([v.lat, v.lon], { icon: icono, zIndexOffset: 1000, pane: 'vehiculos' })
        .bindTooltip(`${v.numeroLinea}${destino} · ${v.id}${retraso}`, { direction: 'top', offset: [0, -16] })
        .addTo(this.capaVehiculos);
    }
  }

  async localizarme(): Promise<void> {
    try {
      const pos = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 10000 });
      const { latitude: lat, longitude: lon, accuracy } = pos.coords;
      this.capaUbicacion.clearLayers();
      L.circle([lat, lon], { radius: accuracy, weight: 1, fillOpacity: 0.1 }).addTo(this.capaUbicacion);
      L.marker([lat, lon], { icon: this.iconoYo, zIndexOffset: 2000, pane: 'vehiculos' }).addTo(this.capaUbicacion);
      this.mapa?.setView([lat, lon], 17);
    } catch {
      (await this.toast.create({ message: 'No se pudo obtener tu ubicación.', duration: 2500 })).present();
    }
  }

  quitarRecorrido(): void {
    this.estado.dejarDeSeguir();
    this.estado.limpiarRecorrido();
  }
}
