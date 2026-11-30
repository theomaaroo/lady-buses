import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Itinerario, Linea, Modo, Parada, normalizar } from './modelos';

type ParadaCruda = [string, string, number, number, number, string[]];
type LineaCruda = [string, string, string, number];
interface LineaFichero {
  c: string;
  it: { id: string; d: number; h: string; p: string; n: number; s: string }[];
}

/**
 * Datos estáticos incluidos en la app (generados con `npm run datos`
 * a partir de los GTFS del CRTM). Se cargan una vez y se cachean.
 */
@Injectable({ providedIn: 'root' })
export class DatosService {
  private http = inject(HttpClient);

  private paradasP?: Promise<Parada[]>;
  private porCodigo = new Map<string, Parada>();
  private indice: { parada: Parada; texto: string }[] = [];
  private lineasP?: Promise<Map<string, Linea>>;
  private itinerarios = new Map<string, Promise<Itinerario[]>>();

  paradas(): Promise<Parada[]> {
    this.paradasP ??= Promise.all([
      firstValueFrom(this.http.get<ParadaCruda[]>('assets/data/paradas.json')),
      this.lineas(),
    ]).then(([crudas, lineas]) => {
      const lista = crudas.map(([codigo, nombre, lat, lon, modo, cods]) => ({
        codigo, nombre, lat, lon, modo: modo as Modo,
        lineas: cods,
        numeros: cods.map(c => lineas.get(c)?.numero ?? c),
      }));
      for (const p of lista) {
        this.porCodigo.set(p.codigo, p);
        this.indice.push({ parada: p, texto: normalizar(p.nombre) });
      }
      return lista;
    });
    return this.paradasP;
  }

  async parada(codigo: string): Promise<Parada | undefined> {
    await this.paradas();
    return this.porCodigo.get(codigo);
  }

  async buscarParadas(consulta: string, limite = 60): Promise<Parada[]> {
    await this.paradas();
    const q = normalizar(consulta);
    if (q.length < 2) return [];
    const exactas: Parada[] = [];
    const resto: Parada[] = [];
    for (const { parada, texto } of this.indice) {
      const codCorto = parada.codigo.split('_').pop()!;
      if (codCorto === q || codCorto.replace(/^0+/, '') === q) exactas.push(parada);
      else if (texto.includes(q) || (q.length >= 3 && codCorto.startsWith(q))) resto.push(parada);
    }
    return [...exactas, ...resto].slice(0, limite);
  }

  async cercanas(lat: number, lon: number, metros = 400, limite = 30): Promise<(Parada & { distancia: number })[]> {
    const todas = await this.paradas();
    const kx = 111320 * Math.cos((lat * Math.PI) / 180);
    const ky = 110540;
    return todas
      .map(p => ({ ...p, distancia: Math.hypot((p.lon - lon) * kx, (p.lat - lat) * ky) }))
      .filter(p => p.distancia <= metros)
      .sort((a, b) => a.distancia - b.distancia)
      .slice(0, limite);
  }

  lineas(): Promise<Map<string, Linea>> {
    this.lineasP ??= firstValueFrom(this.http.get<Record<string, LineaCruda>>('assets/data/lineas.json')).then(
      crudas => new Map(Object.entries(crudas).map(([codigo, [numero, nombre, color, modo]]) =>
        [codigo, { codigo, numero, nombre, color: color ? `#${color}` : '#0178BC', modo: modo as Modo }])),
    );
    return this.lineasP;
  }

  async linea(codigo: string): Promise<Linea | undefined> {
    return (await this.lineas()).get(codigo);
  }

  /** Busca líneas cuyo número coincida exactamente (p. ej. "27", "N1", "627"). */
  async buscarLineas(consulta: string): Promise<Linea[]> {
    const q = normalizar(consulta);
    if (!q) return [];
    return [...(await this.lineas()).values()].filter(l => normalizar(l.numero) === q);
  }

  itinerariosDe(codLinea: string): Promise<Itinerario[]> {
    let p = this.itinerarios.get(codLinea);
    if (!p) {
      p = firstValueFrom(this.http.get<LineaFichero>(`assets/data/lineas/${encodeURIComponent(codLinea)}.json`))
        .then(f => f.it.map(i => ({
          id: i.id, sentido: i.d, destino: i.h, primeraParada: i.p, viajes: i.n, trazado: i.s,
        })))
        .catch(() => []);
      this.itinerarios.set(codLinea, p);
    }
    return p;
  }
}

/** Decodifica una polyline de Google a [[lat, lon], ...]. */
export function decodificarPolyline(s: string): [number, number][] {
  const puntos: [number, number][] = [];
  let i = 0, lat = 0, lon = 0;
  while (i < s.length) {
    for (const eje of [0, 1]) {
      let b: number, desplaz = 0, res = 0;
      do {
        b = s.charCodeAt(i++) - 63;
        res |= (b & 0x1f) << desplaz;
        desplaz += 5;
      } while (b >= 0x20);
      const delta = res & 1 ? ~(res >> 1) : res >> 1;
      if (eje === 0) lat += delta; else lon += delta;
    }
    puntos.push([lat / 1e5, lon / 1e5]);
  }
  return puntos;
}
