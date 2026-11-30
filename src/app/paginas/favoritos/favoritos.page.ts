import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AlertController, IonicModule, ItemReorderEventDetail, ToastController } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { createOutline, trashOutline, starOutline } from 'ionicons/icons';

import { DatosService } from '../../core/datos.service';
import { Favorito, FavoritosService } from '../../core/favoritos.service';
import { MapaEstadoService } from '../../core/mapa-estado.service';

@Component({
  selector: 'app-favoritos',
  standalone: true,
  imports: [IonicModule],
  template: `
    <ion-header>
      <ion-toolbar color="primary">
        <ion-title>Favoritos</ion-title>
        @if (favoritos.lista().length > 1) {
          <ion-buttons slot="end">
            <ion-button (click)="ordenando = !ordenando">{{ ordenando ? 'Hecho' : 'Ordenar' }}</ion-button>
          </ion-buttons>
        }
      </ion-toolbar>
    </ion-header>
    <ion-content>
      @if (!favoritos.lista().length) {
        <div class="vacio">
          <ion-icon name="star-outline"></ion-icon>
          <p>No hay paradas favoritas aún.</p>
          <p>Abre una parada y toca la estrella para guardarla aquí.</p>
        </div>
      } @else {
        <ion-list>
          <ion-reorder-group [disabled]="!ordenando" (ionItemReorder)="reordenar($event)">
            @for (f of favoritos.lista(); track f.id) {
              <ion-item-sliding>
                <ion-item button [detail]="!ordenando" (click)="!ordenando && ver(f)">
                  <ion-label>
                    <h2>{{ f.nombre }}</h2>
                    <p>Parada {{ f.id.split('_').pop() }}</p>
                  </ion-label>
                  <ion-reorder slot="end"></ion-reorder>
                </ion-item>
                <ion-item-options side="end">
                  <ion-item-option color="medium" (click)="renombrar(f)">
                    <ion-icon slot="icon-only" name="create-outline"></ion-icon>
                  </ion-item-option>
                  <ion-item-option color="danger" (click)="favoritos.quitar(f.id)">
                    <ion-icon slot="icon-only" name="trash-outline"></ion-icon>
                  </ion-item-option>
                </ion-item-options>
              </ion-item-sliding>
            }
          </ion-reorder-group>
        </ion-list>
        <p class="pie">Desliza a la izquierda para renombrar o borrar.</p>
      }
    </ion-content>
  `,
  styles: [`
    .vacio { text-align: center; padding: 60px 20px; color: var(--ion-color-medium); }
    .vacio ion-icon { font-size: 48px; }
    .pie { font-size: 12px; color: var(--ion-color-medium); text-align: center; }
  `],
})
export class FavoritosPage {
  readonly favoritos = inject(FavoritosService);
  private datos = inject(DatosService);
  private estado = inject(MapaEstadoService);
  private router = inject(Router);
  private alertas = inject(AlertController);
  private toast = inject(ToastController);
  ordenando = false;

  constructor() {
    addIcons({ createOutline, trashOutline, starOutline });
  }

  async ver(f: Favorito): Promise<void> {
    const p = await this.datos.parada(f.id);
    if (!p) {
      (await this.toast.create({ message: 'Esta parada ya no existe en los datos actuales.', duration: 2500 })).present();
      return;
    }
    this.estado.seleccionar(p);
    this.router.navigateByUrl('/parada');
  }

  async renombrar(f: Favorito): Promise<void> {
    const a = await this.alertas.create({
      header: 'Renombrar',
      inputs: [{ name: 'nombre', type: 'text', value: f.nombre }],
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        { text: 'Guardar', handler: (v: { nombre: string }) => this.favoritos.renombrar(f.id, v.nombre.trim() || f.nombre) },
      ],
    });
    await a.present();
  }

  reordenar(ev: CustomEvent<ItemReorderEventDetail>): void {
    this.favoritos.mover(ev.detail.from, ev.detail.to);
    ev.detail.complete(false);
  }
}
