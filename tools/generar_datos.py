#!/usr/bin/env python3
"""
Genera los datos estáticos de Lady Buses a partir de los GTFS oficiales del CRTM
(https://datos.crtm.es, licencia: https://www.crtm.es/licencia-de-uso).

Salida (src/assets/data/):
  paradas.json         [[codigo, nombre, lat, lon, modo, [codLineas]], ...]
  lineas.json          {codLinea: [numero, nombre, color, modo], ...}
  lineas/<cod>.json    {"c": codLinea, "it": [{"id", "d", "h", "p", "n", "s"}]}
                       id = código de itinerario CRTM, d = sentido (1/2),
                       h = destino, p = primera parada, n = nº de viajes,
                       s = trazado simplificado (Google encoded polyline)

Uso:
  python3 tools/generar_datos.py [--cache DIR] [--salida src/assets/data]

Solo usa la biblioteca estándar. Descarga ~110 MB de GTFS la primera vez.
"""
import argparse
import csv
import io
import json
import os
import sys
import urllib.request
import zipfile
from collections import Counter, defaultdict

# id de ArcGIS de cada GTFS del portal datos.crtm.es
FEEDS = {
    "4": "5c7f2951962540d69ffe8f640d94c246",   # Metro
    "10": "aaed26cc0ff64b0c947ac0bc3e033196",  # Metro Ligero
    "5": "1a25440bf66f499bae2657ec7fb40144",   # Cercanías (códigos Renfe)
    "6": "868df0e58fca47e79b942902dffd7da0",   # EMT
    "8": "885399f83408473c8d815e40c5e702b7",   # Interurbanos
    "9": "357e63c2904f43aeb5d8a267a64346d8",   # Urbanos de otros municipios
}
URL = "https://www.arcgis.com/sharing/rest/content/items/{}/data"

TOLERANCIA = 0.00004  # grados (~4 m) para simplificar trazados
PRECISION = 5         # decimales de coordenadas


# --------------------------------------------------------------------------- utilidades

def descargar(modo, cache):
    ruta = os.path.join(cache, f"gtfs_{modo}.zip")
    if not os.path.exists(ruta):
        print(f"  descargando GTFS modo {modo}...", file=sys.stderr)
        urllib.request.urlretrieve(URL.format(FEEDS[modo]), ruta)
    return zipfile.ZipFile(ruta)


def leer(z, nombre):
    if nombre not in z.namelist():
        return
    with z.open(nombre) as f:
        texto = io.TextIOWrapper(f, encoding="utf-8-sig", newline="")
        for fila in csv.DictReader(texto):
            yield {k.strip(): (v or "").strip() for k, v in fila.items() if k}


def simplificar(puntos, tol):
    """Douglas-Peucker iterativo."""
    if len(puntos) < 3:
        return puntos
    conservar = [False] * len(puntos)
    conservar[0] = conservar[-1] = True
    pila = [(0, len(puntos) - 1)]
    while pila:
        a, b = pila.pop()
        (ya, xa), (yb, xb) = puntos[a], puntos[b]
        dx, dy = xb - xa, yb - ya
        norma = (dx * dx + dy * dy) ** 0.5
        peor, idx = 0.0, -1
        for i in range(a + 1, b):
            y, x = puntos[i]
            if norma == 0:
                d = ((x - xa) ** 2 + (y - ya) ** 2) ** 0.5
            else:
                d = abs(dy * x - dx * y + xb * ya - yb * xa) / norma
            if d > peor:
                peor, idx = d, i
        if peor > tol:
            conservar[idx] = True
            pila.append((a, idx))
            pila.append((idx, b))
    return [p for p, c in zip(puntos, conservar) if c]


def codificar(puntos):
    """Google encoded polyline (precisión 1e5)."""
    salida, plat, plon = [], 0, 0
    for lat, lon in puntos:
        ilat, ilon = round(lat * 1e5), round(lon * 1e5)
        for v in (ilat - plat, ilon - plon):
            v = ~(v << 1) if v < 0 else (v << 1)
            while v >= 0x20:
                salida.append(chr((0x20 | (v & 0x1F)) + 63))
                v >>= 5
            salida.append(chr(v + 63))
        plat, plon = ilat, ilon
    return "".join(salida)


def linea_emt(numero):
    """Código CRTM de una línea EMT a partir de su número público."""
    if numero.startswith("N") and len(numero) > 1:
        return f"6_N_{numero[1:]}___"
    return f"6__{numero}___"


# --------------------------------------------------------------------------- proceso

def procesar(modo, z, paradas, lineas, itinerarios):
    rutas = {}
    for r in leer(z, "routes.txt"):
        numero = r["route_short_name"]
        if modo == "6":
            cod = linea_emt(numero)
        elif modo == "5":
            cod = f"5__{numero}___"
        else:
            cod = r["route_id"]
        rutas[r["route_id"]] = cod
        nombre = " ".join(r.get("route_long_name", "").split())
        color = r.get("route_color") or ""
        if cod not in lineas:
            lineas[cod] = [numero, nombre, color, int(modo)]

    viajes = {}
    for t in leer(z, "trips.txt"):
        cod = rutas.get(t["route_id"])
        if not cod:
            continue
        sentido = int(t.get("direction_id") or 0) + 1
        viajes[t["trip_id"]] = (cod, t.get("shape_id", ""), sentido, t.get("trip_headsign", ""))

    # Recorremos stop_times una vez: líneas por parada y primera parada de cada viaje
    lineas_parada = defaultdict(set)
    primera = {}
    for st in leer(z, "stop_times.txt"):
        v = viajes.get(st["trip_id"])
        if not v:
            continue
        cod_parada = codigo_parada(modo, st["stop_id"])
        lineas_parada[cod_parada].add(v[0])
        seq = int(st["stop_sequence"] or 0)
        if st["trip_id"] not in primera or seq < primera[st["trip_id"]][0]:
            primera[st["trip_id"]] = (seq, cod_parada)

    for s in leer(z, "stops.txt"):
        if s.get("location_type", "0") not in ("", "0"):
            continue
        cod = codigo_parada(modo, s["stop_id"])
        if cod in paradas:
            paradas[cod][5] = sorted(set(paradas[cod][5]) | lineas_parada.get(cod, set()),
                                     key=lambda c: orden(lineas[c][0]))
            continue
        if cod not in lineas_parada:
            continue  # parada sin servicio
        paradas[cod] = [
            cod,
            " ".join(s["stop_name"].split()),
            round(float(s["stop_lat"]), PRECISION),
            round(float(s["stop_lon"]), PRECISION),
            int(modo),
            sorted(lineas_parada[cod], key=lambda c: orden(lineas[c][0])),
        ]

    # Itinerarios: agrupamos viajes por trazado
    grupos = defaultdict(lambda: {"n": 0, "h": Counter(), "p": Counter()})
    for trip, (cod, shape, sentido, destino) in viajes.items():
        if not shape:
            continue
        g = grupos[(cod, shape, sentido)]
        g["n"] += 1
        g["h"][destino] += 1
        if trip in primera:
            g["p"][primera[trip][1]] += 1

    formas = defaultdict(list)
    necesarios = {k[1] for k in grupos}
    for p in leer(z, "shapes.txt"):
        if p["shape_id"] in necesarios:
            formas[p["shape_id"]].append(
                (int(p["shape_pt_sequence"]), float(p["shape_pt_lat"]), float(p["shape_pt_lon"])))

    por_linea_sentido = defaultdict(list)
    for (cod, shape, sentido), g in grupos.items():
        por_linea_sentido[(cod, sentido)].append((shape, g))

    for (cod, sentido), lista in por_linea_sentido.items():
        lista.sort(key=lambda x: -x[1]["n"])
        total = sum(g["n"] for _, g in lista)
        for i, (shape, g) in enumerate(lista):
            # el principal siempre; variantes solo si tienen >= 15 % de los viajes
            if i > 0 and g["n"] < 0.15 * total:
                continue
            pts = [(la, lo) for _, la, lo in sorted(formas.get(shape, []))]
            if modo == "6":
                ident = f"{cod}_{sentido}__IT_1"
            else:
                ident = shape
            itinerarios[cod].append({
                "id": ident,
                "d": sentido,
                "h": g["h"].most_common(1)[0][0] if g["h"] else "",
                "p": g["p"].most_common(1)[0][0] if g["p"] else "",
                "n": g["n"],
                "s": codificar(simplificar(pts, TOLERANCIA)) if pts else "",
            })


def codigo_parada(modo, stop_id):
    """Código de parada compatible con la API del CRTM (o Renfe para Cercanías)."""
    if stop_id.startswith("par_"):
        return stop_id[4:]           # par_4_12 -> 4_12, par_8_06002 -> 8_06002
    if modo == "6":
        return f"6_{stop_id}"        # 1329 -> 6_1329
    if modo == "5":
        return f"5_{stop_id}"        # código de estación Renfe
    return stop_id


def orden(numero):
    """Ordena líneas: numéricas primero por valor, luego alfabéticas."""
    s = numero.lstrip("0") or "0"
    return (0, int(s), "") if s.isdigit() else (1, 0, numero)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    raiz = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    ap.add_argument("--cache", default=os.path.join(raiz, ".cache-gtfs"))
    ap.add_argument("--salida", default=os.path.join(raiz, "src", "assets", "data"))
    ap.add_argument("--modos", default="4,10,5,6,8,9")
    args = ap.parse_args()

    os.makedirs(args.cache, exist_ok=True)
    os.makedirs(os.path.join(args.salida, "lineas"), exist_ok=True)

    paradas, lineas, itinerarios = {}, {}, defaultdict(list)
    for modo in args.modos.split(","):
        print(f"Procesando modo {modo}...", file=sys.stderr)
        procesar(modo, descargar(modo, args.cache), paradas, lineas, itinerarios)

    # Limpiar ficheros de líneas antiguos
    dir_lineas = os.path.join(args.salida, "lineas")
    for f in os.listdir(dir_lineas):
        os.remove(os.path.join(dir_lineas, f))

    for cod, its in itinerarios.items():
        its.sort(key=lambda x: (x["d"], -x["n"]))
        with open(os.path.join(dir_lineas, f"{cod}.json"), "w", encoding="utf-8") as f:
            json.dump({"c": cod, "it": its}, f, ensure_ascii=False, separators=(",", ":"))

    lineas = {k: v for k, v in lineas.items() if k in itinerarios}
    with open(os.path.join(args.salida, "lineas.json"), "w", encoding="utf-8") as f:
        json.dump(lineas, f, ensure_ascii=False, separators=(",", ":"))

    lista = sorted(paradas.values(), key=lambda p: (p[4], p[0]))
    with open(os.path.join(args.salida, "paradas.json"), "w", encoding="utf-8") as f:
        json.dump(lista, f, ensure_ascii=False, separators=(",", ":"))

    print(f"OK: {len(lista)} paradas, {len(lineas)} líneas, "
          f"{sum(len(v) for v in itinerarios.values())} itinerarios", file=sys.stderr)


if __name__ == "__main__":
    main()
