import { Injectable, inject } from '@angular/core';
import { AjustesService, CredencialesEmt } from './ajustes.service';
import { ErrorHttp, HttpService } from './http.service';
import { Llegada, SinCredencialesError, lineaEmt } from './modelos';

interface EmtRespuesta<T> {
  code: string;
  description: string;
  data: T[];
}
interface EmtLogin {
  accessToken: string;
  tokenSecExpiration: number;
}
interface EmtLlegadas {
  Arrive?: EmtLlegada[];
}
interface EmtLlegada {
  line: string;
  stop: string;
  destination: string;
  bus: number;
  estimateArrive: number;
  DistanceBus: number;
  geometry?: { coordinates: [number, number] };
}

const TOKEN = 'emt.token';
/** 999999 s = "más de 45 min" según la documentación de MobilityLabs. */
const SIN_ESTIMACION = 999999;

/**
 * EMT Madrid MobilityLabs (https://apidocs.emtmadrid.es).
 * Requiere credenciales propias del usuario (gratis, registro en MobilityLabs).
 */
@Injectable({ providedIn: 'root' })
export class EmtService {
  private http = inject(HttpService);
  private ajustes = inject(AjustesService);
  private login?: Promise<string>;

  async llegadas(codParada: string): Promise<Llegada[]> {
    const id = codParada.replace(/^6_/, '');
    const r = await this.conToken(token => this.http.post<EmtRespuesta<EmtLlegadas>>(
      'emt', `/v2/transport/busemtmad/stops/${encodeURIComponent(id)}/arrives/`,
      {
        cultureInfo: 'ES',
        Text_StopRequired_YN: 'N',
        Text_EstimationsRequired_YN: 'Y',
        Text_IncidencesRequired_YN: 'N',
      },
      { accessToken: token },
    ));
    return (r.data?.[0]?.Arrive ?? []).map(a => ({
      numeroLinea: a.line,
      codLinea: lineaEmt(a.line),
      destino: a.destination,
      minutos: a.estimateArrive >= SIN_ESTIMACION ? null : Math.floor(a.estimateArrive / 60),
      tiempoReal: true,
      vehiculo: a.bus ? String(a.bus) : undefined,
      distancia: a.DistanceBus,
      posicion: a.geometry?.coordinates ? [a.geometry.coordinates[1], a.geometry.coordinates[0]] : undefined,
    }));
  }

  /** Comprueba unas credenciales sin guardarlas. */
  async probar(c: CredencialesEmt): Promise<void> {
    await this.pedirToken(c);
  }

  /** Borra el token en caché (al cambiar de credenciales). */
  olvidarToken(): void {
    localStorage.removeItem(TOKEN);
    this.login = undefined;
  }

  private async conToken<T extends EmtRespuesta<unknown>>(fn: (token: string) => Promise<T>): Promise<T> {
    for (let intento = 0; intento < 2; intento++) {
      const token = await this.token();
      let r: T;
      try {
        r = await fn(token);
      } catch (e) {
        if (e instanceof ErrorHttp && (e.estado === 401 || e.estado === 403) && intento === 0) {
          this.olvidarToken();
          continue;
        }
        throw e;
      }
      if (r.code === '00' || r.code === '01') return r;
      // 80 = token no encontrado / caducado: pedimos uno nuevo y reintentamos una vez.
      if (r.code === '80' && intento === 0) {
        this.olvidarToken();
        continue;
      }
      throw new Error(`EMT: ${r.description || 'error ' + r.code}`);
    }
    throw new Error('EMT: no se pudo renovar la sesión.');
  }

  private token(): Promise<string> {
    try {
      const t = JSON.parse(localStorage.getItem(TOKEN) ?? 'null');
      if (t && t.caduca > Date.now()) return Promise.resolve(t.token);
    } catch { /* token corrupto: se pide otro */ }
    const c = this.ajustes.emt();
    if (!c) return Promise.reject(new SinCredencialesError());
    this.login ??= this.pedirToken(c).then(({ accessToken, tokenSecExpiration }) => {
      // El token se prorroga con cada uso; guardamos una caducidad prudente.
      const segundos = Math.max(60, Math.min(tokenSecExpiration || 0, 3600)) - 30;
      localStorage.setItem(TOKEN, JSON.stringify({ token: accessToken, caduca: Date.now() + segundos * 1000 }));
      return accessToken;
    }).finally(() => (this.login = undefined));
    return this.login;
  }

  private async pedirToken(c: CredencialesEmt): Promise<EmtLogin> {
    const headers: Record<string, string> = c.tipo === 'clave'
      ? { 'X-ClientId': c.clientId.trim(), passKey: c.passKey.trim() }
      : { email: c.email.trim(), password: c.password };
    const r = await this.http.get<EmtRespuesta<EmtLogin>>('emt', '/v1/mobilitylabs/user/login/', undefined, headers);
    const datos = r.data?.[0];
    if (!datos?.accessToken) {
      throw new Error(`EMT: no se pudo iniciar sesión (${r.description || r.code}). Revisa las credenciales.`);
    }
    return datos;
  }
}
