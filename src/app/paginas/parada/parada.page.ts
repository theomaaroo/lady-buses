import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AlertController, IonicModule, ToastController } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { star, starOutline, mapOutline, createOutline, navigateOutline, radioOutline, keyOutline } from 'ionicons/icons';

import { DatosService } from '../../core/datos.service';
import { FavoritosService } from '../../core/favoritos.service';
import { GrupoLlegadas, LlegadasService } from '../../core/llegadas.service';
import { MapaEstadoService } from '../../core/mapa-estado.service';
import { Llegada, MODOS, NoDisponibleError, SinCredencialesError } from '../../core/modelos';

const REFRESCO = 30000;

interface LineaParada {
  numero: string;
  codigo: string;
  color: string;
}

@Component({
  selector: 'app-parada',
  standalone: true,
  imports: [IonicModule, RouterLink],
  templateUrl: './parada.page.html',
  styleUrls: ['./parada.page.scss'],
})
export class ParadaPage {
  readonly estado = inject(MapaEstadoService);
  readonly favoritos = inject(FavoritosService);
  private llegadasSrv = inject(LlegadasService);
  private datos = inject(DatosService);
  private router = inject(Router);
  private alertas = inject(AlertController);
  private toast = inject(ToastController);

  readonly parada = this.estado.parada;
  readonly modo = computed(() => (this.parada() ? MODOS[this.parada()!.modo] : null));
  readonly esFavorita = computed(() => !!this.parada() && this.favoritos.lista().some(f => f.id === this.parada()!.codigo));
  readonly nombreFavorito = computed(() =>
    this.favoritos.lista().find(f => f.id === this.parada()?.codigo)?.nombre);

  readonly grupos = signal<GrupoLlegadas[]>([]);
  readonly lineas = signal<LineaParada[]>([]);
  readonly cargando = signal(false);
  readonly error = signal<string | null>(null);
  readonly sinCredenciales = signal(false);
  readonly actualizado = signal<Date | null>(null);

  private visible = false;
  private temporizador?: ReturnType<typeof setInterval>;
  private peticion = 0;

  constructor() {
    addIcons({ star, starOutline, mapOutline, createOutline, navigateOutline, radioOutline, keyOutline });
    // Al cambiar de parada: limpiar y recargar.
    effect(() => {
      const p = this.parada();
      untracked(() => {
        this.grupos.set([]);
        this.error.set(null);
        this.sinCredenciales.set(false);
        this.actualizado.set(null);
        this.cargarLineas();
        if (p && this.visible) this.cargar();
      });
    });
  }

  ionViewDidEnter(): void {
    this.visible = true;
    this.cargar();
    this.temporizador = setInterval(() => !document.hidden && this.cargar(true), REFRESCO);
  }

  ionViewWillLeave(): void {
    this.visible = false;
    clearInterval(this.temporizador);
  }

  async cargar(silencioso = false, refresher?: CustomEvent): Promise<void> {
    const p = this.parada();
    if (!p) {
      (refresher?.target as HTMLIonRefresherElement | undefined)?.complete();
      return;
    }
    const id = ++this.peticion;
    if (!silencioso) this.cargando.set(true);
    try {
      const grupos = await this.llegadasSrv.de(p);
      if (id !== this.peticion) return;
      this.grupos.set(grupos);
      this.error.set(null);
      this.sinCredenciales.set(false);
      this.actualizado.set(new Date());
    } catch (e) {
      if (id !== this.peticion) return;
      this.sinCredenciales.set(e instanceof SinCredencialesError);
      if (!(e instanceof SinCredencialesError)) {
        this.error.set(e instanceof Error ? e.message : 'Error desconocido');
      }
      if (!(e instanceof NoDisponibleError) && !silencioso) this.grupos.set([]);
    } finally {
      if (id === this.peticion) this.cargando.set(false);
      (refresher?.target as HTMLIonRefresherElement | undefined)?.complete();
    }
  }

  private async cargarLineas(): Promise<void> {
    const p = this.parada();
    if (!p) return this.lineas.set([]);
    const todas = await this.datos.lineas();
    const lista = p.lineas.map((codigo, i) => ({
      codigo,
      numero: p.numeros[i],
      color: todas.get(codigo)?.color ?? MODOS[p.modo].color,
    }));
    if (this.parada() === p) this.lineas.set(lista);
  }

  colorDe(codLinea: string): string {
    return this.lineas().find(l => l.codigo === codLinea)?.color ?? this.modo()?.color ?? '#666';
  }

  texto(l: Llegada): string {
    if (l.minutos === null) return '+45 min';
    if (l.minutos <= 0) return 'Llegando';
    if (l.minutos >= 60) {
      const h = l.hora ?? new Date(Date.now() + l.minutos * 60000);
      return h.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
    }
    return `${l.minutos} min`;
  }

  async alternarFavorito(): Promise<void> {
    const p = this.parada()!;
    if (this.esFavorita()) {
      this.favoritos.quitar(p.codigo);
    } else {
      this.favoritos.alternar(p.codigo, p.nombre);
      (await this.toast.create({ message: 'Añadida a favoritos', duration: 1500 })).present();
    }
  }

  async renombrar(): Promise<void> {
    const p = this.parada()!;
    const a = await this.alertas.create({
      header: 'Nombre del favorito',
      inputs: [{ name: 'nombre', type: 'text', value: this.nombreFavorito() ?? p.nombre, placeholder: p.nombre }],
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        {
          text: 'Guardar',
          handler: (v: { nombre: string }) => {
            const nombre = v.nombre.trim() || p.nombre;
            if (this.esFavorita()) this.favoritos.renombrar(p.codigo, nombre);
            else this.favoritos.alternar(p.codigo, nombre);
          },
        },
      ],
    });
    await a.present();
  }

  verEnMapa(): void {
    const p = this.parada()!;
    this.estado.centrar.set({ lat: p.lat, lon: p.lon, zoom: 18 });
    this.router.navigateByUrl('/mapa');
  }

  async recorrido(codLinea: string, filtro?: { sentido?: number; destino?: string }): Promise<void> {
    if (await this.estado.mostrarRecorrido(codLinea, filtro)) {
      this.estado.dejarDeSeguir();
      this.router.navigateByUrl('/mapa');
    } else {
      (await this.toast.create({ message: 'No hay recorrido disponible para esta línea.', duration: 2000 })).present();
    }
  }

  async localizar(codLinea: string, filtro?: { sentido?: number; destino?: string }): Promise<void> {
    await this.estado.seguir(codLinea, filtro);
    this.router.navigateByUrl('/mapa');
  }
}
