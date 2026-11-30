# Lady Buses 3.0

Tiempos de paso y posición de buses del transporte público de Madrid.
Ionic 8 + Angular 18 + Capacitor 6, sin servidor intermedio.
La razón de usar estas tecnologías, es poder compilar la aplicación tanto en IOS como en Android, a la vez que se puede desplegar en web.

## Prueba web
Puedes probar la web en cualquier navegador [https://lady-buses.netlify.app/mapa](https://lady-buses.netlify.app/mapa)

## Fuentes de datos

| Qué | De dónde |
|---|---|
| Paradas, líneas y recorridos | GTFS oficiales del CRTM (datos.crtm.es), preprocesados en `src/assets/data/` |
| Tiempos interurbanos y urbanos | API del widget del CRTM (`GetStopsTimes.php`) |
| Tiempos EMT | EMT MobilityLabs (requiere credenciales del usuario, en Ajustes) |
| Posición de buses EMT, interurbanos, urbanos y trenes de Metro | API del widget del CRTM (`GetLineLocation.php`) |
| Tiempos de Metro y Metro Ligero | api.oktransportemadrid.com (no oficial) |
| Cercanías: posición y tiempos | Renfe `tiempo-real.renfe.com/renfe-visor/flota.json` + horarios GTFS (`assets/data/cercanias.json`) |

Detalles de las APIs del CRTM: [docs/APIS_CRTM.md](docs/APIS_CRTM.md).

## Desarrollo

```bash
npm install
npm start            # ng serve con proxy (proxy.conf.json) para evitar CORS
```

En el navegador las llamadas pasan por el proxy de `ng serve`; en Android/iOS
se hacen de forma nativa con `CapacitorHttp`.

## Android

```bash
npm run build
npx cap sync android
npx cap open android
```

## Actualizar paradas y recorridos

```bash
npm run datos        # descarga los GTFS (~110 MB, en .cache-gtfs/) y regenera src/assets/data/
```

Para forzar una descarga nueva, borra `.cache-gtfs/`.

## EMT

1. Regístrate en https://mobilitylabs.emtmadrid.es y crea una aplicación.
2. En la app: Ajustes → introduce `X-ClientId` y `passKey` (o email y contraseña).
3. Las credenciales se guardan solo en el dispositivo.
