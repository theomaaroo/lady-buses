import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IonicModule, ToastController } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { checkmarkCircle, openOutline } from 'ionicons/icons';

import { AjustesService, CredencialesEmt } from '../../core/ajustes.service';
import { EmtService } from '../../core/emt.service';

@Component({
  selector: 'app-ajustes',
  standalone: true,
  imports: [IonicModule, FormsModule],
  template: `
    <ion-header>
      <ion-toolbar color="primary">
        <ion-title>Ajustes</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <ion-list-header>
        <ion-label>EMT Madrid (MobilityLabs)</ion-label>
        @if (ajustes.emtConfigurada()) {
          <ion-icon name="checkmark-circle" color="success" class="ok"></ion-icon>
        }
      </ion-list-header>
      <p class="explicacion">
        Los tiempos de llegada de la EMT necesitan una cuenta gratuita de MobilityLabs.
        Lo más recomendable es registrar una aplicación y usar su <b>X-ClientId</b> y <b>passKey</b>.
        Se guardan solo en este móvil.
      </p>
      <ion-button fill="clear" size="small" href="https://mobilitylabs.emtmadrid.es/" target="_blank">
        Registrarse en MobilityLabs <ion-icon slot="end" name="open-outline"></ion-icon>
      </ion-button>

      <ion-segment [(ngModel)]="tipo" class="ion-padding-horizontal">
        <ion-segment-button value="clave"><ion-label>Clave de app</ion-label></ion-segment-button>
        <ion-segment-button value="cuenta"><ion-label>Email y contraseña</ion-label></ion-segment-button>
      </ion-segment>

      <ion-list>
        @if (tipo === 'clave') {
          <ion-item>
            <ion-input label="X-ClientId" labelPlacement="stacked" [(ngModel)]="clientId" autocomplete="off"
                       autocapitalize="off" spellcheck="false"></ion-input>
          </ion-item>
          <ion-item>
            <ion-input label="passKey" labelPlacement="stacked" type="password" [(ngModel)]="passKey"
                       autocomplete="off"></ion-input>
          </ion-item>
        } @else {
          <ion-item>
            <ion-input label="Email" labelPlacement="stacked" type="email" [(ngModel)]="email"
                       autocomplete="email"></ion-input>
          </ion-item>
          <ion-item>
            <ion-input label="Contraseña" labelPlacement="stacked" type="password" [(ngModel)]="password"
                       autocomplete="current-password"></ion-input>
          </ion-item>
        }
      </ion-list>

      <div class="ion-padding">
        <ion-button expand="block" (click)="guardar()" [disabled]="probando()">
          @if (probando()) { <ion-spinner name="crescent"></ion-spinner> } @else { Probar y guardar }
        </ion-button>
        @if (ajustes.emtConfigurada()) {
          <ion-button expand="block" fill="clear" color="danger" (click)="borrar()">Borrar credenciales</ion-button>
        }
      </div>

      <ion-list-header><ion-label>Acerca de</ion-label></ion-list-header>
      <p class="explicacion">
        Lady Buses 3.0. Datos: Consorcio Regional de Transportes de Madrid (datos abiertos y API del widget),
        EMT Madrid MobilityLabs, Renfe (visor de tiempo real) y OK Transporte Madrid.
        Mapa © colaboradores de OpenStreetMap.
        Esta app no está afiliada al CRTM, la EMT ni Renfe.
      </p>
    </ion-content>
  `,
  styles: [`
    .explicacion { padding: 0 16px; font-size: 14px; color: var(--ion-color-medium); }
    .ok { font-size: 20px; margin-inline-end: 16px; }
  `],
})
export class AjustesPage {
  readonly ajustes = inject(AjustesService);
  private emt = inject(EmtService);
  private toast = inject(ToastController);

  readonly probando = signal(false);
  tipo: 'clave' | 'cuenta' = 'clave';
  clientId = '';
  passKey = '';
  email = '';
  password = '';

  constructor() {
    addIcons({ checkmarkCircle, openOutline });
    const c = this.ajustes.emt();
    if (c?.tipo === 'clave') {
      this.clientId = c.clientId;
      this.passKey = c.passKey;
    } else if (c?.tipo === 'cuenta') {
      this.tipo = 'cuenta';
      this.email = c.email;
      this.password = c.password;
    }
  }

  async guardar(): Promise<void> {
    const c: CredencialesEmt = this.tipo === 'clave'
      ? { tipo: 'clave', clientId: this.clientId.trim(), passKey: this.passKey.trim() }
      : { tipo: 'cuenta', email: this.email.trim(), password: this.password };
    if ((c.tipo === 'clave' && (!c.clientId || !c.passKey)) || (c.tipo === 'cuenta' && (!c.email || !c.password))) {
      return this.aviso('Rellena los dos campos.');
    }
    this.probando.set(true);
    try {
      await this.emt.probar(c);
      this.emt.olvidarToken();
      this.ajustes.guardarEmt(c);
      await this.aviso('Conectado con la EMT. Credenciales guardadas.');
    } catch (e) {
      await this.aviso(e instanceof Error ? e.message : 'No se pudo conectar con la EMT.');
    } finally {
      this.probando.set(false);
    }
  }

  borrar(): void {
    this.ajustes.guardarEmt(null);
    this.emt.olvidarToken();
    this.clientId = this.passKey = this.email = this.password = '';
  }

  private async aviso(message: string): Promise<void> {
    (await this.toast.create({ message, duration: 3000 })).present();
  }
}
