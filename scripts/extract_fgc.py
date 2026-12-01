"""Genera data/fgc.json: los trenes de FGC (Ferrocarrils de la Generalitat de Catalunya) con tren directo entre la
ciudad de Barcelona (Placa de Catalunya o Placa Espanya) y una estacion de fuera, 14 dias desde hoy. Misma forma que
data/rodalies.json (contrato en docs/referencias/datos-red-contrato.md). Alex, 01-12-2026: «FGC primero».

Fuente: el GTFS abierto de FGC (dadesobertes.fgc.cat, conjunto gtfs_zip), que se publica fichero a fichero. Su
servidor corta a veces la conexion: cada fichero se pide hasta cinco veces.

  python3 scripts/extract_fgc.py                  # descarga y escribe data/fgc.json
  python3 scripts/extract_fgc.py --gtfs CARPETA   # con los ficheros ya bajados (routes.txt, trips.txt...)
  python3 scripts/extract_fgc.py --desde 2026-12-03
"""
import argparse, collections, datetime as dt, gzip, json, pathlib, ssl, sys, time, urllib.request

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from extract_red import GTFS, mins   # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "fgc.json"
NDIAS = 14
# la licencia de FGC (CC BY 4.0) pide citar a Ferrocarrils de la Generalitat de Catalunya
FUENTE = "Font de les dades: Ferrocarrils de la Generalitat de Catalunya (CC BY 4.0)"
LISTA = "https://dadesobertes.fgc.cat/api/explore/v2.1/catalog/datasets/gtfs_zip/exports/json"
FICHEROS = ["routes.txt", "trips.txt", "stop_times.txt", "stops.txt", "calendar_dates.txt"]
# trenes: los de route_type 1 (la L8, que llega a Sant Boi) y 2; fuera los autobuses (3) y los cremalleras y
# funiculares (7)
TIPOS_TREN = {"1", "2"}
# las estaciones de FGC dentro del municipio de Barcelona (OpenStreetMap, 01-12-2026): un tren entra si para en Placa de
# Catalunya o Placa Espanya y en una estacion que no es de esta lista
BARCELONA = {"PC", "PE", "PR", "GR", "SG", "MN", "BN", "TT", "SR", "RE", "PM", "PD", "EP", "TB", "PF", "VS", "VR", "VL",
             "LP", "MG"}
TERMINALES = {"PC", "PE"}
# comarca de cada estacion de fuera de Barcelona, por su nombre (municipio y comarca de OpenStreetMap, 01-12-2026).
# Una estacion nueva sin comarca hace fallar el script: hay que anadirla aqui
COMARCA_FGC = {
    # Barcelona - Valles
    "La Floresta": "Vallès Occidental", "Valldoreix": "Vallès Occidental", "Sant Cugat Centre": "Vallès Occidental",
    "Mira-Sol": "Vallès Occidental", "Hospital General": "Vallès Occidental", "Rubí Centre": "Vallès Occidental",
    "Les Fonts": "Vallès Occidental", "Terrassa - Rambla": "Vallès Occidental", "Volpelleres": "Vallès Occidental",
    "Sant Joan": "Vallès Occidental", "Bellaterra": "Vallès Occidental", "Universitat Autònoma": "Vallès Occidental",
    "Sant Quirze": "Vallès Occidental", "Vallparadís Universitat": "Vallès Occidental",
    "Terrassa Estació del nord": "Vallès Occidental", "Terrassa Nacions Unides": "Vallès Occidental",
    "Can Feu - Gràcia": "Vallès Occidental", "Sabadell Plaça Major": "Vallès Occidental",
    "La Creu Alta": "Vallès Occidental", "Sabadell Nord": "Vallès Occidental",
    "Sabadell Parc del Nord": "Vallès Occidental",
    # Llobregat - Anoia
    "Ildefons Cerdà": "Barcelonès", "Gornal": "Barcelonès", "Sant Josep": "Barcelonès",
    "L'Hospitalet Av. Carrilet": "Barcelonès", "Europa | Fira": "Barcelonès",
    "Almeda": "Baix Llobregat", "Cornellà Riera": "Baix Llobregat", "Sant Boi": "Baix Llobregat",
    "Molí Nou - Ciutat Cooperativa": "Baix Llobregat", "Colònia Güell": "Baix Llobregat",
    "Santa Coloma de Cervelló": "Baix Llobregat", "Sant Vicenç dels Horts": "Baix Llobregat",
    "Can Ros": "Baix Llobregat", "Quatre Camins": "Baix Llobregat", "Pallejà": "Baix Llobregat",
    "Sant Andreu de la Barca": "Baix Llobregat", "El Palau": "Baix Llobregat", "Martorell Central": "Baix Llobregat",
    "Martorell Enllaç": "Baix Llobregat", "Martorell Vila": "Vallès Occidental", "Abrera": "Baix Llobregat",
    "Olesa de Montserrat": "Baix Llobregat", "Sant Esteve Sesrovires": "Baix Llobregat",
    "Montserrat-Aeri": "Bages", "Monistrol de Montserrat": "Bages", "Castellbell i El Vilar": "Bages",
    "Sant Vicenç-Castellgalí": "Bages", "Manresa Viladordis": "Bages", "Manresa-Alta": "Bages",
    "Manresa-Baixador": "Bages",
    "La Beguda": "Anoia", "Can Parellada": "Anoia", "Masquefa": "Anoia", "Piera": "Anoia",
    "Vallbona d'Anoia": "Anoia", "Capellades": "Anoia", "La Pobla de Claramunt": "Anoia",
    "Vilanova del Camí": "Anoia", "Igualada": "Anoia",
}


def clean(name):
    """El nombre de una estacion sin espacios de mas («Terrassa  Estació del nord»)."""
    return " ".join(name.split())


def fgc(trips, names):
    """(trenes, dias) de data/fgc.json: los trenes que paran en Placa de Catalunya o Placa Espanya y en una estacion de
    fuera de Barcelona, con sus paradas, su linea y, como n, el primer trip_id. FGC da un trip_id por servicio: el mismo
    horario (misma linea y paradas a la misma hora) en varios dias se guarda una vez. trips: dicts {trip_id, line,
    date, stops:[(seq, stop_id, arr, dep)]}, con la estacion madre como stop_id."""
    index, trenes, dias = {}, [], collections.defaultdict(set)
    for t in sorted(trips, key=lambda t: (t["date"], t["trip_id"])):
        ids = [sid for _q, sid, _a, _e in sorted(t["stops"])]
        if not set(ids) & TERMINALES or not set(ids) - BARCELONA:
            continue
        for sid in ids:
            name = clean(names.get(sid, sid))
            if sid not in BARCELONA and name not in COMARCA_FGC:
                raise SystemExit(f"Estacion {sid} ({name!r}) de FGC sin comarca: anadela a COMARCA_FGC en "
                                 f"scripts/extract_fgc.py.")
        seq = [[sid, a, e] for _q, sid, a, e in sorted(t["stops"])]
        key = (t["line"], json.dumps(seq))
        if key not in index:
            index[key] = len(trenes)
            trenes.append({"n": t["trip_id"], "p": t["line"], "s": seq})
        dias[t["date"].isoformat()].add(index[key])
    return trenes, dict(dias)


def stations(trenes, names, ll):
    """Las estaciones de fgc.json, solo las que tienen tren: las de Barcelona con barcelona: true; las demas con
    comarca y, si se sabe, donde estan (ll). Todas con sus lineas."""
    est = {}
    for t in trenes:
        for sid, _a, _e in t["s"]:
            if sid not in est:
                name = clean(names.get(sid, sid))
                est[sid] = ({"nombre": name, "barcelona": True} if sid in BARCELONA
                            else {"nombre": name, "comarca": COMARCA_FGC[name]})
                est[sid]["lineas"] = set()
                if sid not in BARCELONA and sid in ll:
                    est[sid]["ll"] = ll[sid]
            est[sid]["lineas"].add(t["p"])
    for info in est.values():
        info["lineas"] = sorted(info["lineas"])
    return est


# ---------- lectura del GTFS de FGC ----------

def download(dest):
    """Baja los ficheros del GTFS de FGC a la carpeta dest (cada uno hasta cinco veces: su servidor corta)."""
    ctx = ssl.create_default_context()

    def get(url):
        for intento in range(5):
            try:
                return urllib.request.urlopen(url, timeout=120, context=ctx).read()
            except OSError as e:
                print(f"  {url}: {e}; otra vez", file=sys.stderr)
                time.sleep(3 * (intento + 1))
        raise SystemExit(f"FGC no responde: {url}")

    urls = {x["file"]["filename"]: x["file"]["url"] for x in json.loads(get(LISTA))}
    for name in FICHEROS:
        if name not in urls:
            raise SystemExit(f"el GTFS de FGC no trae {name}")
        print(f"  descargando {name} ...", file=sys.stderr)
        (dest / name).write_bytes(get(urls[name]))


def load(gtfs, days):
    """(trips, names, ll): los viajes en tren de los dias pedidos, con la estacion madre de cada parada."""
    stops = {r["stop_id"]: r for r in gtfs.rows("stops.txt")}
    parent = {sid: (r.get("parent_station") or sid) for sid, r in stops.items()}
    names = {sid: r["stop_name"] for sid, r in stops.items() if not r.get("parent_station")}
    ll = {sid: [round(float(r["stop_lat"]), 3), round(float(r["stop_lon"]), 3)] for sid, r in stops.items()
          if not r.get("parent_station") and r.get("stop_lat")}
    lines = {r["route_id"]: r["route_short_name"] for r in gtfs.rows("routes.txt") if r["route_type"] in TIPOS_TREN}
    wanted = {d.strftime("%Y%m%d"): d for d in days}
    on = collections.defaultdict(set)
    for r in gtfs.rows("calendar_dates.txt"):
        if r["exception_type"] == "1" and r["date"] in wanted:
            on[r["service_id"]].add(wanted[r["date"]])
    meta = {r["trip_id"]: (lines[r["route_id"]], on[r["service_id"]]) for r in gtfs.rows("trips.txt")
            if r["route_id"] in lines and on.get(r["service_id"])}
    seqs = collections.defaultdict(list)
    for tid, sid, seq, arr, dep in gtfs.fast_rows("stop_times.txt", ["stop_id", "stop_sequence", "arrival_time",
                                                                    "departure_time"], trip_ids=meta.keys()):
        seqs[tid].append((int(seq), parent.get(sid, sid), mins(arr), mins(dep)))
    trips = [{"trip_id": tid, "line": line, "date": d, "stops": seqs[tid]}
             for tid, (line, ds) in meta.items() for d in ds if seqs[tid]]
    return trips, names, ll


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--gtfs", help="carpeta con los ficheros del GTFS de FGC ya bajados")
    ap.add_argument("--desde", help="primer dia (AAAA-MM-DD); por defecto, hoy")
    args = ap.parse_args()
    start = dt.date.fromisoformat(args.desde) if args.desde else dt.date.today()
    days = [start + dt.timedelta(i) for i in range(NDIAS)]
    if args.gtfs:
        folder = pathlib.Path(args.gtfs)
    else:
        import tempfile
        folder = pathlib.Path(tempfile.mkdtemp(prefix="fgc-"))
        download(folder)
    trips, names, ll = load(GTFS(dirpath=folder), days)
    trenes, dias = fgc(trips, names)
    if not trenes:
        raise SystemExit("ningun tren de FGC entre Barcelona y fuera: no se escribe nada")
    data = {
        "fuente": FUENTE,
        "actualizado": start.isoformat(),
        "estaciones": stations(trenes, names, ll),
        "trenes": trenes,
        "dias": {d: sorted(idxs) for d, idxs in sorted(dias.items())},
    }
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    size = len(gzip.compress(OUT.read_bytes()))
    print(f"{len(data['estaciones'])} estaciones, {len(trenes)} trenes de FGC -> {OUT} ({size / 1024:.1f} KB gzip)",
          file=sys.stderr)


if __name__ == "__main__":
    main()
