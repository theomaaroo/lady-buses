import { Injectable, signal } from '@angular/core';

export interface Favorito {
  id: string;
  nombre: string;
}

const CLAVE = 'favoritos';

/**
 * Paradas favoritas. Usa la misma clave de localStorage que Lady Buses 2.x
 * y convierte los códigos antiguos (`8-06002`) al formato nuevo (`8_06002`).
 */
@Injectable({ providedIn: 'root' })
export class FavoritosService {
  readonly lista = signal<Favorito[]>(this.leer());

  es(id: string): boolean {
    return this.lista().some(f => f.id === id);
  }

  alternar(id: string, nombre: string): void {
    this.guardar(this.es(id) ? this.lista().filter(f => f.id !== id) : [...this.lista(), { id, nombre }]);
  }

  renombrar(id: string, nombre: string): void {
    this.guardar(this.lista().map(f => (f.id === id ? { ...f, nombre } : f)));
  }

  quitar(id: string): void {
    this.guardar(this.lista().filter(f => f.id !== id));
  }

  mover(desde: number, hasta: number): void {
    const l = [...this.lista()];
    l.splice(hasta, 0, ...l.splice(desde, 1));
    this.guardar(l);
  }

  private guardar(l: Favorito[]): void {
    localStorage.setItem(CLAVE, JSON.stringify(l));
    this.lista.set(l);
  }

  private leer(): Favorito[] {
    try {
      const crudo: unknown = JSON.parse(localStorage.getItem(CLAVE) ?? '[]');
      if (!Array.isArray(crudo)) return [];
      const vistos = new Set<string>();
      return crudo
        .filter((f): f is Favorito => typeof f?.id === 'string')
        .map(f => ({ id: f.id.replace(/^(\d+)-/, '$1_'), nombre: String(f.nombre ?? f.id) }))
        .filter(f => !vistos.has(f.id) && vistos.add(f.id));
    } catch {
      return [];
    }
  }
}
