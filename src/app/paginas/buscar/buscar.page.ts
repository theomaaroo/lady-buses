import { DecimalPipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Geolocation } from '@capacitor/geolocation';
import { IonicModule, ToastController } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { locateOutline } from 'ionicons/icons';

import { DatosService } from '../../core/datos.service';
import { MapaEstadoService } from '../../core/mapa-estado.service';
import { Linea, MODOS, Parada } from '../../core/modelos';

type Resultado = Parada & { distancia?: number };

@Component({
  selector: 'app-buscar',
  standalone: true,
  imports: [IonicModule, DecimalPipe],
  template: `
    <ion-header>
      <ion-toolbar color="primary">
        <ion-title>Busca tu parada</ion-title>
      </ion-toolbar>
      <ion-toolbar>
        <ion-searchbar placeholder="Nombre, código de parada o línea" [debounce]="250"
                       (ionInput)="buscar($event.detail.value ?? '')" inputmode="search"></ion-searchbar>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      @if (!consulta()) {
        <ion-button expand="block" fill="outline" class="ion-margin" (click)="cercanas()">
          <ion-icon slot="start" name="locate-outline"></ion-icon> Paradas cerca de mí
        </ion-button>
      }
      @if (lineas().length) {
        <ion-list-header>Líneas</ion-list-header>
        <ion-list>
          @for (l of lineas(); track l.codigo) {
            <ion-item button (click)="verLinea(l)">
              <span class="insignia-linea" slot="start" [style.background]="l.color">{{ l.numero }}</span>
              <ion-label class="ion-text-wrap">
                <h3>{{ l.nombre }}</h3>
                <p>{{ nombreModo(l) }} · ver recorrido</p>
              </ion-label>
            </ion-item>
          }
        </ion-list>
      }
      @if (resultados().length) {
        <ion-list-header>{{ consulta() ? 'Paradas' : 'Paradas cercanas' }}</ion-list-header>
        <ion-list>
          @for (p of resultados(); track p.codigo) {
            <ion-item button (click)="ver(p)">
              <ion-label class="ion-text-wrap">
                <h3>{{ p.nombre }}</h3>
                <p>
                  {{ nombreModo(p) }} · {{ p.codigo.split('_').pop() }}
                  @if (p.distancia !== undefined) { · {{ p.distancia | number: '1.0-0' }} m }
                </p>
                <p>Líneas: {{ p.numeros.join(', ') }}</p>
              </ion-label>
            </ion-item>
          }
        </ion-list>
      } @else if (consulta().length >= 2 && !lineas().length) {
        <p class="ion-text-center ion-padding">Sin resultados.</p>
      }
    </ion-content>
  `,
})
export class BuscarPage {
  private datos = inject(DatosService);
  private estado = inject(MapaEstadoService);
  private router = inject(Router);
  private toast = inject(ToastController);

  readonly consulta = signal('');
  readonly resultados = signal<Resultado[]>([]);
  readonly lineas = signal<Linea[]>([]);

  constructor() {
    addIcons({ locateOutline });
  }

  async buscar(texto: string): Promise<void> {
    this.consulta.set(texto.trim());
    const [paradas, lineas] = await Promise.all([this.datos.buscarParadas(texto), this.datos.buscarLineas(texto)]);
    if (this.consulta() !== texto.trim()) return;
    this.resultados.set(paradas);
    this.lineas.set(lineas);
  }

  async cercanas(): Promise<void> {
    try {
      const { coords } = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 10000 });
      const lista = await this.datos.cercanas(coords.latitude, coords.longitude, 500);
      this.resultados.set(lista);
      if (!lista.length) {
        (await this.toast.create({ message: 'No hay paradas a menos de 500 m.', duration: 2000 })).present();
      }
    } catch {
      (await this.toast.create({ message: 'No se pudo obtener tu ubicación.', duration: 2500 })).present();
    }
  }

  nombreModo(x: { modo: Parada['modo'] }): string {
    return MODOS[x.modo].nombre;
  }

  ver(p: Parada): void {
    this.estado.seleccionar(p);
    this.router.navigateByUrl('/parada');
  }

  async verLinea(l: Linea): Promise<void> {
    this.estado.dejarDeSeguir();
    if (await this.estado.mostrarRecorrido(l.codigo)) this.router.navigateByUrl('/mapa');
  }
}
