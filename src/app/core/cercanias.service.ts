import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { DatosService } from './datos.service';
import { HttpService } from './http.service';
import { Linea, Llegada, Modo, Vehiculo, normalizar } from './modelos';

interface Flota {
  fechaActualizacion: string;
  trenes: TrenRenfe[];
}
interface TrenRenfe {
  codTren: string;
  codLinea: string;
  retrasoMin: string;
  codEstAct: string;
  codEstSig: string;
  /** Hora estimada (ya con retraso) de llegada a la siguiente estación, hora local sin zona. */
  horaLlegadaSigEst: string;
  codEstDest: string;
  latitud: number;
  longitud: number;
  nucleo: string;
  nextVia?: string;
}
interface Horarios {
  /** [estaciones, minutos desde la primera] */
  p: [string[], number[]][];
  /** número de tren → índice de patrón */
  t: Record<string, number>;
}

const NUCLEO_MADRID = '10';
const CACHE_FLOTA = 15000;

/**
 * Cercanías Madrid con la posición en tiempo real de Renfe
 * (tiempo-real.renfe.com/renfe-visor/flota.json).
 *
 * Renfe solo publica la hora estimada a la *siguiente* estación de cada tren.
 * Para el resto de estaciones se suma el tiempo programado entre ambas,
 * sacado del GTFS de Cercanías (assets/data/cercanias.json).
 */
@Injectable({ providedIn: 'root' })
export class CercaniasService {
  private http = inject(HttpService);
  private httpLocal = inject(HttpClient);
  private datos = inject(DatosService);

  private horariosP?: Promise<Horarios>;
  private flotaCache?: { cuando: number; datos: Promise<TrenRenfe[]> };

  async llegadas(codParada: string): Promise<Llegada[]> {
    const estacion = codParada.replace(/^5_/, '');
    const [trenes, horarios] = await Promise.all([this.trenes(), this.horarios()]);
    const llegadas: Llegada[] = [];
    const ahora = Date.now();
    for (const t of trenes) {
      const ip = horarios.t[t.codTren];
      if (ip === undefined) continue;
      const [estaciones, minutos] = horarios.p[ip];
      const iSig = estaciones.indexOf(t.codEstSig);
      const iEst = estaciones.indexOf(estacion, Math.max(iSig, 0));
      if (iSig < 0 || iEst < 0) continue; // ya ha pasado o no para aquí
      const hora = new Date(Date.parse(t.horaLlegadaSigEst) + (minutos[iEst] - minutos[iSig]) * 60000);
      const linea = await this.linea(t.codLinea);
      llegadas.push({
        numeroLinea: linea?.numero ?? t.codLinea,
        codLinea: linea?.codigo ?? `5__${t.codLinea}___`,
        destino: await this.nombreEstacion(t.codEstDest),
        minutos: Math.max(0, Math.round((hora.getTime() - ahora) / 60000)),
        hora,
        tiempoReal: true,
        retraso: Number(t.retrasoMin) || 0,
        via: iEst === iSig ? t.nextVia || undefined : undefined,
        vehiculo: t.codTren,
      });
    }
    return llegadas;
  }

  /** Trenes de una línea en circulación; con destino, solo los que van hacia él. */
  async vehiculos(linea: Linea, destino?: string): Promise<Vehiculo[]> {
    const d = destino ? normalizar(destino) : undefined;
    const lista: Vehiculo[] = [];
    for (const t of await this.trenes()) {
      if (normalizar(t.codLinea) !== normalizar(linea.numero)) continue;
      const nombreDestino = await this.nombreEstacion(t.codEstDest);
      if (d && normalizar(nombreDestino) !== d) continue;
      lista.push({
        id: t.codTren,
        codLinea: linea.codigo,
        numeroLinea: linea.numero,
        sentido: 1,
        destino: nombreDestino,
        retraso: Number(t.retrasoMin) || 0,
        lat: t.latitud,
        lon: t.longitud,
      });
    }
    return lista;
  }

  /** Flota del núcleo de Madrid, cacheada unos segundos (Renfe la regenera cada ~30 s). */
  private trenes(): Promise<TrenRenfe[]> {
    if (!this.flotaCache || Date.now() - this.flotaCache.cuando > CACHE_FLOTA) {
      const datos = this.http
        .get<Flota>('renfe', '/renfe-visor/flota.json', { v: String(Date.now()) })
        .then(f => f.trenes.filter(t => t.nucleo === NUCLEO_MADRID));
      datos.catch(() => (this.flotaCache = undefined));
      this.flotaCache = { cuando: Date.now(), datos };
    }
    return this.flotaCache.datos;
  }

  private horarios(): Promise<Horarios> {
    this.horariosP ??= firstValueFrom(this.httpLocal.get<Horarios>('assets/data/cercanias.json'));
    return this.horariosP;
  }

  private async nombreEstacion(cod: string): Promise<string> {
    return (await this.datos.parada(`5_${cod}`))?.nombre ?? cod;
  }

  /** Renfe usa `C4a`; el GTFS puede usar otra capitalización o no tener la variante. */
  private async linea(numero: string): Promise<Linea | undefined> {
    const lineas = [...(await this.datos.lineas()).values()].filter(l => l.modo === Modo.Cercanias);
    const n = normalizar(numero);
    return lineas.find(l => normalizar(l.numero) === n) ?? lineas.find(l => normalizar(l.numero) === n.replace(/[a-z]$/, ''));
  }
}
