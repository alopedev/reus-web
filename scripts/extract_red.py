"""Genera data/red.json: la red de Rodalies/regionales de Catalunya con tren directo
a Barcelona (R11, R13-R17) mas los trenes rapidos (AVE, Avant, Alvia, Euromed, Intercity) entre
Barcelona y cualquier estacion catalana, en los dos sentidos.

Sigue la regla final de la investigacion (docs/referencias/datos-red.md, seccion 5) y
el contrato de docs/referencias/datos-red-contrato.md (formato, tests en check_datos.py).

Fuentes GTFS de Renfe:
  - "fom" = Fichero_CER_FOMENTO (Rodalies/Media Distancia, nacional): base de los
    regionales R11/R13-R17, tal cual. No trae numero de tren (trip_short_name) ni
    calendar_dates.txt; cada service_id de fom cubre un unico dia (start_date ==
    end_date), asi que un trip_id de fom identifica un tren en un dia concreto.
  - "av"  = Fichero_AV_LD (Alta Velocidad/Larga Distancia, nacional): completa los
    regionales que fom no trae completos o no trae en absoluto (producto REGIONAL,
    REG.EXP. o MD que toca Barcelona) y aporta los trenes rapidos.

Regla de fusion (docs/referencias/datos-red.md #5):
  1. Base: todos los trips de fom en R11/R13-R17 que tocan una estacion de Barcelona
     (Sants/Passeig de Gracia/Clot/Franca) se quedan; el resto (tramos que no llegan
     a Barcelona, p.ej. Lleida-Pirineus -> La Plana-Picamoixons) no se guardan como
     tren suelto, pero sus paradas cuentan para la heuristica de linea del punto 4.
  2. Completar con av: los trips de av se agrupan primero por numero de tren
     (trip_short_name) -- ver punto 5 -- y se procesan una vez por numero, no por
     trip_id ni por dia (fom y av a veces registran la llegada a una misma estacion
     de Barcelona con 1-2 min de diferencia para el mismo tren fisico; comparar toda
     la firma de Barcelona -salida en cada parada de Barcelona, en orden- evita que
     esa diferencia, o una coincidencia de minuto entre dos trenes distintos, decida
     mal si es un duplicado). Un tren de av cuyo producto sea REGIONAL/REG.EXP./MD,
     que toque una estacion de Barcelona Y una parada ya incluida en la red (pueblo
     real, no solo Barcelona -- si no, cualquier regional que pase por Barcelona
     colaria):
       - Si su firma de Barcelona coincide (si toca dos o mas estaciones de Barcelona,
         basta un minuto de diferencia en cada una), en algun dia en que circula, con la de
         un tren de fom ya admitido -> es el mismo tren fisico (normalmente
         REGIONAL, que duplica fom 1:1; tambien el de un tren que fom trae solo en
         parte: el resto lo hace en autobus por obras, ver with_bus). Se usa
         el tren completo de av (con su numero real) para TODOS los dias en que
         circula -- coincida o no fom ese dia concreto -- y se descarta el/los
         trip_id de fom que hacian de tramo corto (si no, el mismo tren fisico
         saldria una vez como tramo corto de fom y otra como version completa de
         av). La linea (`p`) se toma de fom (autoritativa), no de la heuristica.
         Excepto el dia en que el tren de fom no es un tramo del de av (fom_is_piece:
         para donde av no o se salta paradas): si coincide con el de av a la misma
         hora en todas las estaciones comunes (same_train) salen los dos y
         one_per_train los une; si no, ese dia fom trae otro tren en ese hueco y
         manda el de fom (fom trae un horario por dia y av uno para todos: entre
         semana, las R11 de las 09:10 y 09:40 a Sants iban al reves en av). Y el dia
         en que el tramo de fom empalma con un autobus de obras de fom (with_bus):
         ese dia el tren es el autobus y el tramo, con el trozo en autobus en `b`.
       - Si no coincide en ningun dia -> se anade completo desde av, con la linea
         de la heuristica del punto 4 (los REG.EXP./MD que fom no tiene en
         absoluto: Ribera d'Ebre, Tortosa-Ulldecona, Girona-Portbou...).
  3. Trenes rapidos (desde el 08-11-2026; antes, solo el AVE/Avlo Sants <-> Camp de Tarragona):
     de av, los productos de PRODUCTOS_RAPIDOS (AVE, AVE INT, AVLO, AVANT, AVANT EXP, ALVIA,
     EUROMED, INTERCITY) que van de una estacion de Barcelona a otra parada catalana o al reves,
     con todas sus paradas en Catalunya (fast_trip; Girona, Figueres-Vilafant, Lleida, Camp de
     Tarragona, la costa del Ebre...). Linea AV para todos (Alex, 08-11-2026). Renfe vende muchos
     dos veces (AVE 03062 y Avant 34062 son el mismo tren): one_per_train los une y se queda el
     numero del AVE (fast_p los distingue hasta entonces).
  4. `p` de los regionales que vienen de av sin coincidir con fom (REGIONAL/REG.EXP./
     MD no es un codigo de linea valido en el contrato): se asigna la linea R11-R17
     de fom con la que el tren comparte mas paradas (todas las paradas de todos los
     trips de fom de esa linea en el rango, toquen o no Barcelona). Empate -> orden
     R11,R13,R14,R15,R16,R17.
  5. Deduplicar av (regionales y rapidos) por numero de tren y horario: un mismo
     trip_short_name puede tener varios trip_id/service_id (reexportaciones con
     rangos solapados, o simplemente periodos de calendario consecutivos) -- los que
     tienen el mismo horario se agrupan y se unen los dias en que circula cualquiera
     de ellos. Si el horario de un numero cambia a mitad del rango (el R15 15032 el
     13-10-2026), cada horario va con sus dias (av_groups).
  6. Solo paradas en Catalunya: una parada se descarta si su nombre no esta en la
     tabla COMARCA de este script (que solo cubre poblaciones catalanas). Barcelona
     y Camp de Tarragona se conservan siempre. Si una parada SI aparece en un tren
     guardado y no tiene comarca, el script falla con un mensaje claro (no se
     inventa una comarca).
  7. Un mismo tren fisico (misma linea/producto + misma secuencia de paradas y
     horas) que circula varios dias se guarda una sola vez en `trenes`; `dias` lista
     los indices que circulan cada fecha.

Ademas escribe data/rodalies.json (desde el 08-11-2026): las demas lineas de Rodalies (LINEAS_RODALIES: R1, R2,
R2N, R2S, R3, R4, R7, R8) de fom, con tren directo a una estacion de la ciudad de Barcelona (BARCELONA_CIUTAT), sin
los autobuses de obras ni lo que red.json ya trae (rodalies). La web aun no lo lee. Si falla, red.json se escribe igual.

Uso:
  python3 scripts/extract_red.py [--fomento RUTA] [--avld RUTA] [--desde AAAA-MM-DD]

--fomento / --avld aceptan un .zip o una carpeta ya descomprimida con los CSV del
feed; si se omiten, se descargan de ssl.renfe.com (para que corra en GitHub Actions).
--desde fija el primer dia (por defecto, hoy en Europe/Madrid) para poder repetir
pruebas con un resultado estable.
"""
import argparse, collections, csv, datetime as dt, gzip, io, json, os, pathlib, re, sys
import urllib.request, zipfile
from zoneinfo import ZoneInfo

FOMENTO_URL = "https://ssl.renfe.com/ftransit/Fichero_CER_FOMENTO/fomento_transit.zip"
AVLD_URL = "https://ssl.renfe.com/gtransit/Fichero_AV_LD/google_transit.zip"

SANTS, PDG, CLOT, FRANCA = "71801", "71802", "79009", "79400"
# paradas que se descartan a sabiendas: fuera de Catalunya (Arago, Pais Valencia) y las estaciones de Barcelona
# que no usamos (solo Sants, Passeig de Gracia, El Clot y Franca). Cualquier otra parada sin comarca hace fallar el script
FUERA = {
    "Caspe", "Fabara", "Nonaspe", "La Puebla de Híjar", "La Zaida-Sástago", "Quinto", "Samper",
    "Zaragoza Delicias", "Zaragoza-Goya", "Zaragoza-Miraflores", "Zaragoza-Portillo",
    "Alcalá de Chivert", "Benicarló-Peñíscola", "Benicàssim", "Castelló de la Plana", "Nules la Villavella", "Orpesa",
    "Sagunt", "Torreblanca", "València-Cabanyal", "València-Estació del Nord", "Vila-Real", "Vinaròs",
    "Barcelona Sant Andreu",
    # Francia: Perpinya cae dentro de la caja de Catalunya de fast_stops (los trenes rapidos que van a Lyon o Paris)
    "Perpignan",
    # Arago, en las rutas de Rodalies de Lleida
    "Tardienta", "Villanueva de Gállego",
}
BARCELONA = {
    SANTS: "Barcelona-Sants", PDG: "Barcelona-Passeig de Gracia",
    CLOT: "Barcelona El Clot", FRANCA: "Barcelona Estacio de Franca",
}
CAMP_TARRAGONA = "04104"
LINEAS_FOM = ["R11", "R13", "R14", "R15", "R16", "R17"]
# las demas lineas de Rodalies con tren directo a Barcelona (Alex, 08-11-2026: que sirva a cualquiera que viva en Catalunya).
# Van a data/rodalies.json, aparte: la web aun no las lee (rodalies)
LINEAS_RODALIES = ["R1", "R2", "R2N", "R2S", "R3", "R4", "R7", "R8"]
# las estaciones de Rodalies dentro de Barcelona: para las lineas de rodalies.json, el «Barcelona» del viaje (la R1, la R3
# y la R4 pasan por Placa de Catalunya y Arc de Triomf; la R7 y, con las obras, la R3, salen de Fabra i Puig)
BARCELONA_CIUTAT = {
    "71801": "Barcelona-Sants", "71802": "Barcelona-Passeig de Gracia", "78805": "Barcelona Placa de Catalunya",
    "78804": "Barcelona Arc de Triomf", "79009": "Barcelona El Clot", "79400": "Barcelona Estacio de Franca",
    "79004": "Barcelona Sant Andreu", "78806": "Barcelona La Sagrera-Meridiana", "78802": "Barcelona Fabra i Puig",
    "78801": "Barcelona Torre Baro-Vallbona",
}
PRODUCTOS_REGIONALES_AV = {"REGIONAL", "REG.EXP.", "MD"}
# los trenes rapidos de av (route_short_name en mayusculas): todos con la misma etiqueta, AV (Alex, 08-11-2026)
PRODUCTOS_RAPIDOS = {"AVE", "AVE INT", "AVLO", "AVANT", "AVANT EXP", "ALVIA", "EUROMED", "INTERCITY"}
# Catalunya, a grandes rasgos: una parada rapida sin comarca dentro de esta caja hace fallar el script (Renfe ha abierto
# una estacion catalana); fuera, se descarta sin mas (Madrid, Valencia, Lyon...). Lo que cae dentro y no es catalan va en FUERA
FAST_P = {"AV", "AVE", "AVLO"}   # las lineas de los trenes rapidos mientras se extraen (fast_p); en red.json, AV
CATALUNYA = (40.5, 42.9, 0.15, 3.4)   # latitud min y max, longitud min y max
DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
NDIAS = 14

root = pathlib.Path(__file__).resolve().parent.parent
out = root / "data/red.json"
out_rod = root / "data/rodalies.json"

# Comarca de cada pueblo con tren directo a Barcelona. Punto de partida: la tabla
# COMARCA del prototipo (rama prototipo/selector-pueblo, src/prototipo/datos_proto.py),
# ampliada con los pueblos que solo entran en la red por el feed av (completando un
# tren que fom trae partido o que fom no trae en absoluto, ver docstring): Lleida-
# Pirineus, Puigverd de Lleida-Artesa de Lleida, Les Borges Blanques, L'Espluga de
# Francoli y Montblanc (linea Lleida-Barcelona via La Plana-Picamoixons) y Ulldecona-
# Alcanar-La Senia (R16).
COMARCA = {
    "Bellvitge - Gornal": "Barcelonès", "El Prat Aeroport": "Baix Llobregat",
    "El Prat de Llobregat": "Baix Llobregat", "Granollers Centre": "Vallès Oriental",
    "Sant Celoni": "Vallès Oriental", "Gualba": "Vallès Oriental",
    "Riells i Viabrea-Breda": "Selva", "Hostalric": "Selva", "Maçanet-Massanes": "Selva",
    "Sils": "Selva", "Caldes de Malavella": "Selva", "Riudellots": "Selva",
    "Fornells de la Selva": "Gironès", "Girona": "Gironès", "Celrà": "Gironès",
    "Bordils-Juià": "Gironès", "Flaçà": "Gironès", "Sant Jordi Desvalls": "Gironès",
    "Camallera": "Alt Empordà", "Sant Miquel de Fluvià": "Alt Empordà",
    "Vilamalla": "Alt Empordà", "Figueres": "Alt Empordà", "Vilajuïga": "Alt Empordà",
    "Llançà": "Alt Empordà", "Colera": "Alt Empordà", "Portbou": "Alt Empordà",
    "Cerbère": "Rosselló",
    "Nulles-Bràfim": "Alt Camp", "Roda de Mar": "Tarragonès", "Salomó": "Tarragonès",
    "Valls": "Alt Camp", "Vilabella": "Alt Camp", "La Plana-Picamoixons": "Alt Camp",
    "Sant Vicenç de Calders": "Baix Penedès", "Alcover": "Alt Camp",
    "La Selva del Camp": "Baix Camp", "Reus": "Baix Camp", "Vila-seca": "Tarragonès",
    "Altafulla-Tamarit": "Tarragonès", "Tarragona": "Tarragonès",
    "Torredembarra": "Tarragonès", "Ascó": "Ribera d'Ebre", "Capçanes": "Priorat",
    "Duesaigües-L'Argentera": "Baix Camp", "Les Borges del Camp": "Baix Camp",
    "Marçà-Falset": "Priorat", "Móra la Nova": "Ribera d'Ebre", "Pradell": "Priorat",
    "Riudecanyes-Botarell": "Baix Camp", "Vilanova i la Geltrú": "Garraf",
    "Camarles-Deltebre": "Baix Ebre", "Cambrils": "Baix Camp", "Camp-redó": "Baix Ebre",
    "L'Aldea-Amposta-Tortosa": "Baix Ebre", "L'Ametlla de Mar": "Baix Ebre",
    "L'Ampolla-El Perelló-Deltebre": "Baix Ebre", "L'Hospitalet de l'Infant": "Baix Camp",
    "Tortosa": "Baix Ebre", "Salou-Port Aventura": "Tarragonès",
    # Ampliaciones sobre el prototipo:
    "Ulldecona-Alcanar-La Sénia": "Montsià",
    # paradas de trenes directos a Barcelona que solo trae av (Lleida por Valls y La Riba, Ribera d'Ebre)
    "Flix": "Ribera d'Ebre", "Riba-roja d'Ebre": "Ribera d'Ebre", "Faió-La Pobla de Massaluca": "Terra Alta",
    "Juneda": "Garrigues", "Vinaixa": "Garrigues", "La Riba": "Alt Camp",
    "Vilaverd": "Conca de Barberà", "Vimbodí i Poblet": "Conca de Barberà", "La Floresta": "Garrigues",
    "Lleida-Pirineus": "Segrià",
    "Puigverd de Lleida-Artesa de Lleida": "Segrià",
    "Les Borges Blanques": "Garrigues",
    "L'Espluga de Francolí": "Conca de Barberà",
    "Montblanc": "Conca de Barberà",
    # solo trenes rapidos: la estacion del AVE de Figueres, a 2 km de la de la R11
    "Figueres-Vilafant": "Alt Empordà",
    # las demas lineas de Rodalies (rodalies.json, 08-11-2026): todas las estaciones catalanas de sus rutas, tambien las
    # que hoy no tienen tren directo (la R3 mas alla de La Garriga, por obras; la R7, la R8, la RL3 y la RL4), para
    # que el robot no se pare el dia que vuelvan
    # R1 (Maresme)
    "L'Hospitalet de Llobregat": "Barcelonès", "Sant Adrià de Besòs": "Barcelonès", "Badalona": "Barcelonès",
    "Montgat": "Maresme", "Montgat-Nord": "Maresme", "El Masnou": "Maresme", "Ocata": "Maresme",
    "Premià de Mar": "Maresme", "Vilassar de Mar": "Maresme", "Cabrera de Mar-Vilassar de Mar": "Maresme",
    "Mataró": "Maresme", "Sant Andreu de Llavaneres": "Maresme", "Caldes d'Estrac": "Maresme",
    "Arenys de Mar": "Maresme", "Canet de Mar": "Maresme", "Sant Pol de Mar": "Maresme", "Calella": "Maresme",
    "Pineda de Mar": "Maresme", "Santa Susanna": "Maresme", "Malgrat de Mar": "Maresme", "Blanes": "Selva",
    "Tordera": "Maresme",
    # R2, R2 Nord, R2 Sud
    "Viladecans": "Baix Llobregat", "Gavà": "Baix Llobregat", "Castelldefels": "Baix Llobregat",
    "Platja de Castelldefels": "Baix Llobregat", "Garraf": "Garraf", "Sitges": "Garraf", "Cubelles": "Garraf",
    "Cunit": "Baix Penedès", "Segur de Calafell": "Baix Penedès", "Calafell": "Baix Penedès",
    "La Llagosta": "Vallès Oriental", "Mollet-Sant Fost": "Vallès Oriental", "Montmeló": "Vallès Oriental",
    "Les Franqueses-Granollers Nord": "Vallès Oriental", "Cardedeu": "Vallès Oriental",
    "Llinars del Vallès": "Vallès Oriental", "Palautordera": "Vallès Oriental", "Montcada i Reixac": "Vallès Occidental",
    # R4
    "Cornellà": "Baix Llobregat", "Sant Joan Despí": "Baix Llobregat", "Sant Feliu de Llobregat": "Baix Llobregat",
    "Molins de Rei": "Baix Llobregat", "El Papiol": "Baix Llobregat", "Castellbisbal": "Vallès Occidental",
    "Martorell Central": "Baix Llobregat", "Gelida": "Alt Penedès", "Sant Sadurní d'Anoia": "Alt Penedès",
    "Lavern-Subirats": "Alt Penedès", "La Granada": "Alt Penedès", "Vilafranca del Penedès": "Alt Penedès",
    "Els Monjos": "Alt Penedès", "L'Arboç": "Baix Penedès", "El Vendrell": "Baix Penedès",
    "Montcada-Bifurcació": "Vallès Occidental", "Montcada i Reixac-Santa Maria": "Vallès Occidental",
    "Montcada i Reixac-Manresa": "Vallès Occidental", "Cerdanyola del Vallès": "Vallès Occidental",
    "Barberà del Vallès": "Vallès Occidental", "Sabadell Sud": "Vallès Occidental",
    "Sabadell Centre": "Vallès Occidental", "Sabadell Nord": "Vallès Occidental", "Terrassa Est": "Vallès Occidental",
    "Terrassa Estació del Nord": "Vallès Occidental", "Sant Miquel de Gonteres": "Vallès Occidental",
    "Viladecavalls": "Vallès Occidental", "Vacarisses-Torreblanca": "Vallès Occidental",
    "Vacarisses": "Vallès Occidental", "Castellbell i el Vilar-Monist Montserrat": "Bages",
    "Sant Vicenç de Castellet": "Bages", "Manresa": "Bages",
    # R3
    "Montcada-Ripollet": "Vallès Occidental", "Santa Perpètua de Mogoda la Florida": "Vallès Occidental",
    "Mollet-Santa Rosa": "Vallès Oriental", "Parets del Vallès": "Vallès Oriental",
    "Granollers-Canovelles": "Vallès Oriental", "Les Franqueses del Vallès": "Vallès Oriental",
    "La Garriga": "Vallès Oriental", "Figaró": "Vallès Oriental", "Sant Martí de Centelles": "Osona",
    "Centelles": "Osona", "Balenyà-Els Hostalets": "Osona", "Balenyà-Tona-Seva": "Osona", "Vic": "Osona",
    "Manlleu": "Osona", "Torelló": "Osona", "Borgonyà": "Osona", "Sant Quirze de Besora-Montesquiu": "Osona",
    "La Farga de Bebié": "Osona", "Ripoll": "Ripollès", "Campdevànol": "Ripollès", "Ribes de Freser": "Ripollès",
    "Planoles": "Ripollès", "Toses": "Ripollès", "La Molina": "Cerdanya", "Urtx-Alp": "Cerdanya",
    "Puigcerdà": "Cerdanya", "La Tor de Querol-Enveig": "Alta Cerdanya",
    # R7, R8
    "Cerdanyola Universitat": "Vallès Occidental", "Sant Cugat Coll Favà": "Vallès Occidental",
    "Rubí Can Vallhonrat": "Vallès Occidental", "Santa Perpètua de Mogoda Riera de Caldes": "Vallès Occidental",
    # RL3, RL4 (Lleida - Manresa - Terrassa)
    "Rajadell": "Bages", "Aguilar de Segarra": "Bages", "Seguers-Sant Pere Sallavinera": "Anoia", "Calaf": "Anoia",
    "Sant Martí Sesgueioles": "Anoia", "Sant Guim de Freixenet": "Segarra", "Cervera": "Segarra",
    "Tàrrega": "Urgell", "Anglesola": "Urgell", "Bellpuig": "Urgell", "Castellnou de Seana": "Pla d'Urgell",
    "Golmés": "Pla d'Urgell", "Mollerussa": "Pla d'Urgell", "Bell-lloc d'Urgell": "Pla d'Urgell",
}


# ---------- lectura GTFS (zip o carpeta descomprimida) ----------

class GTFS:
    """Envoltorio para leer ficheros de un feed GTFS desde un .zip o una carpeta."""

    def __init__(self, zf=None, dirpath=None):
        self.zf, self.dirpath = zf, dirpath

    def _open(self, name):
        if self.zf is not None:
            try:
                return io.TextIOWrapper(self.zf.open(name), encoding="utf-8-sig", newline="")
            except KeyError:
                return None
        p = self.dirpath / name
        if not p.exists():
            return None
        return p.open(encoding="utf-8-sig", newline="")

    def rows(self, name):
        """Yields dicts, campos con espacios recortados (como extract_trains.py)."""
        fh = self._open(name)
        if fh is None:
            return
        with fh:
            r = csv.reader(fh)
            try:
                head = [h.strip() for h in next(r)]
            except StopIteration:
                return
            for row in r:
                yield {head[i]: (row[i].strip() if i < len(row) else "") for i in range(len(head))}

    def fast_rows(self, name, wanted_cols, trip_ids=None):
        """Lector rapido para ficheros grandes (stop_times.txt): evita construir un
        dict por fila y, si se da `trip_ids`, descarta la fila antes de tocar el
        resto de columnas. Devuelve tuplas (trip_id, *wanted_cols)."""
        fh = self._open(name)
        if fh is None:
            return
        with fh:
            r = csv.reader(fh)
            try:
                head = [h.strip() for h in next(r)]
            except StopIteration:
                return
            idx = {h: i for i, h in enumerate(head)}
            positions = [idx[c] for c in wanted_cols]
            trip_pos = idx["trip_id"]
            for row in r:
                trip_id = row[trip_pos].strip()
                if trip_ids is not None and trip_id not in trip_ids:
                    continue
                yield (trip_id, *(row[p].strip() for p in positions))


def load_gtfs(spec, default_url):
    if spec is None:
        print(f"  descargando {default_url} ...", file=sys.stderr)
        data = urllib.request.urlopen(default_url, timeout=180).read()
        return GTFS(zf=zipfile.ZipFile(io.BytesIO(data)))
    p = pathlib.Path(spec)
    if p.is_dir():
        return GTFS(dirpath=p)
    return GTFS(zf=zipfile.ZipFile(p))


def mins(t):
    """'H:MM:SS' o 'HH:MM:SS' -> minutos desde medianoche (puede pasar de 1440)."""
    h, m, _s = t.split(":")
    return int(h) * 60 + int(m)


def build_calendar(gtfs):
    cal = {r["service_id"]: r for r in gtfs.rows("calendar.txt")}
    exc = collections.defaultdict(dict)
    for r in gtfs.rows("calendar_dates.txt"):
        exc[r["service_id"]][r["date"]] = r["exception_type"]
    return cal, exc


def runs(cal, exc, sid, d):
    ds = d.strftime("%Y%m%d")
    if ds in exc.get(sid, {}):
        return exc[sid][ds] == "1"
    c = cal.get(sid)
    return bool(c) and c["start_date"] <= ds <= c["end_date"] and c[DAYS[d.weekday()]] == "1"


# ---------- fom: regionales R11/R13-R17 ----------

def load_fom(gtfs, day_range, lines=LINEAS_FOM):
    """Devuelve:
      - fom_trains: lista de dicts {trip_id, date, line, bus, stops:[(seq,stop_id,arr,dep)]}
        (todas las paradas, sin filtrar Catalunya todavia), solo trips activos en
        day_range cuya linea sea R11/R13-R17. `bus`: es un autobus (route_type 3), el que
        Rodalies pone donde el tren no pasa por obras (with_bus).
      - line_stops: {linea: set(stop_id)} de TODOS los trips de fom de esa linea en
        el rango (toquen o no Barcelona), para la heuristica de asignacion de `p`.
    """
    routes, bus_routes = {}, set()
    for r in gtfs.rows("routes.txt"):
        name = r["route_short_name"]
        if name in lines:
            routes[r["route_id"]] = name
            if r.get("route_type") == "3":
                bus_routes.add(r["route_id"])
    if not routes:
        raise SystemExit("fom: no se ha encontrado ninguna de las lineas R11/R13-R17 en routes.txt")

    trip_line, trip_service, bus_trips = {}, {}, set()
    for r in gtfs.rows("trips.txt"):
        line = routes.get(r["route_id"])
        if line:
            trip_line[r["trip_id"]] = line
            if r["route_id"] in bus_routes:
                bus_trips.add(r["trip_id"])
            trip_service[r["trip_id"]] = r["service_id"]
    if not trip_line:
        raise SystemExit("fom: no hay trips en las lineas R11/R13-R17")

    service_date = {}
    for r in gtfs.rows("calendar.txt"):
        if r["service_id"] not in {trip_service[t] for t in trip_line}:
            continue
        if r["start_date"] != r["end_date"]:
            raise SystemExit(
                f"fom: se esperaba que cada service_id cubriera un solo dia, pero "
                f"{r['service_id']!r} va de {r['start_date']} a {r['end_date']} -- "
                f"revisa build_calendar/load_fom, el feed puede haber cambiado de forma"
            )
        service_date[r["service_id"]] = dt.datetime.strptime(r["start_date"], "%Y%m%d").date()

    day_set = set(day_range)
    trip_ids = {
        t for t, sid in trip_service.items()
        if sid in service_date and service_date[sid] in day_set
    }
    if not trip_ids:
        raise SystemExit("fom: ningun trip de R11/R13-R17 cae dentro del rango de dias pedido")

    stops_by_trip = collections.defaultdict(list)
    for trip_id, stop_id, seq, arr, dep in gtfs.fast_rows(
        "stop_times.txt", ("stop_id", "stop_sequence", "arrival_time", "departure_time"),
        trip_ids=trip_ids,
    ):
        stops_by_trip[trip_id].append((int(seq), stop_id, mins(arr), mins(dep)))

    fom_trains, line_stops = [], collections.defaultdict(set)
    for trip_id in trip_ids:
        stops = sorted(stops_by_trip.get(trip_id, []))
        if not stops:
            continue
        line = trip_line[trip_id]
        for _seq, stop_id, _a, _d in stops:
            line_stops[line].add(stop_id)
        fom_trains.append({
            "trip_id": trip_id, "date": service_date[trip_service[trip_id]],
            "line": line, "bus": trip_id in bus_trips, "stops": stops,
        })
    return fom_trains, line_stops


# ---------- av: completar regionales + trenes rapidos ----------

def load_av_candidates(gtfs):
    """route_id -> producto en mayusculas (REGIONAL/REG.EXP./MD y los rapidos de PRODUCTOS_RAPIDOS), solo
    los productos que nos interesan."""
    route_product = {}
    for r in gtfs.rows("routes.txt"):
        prod = r["route_short_name"].strip().upper()
        if prod in PRODUCTOS_REGIONALES_AV or prod in PRODUCTOS_RAPIDOS:
            route_product[r["route_id"]] = prod
    return route_product


def load_av_trips(gtfs, route_product):
    """trip_id -> (service_id, trip_short_name, producto)."""
    trips = {}
    for r in gtfs.rows("trips.txt"):
        prod = route_product.get(r["route_id"])
        if prod:
            trips[r["trip_id"]] = (r["service_id"], r["trip_short_name"].strip(), prod)
    return trips


def av_groups(av_trips, stops_by_trip):
    """Los trip_id de av agrupados por numero de tren Y horario: las reexportaciones de un mismo
    tren (mismo numero, mismas horas) van juntas, pero si Renfe cambia el horario de un numero a
    mitad de los 14 dias, cada horario es un grupo con sus propios dias (el R15 15032 sale de
    Faio a las 08:33 hasta el 12-10-2026 y a las 08:50 desde el 13-10). Sin numero, solo."""
    groups = collections.defaultdict(list)
    for trip_id, (_service_id, numero, _prod) in av_trips.items():
        schedule = tuple((sid, a, e) for _seq, sid, a, e in stops_by_trip.get(trip_id, ()))
        groups[(numero, schedule) if numero else trip_id].append(trip_id)
    return list(groups.values())


def _same_minute(x, y):
    """Dos paradas (llegada, salida) a la misma hora: un minuto de diferencia como mucho en la llegada o en la
    salida (fom es mas fino en las llegadas; av repite la salida como llegada)."""
    return abs(x[0] - y[0]) <= 1 or abs(x[1] - y[1]) <= 1


def fom_is_piece(f_stops, a_stops):
    """El tren de fom es el mismo que el de av, o solo un tramo (donde el resto va en autobus por obras, como
    Lleida <-> La Plana-Picamoixons desde el 02-11-2026; ver with_bus): sus paradas son paradas seguidas del de av. Si no -- fom para donde av no, o se
    salta paradas de av --, fom trae otro tren para ese dia y manda el de fom: trae un horario por dia y
    av uno para todos (el 13-10-2026 las R11 de las 09:10 y 09:40 a Sants iban al reves en av). Un par de
    minutos de diferencia con las mismas paradas no cuenta: los feeds discrepan a menudo en una llegada.
    Una parada por la que fom vuelve a pasar no cuenta: es el mismo tren que da la vuelta al final de un
    ramal (el R16 que llega a Tortosa y vuelve a L'Aldea, donde acaban los datos de fom; av sigue a
    Ulldecona). Paradas como (seq, stop_id, llegada, salida)."""
    a_ids = [sid for _q, sid, _a, _e in a_stops]
    f_ids = []
    for _q, sid, _a, _e in f_stops:
        if sid not in f_ids:
            f_ids.append(sid)
    if not f_ids or f_ids[0] not in a_ids:
        return False
    start = a_ids.index(f_ids[0])
    return a_ids[start:start + len(f_ids)] == f_ids


BUS_WAIT = 75   # minutos como mucho entre el autobus y el tren en el cambio (el 05-11-2026, 63 en la Plana a las 08:57)


def with_bus(piece, a_stops, buses):
    """El viaje entero de un tren que hace parte del camino en autobus (obras: desde el 02-11-2026 Rodalies hace
    Lleida <-> La Plana-Picamoixons en autobus en las R13 y R14). av sigue dando el tren entero; fom da el tramo en
    tren (`piece`, que fom_is_piece ya ha dado por bueno) y los autobuses aparte (`buses`, los de ese dia). Busca el
    autobus que lleva al tren (acaba donde el tren empieza, saliendo de una parada anterior del de av) o que sale de
    donde el tren acaba (hacia una parada posterior), con BUS_WAIT minutos como mucho de espera: el mas cercano al
    tren y, si hay dos a la misma hora, el que para en mas pueblos (ningun pueblo del autobus pierde el viaje; en
    Lleida puede haber uno mas rapido, que sale mas tarde). Devuelve (paradas, [primera, ultima parada en
    autobus]), con la parada del cambio llegando en un vehiculo y saliendo en el otro, o None: sin autobus, el
    tren de av como hasta ahora. Paradas como (seq, stop_id, llegada, salida)."""
    a_ids = [sid for _q, sid, _a, _e in a_stops]
    first, last = piece[0], piece[-1]
    if first[1] not in a_ids or last[1] not in a_ids:
        return None
    before = set(a_ids[:a_ids.index(first[1])])
    after = set(a_ids[a_ids.index(last[1]) + 1:])
    to_train = [bus for bus in buses if bus[-1][1] == first[1] and bus[0][1] in before
                and 0 <= first[3] - bus[-1][2] <= BUS_WAIT]
    if to_train:
        bus = max(to_train, key=lambda x: (x[-1][2], len(x)))
        return list(bus[:-1]) + [(0, first[1], bus[-1][2], first[3])] + list(piece[1:]), [bus[0][1], first[1]]
    from_train = [bus for bus in buses if bus[0][1] == last[1] and bus[-1][1] in after
                  and 0 <= bus[0][3] - last[2] <= BUS_WAIT]
    if from_train:
        bus = min(from_train, key=lambda x: (x[0][3], -len(x)))
        return list(piece[:-1]) + [(0, last[1], last[2], bus[0][3])] + list(bus[1:]), [last[1], bus[-1][1]]
    return None


def bus_gaps(trenes, dias, buses_by_date):
    """Los trenes que van en tren por donde ese dia Rodalies va en autobus (obras), sin `b` que lo diga: un tren
    que no existe. with_bus junta los autobuses que puede (el tramo de fom y el autobus que lo enlaza); esto avisa
    de los que no, p. ej. unas obras nuevas en una linea que av da entera y fom no trae. Un tramo es «en autobus»
    si un mismo autobus de ese dia para en sus dos paradas. Devuelve [(dia, numero, linea, desde, hasta)], cada
    tramo seguido una vez, en orden de dia y de numero."""
    out = []
    for iso, idxs in sorted(dias.items()):
        buses = [{sid for _q, sid, _a, _e in bus} for bus in buses_by_date.get(dt.date.fromisoformat(iso), ())]
        if not buses:
            continue
        for i in sorted(idxs, key=lambda i: (trenes[i]["n"], i)):
            t = trenes[i]
            ids = [sid for sid, _a, _e in t["s"]]
            lo, hi = (ids.index(t["b"][0]), ids.index(t["b"][1])) if t.get("b") else (-1, -1)
            # the train's stops where a bus stops that day (Vimbodi, where the 12:08 bus does not, is skipped)
            at = [k for k, sid in enumerate(ids) if any(sid in bus for bus in buses)]
            run = None
            for x, y in zip(at, at[1:] + [None]):
                by_bus = (y is not None and not (lo <= x and y <= hi)
                          and any(ids[x] in bus and ids[y] in bus for bus in buses))
                if by_bus and run is None:
                    run = x
                elif not by_bus and run is not None:
                    out.append((iso, t["n"], t["p"], ids[run], ids[x]))
                    run = None
    return out


def rodalies_numbers(fom_numero):
    """{numero de av: numero de Rodalies} de los trenes que los dos feeds numeran distinto, desde los trip_id de fom
    absorbidos por un tren de av (trip_id -> numero de av). El numero de Rodalies es el de en medio del trip_id
    («5107X30519R15» -> 30519): el tiempo real de Renfe da un tren cancelado solo por ese trip_id, sin posicion ni
    numero de tren, y la web lo cruza con `f` (src/retards.ts). Un tren con dos numeros de Rodalies no lleva ninguno:
    mejor no saber de una cancelacion que tachar otro tren."""
    nums = collections.defaultdict(set)
    for ftid, numero in fom_numero.items():
        m = re.match(r"^\d{4}[A-Z](\d+)[A-Z]", ftid.strip())
        if m:
            nums[numero].add(m.group(1))
    return {n: f.pop() for n, f in nums.items() if len(f) == 1 and n not in f}


# ---------- filtro Catalunya + comarca ----------

def filter_catalunya(stops, stop_names, dropped):
    """Quita las paradas fuera de Catalunya, conservando el orden: se queda con Barcelona, Camp de
    Tarragona y las estaciones con comarca en COMARCA, y descarta las de FUERA. Una parada que no
    este en ninguna de las dos listas (Renfe ha anadido una estacion) hace fallar el script: nunca
    se descarta en silencio un pueblo catalan."""
    kept = []
    for seq, stop_id, arr, dep in stops:
        name = stop_names.get(stop_id, stop_id)
        if stop_id in BARCELONA or stop_id == CAMP_TARRAGONA or name in COMARCA:
            kept.append((seq, stop_id, arr, dep))
        elif name in FUERA:
            dropped.add(name)
        else:
            raise SystemExit(f"Parada {stop_id} ({name!r}) desconocida: anadela a COMARCA (si es catalana) o a FUERA "
                             f"en scripts/extract_red.py. data/red.json no se ha tocado.")
    return kept


def fast_stops(stops, stop_names, stop_geo, dropped):
    """Las paradas catalanas de un tren rapido, en orden: Barcelona, Camp de Tarragona y las que tienen comarca. Las
    de FUERA y las que caen fuera de Catalunya (CATALUNYA) se descartan; una sin comarca dentro de Catalunya (Renfe ha
    abierto una estacion) hace fallar el script, como en filter_catalunya."""
    kept = []
    for seq, stop_id, arr, dep in stops:
        name = stop_names.get(stop_id, stop_id)
        if stop_id in BARCELONA or stop_id == CAMP_TARRAGONA or name in COMARCA:
            kept.append((seq, stop_id, arr, dep))
        elif name in FUERA:
            dropped.add(name)
        else:
            lat, lon = stop_geo.get(stop_id, (None, None))
            la0, la1, lo0, lo1 = CATALUNYA
            if lat is None or (la0 < lat < la1 and lo0 < lon < lo1):
                raise SystemExit(f"Parada {stop_id} ({name!r}) de un tren rapido, desconocida: anadela a COMARCA (si es "
                                 f"catalana) o a FUERA en scripts/extract_red.py. data/red.json no se ha tocado.")
    return kept


def fast_p(prod):
    """La linea de un tren rapido mientras se extrae: AV, salvo el AVE (y AVE INT) y el Avlo, que guardan AVE y AVLO
    para que one_per_train se quede con su numero (el tiempo real de larga distancia trae el del AVE, 03062, y casi
    nunca el del Avant, 34062). En red.json salen todos como AV (one_per_train)."""
    if prod.startswith("AVE"):
        return "AVE"
    return "AVLO" if prod == "AVLO" else "AV"


def fast_trip(stops, prod, stop_names, stop_geo, dropped):
    """(linea, paradas) de un tren rapido de av, con las paradas como (stop_id, llegada, salida), o None si no lleva de
    Barcelona a un pueblo catalan (o al reves): necesita una estacion de Barcelona y otra parada catalana."""
    kept = fast_stops(stops, stop_names, stop_geo, dropped)
    ids = {sid for _q, sid, _a, _e in kept}
    if not ids & BARCELONA.keys() or not ids - BARCELONA.keys():
        return None
    return fast_p(prod), tuple((sid, a, e) for _q, sid, a, e in kept)


def best_line(stop_ids, line_stops):
    """Linea de fom (R11/R13-R17) con la que `stop_ids` comparte mas paradas.
    Empate -> la primera en el orden fijo LINEAS_FOM. None si no hay ningun
    solape (no deberia pasar: ya se exige tocar una parada de la red)."""
    best, best_n = None, 0
    for line in LINEAS_FOM:
        n = len(stop_ids & line_stops.get(line, set()))
        if n > best_n:
            best, best_n = line, n
    return best, best_n


# ---------- programa principal ----------

# ---------- ultima red: un solo tren por tren fisico ----------

def same_train(xs, ys):
    """Dos listas de paradas (stop_id, llegada, salida) son el mismo tren fisico: dos o mas estaciones
    comunes, en el mismo orden, saliendo con un minuto de diferencia como mucho (llegando, donde uno de
    los dos acaba). Es la regla 6 de check_datos.py."""
    ends = {xs[-1][0], ys[-1][0]}
    sx = {sid: (e, a)[sid in ends] for sid, a, e in xs}
    sy = {sid: (e, a)[sid in ends] for sid, a, e in ys}
    shared = [sid for sid, _a, _e in xs if sid in sy]
    return (len(shared) >= 2 and shared == [sid for sid, _a, _e in ys if sid in sx]
            and all(abs(sx[k] - sy[k]) <= 1 for k in shared))


def same_slot(xs, ys):
    """Dos trenes de la misma linea que pasan por las mismas estaciones de Barcelona (dos o mas), en el mismo
    orden y saliendo con un minuto de diferencia como mucho (llegando, donde uno de los dos acaba), son el
    mismo tren aunque fuera de Barcelona no coincidan: dos trenes no salen a la vez de Sants y de Passeig de
    Gracia por la misma via. El 04-01-2027 Rodalies daba dos veces el R15 que sale de Reus a las 20:06, una
    con el horario de AV_LD y otra saliendo de Riba-roja 14 min mas tarde."""
    ends = {xs[-1][0], ys[-1][0]}
    bx = [(sid, (e, a)[sid in ends]) for sid, a, e in xs if sid in BARCELONA]
    by = [(sid, (e, a)[sid in ends]) for sid, a, e in ys if sid in BARCELONA]
    return (len(bx) >= 2 and [sid for sid, _t in bx] == [sid for sid, _t in by]
            and all(abs(x[1] - y[1]) <= 1 for x, y in zip(bx, by)))


def by_timetable(ocurrencias):
    """Las ocurrencias (dia, p, paradas, numero, tramo en autobus) de un mismo tren fisico en varios dias, una sola
    entrada en `trenes`, con `dias` apuntando a todas las fechas. Un rapido lleva ademas su numero en la clave:
    Renfe puede dar el mismo horario a otro numero a mitad de los 14 dias (el de las 05:28 de Figueres-Vilafant es el
    AVE 03302 hasta el 12-12-2026 y el 03062 desde el 13-12, cuando el 03062 de antes salia de Sants a las 05:50), y el
    retraso en directo se busca por numero. Los de fom no: su numero es el trip_id, distinto cada dia. Devuelve
    (trenes, dias)."""
    signatures = {}   # (p, stops, tramo, numero de un rapido) -> indice en `trenes`
    trenes = []
    dias = collections.defaultdict(set)
    for date, p, stops, numero, b in ocurrencias:
        key = (p, stops, tuple(b or ()), numero if p in FAST_P else None)
        idx = signatures.get(key)
        if idx is None:
            idx = len(trenes)
            signatures[key] = idx
            trenes.append({"n": numero, "p": p, "s": [list(s) for s in stops], **({"b": b} if b else {})})
        elif not trenes[idx]["n"] and numero:
            trenes[idx]["n"] = numero
        dias[date.isoformat()].add(idx)
    return trenes, dias


def one_per_train(trenes, dias):
    """El mismo tren fisico dos veces en un dia (los feeds difieren a veces en un minuto en
    una estacion, p. ej. Passeig de Gracia, o Renfe da dos numeros al mismo tren: el R16 que
    sale de Franca a las 19:15 es el 18055 hasta Tortosa y el 18189 hasta Ulldecona y Vinaros,
    que no deja bajar antes de Tortosa ni para en Camp-redo; o el rapido que se vende como AVE y
    como Avant, 03062 y 34062: se queda el numero del AVE; despues, todos los rapidos salen como AV). Un rapido y un regional nunca son el mismo tren. Mismo criterio que la regla 6 de
    check_datos.py: dos o mas estaciones comunes, en el mismo orden, saliendo con un minuto de
    diferencia como mucho (llegando, donde uno de los dos acaba); o, de la misma linea, a la vez por
    las mismas estaciones de Barcelona aunque fuera no coincidan (same_slot). Se unen en uno: el que para
    en mas estaciones del tramo comun (si empatan, el de mas paradas y luego el que tiene numero
    de tren real: los de fom sin pareja llevan su trip_id), alargado con las paradas del otro
    antes o despues de ese tramo, para que ningun pueblo pierda el tren. Devuelve (trenes, dias)
    sin los trenes que ya no usa ningun dia."""
    def merge(a, b):
        ia = [sid for sid, _a, _e in a["s"]]; ib = [sid for sid, _a, _e in b["s"]]
        shared = [sid for sid in ia if sid in ib]
        first, last = shared[0], shared[-1]
        if ib.index(last) - ib.index(first) > ia.index(last) - ia.index(first):
            a, b, ia, ib = b, a, ib, ia
        s = [list(x) for x in a["s"]]
        head, tail = [], []
        if ia.index(first) == 0 and ib.index(first) > 0:   # el otro empieza antes
            head = [list(x) for x in b["s"][:ib.index(first)]]
            s[0][1] = b["s"][ib.index(first)][1]
        if ia.index(last) == len(ia) - 1 and ib.index(last) < len(ib) - 1:   # el otro sigue
            tail = [list(x) for x in b["s"][ib.index(last) + 1:]]
            s[-1][2] = b["s"][ib.index(last)][2]
        out = {**a, "s": head + s + tail}
        if a["p"] == "AV" and b["p"] in ("AVE", "AVLO"):
            out.update(n=b["n"], p=b["p"])   # el AVE vendido tambien como Avant: con el numero del AVE
        return out

    trenes = list(trenes)
    key = lambda t: (t["n"], t["p"], json.dumps(t["s"]), tuple(t.get("b", ())))
    index = {key(t): i for i, t in enumerate(trenes)}
    rank = lambda i: (len(trenes[i]["s"]), trenes[i]["p"] in ("AVE", "AVLO"), trenes[i]["n"].isdigit())
    fast = lambda t: t["p"] in FAST_P
    out = {}
    for date, idxs in dias.items():
        kept = []
        for i in sorted(idxs, key=rank, reverse=True):
            for j, k in enumerate(kept):
                if fast(trenes[i]) == fast(k) and (same_train(trenes[i]["s"], k["s"]) or (
                        trenes[i]["p"] == k["p"] and same_slot(trenes[i]["s"], k["s"]))):
                    kept[j] = merge(k, trenes[i])
                    break
            else:
                kept.append(trenes[i])
        out[date] = set()
        for t in kept:
            if key(t) not in index:
                index[key(t)] = len(trenes)
                trenes.append(t)
            out[date].add(index[key(t)])
    used = sorted({i for idxs in out.values() for i in idxs})
    remap = {old: new for new, old in enumerate(used)}
    # every fast train under one line, AV (Àlex, 08-11), once each has kept the AVE's number
    trenes = [{**trenes[i], "p": "AV"} if fast(trenes[i]) else trenes[i] for i in used]
    dias = {d: {remap[i] for i in idxs} for d, idxs in out.items()}
    return trenes, dias


# ---------- las demas lineas de Rodalies: data/rodalies.json ----------

def rodalies_number(trip_id):
    """El numero de tren de un trip de Rodalies, el de en medio de su trip_id («5112L25601R1» -> 25601), o el trip_id
    entero si no tiene esa forma."""
    m = re.match(r"^\d{4}[A-Z](\d+)[A-Z]", trip_id.strip())
    return m.group(1) if m else trip_id


def rodalies_stops(stops, stop_names, dropped):
    """Las paradas catalanas de un tren de Rodalies, en orden, como filter_catalunya pero con todas las estaciones de
    Barcelona (BARCELONA_CIUTAT): fuera las de FUERA, y una sin comarca hace fallar el script."""
    kept = []
    for seq, stop_id, arr, dep in stops:
        name = stop_names.get(stop_id, stop_id)
        if stop_id in BARCELONA_CIUTAT or name in COMARCA:
            kept.append((seq, stop_id, arr, dep))
        elif name in FUERA:
            dropped.add(name)
        else:
            raise SystemExit(f"Parada {stop_id} ({name!r}) de Rodalies desconocida: anadela a COMARCA (si es catalana) o a "
                             f"FUERA en scripts/extract_red.py.")
    return kept


def rodalies(rod_trains, red_trenes, red_dias, stop_names, dropped):
    """(trenes, dias) de data/rodalies.json: los trenes de LINEAS_RODALIES de fom (no los autobuses de obras) que paran
    en Barcelona (BARCELONA_CIUTAT) y en otra estacion, con sus paradas catalanas, su linea y su numero. Un tren que
    red.json ya tiene ese dia (same_train: Rodalies llama R2 Sud a algun R15 de Flix) no se repite. El mismo tren varios
    dias se guarda una vez; dias da sus indices por fecha ISO. rod_trains como los de load_fom."""
    red_by_day = {iso: [red_trenes[i]["s"] for i in idxs] for iso, idxs in red_dias.items()}
    index, trenes, dias = {}, [], collections.defaultdict(set)
    for t in sorted(rod_trains, key=lambda t: (t["date"], t["trip_id"])):
        if t["bus"]:
            continue
        kept = rodalies_stops(t["stops"], stop_names, dropped)
        ids = {sid for _q, sid, _a, _e in kept}
        if not ids & BARCELONA_CIUTAT.keys() or not ids - BARCELONA_CIUTAT.keys():
            continue
        seq = [[sid, a, e] for _q, sid, a, e in kept]
        iso = t["date"].isoformat()
        if any(same_train(seq, other) for other in red_by_day.get(iso, ())):
            continue
        n = rodalies_number(t["trip_id"])
        key = (t["line"], n, json.dumps(seq))
        if key not in index:
            index[key] = len(trenes)
            trenes.append({"n": n, "p": t["line"], "s": seq})
        dias[iso].add(index[key])
    if not trenes:
        return [], {}
    return one_per_train(trenes, dias)


def rodalies_stations(trenes, stop_names, stop_ll):
    """Las estaciones de rodalies.json, solo las que tienen tren: las de Barcelona con barcelona: true y sus lineas; las
    demas con comarca, lineas y, si se sabe, donde estan (ll)."""
    est = {}
    for t in trenes:
        for sid, _a, _e in t["s"]:
            if sid not in est:
                name = stop_names.get(sid, BARCELONA_CIUTAT.get(sid))
                est[sid] = ({"nombre": name, "barcelona": True} if sid in BARCELONA_CIUTAT
                            else {"nombre": name, "comarca": COMARCA[name]})
                est[sid]["lineas"] = set()
                if sid not in BARCELONA_CIUTAT and sid in stop_ll:
                    est[sid]["ll"] = stop_ll[sid]
            est[sid]["lineas"].add(t["p"])
    for info in est.values():
        info["lineas"] = sorted(info["lineas"])
    return est


def parse_args():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--fomento", help="zip o carpeta del feed Fichero_CER_FOMENTO (por defecto, se descarga)")
    p.add_argument("--avld", help="zip o carpeta del feed Fichero_AV_LD (por defecto, se descarga)")
    p.add_argument("--desde", help="AAAA-MM-DD; por defecto, hoy en Europe/Madrid")
    return p.parse_args()


def main():
    args = parse_args()
    if args.desde:
        start = dt.date.fromisoformat(args.desde)
    else:
        start = dt.datetime.now(ZoneInfo("Europe/Madrid")).date()
    day_range = [start + dt.timedelta(days=i) for i in range(NDIAS)]

    print("Leyendo fom (Fichero_CER_FOMENTO)...", file=sys.stderr)
    fom_gtfs = load_gtfs(args.fomento, FOMENTO_URL)
    # una sola pasada por stop_times.txt (casi 300 MB) para los regionales de red.json y las demas lineas de rodalies.json
    all_fom, line_stops = load_fom(fom_gtfs, day_range, LINEAS_FOM + LINEAS_RODALIES)
    fom_trains = [t for t in all_fom if t["line"] in LINEAS_FOM]
    rod_trains = [t for t in all_fom if t["line"] in LINEAS_RODALIES]
    dropped = set()   # paradas de av fuera de Catalunya (o nuevas sin comarca): se listan al final

    stop_names = {}
    stop_ll = {}   # where each town is, for its weather in the window: [lat, lon] to 3 decimals (~100 m)
    stop_geo = {}  # (lat, lon) de cada parada de los dos feeds: si una parada rapida esta en Catalunya (fast_stops)
    for r in fom_gtfs.rows("stops.txt"):
        if r["stop_name"]:
            stop_names[r["stop_id"]] = r["stop_name"]
        try:
            stop_ll[r["stop_id"]] = [round(float(r["stop_lat"]), 3), round(float(r["stop_lon"]), 3)]
            stop_geo[r["stop_id"]] = (float(r["stop_lat"]), float(r["stop_lon"]))
        except (KeyError, TypeError, ValueError):
            pass

    print("Leyendo av (Fichero_AV_LD)...", file=sys.stderr)
    av_gtfs = load_gtfs(args.avld, AVLD_URL)
    for r in av_gtfs.rows("stops.txt"):
        if r["stop_id"] not in stop_names and r["stop_name"]:
            stop_names[r["stop_id"]] = r["stop_name"]
        try:
            stop_geo.setdefault(r["stop_id"], (float(r["stop_lat"]), float(r["stop_lon"])))
            stop_ll.setdefault(r["stop_id"], [round(float(r["stop_lat"]), 3), round(float(r["stop_lon"]), 3)])
        except (KeyError, TypeError, ValueError):
            pass

    route_product = load_av_candidates(av_gtfs)
    av_trips = load_av_trips(av_gtfs, route_product)
    cal, exc = build_calendar(av_gtfs)

    av_stops_by_trip = collections.defaultdict(list)
    for trip_id, stop_id, seq, arr, dep in av_gtfs.fast_rows(
        "stop_times.txt", ("stop_id", "stop_sequence", "arrival_time", "departure_time"),
        trip_ids=set(av_trips),
    ):
        av_stops_by_trip[trip_id].append((int(seq), stop_id, mins(arr), mins(dep)))
    for trip_id in av_stops_by_trip:
        av_stops_by_trip[trip_id].sort()

    # -- red_stations: paradas (no-Barcelona) que ya forman parte de la red segun
    # los trenes de fom que SI tocan Barcelona (paso 1 de la regla de fusion). --
    fom_by_date = collections.defaultdict(list)
    buses_by_date = collections.defaultdict(list)   # los autobuses de obras de cada dia (with_bus)
    for t in fom_trains:
        if t["bus"]:
            buses_by_date[t["date"]].append(t["stops"])
        elif any(s[1] in BARCELONA for s in t["stops"]):
            fom_by_date[t["date"]].append(t)

    red_stations = set()
    for trains in fom_by_date.values():
        for t in trains:
            red_stations.update(s[1] for s in t["stops"] if s[1] not in BARCELONA)

    # -- indice fecha -> {firma de Barcelona: trip_id}, para detectar duplicados de av
    # y prestarles el numero de tren. La firma es la tupla ORDENADA de (stop_id,
    # llegada, salida) en las paradas de Barcelona del tren de fom -- comparar solo
    # un punto (una estacion + un minuto) hace falsos positivos cuando dos trenes
    # distintos coinciden por casualidad en un solo minuto (visto en la practica:
    # dos trenes de lineas distintas llegando a Sants en el mismo minuto). --
    def bcn_signature(stops):
        # Solo la salida: fom y av a veces registran la llegada a un mismo minuto
        # real con 1-2 min de diferencia (fom mas fino, av repite la salida como
        # llegada); la salida es estable entre feeds y es ademas la misma clave
        # que usa check_datos.py para detectar "mismo tren fisico" (regla 6).
        return tuple((sid, e) for _seq, sid, a, e in stops if sid in BARCELONA)

    def find_fom(date, sig):
        """trip_id de fom con esa firma de Barcelona ese dia, o None. Primero la firma
        exacta; si no, la misma secuencia de estaciones de Barcelona (dos o mas) saliendo
        con un minuto de diferencia como mucho en cada una: los feeds difieren a veces en
        un minuto en Passeig de Gracia (el R15 17501 de las 09:03 de Sants, 13-18/10/2026,
        salia dos veces). Con una sola estacion de Barcelona, solo la exacta: dos trenes
        distintos pueden salir de Sants con un minuto de diferencia."""
        index = fom_bcn_index[date]
        if sig in index:
            return index[sig]
        if len(sig) < 2:
            return None
        for other, ftid in index.items():
            if (len(other) == len(sig) and all(a[0] == b[0] for a, b in zip(sig, other))
                    and all(abs(a[1] - b[1]) <= 1 for a, b in zip(sig, other))):
                return ftid
        return None

    fom_bcn_index = collections.defaultdict(dict)  # date -> {firma: trip_id}
    fom_by_trip_id = {t["trip_id"]: t for t in fom_trains}
    touching_trip_ids = {t["trip_id"] for trains in fom_by_date.values() for t in trains}
    for t in fom_trains:
        if t["trip_id"] not in touching_trip_ids:
            continue  # no toca Barcelona: no puede prestar/recibir numero por esta via
        sig = bcn_signature(t["stops"])
        if sig:
            fom_bcn_index[t["date"]].setdefault(sig, t["trip_id"])

    fom_numero = {}  # trip_id -> numero de tren prestado por av (de ahi sale `f`, rodalies_numbers)
    # trip_id de fom que un tren de av ya cubre (mismo tren fisico): no se emite por
    # separado, el tren completo se toma de av (ver bloque siguiente).
    absorbed_fom_trip_ids = set()

    # -- av trae reexportaciones periodicas con rangos de fecha solapados: el mismo
    # numero de tren puede tener varios trip_id/service_id activos el mismo dia (o en
    # semanas consecutivas) con identico horario (docs/referencias/datos-red.md #3).
    # Se agrupan por numero y horario (av_groups), uniendo los dias en que circula
    # CUALQUIERA de sus trip_id; el horario (y por tanto la firma de comparacion con
    # fom) se calcula una vez por grupo -- si se recalculara por dia, un mismo tren
    # fisico podria acabar repartido en varias entradas de `trenes` con `p` distinto
    # segun que dias coincidieran con fom y cuales no (visto en la practica). Un numero
    # cuyo horario cambia a mitad del rango da dos grupos, cada uno con sus dias. --
    # -- av: candidatos regionales/REG.EXP./MD y rapidos, uno por numero y horario --
    ave_ocurrencias = []      # los trenes rapidos: [(date, p, tuple(stops filtrados), numero, tramo en autobus o None)]
    regional_ocurrencias = []  # idem

    for trip_ids in av_groups(av_trips, av_stops_by_trip):
        dias_numero = set()
        for tid in trip_ids:
            service_id = av_trips[tid][0]
            for d in day_range:
                if runs(cal, exc, service_id, d):
                    dias_numero.add(d)
        if not dias_numero:
            continue
        trip_id = trip_ids[0]  # representante: todos los del grupo tienen el mismo horario
        _service_id, numero, prod = av_trips[trip_id]
        stops = av_stops_by_trip.get(trip_id)
        if not stops or len(stops) < 2:
            continue
        stop_ids = {s[1] for s in stops}

        if prod in PRODUCTOS_RAPIDOS:
            fast = fast_trip(stops, prod, stop_names, stop_geo, dropped)
            if fast:
                for d in dias_numero:
                    ave_ocurrencias.append((d, *fast, numero, None))
            continue

        # REGIONAL / REG.EXP. / MD
        if not (stop_ids & BARCELONA.keys()):
            continue
        if not (stop_ids & red_stations):
            continue  # no toca ninguna parada ya presente en la red (mas alla de Barcelona)

        kept = filter_catalunya(stops, stop_names, dropped)
        if len(kept) < 2:
            continue
        seq = tuple((sid, a, e) for _sq, sid, a, e in kept)

        # coincide con fom (misma firma de Barcelona) en algun dia en que este tren
        # circula? -> es un duplicado; se usa la linea que fom le da (autoritativa)
        # y se absorbe el/los trip_id de fom para no emitirlos por separado. Si
        # coincide en dias distintos con lineas de fom distintas (variantes de
        # ruta con el mismo numero), se usa la mas frecuente.
        sig = bcn_signature(stops)
        matched_lines = collections.Counter()
        matched_ftids = []
        fom_days = set()   # dias en que fom trae otro tren en ese hueco: manda el de fom
        bus_days = {}      # dias en que el tren hace parte del camino en autobus: {dia: (paradas, tramo)}
        if sig:
            for d in dias_numero:
                ftid = find_fom(d, sig)
                if not ftid:
                    continue
                fom_stops = fom_by_trip_id[ftid]["stops"]
                if not fom_is_piece(fom_stops, stops):
                    if same_train([s[1:] for s in fom_stops], [s[1:] for s in stops]):
                        # el mismo tren, con paradas que el otro no tiene (el R16 que fom trae por
                        # Camp-redo y av desde Ulldecona): salen los dos y one_per_train los une
                        matched_lines[fom_by_trip_id[ftid]["line"]] += 1
                    else:
                        fom_days.add(d)
                    continue
                matched_ftids.append(ftid)
                matched_lines[fom_by_trip_id[ftid]["line"]] += 1
                bus = with_bus(fom_stops, stops, buses_by_date.get(d, ()))
                if bus:
                    bus_days[d] = bus
        dias_numero = dias_numero - fom_days
        if not dias_numero:
            continue

        if matched_lines:
            line = matched_lines.most_common(1)[0][0]
            absorbed_fom_trip_ids.update(matched_ftids)
            for ftid in matched_ftids:
                fom_numero.setdefault(ftid, numero)
        else:
            line, n_overlap = best_line(stop_ids, line_stops)
            if not line:
                print(
                    f"  aviso: tren av {numero!r} ({prod}) no comparte ninguna parada "
                    f"con R11/R13-R17; se descarta (no se le puede asignar linea)",
                    file=sys.stderr,
                )
                continue

        for d in dias_numero:
            if d in bus_days:
                trip, b = bus_days[d]
                kept_bus = filter_catalunya(trip, stop_names, dropped)
                regional_ocurrencias.append((d, line, tuple((sid, a, e) for _sq, sid, a, e in kept_bus), numero, b))
            else:
                regional_ocurrencias.append((d, line, seq, numero, None))

    # -- fom: construir las ocurrencias finales, salvo los trips absorbidos por un
    # tren completo de av (mismo tren fisico, ver arriba). --
    fom_ocurrencias = []
    for date, trains in fom_by_date.items():
        for t in trains:
            if t["trip_id"] in absorbed_fom_trip_ids:
                continue
            kept = filter_catalunya(t["stops"], stop_names, dropped)
            if len(kept) < 2:
                continue
            seq = tuple((sid, a, e) for _sq, sid, a, e in kept)
            fom_ocurrencias.append((date, t["line"], seq, t["trip_id"], None))

    # -- unir por (linea/producto, secuencia de paradas): mismo tren fisico en varios
    # dias -> una sola entrada en `trenes`, con `dias` apuntando a todas las fechas. --
    trenes, dias = one_per_train(*by_timetable(fom_ocurrencias + regional_ocurrencias + ave_ocurrencias))
    # el numero de Rodalies de los trenes que los dos feeds numeran distinto: por el se sabe de un cancelado
    numeros = rodalies_numbers(fom_numero)
    for t in trenes:
        if t["n"] in numeros:
            t["f"] = numeros[t["n"]]

    # obras que with_bus no ha sabido enlazar: no para la publicacion (el horario de Renfe es ese), pero lo dice en
    # el resumen del run de GitHub, donde lo lee la tarea que vigila el robot
    gaps = collections.defaultdict(list)
    for iso, numero, p, desde, hasta in bus_gaps(trenes, dias, buses_by_date):
        gaps[(p, numero, desde, hasta)].append(iso)
    for (p, numero, desde, hasta), isos in sorted(gaps.items()):
        msg = (f"{p} {numero} va en tren de {stop_names.get(desde, desde)} a {stop_names.get(hasta, hasta)} "
               f"y ese dia Rodalies hace el tramo en autobus: {len(isos)} dias ({isos[0]} a {isos[-1]})")
        print(f"  aviso: {msg}", file=sys.stderr)
        if os.environ.get("GITHUB_ACTIONS"):
            print(f"::warning title=Obras sin autobus en red.json::{msg}")
        if os.environ.get("GITHUB_STEP_SUMMARY"):
            with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as f:
                f.write(f"- Obras sin autobús en red.json: {msg}\n")

    if not trenes:
        raise SystemExit("No se ha generado ningun tren: revisa los feeds/rango de fechas. data/red.json no se ha tocado.")

    # -- estaciones: solo las que aparecen en algun tren --
    used_ids = {sid for t in trenes for sid, _a, _e in t["s"]}
    estaciones = {}
    for sid in used_ids:
        if sid in BARCELONA:
            estaciones[sid] = {"nombre": stop_names.get(sid, BARCELONA[sid]), "barcelona": True}
            continue
        if sid == CAMP_TARRAGONA:
            estaciones[sid] = {"nombre": stop_names.get(sid, "Camp de Tarragona"), "lineas": ["AV"]}
            continue
        name = stop_names.get(sid)
        comarca = COMARCA.get(name)
        if not comarca:
            raise SystemExit(
                f"Estacion {sid} ({name!r}) no tiene comarca asignada en COMARCA -- "
                f"anadela a scripts/extract_red.py antes de seguir (no se inventa)."
            )
        estaciones[sid] = {"nombre": name, "comarca": comarca, "lineas": set()}
        if sid in stop_ll:
            estaciones[sid]["ll"] = stop_ll[sid]

    for t in trenes:
        for sid, _a, _e in t["s"]:
            if sid == CAMP_TARRAGONA:
                continue  # ya fijado a ["AV"]
            if sid in BARCELONA:
                estaciones[sid].setdefault("lineas", set()).add(t["p"])
            else:
                estaciones[sid]["lineas"].add(t["p"])
    for info in estaciones.values():
        if "lineas" in info:
            info["lineas"] = sorted(info["lineas"])

    data = {
        "fuente": "Origen de los datos: Renfe Operadora",
        "actualizado": start.isoformat(),
        "estaciones": estaciones,
        "trenes": trenes,
        "dias": {d: sorted(idxs) for d, idxs in dias.items()},
    }
    out.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    size_gzip = len(gzip.compress(out.read_bytes()))
    print(
        f"{len(estaciones)} estaciones, {len(trenes)} trenes, {len(dias)} dias "
        f"-> {out} ({size_gzip / 1024:.1f} KB gzip)",
        file=sys.stderr,
    )
    print(f"Paradas descartadas (FUERA): {', '.join(sorted(dropped)) or 'ninguna'}", file=sys.stderr)
    write_rodalies(rod_trains, trenes, dias, stop_names, stop_ll, start)


def quita_dias_rotos(data):
    """Quita de rodalies.json los dias con dos lineas o mas por debajo de la mitad de sus trenes (regla 12 de
    check_datos.py): parecen un feed roto (del 16 al 20-11-2026, un dia con la R1, la R2 y la R4 a medias retuvo el
    fichero entero). La web toma para ese dia otro del mismo tipo y dice «horari aproximat». Devuelve los dias quitados."""
    import check_datos
    rotos = [dia for dia, m in check_datos.lineas_cortas(data, check_datos.PRODUCTOS_RODALIES,
                                                          check_datos.FAMILIA_RODALIES).items() if len(m) >= 2]
    for dia in rotos:
        del data["dias"][dia]
    return rotos


def write_rodalies(rod_trains, red_trenes, red_dias, stop_names, stop_ll, start):
    """data/rodalies.json: las demas lineas de Rodalies (rodalies). La web aun no lo lee: si falla (una estacion nueva
    sin comarca), red.json se publica igual y rodalies.json se queda como estaba, con un aviso en el run del robot."""
    try:
        trenes, dias = rodalies(rod_trains, red_trenes, red_dias, stop_names, set())
        if not trenes:
            raise SystemExit("ningun tren de Rodalies con parada en Barcelona")
        estaciones = rodalies_stations(trenes, stop_names, stop_ll)
    except SystemExit as e:
        msg = f"rodalies.json no se ha tocado: {e}"
        print(f"  aviso: {msg}", file=sys.stderr)
        if os.environ.get("GITHUB_ACTIONS"):
            print(f"::warning title=rodalies.json sin actualizar::{msg}")
        return
    data = {
        "fuente": "Origen de los datos: Renfe Operadora",
        "actualizado": start.isoformat(),
        "estaciones": estaciones,
        "trenes": trenes,
        "dias": {d: sorted(idxs) for d, idxs in sorted(dias.items())},
    }
    for dia in quita_dias_rotos(data):
        msg = f"rodalies.json sin el {dia}: dos lineas o mas a menos de la mitad de sus trenes; la web toma otro dia"
        print(f"  aviso: {msg}", file=sys.stderr)
        if os.environ.get("GITHUB_ACTIONS"):
            print(f"::warning title=Día roto en rodalies.json::{msg}")
    out_rod.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    size_gzip = len(gzip.compress(out_rod.read_bytes()))
    print(f"{len(estaciones)} estaciones, {len(trenes)} trenes de Rodalies -> {out_rod} ({size_gzip / 1024:.1f} KB gzip)",
          file=sys.stderr)


if __name__ == "__main__":
    main()
