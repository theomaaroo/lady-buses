/** Códigos de modo de transporte del CRTM. */
export enum Modo {
  Metro = 4,
  Cercanias = 5,
  EMT = 6,
  Interurbano = 8,
  Urbano = 9,
  MetroLigero = 10,
}

export interface InfoModo {
  nombre: string;
  corto: string;
  color: string;
  /** ¿Hay tiempos de llegada para este modo en esta versión? */
  llegadas: boolean;
  /** ¿Se puede ver la posición de los vehículos en el mapa? */
  localizar: boolean;
}

export const MODOS: Record<Modo, InfoModo> = {
  [Modo.Metro]: { nombre: 'Metro', corto: 'M', color: '#0E6FB7', llegadas: true, localizar: true },
  [Modo.Cercanias]: { nombre: 'Cercanías', corto: 'C', color: '#E4002B', llegadas: true, localizar: true },
  [Modo.EMT]: { nombre: 'EMT', corto: 'EMT', color: '#0178BC', llegadas: true, localizar: true },
  [Modo.Interurbano]: { nombre: 'Interurbano', corto: 'BUS', color: '#8EBF42', llegadas: true, localizar: true },
  [Modo.Urbano]: { nombre: 'Urbano', corto: 'URB', color: '#E60003', llegadas: true, localizar: true },
  [Modo.MetroLigero]: { nombre: 'Metro Ligero', corto: 'ML', color: '#3A7DDA', llegadas: true, localizar: false },
};

export interface Parada {
  /** Código CRTM: `8_06002`, `6_1329`, `4_12`… (Cercanías: `5_<código Renfe>`). */
  codigo: string;
  nombre: string;
  lat: number;
  lon: number;
  modo: Modo;
  /** Códigos CRTM de las líneas que paran aquí: `['6__27___', '6_N_1___']`. */
  lineas: string[];
  /** Números públicos de esas líneas, en el mismo orden: `['27', 'N1']`. */
  numeros: string[];
}

export interface Linea {
  /** Código CRTM: `6__27___`, `8__627___`… */
  codigo: string;
  numero: string;
  nombre: string;
  color: string;
  modo: Modo;
}

export interface Itinerario {
  /** Código de itinerario CRTM (`6__27____1__IT_1`). */
  id: string;
  sentido: number;
  destino: string;
  primeraParada: string;
  viajes: number;
  /** Trazado como polyline codificada de Google. */
  trazado: string;
}

export interface Llegada {
  numeroLinea: string;
  codLinea: string;
  destino: string;
  sentido?: number;
  /** Minutos hasta la llegada; `null` = más de 45 min / sin estimación. */
  minutos: number | null;
  /** Hora prevista de llegada (si la fuente la da). */
  hora?: Date;
  tiempoReal: boolean;
  /** Retraso en minutos sobre el horario (Cercanías). */
  retraso?: number;
  /** Andén o vía. */
  via?: string;
  vehiculo?: string;
  distancia?: number;
  posicion?: [number, number];
}

export interface Vehiculo {
  id: string;
  codLinea: string;
  numeroLinea: string;
  sentido: number;
  /** Destino del itinerario en el que se ha encontrado el vehículo. */
  destino?: string;
  /** Retraso en minutos (Cercanías). */
  retraso?: number;
  lat: number;
  lon: number;
}

export class SinCredencialesError extends Error {
  constructor() {
    super('Configura tus credenciales de EMT MobilityLabs en Ajustes para ver los tiempos de la EMT.');
  }
}

export class NoDisponibleError extends Error {}

export function lineaEmt(numero: string): string {
  return numero.startsWith('N') && numero.length > 1 ? `6_N_${numero.slice(1)}___` : `6__${numero}___`;
}

/** Normaliza texto para búsquedas: minúsculas y sin tildes. */
export function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}
