import { Injectable, inject } from '@angular/core';
import { HttpService } from './http.service';
import { Llegada } from './modelos';

interface OktParada {
  stopCode: string;
  departures?: OktSalida[];
}
interface OktSalida {
  lineNumber: string;
  lineCode: string;
  lineBound: string;
  lineDirection: string;
  departureExpectedTime: string;
  departureRealTime?: string;
  isRealTime?: boolean;
  platform?: string;
}

/**
 * Tiempos de Metro y Metro Ligero desde api.oktransportemadrid.com
 * (API de terceros, no oficial). Usa el código de estación con guion: `4-12`.
 */
@Injectable({ providedIn: 'root' })
export class MetroService {
  private http = inject(HttpService);

  async llegadas(codParada: string): Promise<Llegada[]> {
    const id = codParada.replace('_', '-');
    const r = await this.http.get<OktParada>('okt', `/v1/stops/${encodeURIComponent(id)}`);
    const ahora = Date.now();
    return (r.departures ?? []).map(s => {
      const hora = new Date(s.departureRealTime ?? s.departureExpectedTime);
      return {
        numeroLinea: s.lineNumber,
        codLinea: s.lineCode,
        destino: s.lineBound,
        sentido: Number(s.lineDirection) || undefined,
        minutos: Math.max(0, Math.round((hora.getTime() - ahora) / 60000)),
        hora,
        tiempoReal: s.isRealTime ?? !!s.departureRealTime,
        via: s.platform,
      };
    });
  }
}
