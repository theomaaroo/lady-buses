import { Injectable, inject, signal } from '@angular/core';
import { App } from '@capacitor/app';
import { CercaniasService } from './cercanias.service';
import { CrtmService } from './crtm.service';
import { DatosService } from './datos.service';
import { Itinerario, Linea, Modo, Parada, Vehiculo, normalizar } from './modelos';

export interface Recorrido {
  linea: Linea;
  itinerarios: Itinerario[];
}

export interface Seguimiento {
  linea: Linea;
  /** Sentido seguido; `undefined` = ambos. */
  sentido?: number;
  /** Destino del sentido seguido (para mostrarlo). */
  destino?: string;
}

/** Sentido o destino con el que filtrar una línea. */
export interface FiltroSentido {
  sentido?: number;
  destino?: string;
}

const INTERVALO_SEGUIMIENTO = 15000;
const FALLOS_MAXIMOS = 3;
/** Variantes con menos de esta fracción de los viajes de su sentido no se consultan. */
const FRACCION_MINIMA = 0.05;
const PETICIONES_SIMULTANEAS = 4;

/**
 * Estado compartido entre pestañas: parada seleccionada, recorrido dibujado
 * y seguimiento de vehículos en el mapa.
 */
@Injectable({ providedIn: 'root' })
export class MapaEstadoService {
  private datos = inject(DatosService);
  private crtm = inject(CrtmService);
  private cercanias = inject(CercaniasService);

  readonly parada = signal<Parada | null>(null);
  readonly recorrido = signal<Recorrido | null>(null);
  readonly siguiendo = signal<Seguimiento | null>(null);
  readonly vehiculos = signal<Vehiculo[]>([]);
  readonly avisoSeguimiento = signal<string | null>(null);
  /** Petición puntual de centrar el mapa. */
  readonly centrar = signal<{ lat: number; lon: number; zoom: number } | null>(null);

  private generacion = 0;
  private temporizador?: ReturnType<typeof setTimeout>;
  private enPrimerPlano = true;
  private itsSeguimiento: Itinerario[] = [];
  private fallos = 0;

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
  async mostrarRecorrido(codLinea: string, filtro?: FiltroSentido): Promise<boolean> {
    const [linea, todos] = await Promise.all([this.datos.linea(codLinea), this.datos.itinerariosDe(codLinea)]);
    if (!linea || !todos.length) return false;
    const sentido = resolverSentido(todos, filtro);
    this.recorrido.set({ linea, itinerarios: conTrazado(todos, sentido) });
    return true;
  }

  limpiarRecorrido(): void {
    this.recorrido.set(null);
  }

  /**
   * Sigue los vehículos de una línea. Con sentido/destino, solo los de ese
   * sentido; sin filtro, los de ambos. Consulta todas las variantes relevantes
   * del itinerario, porque la API del CRTM devuelve los vehículos por itinerario.
   */
  async seguir(codLinea: string, filtro?: FiltroSentido): Promise<void> {
    this.dejarDeSeguir();
    const gen = this.generacion;
    const [linea, todos] = await Promise.all([this.datos.linea(codLinea), this.datos.itinerariosDe(codLinea)]);
    if (!linea || gen !== this.generacion) return;
    if (linea.modo === Modo.Cercanias) {
      // Renfe da todos los trenes de la línea; se filtran por destino.
      this.siguiendo.set({ linea, destino: filtro?.destino });
      this.recorrido.set({ linea, itinerarios: conTrazado(todos) });
      this.itsSeguimiento = [];
      this.fallos = 0;
      this.tic(gen, 0);
      return;
    }
    const sentido = resolverSentido(todos, filtro);
    const destino = sentido ? conTrazado(todos, sentido)[0]?.destino : undefined;
    this.siguiendo.set({ linea, sentido, destino });
    this.recorrido.set({ linea, itinerarios: conTrazado(todos, sentido) });
    this.itsSeguimiento = aConsultar(todos, sentido);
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

  private tic(gen: number, espera: number): void {
    clearTimeout(this.temporizador);
    this.temporizador = setTimeout(async () => {
      const seg = this.siguiendo();
      if (gen !== this.generacion || !seg) return;
      if (!this.enPrimerPlano || document.hidden) return; // se reanuda al volver
      const { linea } = seg;
      const resultados = linea.modo === Modo.Cercanias
        ? await Promise.allSettled([this.cercanias.vehiculos(linea, seg.destino)])
        : await enLotes<Itinerario, Vehiculo[]>(this.itsSeguimiento, PETICIONES_SIMULTANEAS, async it =>
          (await this.crtm.vehiculos(linea.modo, linea.codigo, it))
            // El sentido y destino los fija el itinerario consultado.
            .map(v => ({ ...v, sentido: it.sentido, destino: it.destino })));
      if (gen !== this.generacion) return;

      const correctos = resultados.filter((r): r is PromiseFulfilledResult<Vehiculo[]> => r.status === 'fulfilled');
      if (!correctos.length) {
        if (++this.fallos >= FALLOS_MAXIMOS) {
          this.avisoSeguimiento.set('No se pudo obtener la posición de los vehículos.');
          this.generacion++;
          return;
        }
      } else {
        const unicos = new Map<string, Vehiculo>();
        for (const v of correctos.flatMap(r => r.value)) unicos.set(v.id, v);
        this.vehiculos.set([...unicos.values()]);
        this.avisoSeguimiento.set(unicos.size ? null : 'No hay vehículos con posición disponible ahora mismo.');
        this.fallos = 0;
      }
      this.tic(gen, INTERVALO_SEGUIMIENTO);
    }, espera);
  }
}

/** Sentido pedido explícitamente o deducido del destino; `undefined` si no se puede saber. */
function resolverSentido(its: Itinerario[], filtro?: FiltroSentido): number | undefined {
  if (filtro?.sentido && its.some(i => i.sentido === filtro.sentido)) return filtro.sentido;
  if (filtro?.destino) {
    const d = normalizar(filtro.destino);
    const it = its.find(i => {
      const h = normalizar(i.destino);
      return h && (h.includes(d) || d.includes(h));
    });
    if (it) return it.sentido;
  }
  return undefined;
}

/** Itinerarios con trazado (los que se dibujan) del sentido indicado o de ambos. */
function conTrazado(its: Itinerario[], sentido?: number): Itinerario[] {
  const lista = its.filter(i => i.trazado && (!sentido || i.sentido === sentido));
  return lista.length ? lista : its.filter(i => i.trazado);
}

/** Itinerarios cuyos vehículos hay que consultar: todas las variantes con peso suficiente. */
function aConsultar(its: Itinerario[], sentido?: number): Itinerario[] {
  const lista = its.filter(i => !sentido || i.sentido === sentido);
  const total = new Map<number, number>();
  for (const i of lista) total.set(i.sentido, (total.get(i.sentido) ?? 0) + i.viajes);
  const maximo = new Map<number, number>();
  for (const i of lista) maximo.set(i.sentido, Math.max(maximo.get(i.sentido) ?? 0, i.viajes));
  return lista.filter(i => i.viajes === maximo.get(i.sentido) || i.viajes >= FRACCION_MINIMA * total.get(i.sentido)!);
}

/** Ejecuta `fn` sobre todos los elementos con un máximo de `n` a la vez. */
async function enLotes<T, R>(items: T[], n: number, fn: (x: T) => Promise<R>): Promise<PromiseSettledResult<R>[]> {
  const res: PromiseSettledResult<R>[] = new Array(items.length);
  let siguiente = 0;
  const trabajador = async () => {
    while (siguiente < items.length) {
      const i = siguiente++;
      try {
        res[i] = { status: 'fulfilled', value: await fn(items[i]) };
      } catch (reason) {
        res[i] = { status: 'rejected', reason };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, trabajador));
  return res;
}
