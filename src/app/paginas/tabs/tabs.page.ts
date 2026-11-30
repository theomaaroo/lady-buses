import { Component, inject } from '@angular/core';
import { IonicModule } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { mapOutline, timeOutline, starOutline, searchOutline, settingsOutline } from 'ionicons/icons';
import { MapaEstadoService } from '../../core/mapa-estado.service';

@Component({
  selector: 'app-tabs',
  standalone: true,
  imports: [IonicModule],
  template: `
    <ion-tabs>
      <ion-tab-bar slot="bottom">
        <ion-tab-button tab="mapa">
          <ion-icon name="map-outline"></ion-icon>
          <ion-label>Mapa</ion-label>
        </ion-tab-button>
        <ion-tab-button tab="parada">
          <ion-icon name="time-outline"></ion-icon>
          <ion-label>Parada</ion-label>
          @if (estado.parada()) {
            <ion-badge color="primary">·</ion-badge>
          }
        </ion-tab-button>
        <ion-tab-button tab="favoritos">
          <ion-icon name="star-outline"></ion-icon>
          <ion-label>Favoritos</ion-label>
        </ion-tab-button>
        <ion-tab-button tab="buscar">
          <ion-icon name="search-outline"></ion-icon>
          <ion-label>Buscar</ion-label>
        </ion-tab-button>
        <ion-tab-button tab="ajustes">
          <ion-icon name="settings-outline"></ion-icon>
          <ion-label>Ajustes</ion-label>
        </ion-tab-button>
      </ion-tab-bar>
    </ion-tabs>
  `,
})
export class TabsPage {
  estado = inject(MapaEstadoService);

  constructor() {
    addIcons({ mapOutline, timeOutline, starOutline, searchOutline, settingsOutline });
  }
}
