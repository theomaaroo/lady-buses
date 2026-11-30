import { Injectable, computed, signal } from '@angular/core';

/**
 * Credenciales de EMT MobilityLabs (https://mobilitylabs.emtmadrid.es).
 * Se guardan solo en este dispositivo; la app no las envía a ningún otro sitio
 * que no sea openapi.emtmadrid.es.
 */
export type CredencialesEmt =
  | { tipo: 'clave'; clientId: string; passKey: string }
  | { tipo: 'cuenta'; email: string; password: string };

const CLAVE = 'ajustes.emt';

@Injectable({ providedIn: 'root' })
export class AjustesService {
  readonly emt = signal<CredencialesEmt | null>(this.leer());
  readonly emtConfigurada = computed(() => this.emt() !== null);

  guardarEmt(c: CredencialesEmt | null): void {
    if (c) localStorage.setItem(CLAVE, JSON.stringify(c));
    else localStorage.removeItem(CLAVE);
    this.emt.set(c);
  }

  private leer(): CredencialesEmt | null {
    try {
      const c = JSON.parse(localStorage.getItem(CLAVE) ?? 'null');
      return c && (c.tipo === 'clave' || c.tipo === 'cuenta') ? c : null;
    } catch {
      return null;
    }
  }
}
