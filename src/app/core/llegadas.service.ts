import { Injectable, inject } from '@angular/core';
import { CrtmService } from './crtm.service';
import { EmtService } from './emt.service';
import { Llegada, MODOS, Modo, NoDisponibleError, Parada } from './modelos';

export interface GrupoLlegadas {
  numeroLinea: string;
  codLinea: string;
  destino: string;
  sentido?: number;
  llegadas: Llegada[];
}

/** Elige la fuente de tiempos según el modo de la parada. */
@Injectable({ providedIn: 'root' })
export class LlegadasService {
  private crtm = inject(CrtmService);
  private emt = inject(EmtService);

  async de(parada: Parada): Promise<GrupoLlegadas[]> {
    let lista: Llegada[];
    switch (parada.modo) {
      case Modo.EMT:
        lista = await this.emt.llegadas(parada.codigo);
        break;
      case Modo.Interurbano:
      case Modo.Urbano:
        lista = await this.crtm.llegadas(parada.codigo);
        break;
      default:
        throw new NoDisponibleError(`Los tiempos de ${MODOS[parada.modo].nombre} llegarán en la próxima versión.`);
    }
    return agrupar(lista);
  }
}

/** Agrupa por línea y destino, ordenando por la llegada más próxima. */
function agrupar(lista: Llegada[]): GrupoLlegadas[] {
  const grupos = new Map<string, GrupoLlegadas>();
  for (const l of lista) {
    const clave = `${l.codLinea}|${l.destino}`;
    let g = grupos.get(clave);
    if (!g) {
      g = { numeroLinea: l.numeroLinea, codLinea: l.codLinea, destino: l.destino, sentido: l.sentido, llegadas: [] };
      grupos.set(clave, g);
    }
    g.llegadas.push(l);
  }
  const min = (g: GrupoLlegadas) => g.llegadas[0]?.minutos ?? Infinity;
  for (const g of grupos.values()) g.llegadas.sort((a, b) => (a.minutos ?? Infinity) - (b.minutos ?? Infinity));
  return [...grupos.values()].sort((a, b) => min(a) - min(b));
}
