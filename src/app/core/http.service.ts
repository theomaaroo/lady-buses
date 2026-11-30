import { Injectable } from '@angular/core';
import { Capacitor, CapacitorHttp, HttpResponse } from '@capacitor/core';

/**
 * Peticiones a APIs externas sin servidor intermedio.
 *
 * En Android/iOS se usa CapacitorHttp (petición nativa: no le afecta CORS).
 * En el navegador (`ng serve`) se pasa por el proxy de desarrollo de
 * `proxy.conf.json`, porque ni el CRTM ni la EMT envían cabeceras CORS.
 */
const BASES = {
  crtm: { nativa: 'https://crtm.es/widgets/api', web: '/api-crtm' },
  emt: { nativa: 'https://openapi.emtmadrid.es', web: '/api-emt' },
  okt: { nativa: 'https://api.oktransportemadrid.com', web: '/api-okt' },
  renfe: { nativa: 'https://tiempo-real.renfe.com', web: '/api-renfe' },
} as const;

export type Api = keyof typeof BASES;

export class ErrorHttp extends Error {
  constructor(public estado: number, mensaje: string) {
    super(mensaje);
  }
}

@Injectable({ providedIn: 'root' })
export class HttpService {
  private readonly nativa = Capacitor.isNativePlatform();

  get<T>(api: Api, ruta: string, params?: Record<string, string>, headers?: Record<string, string>): Promise<T> {
    return this.pedir<T>('GET', api, ruta, params, headers);
  }

  post<T>(api: Api, ruta: string, cuerpo: unknown, headers?: Record<string, string>): Promise<T> {
    return this.pedir<T>('POST', api, ruta, undefined, { 'Content-Type': 'application/json', ...headers }, cuerpo);
  }

  private async pedir<T>(
    method: 'GET' | 'POST', api: Api, ruta: string,
    params?: Record<string, string>, headers?: Record<string, string>, data?: unknown,
  ): Promise<T> {
    const base = this.nativa ? BASES[api].nativa : BASES[api].web;
    let url = base + ruta;
    if (!this.nativa && params) {
      // En web construimos la query nosotros para que pase por el proxy tal cual.
      url += '?' + new URLSearchParams(params).toString();
      params = undefined;
    }
    let r: HttpResponse;
    try {
      r = await CapacitorHttp.request({
        method, url, params, headers, data,
        connectTimeout: 10000, readTimeout: 15000,
      });
    } catch (e) {
      throw new ErrorHttp(0, 'Sin conexión con el servidor. Revisa tu conexión a internet.');
    }
    if (r.status >= 400) {
      throw new ErrorHttp(r.status, `El servidor respondió con un error (${r.status}).`);
    }
    return this.json<T>(r.data);
  }

  /** Algunas respuestas llegan como texto (con BOM o basura alrededor del JSON). */
  private json<T>(data: unknown): T {
    if (typeof data !== 'string') return data as T;
    const ini = data.search(/[[{]/);
    const fin = Math.max(data.lastIndexOf('}'), data.lastIndexOf(']'));
    if (ini < 0 || fin < ini) throw new ErrorHttp(0, 'Respuesta no válida del servidor.');
    return JSON.parse(data.slice(ini, fin + 1)) as T;
  }
}

/** La API del CRTM devuelve un objeto si hay un elemento y un array si hay varios. */
export function comoArray<T>(x: T | T[] | undefined | null): T[] {
  if (x == null) return [];
  return Array.isArray(x) ? x : [x];
}
