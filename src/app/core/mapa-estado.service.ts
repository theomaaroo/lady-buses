import { Injectable, inject, signal } from '@angular/core';
import { App } from '@capacitor/app';
import { CrtmService } from './crtm.service';
import { DatosService } from './datos.service';
import { Itinerario, Linea, Parada, Vehiculo, normalizar } from './modelos';

export interface Recorrido {
  linea: Linea;
  itinerarios: Itinerario[];
}

const INTERVALO_SEGUIMIENTO = 15000;
const FALLOS_MAXIMOS = 3;

/**
 * Estado compartido entre pestañas: parada seleccionada, recorrido dibujado
 * y seguimiento de vehículos en el mapa.
 */
@Injectable({ providedIn: 'root' })
export class MapaEstadoService {
  private datos = inject(DatosService);
  private crtm = inject(CrtmService);

  readonly parada = signal<Parada | null>(null);
  readonly recorrido = signal<Recorrido | null>(null);
  readonly siguiendo = signal<Linea | null>(null);
  readonly vehiculos = signal<Vehiculo[]>([]);
  readonly avisoSeguimiento = signal<string | null>(null);
  /** Petición puntual de centrar el mapa. */
  readonly centrar = signal<{ lat: number; lon: number; zoom: number } | null>(null);

  private generacion = 0;
  private temporizador?: ReturnType<typeof setTimeout>;
  private enPrimerPlano = true;

  constructor() {
    // No consultar posiciones con la app en segundo plano.
    App.addListener('appStateChange', ({ isActive }) => {
      this.enPrimerPlano = isActive;
      if (isActive && this.siguiendo()) this.tic(this.generacion, 0);
    }).catch(() => undefined);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && this.siguiendo()) this.tic(this.generacion, 0);
    });
  }

  seleccionar(p: Parada): void {
    this.parada.set(p);
  }

  /**
   * Dibuja el recorrido de una línea. Si se indica sentido o destino se dibuja
   * solo ese; si no, el itinerario principal de cada sentido.
   */
  async mostrarRecorrido(codLinea: string, filtro?: { sentido?: number; destino?: string }): Promise<boolean> {
    const [linea, todos] = await Promise.all([this.datos.linea(codLinea), this.datos.itinerariosDe(codLinea)]);
    if (!linea || !todos.length) return false;
    let its = principales(todos);
    if (filtro?.sentido) {
      its = its.filter(i => i.sentido === filtro.sentido);
    } else if (filtro?.destino) {
      const d = normalizar(filtro.destino);
      const coincide = its.filter(i => normalizar(i.destino).includes(d) || d.includes(normalizar(i.destino)));
      if (coincide.length) its = coincide;
    }
    this.recorrido.set({ linea, itinerarios: its.length ? its : principales(todos) });
    return true;
  }

  limpiarRecorrido(): void {
    this.recorrido.set(null);
  }

  /** Empieza a seguir los vehículos de una línea (ambos sentidos). */
  async seguir(codLinea: string): Promise<void> {
    this.dejarDeSeguir();
    const linea = await this.datos.linea(codLinea);
    if (!linea) return;
    this.siguiendo.set(linea);
    const gen = ++this.generacion;
    const its = principales(await this.datos.itinerariosDe(codLinea));
    if (!this.recorrido() || this.recorrido()!.linea.codigo !== codLinea) {
      this.recorrido.set({ linea, itinerarios: its });
    }
    this.itsSeguimiento = its;
    this.fallos = 0;
    this.tic(gen, 0);
  }

  dejarDeSeguir(): void {
    this.generacion++;
    clearTimeout(this.temporizador);
    this.siguiendo.set(null);
    this.vehiculos.set([]);
    this.avisoSeguimiento.set(null);
  }

  private itsSeguimiento: Itinerario[] = [];
  private fallos = 0;

  private tic(gen: number, espera: number): void {
    clearTimeout(this.temporizador);
    this.temporizador = setTimeout(async () => {
      const linea = this.siguiendo();
      if (gen !== this.generacion || !linea) return;
      if (!this.enPrimerPlano || document.hidden) return; // se reanuda al volver
      try {
        const listas = await Promise.all(this.itsSeguimiento.map(it => this.crtm.vehiculos(linea.modo, linea.codigo, it)));
        if (gen !== this.generacion) return;
        const unicos = new Map<string, Vehiculo>();
        for (const v of listas.flat()) unicos.set(v.id, v);
        this.vehiculos.set([...unicos.values()]);
        this.avisoSeguimiento.set(unicos.size ? null : 'No hay vehículos con posición disponible ahora mismo.');
        this.fallos = 0;
      } catch {
        if (gen !== this.generacion) return;
        if (++this.fallos >= FALLOS_MAXIMOS) {
          this.avisoSeguimiento.set('No se pudo obtener la posición de los vehículos.');
          this.generacion++;
          return;
        }
      }
      this.tic(gen, INTERVALO_SEGUIMIENTO);
    }, espera);
  }
}

/** El itinerario con más viajes de cada sentido. */
function principales(its: Itinerario[]): Itinerario[] {
  const mejor = new Map<number, Itinerario>();
  for (const i of its) {
    const m = mejor.get(i.sentido);
    if (!m || i.viajes > m.viajes) mejor.set(i.sentido, i);
  }
  return [...mejor.values()];
}
