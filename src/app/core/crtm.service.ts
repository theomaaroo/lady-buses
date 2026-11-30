import { Injectable, inject } from '@angular/core';
import { HttpService, comoArray } from './http.service';
import { Itinerario, Llegada, Modo, Vehiculo } from './modelos';

interface CrtmTiempos {
  stopTimes?: {
    actualDate: string;
    times?: { Time?: CrtmTiempo | CrtmTiempo[] };
    linesStatus?: { LineStatus?: CrtmEstadoLinea | CrtmEstadoLinea[] };
  };
}
interface CrtmTiempo {
  line: { codLine: string; shortDescription: string };
  direction: number;
  destination: string;
  time: string;
  codVehicle?: string;
}
interface CrtmEstadoLinea {
  line: { codLine: string };
  SAEStatus: boolean;
}
interface CrtmVehiculos {
  vehiclesLocation?: { VehicleLocation?: CrtmVehiculo | CrtmVehiculo[] };
}
interface CrtmVehiculo {
  codVehicle: string;
  line: { codLine: string; shortDescription: string };
  direction: number;
  coordinates: { latitude: number; longitude: number };
}

/**
 * API en tiempo real del widget del CRTM (no oficial, sin documentar).
 * Ver docs/APIS_CRTM.md.
 */
@Injectable({ providedIn: 'root' })
export class CrtmService {
  private http = inject(HttpService);

  async llegadas(codParada: string): Promise<Llegada[]> {
    const r = await this.http.get<CrtmTiempos>('crtm', '/GetStopsTimes.php', {
      codStop: codParada, type: '1', orderBy: '2', stopTimesByIti: '3',
    });
    const st = r.stopTimes;
    if (!st) return [];
    // Usamos la hora del servidor como referencia para no depender del reloj del móvil.
    const ahora = Date.parse(st.actualDate) || Date.now();
    const sae = new Map(comoArray(st.linesStatus?.LineStatus).map(s => [s.line.codLine, s.SAEStatus]));
    return comoArray(st.times?.Time).map(t => ({
      numeroLinea: t.line.shortDescription,
      codLinea: t.line.codLine,
      destino: t.destination,
      sentido: t.direction,
      minutos: Math.max(0, Math.round((Date.parse(t.time) - ahora) / 60000)),
      hora: new Date(t.time),
      tiempoReal: sae.get(t.line.codLine) ?? false,
      vehiculo: t.codVehicle || undefined,
    }));
  }

  /** Posición de los vehículos de un itinerario. */
  async vehiculos(modo: Modo, codLinea: string, it: Itinerario): Promise<Vehiculo[]> {
    const r = await this.http.get<CrtmVehiculos>('crtm', '/GetLineLocation.php', {
      mode: String(modo), codItinerary: it.id, codLine: codLinea, codStop: it.primeraParada, direction: '',
    });
    return comoArray(r.vehiclesLocation?.VehicleLocation).map(v => ({
      id: v.codVehicle,
      codLinea: v.line.codLine,
      numeroLinea: v.line.shortDescription,
      sentido: v.direction,
      lat: Number(v.coordinates.latitude),
      lon: Number(v.coordinates.longitude),
    }));
  }
}
