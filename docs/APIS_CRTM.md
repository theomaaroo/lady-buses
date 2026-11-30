# APIs del CRTM — notas de investigación (30/11/2026)

## 1. API en tiempo real del widget (no oficial, sin documentar)

Base: `https://crtm.es/widgets/api/`

- Sin autenticación ni clave.
- **No envía cabeceras CORS**: desde navegador (`ng serve`) se bloquea; en Android/iOS hay que usar `CapacitorHttp` (petición nativa).
- `Cache-Control: no-store`. Respuestas en JSON, estilo XML convertido: un único elemento viene como objeto y varios como array, así que siempre hay que normalizar a array.
- No está cubierta por la licencia de datos abiertos (esa solo cubre datos estáticos). Puede cambiar sin aviso.

### Modos (`codMode`)
| Código | Modo |
|---|---|
| 4 | Metro |
| 5 | Cercanías |
| 6 | EMT |
| 8 | Interurbanos |
| 9 | Urbanos (otros municipios) |
| 10 | Metro Ligero |

### Formatos de código
- Parada: `{modo}_{codigo}` → `4_12` (Metro Sol), `8_06002` (Interc. Moncloa), `10_16` (ML Pozuelo Oeste), `5_11` (Atocha Cercanías).
- Línea: `{modo}__{nombre}___` → `4__1___`, `8__627___`, `5__C3___`, `5__C4_A__`.
- Itinerario: `8__627____1_-_IT_1` (sale de `GetLinesInformation`).

### Endpoints

| Endpoint | Parámetros | Devuelve |
|---|---|---|
| `GetNearestStopsByLocation.php` | `latitude, longitude, mode=, method=1, precision=<metros>` | Paradas cercanas con coordenadas y líneas |
| `GetStops.php` | `customSearch=<texto>` / `codStop=` / `postcode=` / `codMunicipality=` | Búsqueda de paradas |
| `GetStopsInformation.php` | `codStop` | Detalle de parada |
| `GetStopsTimes.php` | `codStop, type=1, orderBy=2, stopTimesByIti=3` | **Próximas llegadas** (hora absoluta ISO en `time`) + `linesStatus[].SAEStatus` |
| `GetLines.php` | `mode=` (+ `codMunicipality=`) / `codLine=` | Líneas |
| `GetLinesInformation.php` | `activeItinerary=1, codLine` | Itinerarios, paradas ordenadas, URL KML del trazado (~1,8 MB en interurbanos) |
| `GetLinesTimePlanning.php` | `codLine` | Horarios planificados |
| `GetLineLocation.php` | `mode, codLine, codItinerary, codStop=<1ª parada>, direction=` | **Posición de vehículos** (lat/lon, sentido). El widget refresca cada 15 s |
| `GetIncidentsAffectations.php` | `mode, codLine` | Incidencias de la línea |
| `GetMunicipalities.php` | — | Municipios |
| `GetOffices.php` | `type` (+ `postcode` / `codmunicipality`) | Oficinas de la tarjeta de transporte |

### Resultado de las pruebas
| Modo | Llegadas (`GetStopsTimes`) | Vehículos en mapa (`GetLineLocation`) |
|---|---|---|
| Metro | ✅ (Sol: hora de llegada con precisión de segundos) | ✅ (L1: trenes con coordenadas, `codVehicle` tipo `METRO-1-*88`) |
| Metro Ligero | ✅ (ML2 en Pozuelo Oeste) | sin probar |
| Interurbanos | ✅ (42 salidas en Moncloa; horas redondeadas al minuto, puede ser horario y no tiempo real) | ✅ en 47 de 60 líneas muestreadas (no en las 62x/661 de Moncloa ni nocturnas de día). Usar el itinerario GTFS y su primera parada |
| Cercanías | ❌ `times` vacío → usar GTFS-RT de Renfe | sin probar |
| EMT | ❌ `times` vacío → usar MobilityLabs (fuera de alcance por ahora) | — |

`GetIncidentsAffectations` respondió vacío para la L1 de Metro (no había incidencias en ese momento, o no se rellena).

## 2. Datos estáticos oficiales (GTFS) — datos.crtm.es

Portal ArcGIS Hub. Búsqueda: `https://datos.crtm.es/api/search/v1/collections/all/items?q=gtfs`
Descarga: `https://www.arcgis.com/sharing/rest/content/items/<id>/data`

| Red | id | Fichero | Tamaño | Actualizado |
|---|---|---|---|---|
| Metro | `5c7f2951962540d69ffe8f640d94c246` | google_transit_M4.zip | 1,5 MB | 30/05/2025 |
| Metro Ligero | `aaed26cc0ff64b0c947ac0bc3e033196` | | | |
| Cercanías | `1a25440bf66f499bae2657ec7fb40144` | | | |
| Interurbanos | `885399f83408473c8d815e40c5e702b7` | google_transit_M89.zip | 73,6 MB | 26/11/2026 |
| Urbanos | `357e63c2904f43aeb5d8a267a64346d8` | | | |
| EMT | `868df0e58fca47e79b942902dffd7da0` | | | |

Licencia: https://www.crtm.es/licencia-de-uso. Permite reutilizar los datos estáticos con fines comerciales y no comerciales; hay que redistribuirlos bajo la misma licencia.

El CRTM no publica GTFS-RT ni ninguna API de tiempo real en su portal de datos abiertos: buscar "tiempo real" y "gtfs-rt" no devuelve nada.

## Referencias (proyectos no oficiales que usan la misma API)
- https://github.com/jropero/madrid-transit
- https://github.com/rzazo24/busya
- https://github.com/anti-miguel/datamad-2026-datos
- https://github.com/ErCharles/b4us
