"""Checks data/red.json against its contract (docs/referencias/datos-red-contrato.md).
Exits non-zero if a rule breaks. Pure standard library: no dependencies, runs in seconds.

Rules checked:
  1. The file exists, loads as JSON, and has fuente exactly «Origen de los datos: Renfe
     Operadora», actualizado (an ISO date), estaciones, trenes and dias.
  2. dias covers at least 14 consecutive days from actualizado; every index it lists
     points to an existing train.
  3. Every train: n is non-empty, p is one of R11/R13/R14/R15/R16/R17/AV, it has
     at least 2 stops, every stop's stop_id is in estaciones, arrival <= departure at
     each stop, and times never go backwards along s.
  4. Every train touches at least one Barcelona station (71801, 71802, 79009, 79400) —
     the site is Barcelona <-> your town.
  5. Fast trains (AV: AVE, Avant, Alvia, Euromed, Intercity) take you from Barcelona to a
     Catalan station or back: besides Barcelona, they stop somewhere else.
  6. No duplicates: within the same day, no two trains share n, and no two trains are the same
     physical train under another number: two trains that stop at the same two or more stations,
     in the same order, leaving each within a minute of the other (the two Renfe feeds often
     differ by a minute at one station, e.g. Passeig de Gràcia) — arriving, where either one ends.
  7. Stations: the Barcelona ones carry barcelona: true; every town carries a non-empty
     comarca and lineas; Camp de Tarragona (04104) carries lineas == ["AV"] or including AV.
  8. Coverage: at least the 74 towns with a direct train to Barcelona (by stops.txt name)
     are present, and Reus (71400) is in Baix Camp.
  9. Parity with the current site: for every date present in both data/trains.json and
     red.json, the direct Sants->Reus trains derived from red.json (a train stopping at
     71801 then later at 71400) match trains.json's "r" key exactly on (salida, llegada),
     counting repeats (a train listed twice is an error), and Reus->Sants matches "b".
     Reports concrete extra/missing/repeated departures (HH:MM).
  10. There is a fast train (AV) Sants -> Camp de Tarragona every day (at least 5 a day), and the
      same in the opposite direction.
  11. Size: red.json is <= 150 KB gzip-compressed.
  12. No day lost most of its lines: every day, each line (R11, R13-R17, and the fast trains together)
      runs at least half its median number of trains a day over the file. Two or more lines short
      the same day look like a broken feed: held back, not published. One line alone is usually
      works on it: published, with a warning (`aviso:`, and a GitHub warning in the robot's run).

Usage: python3 scripts/check_datos.py [path-to-red.json]   (default: data/red.json)
"""
import collections, gzip, json, pathlib, sys

root = pathlib.Path(__file__).resolve().parent.parent

SANTS, PDG, CLOT, FRANCA = "71801", "71802", "79009", "79400"
BARCELONA_IDS = {SANTS, PDG, CLOT, FRANCA}
REUS = "71400"
CAMP_TARRAGONA = "04104"
PRODUCTOS = {"R11", "R13", "R14", "R15", "R16", "R17", "AV"}
ALTA_VELOCIDAD = {"AV"}
MAX_BYTES_GZIP = 150 * 1024

# data/rodalies.json (08-11-2026): every other Rodalies line with a direct train to Barcelona, apart from red.json (the
# web does not read it yet). Its Barcelona is any station in the city, and a few big towns, one or two per line, must
# be there: a line gone missing from the feed holds the file back
PRODUCTOS_RODALIES = {"R1", "R2", "R2N", "R2S", "R3", "R4", "R7", "R8"}
# the R2 proper runs on weekdays and barely at weekends, when the R2 Nord and Sud take over: rule 12 counts them together
FAMILIA_RODALIES = {"R2": "R2", "R2N": "R2", "R2S": "R2"}
BARCELONA_CIUTAT = {SANTS, PDG, CLOT, FRANCA, "78805", "78804", "79004", "78806", "78802", "78801"}
PUEBLOS_RODALIES = ["Badalona", "Mataró", "Blanes", "L'Hospitalet de Llobregat", "Sabadell Centre",
                    "Terrassa Estació del Nord", "Manresa", "Martorell Central", "Vilafranca del Penedès",
                    "Castelldefels", "Sitges", "Cardedeu", "Llinars del Vallès"]
# data/fgc.json (01-12-2026): FGC's trains between Plaça de Catalunya or Plaça Espanya and a station outside the city.
# The semi-fast R50/R53 and R60/R63 run a few trains on weekdays: rule 12 counts them with the R5 and the R6
PRODUCTOS_FGC = {"S1", "S2", "S3", "S4", "S8", "S9", "L8", "R5", "R50", "R53", "R6", "R60", "R63"}
FAMILIA_FGC = {"R50": "R5", "R53": "R5", "R60": "R6", "R63": "R6"}
FUENTE_FGC = "Font de les dades: Ferrocarrils de la Generalitat de Catalunya (CC BY 4.0)"
BARCELONA_FGC = {"PC", "PE", "PR", "GR", "SG", "MN", "BN", "TT", "SR", "RE", "PM", "PD", "EP", "TB", "PF", "VS", "VR",
                 "VL", "LP", "MG"}
PUEBLOS_FGC = ["Sant Cugat Centre", "Terrassa Nacions Unides", "Sabadell Parc del Nord", "Rubí Centre",
               "Universitat Autònoma", "Cornellà Riera", "Sant Boi", "Martorell Enllaç", "Olesa de Montserrat",
               "Manresa-Baixador", "Igualada", "Piera"]

# the 59 towns with a direct train to Barcelona (by stops.txt name), sorted.
# See docs/referencias/datos-red-contrato.md and the GTFS investigation for how this list was built.
# Not required: the stops in Barcelona's area (Bellvitge - Gornal, El Prat Aeroport, El Prat de Llobregat). The
# chooser leaves them out, and from 03-10-2026 Renfe's regionals stopped calling there (works or a detour): their
# absence then held back every new timetable
PUEBLOS_59 = sorted([
    "Alcover", "Altafulla-Tamarit", "Ascó", "Bordils-Juià",
    "Caldes de Malavella", "Camallera", "Camarles-Deltebre", "Cambrils", "Camp-redó",
    "Capçanes", "Celrà", "Cerbère", "Colera", "Duesaigües-L'Argentera",
    "Figueres", "Flaçà",
    "Fornells de la Selva", "Girona", "Granollers Centre", "Gualba", "Hostalric",
    "L'Aldea-Amposta-Tortosa", "L'Ametlla de Mar", "L'Ampolla-El Perelló-Deltebre",
    "L'Hospitalet de l'Infant", "La Plana-Picamoixons", "La Selva del Camp",
    "Les Borges del Camp", "Llançà", "Marçà-Falset", "Maçanet-Massanes",
    "Móra la Nova", "Nulles-Bràfim", "Portbou", "Pradell", "Reus",
    "Riells i Viabrea-Breda", "Riudecanyes-Botarell", "Riudellots", "Roda de Mar",
    "Salomó", "Salou-Port Aventura", "Sant Celoni", "Sant Jordi Desvalls",
    "Sant Miquel de Fluvià", "Sant Vicenç de Calders", "Sils", "Tarragona",
    "Torredembarra", "Tortosa", "Valls", "Vila-seca", "Vilabella", "Vilajuïga",
    "Vilamalla", "Vilanova i la Geltrú",
    # only whole trains in Fichero_AV_LD bring these to Barcelona (Lleida by Valls and La Riba, Ribera d'Ebre, Ulldecona)
    "Lleida-Pirineus", "Puigverd de Lleida-Artesa de Lleida", "Les Borges Blanques", "L'Espluga de Francolí",
    "Montblanc", "Ulldecona-Alcanar-La Sénia", "Flix", "Riba-roja d'Ebre", "Faió-La Pobla de Massaluca",
    "Juneda", "Vinaixa", "La Riba", "Vilaverd", "Vimbodí i Poblet", "La Floresta",
])


def load(path):
    """Returns (data, errors). data is None if it could not be loaded."""
    if not path.exists():
        return None, [f"{path} does not exist"]
    try:
        raw = path.read_text(encoding="utf-8")
    except OSError as e:
        return None, [f"cannot read {path}: {e}"]
    try:
        return json.loads(raw), []
    except json.JSONDecodeError as e:
        return None, [f"{path} is not valid JSON: {e}"]


def capped(errs, n=5):
    if len(errs) <= n:
        return errs
    return errs[:n] + [f"... and {len(errs) - n} more"]


RENFE = "Origen de los datos: Renfe Operadora"


def check_top_level(d, fuente_ok=RENFE):
    """Rule 1: shape and the fixed fuente string."""
    errs = []
    fuente = d.get("fuente")
    if fuente != fuente_ok:
        errs.append(f"fuente should be «{fuente_ok}», got {fuente!r}")
    for key in ("actualizado", "estaciones", "trenes", "dias"):
        if key not in d:
            errs.append(f"missing top-level key {key!r}")
    if "actualizado" in d:
        try:
            iso_date(d["actualizado"])
        except ValueError:
            errs.append(f"actualizado is not an ISO date: {d['actualizado']!r}")
    return errs


def iso_date(s):
    import datetime as dt
    return dt.date.fromisoformat(s)


def check_dias(d):
    """Rule 2: 14 consecutive days from actualizado, indices point to real trains."""
    errs = []
    dias = d.get("dias")
    trenes = d.get("trenes")
    actualizado = d.get("actualizado")
    if not isinstance(dias, dict) or not isinstance(trenes, list) or not actualizado:
        return ["cannot check dias: missing dias/trenes/actualizado"]
    try:
        start = iso_date(actualizado)
    except ValueError:
        return []  # already reported by check_top_level
    import datetime as dt
    missing_days = [
        (start + dt.timedelta(days=i)).isoformat()
        for i in range(14)
        if (start + dt.timedelta(days=i)).isoformat() not in dias
    ]
    if missing_days:
        errs.append(f"dias does not cover 14 consecutive days from {actualizado}: missing {', '.join(missing_days)}")
    bad_indices = []
    for day, indices in dias.items():
        if not isinstance(indices, list):
            errs.append(f"dias[{day!r}] is not a list of indices")
            continue
        for idx in indices:
            if not isinstance(idx, int) or not (0 <= idx < len(trenes)):
                bad_indices.append(f"{day}: index {idx!r}")
    errs += [f"dias points to a non-existent train: {e}" for e in capped(bad_indices)]
    return errs


def check_trenes(d, productos=PRODUCTOS):
    """Rule 3: n, p, stops, stop_id membership, non-decreasing times; f, when there is one, a number other than n; b,
    when there is one, two of its stops in order."""
    errs = []
    trenes = d.get("trenes")
    estaciones = d.get("estaciones", {})
    if not isinstance(trenes, list):
        return ["trenes is not a list"]
    bad = []
    for i, t in enumerate(trenes):
        label = f"train #{i} (n={t.get('n')!r})"
        if not t.get("n"):
            bad.append(f"{label}: empty n")
        # f: the train's number in the Rodalies feed, only where it differs from n (src/retards.ts)
        if "f" in t and not (isinstance(t["f"], str) and t["f"].isdigit() and t["f"] != t.get("n")):
            bad.append(f"{label}: f={t['f']!r} is not a Rodalies number other than n")
        # b: the part of the trip made by bus, from one of its stops to a later one (works on the line; src/time.ts)
        if "b" in t:
            ids = [stop[0] for stop in t.get("s") or [] if isinstance(stop, list) and stop]
            b = t["b"]
            if not (isinstance(b, list) and len(b) == 2 and all(x in ids for x in b)
                    and ids.index(b[0]) < ids.index(b[1])):
                bad.append(f"{label}: b={b!r} is not two of its stops in order")
        if t.get("p") not in productos:
            bad.append(f"{label}: p={t.get('p')!r} not in {sorted(productos)}")
        s = t.get("s")
        if not isinstance(s, list) or len(s) < 2:
            bad.append(f"{label}: fewer than 2 stops")
            continue
        prev_salida = None
        for stop in s:
            if not isinstance(stop, list) or len(stop) != 3:
                bad.append(f"{label}: malformed stop {stop!r}")
                continue
            stop_id, llegada, salida = stop
            if stop_id not in estaciones:
                bad.append(f"{label}: stop {stop_id!r} not in estaciones")
            if not (isinstance(llegada, (int, float)) and isinstance(salida, (int, float))):
                bad.append(f"{label}: non-numeric times at {stop_id!r}")
                continue
            if llegada > salida:
                bad.append(f"{label}: arrival {llegada} > departure {salida} at {stop_id!r}")
            if prev_salida is not None and llegada < prev_salida:
                bad.append(f"{label}: time goes backwards at {stop_id!r} ({llegada} < {prev_salida})")
            prev_salida = salida
    errs += capped(bad)
    return errs


def check_toca_barcelona(d, barcelona=BARCELONA_IDS):
    """Rule 4: every train touches a Barcelona station."""
    bad = []
    for t in d.get("trenes", []):
        ids = {stop[0] for stop in t.get("s", []) if isinstance(stop, list) and stop}
        if not ids & barcelona:
            bad.append(f"train n={t.get('n')!r} (p={t.get('p')!r}) never touches Barcelona")
    return capped(bad)


def check_alta_velocidad_paradas(d):
    """Rule 5: a fast train stops somewhere besides Barcelona."""
    bad = []
    for t in d.get("trenes", []):
        if t.get("p") not in ALTA_VELOCIDAD:
            continue
        ids = {stop[0] for stop in t.get("s", []) if isinstance(stop, list) and stop}
        if not ids - BARCELONA_IDS:
            bad.append(f"{t.get('p')} train n={t.get('n')!r} only stops in Barcelona: it takes nobody home")
    return capped(bad)


def check_duplicados(d):
    """Rule 6: within a day, no two trains share n, or are the same physical train (same stations in order, ±1 min)."""
    trenes = d.get("trenes", [])
    dias = d.get("dias", {})
    bad = []
    for day, indices in dias.items():
        if not isinstance(indices, list):
            continue
        seen_n, seen_seq = {}, {}
        for idx in indices:
            if not isinstance(idx, int) or not (0 <= idx < len(trenes)):
                continue
            t = trenes[idx]
            n = t.get("n")
            if n in seen_n:
                bad.append(f"{day}: n={n!r} appears twice (trains #{seen_n[n]} and #{idx})")
            else:
                seen_n[n] = idx
            seq = {stop[0]: stop[1:] for stop in t.get("s", []) if isinstance(stop, list) and len(stop) == 3}
            order = [stop[0] for stop in t.get("s", []) if isinstance(stop, list) and len(stop) == 3]
            for other, (oseq, oorder) in seen_seq.items():
                shared = [x for x in order if x in oseq]
                # where either train ends, compare the arrival: the other may wait there and go on
                # (the R16 18055 ends at Tortosa; the same train, as 18189, waits 8 min for Ulldecona)
                ends = {order[-1], oorder[-1]} if order and oorder else set()
                when = lambda times, x: times[x][0 if x in ends else 1]
                if len(shared) >= 2 and shared == [x for x in oorder if x in seq] \
                        and all(abs(when(seq, x) - when(oseq, x)) <= 1 for x in shared):
                    bad.append(f"{day}: trains #{other} (n={trenes[other].get('n')!r}) and #{idx} (n={n!r}) "
                               f"leave {len(shared)} shared stations within a minute of each other — same physical train")
            seen_seq[idx] = (seq, order)
    return capped(bad)


def check_estaciones(d, barcelona=BARCELONA_IDS):
    """Rule 7: Barcelona flag, comarca/lineas (and ll, when there) for towns, Camp de Tarragona's lineas."""
    errs = []
    estaciones = d.get("estaciones", {})
    bad = []
    for sid, info in estaciones.items():
        if not isinstance(info, dict):
            bad.append(f"{sid}: not an object")
            continue
        if sid in barcelona:
            if info.get("barcelona") is not True:
                bad.append(f"{sid} ({info.get('nombre')}): missing barcelona: true")
            continue
        if sid == CAMP_TARRAGONA:
            lineas = info.get("lineas")
            if not isinstance(lineas, list) or "AV" not in lineas:
                bad.append(f"{sid} (Camp de Tarragona): lineas should include AV, got {lineas!r}")
            continue
        # a plain town
        if not info.get("comarca"):
            bad.append(f"{sid} ({info.get('nombre')}): missing comarca")
        if not info.get("lineas"):
            bad.append(f"{sid} ({info.get('nombre')}): missing or empty lineas")
        # where the town is, for its weather (optional: without it the window shows none)
        ll = info.get("ll")
        if ll is not None and not (isinstance(ll, list) and len(ll) == 2 and all(isinstance(v, (int, float)) for v in ll)
                                   and 40.4 <= ll[0] <= 42.95 and 0.1 <= ll[1] <= 3.4):
            bad.append(f"{sid} ({info.get('nombre')}): ll should be [lat, lon] inside Catalonia, got {ll!r}")
    errs += capped(bad)
    return errs


def check_cobertura(d):
    """Rule 8: the 59 towns with a direct train to Barcelona are present, plus Reus/Baix Camp."""
    errs = []
    estaciones = d.get("estaciones", {})
    trenes = d.get("trenes", [])
    by_nombre = {}
    for sid, info in estaciones.items():
        if isinstance(info, dict) and info.get("nombre"):
            by_nombre.setdefault(info["nombre"], []).append(sid)
    served_ids = set()
    for t in trenes:
        for stop in t.get("s", []):
            if isinstance(stop, list) and stop:
                served_ids.add(stop[0])
    missing = []
    for nombre in PUEBLOS_59:
        ids = by_nombre.get(nombre)
        if not ids:
            missing.append(f"{nombre}: no station with this name in estaciones")
            continue
        if not any(sid in served_ids for sid in ids):
            missing.append(f"{nombre}: station {ids} has no train")
    errs += capped(missing)
    reus = estaciones.get(REUS)
    if not reus:
        errs.append(f"{REUS} (Reus) is not in estaciones")
    elif reus.get("comarca") != "Baix Camp":
        errs.append(f"{REUS} (Reus): comarca should be Baix Camp, got {reus.get('comarca')!r}")
    return errs


def check_paridad(d, trains_path):
    """Rule 9: direct Sants<->Reus trains match data/trains.json's r/b keys exactly, except a train only the Rodalies
    feed gives (its `n` is a GTFS trip id, not a number): trains.json comes from AV_LD alone, and since 12-10 Rodalies
    wins when the two feeds disagree (on 04-11-2026 AV_LD dropped the R15 15:33 to Reus that Rodalies keeps)."""
    if not trains_path.exists():
        return []  # nothing to compare against
    try:
        trains = json.loads(trains_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as e:
        return [f"cannot read {trains_path} for parity: {e}"]

    trenes = d.get("trenes", [])
    dias = d.get("dias", {})

    def hhmm(m):
        return f"{m // 60:02d}:{m % 60:02d}"

    def derive(day, origin, dest):
        """(salida, llegada) pairs for trains that stop at origin, then later at dest, and those only Rodalies gives."""
        pairs, rodalies = collections.Counter(), set()
        for idx in dias.get(day, []):
            if not isinstance(idx, int) or not (0 <= idx < len(trenes)):
                continue
            s = trenes[idx].get("s", [])
            pos = {stop[0]: i for i, stop in enumerate(s) if isinstance(stop, list) and len(stop) == 3}
            if origin in pos and dest in pos and pos[origin] < pos[dest]:
                salida = s[pos[origin]][2]
                llegada = s[pos[dest]][1]
                pairs[(salida, llegada)] += 1
                if not str(trenes[idx].get("n", "")).isdigit():
                    rodalies.add((salida, llegada))
        return pairs, rodalies

    errs = []
    for day, entry in trains.items():
        if day not in dias:
            continue
        for key, origin, dest in (("r", SANTS, REUS), ("b", REUS, SANTS)):
            expected = collections.Counter((row[0], row[1]) for row in entry.get(key, []))
            actual, rodalies = derive(day, origin, dest)
            missing = sorted((expected - actual).elements())
            extra = sorted(pair for pair in (actual - expected).elements()
                           if pair in expected or pair not in rodalies or actual[pair] > 1)
            diffs = [f"missing {hhmm(dep)}->{hhmm(arr)}" for dep, arr in missing] + \
                    [f"{'repeated' if (dep, arr) in expected else 'extra'} {hhmm(dep)}->{hhmm(arr)}" for dep, arr in extra]
            if diffs:
                errs.append(f"{day} [{key}]: {', '.join(capped(diffs, 5))}")
    return capped(errs, 10)


def check_ave_camp_tarragona(d):
    """Rule 10: at least 5 fast trains Sants->Camp de Tarragona every day, and the reverse."""
    trenes = d.get("trenes", [])
    dias = d.get("dias", {})
    errs = []
    for day, indices in dias.items():
        if not isinstance(indices, list):
            continue
        counts = {"ida": 0, "vuelta": 0}
        for idx in indices:
            if not isinstance(idx, int) or not (0 <= idx < len(trenes)):
                continue
            t = trenes[idx]
            if t.get("p") not in ALTA_VELOCIDAD:
                continue
            s = t.get("s", [])
            pos = {stop[0]: i for i, stop in enumerate(s) if isinstance(stop, list) and len(stop) == 3}
            if SANTS in pos and CAMP_TARRAGONA in pos:
                if pos[SANTS] < pos[CAMP_TARRAGONA]:
                    counts["ida"] += 1
                elif pos[CAMP_TARRAGONA] < pos[SANTS]:
                    counts["vuelta"] += 1
        if counts["ida"] < 5:
            errs.append(f"{day}: only {counts['ida']} fast trains Sants->Camp de Tarragona (need >= 5)")
        if counts["vuelta"] < 5:
            errs.append(f"{day}: only {counts['vuelta']} fast trains Camp de Tarragona->Sants (need >= 5)")
    return capped(errs)


def lineas_cortas(d, productos=PRODUCTOS, familia=None, finde=False):
    """Rule 12: {day: [message, ...]} for each line that runs under half its median number of trains a day. With finde,
    the median is that of the Saturdays and Sundays: FGC runs half its trains then, and on holidays (fgc.json)."""
    trenes = d.get("trenes", [])
    dias = d.get("dias", {})
    if not isinstance(dias, dict) or not dias:
        return {}
    linea = lambda p: (familia or {}).get(p) or ("AV" if p in ALTA_VELOCIDAD else p)
    lineas = sorted({linea(t.get("p")) for t in trenes if t.get("p") in productos})
    por_dia = {}
    for day, indices in dias.items():
        c = collections.Counter()
        for idx in indices if isinstance(indices, list) else []:
            if isinstance(idx, int) and 0 <= idx < len(trenes) and trenes[idx].get("p") in productos:
                c[linea(trenes[idx]["p"])] += 1
        por_dia[day] = c
    out = collections.defaultdict(list)
    base = [day for day in por_dia if iso_date(day).weekday() >= 5] if finde else list(por_dia)
    for ln in lineas:
        counts = sorted(por_dia[day][ln] for day in base or por_dia)
        mediana = counts[len(counts) // 2]
        for day in sorted(por_dia):
            n = por_dia[day][ln]
            if n * 2 < mediana:
                out[day].append(f"{ln} runs {n} trains, under half its usual {mediana} a day")
    return dict(sorted(out.items()))


def check_dia_incompleto(d, productos=PRODUCTOS, familia=None, finde=False):
    """Rule 12: two or more lines short the same day look like a broken feed: nothing is published."""
    return capped([f"{day}: {'; '.join(m)}" for day, m in lineas_cortas(d, productos, familia, finde).items()
                   if len(m) >= 2], 10)


def avisos_dia_incompleto(d, productos=PRODUCTOS, familia=None, finde=False):
    """Rule 12: one line short alone is usually works on that line (Àlex, 07-11): published, with a warning."""
    return [f"{day}: {m[0]}" for day, m in lineas_cortas(d, productos, familia, finde).items() if len(m) == 1]


RODALIES_DIAS_FIJOS = 2   # rodalies.json must have today and tomorrow; a later day Renfe has not published is a warning


def rodalies_sin_dia(d):
    """The days in rodalies.json's 14 from actualizado with no trains: Renfe's feed has holes (22-11-2026: no Rodalies
    trains on the weekdays from 30-11 to 04-12, while it had the weekend before and after)."""
    import datetime as dt
    try:
        start = iso_date(d.get("actualizado", ""))
    except ValueError:
        return []
    dias = d.get("dias") if isinstance(d.get("dias"), dict) else {}
    return [x for x in ((start + dt.timedelta(days=i)).isoformat() for i in range(14)) if x not in dias]


def check_dias_rodalies(d):
    """Rule 2 for rodalies.json: indices point to real trains, and today and tomorrow are there. A later day missing does
    not hold the file back (it did, from 16 to 22-11-2026, and the site's ran out): the site borrows a day of the same
    kind for it and says the timetable is approximate (addPart in src/time.ts)."""
    errs = [e for e in check_dias(d) if not e.startswith("dias does not cover")]
    import datetime as dt
    try:
        start = iso_date(d.get("actualizado", ""))
    except ValueError:
        return errs
    pronto = [x for x in rodalies_sin_dia(d) if iso_date(x) < start + dt.timedelta(days=RODALIES_DIAS_FIJOS)]
    if pronto:
        errs.append(f"no trains on {', '.join(pronto)}: today and tomorrow must be there")
    return errs


def avisos_dias_rodalies(d):
    """The later days missing from rodalies.json, in one warning: published anyway."""
    import datetime as dt
    try:
        start = iso_date(d.get("actualizado", ""))
    except ValueError:
        return []
    luego = [x for x in rodalies_sin_dia(d) if iso_date(x) >= start + dt.timedelta(days=RODALIES_DIAS_FIJOS)]
    return [f"Renfe has no Rodalies trains yet on {', '.join(luego)}: the site borrows a day of the same kind"] if luego else []


def check_tamano(path):
    """Rule 11: <= 150 KB gzip-compressed."""
    try:
        raw = path.read_bytes()
    except OSError as e:
        return [f"cannot read {path} to measure size: {e}"]
    size = len(gzip.compress(raw))
    if size > MAX_BYTES_GZIP:
        return [f"{path} is {size / 1024:.1f} KB gzipped, over the {MAX_BYTES_GZIP / 1024:.0f} KB limit"]
    return []


def run(path, trains_path):
    failures = []
    d, load_errs = load(path)
    if load_errs:
        return load_errs
    for prefix, fn in (
        ("shape", lambda: check_top_level(d)),
        ("dias", lambda: check_dias(d)),
        ("trenes", lambda: check_trenes(d)),
        ("barcelona", lambda: check_toca_barcelona(d)),
        ("alta velocidad", lambda: check_alta_velocidad_paradas(d)),
        ("duplicados", lambda: check_duplicados(d)),
        ("estaciones", lambda: check_estaciones(d)),
        ("cobertura", lambda: check_cobertura(d)),
        ("paridad", lambda: check_paridad(d, trains_path)),
        ("AV Camp de Tarragona", lambda: check_ave_camp_tarragona(d)),
        ("tamaño", lambda: check_tamano(path)),
        ("día incompleto", lambda: check_dia_incompleto(d)),
    ):
        failures += [f"{prefix}: {e}" for e in fn()]
    return failures


def check_pueblos(d, towns):
    """rodalies.json's coverage: each of these towns has a station and some train."""
    served = {stop[0] for t in d.get("trenes", []) for stop in t.get("s", []) if isinstance(stop, list) and stop}
    by_nombre = {info.get("nombre"): sid for sid, info in d.get("estaciones", {}).items() if isinstance(info, dict)}
    return capped([f"{town}: no station with a train" for town in towns if by_nombre.get(town) not in served])


def run_rodalies(path, towns=PUEBLOS_RODALIES):
    """The rules of red.json that apply to rodalies.json: shape, 14 days, trains, Barcelona, no duplicates, stations,
    its towns, size and no day short of two lines or more."""
    d, load_errs = load(path)
    if load_errs:
        return load_errs
    failures = []
    for prefix, fn in (
        ("shape", lambda: check_top_level(d)),
        ("dias", lambda: check_dias_rodalies(d)),
        ("trenes", lambda: check_trenes(d, PRODUCTOS_RODALIES)),
        ("barcelona", lambda: check_toca_barcelona(d, BARCELONA_CIUTAT)),
        ("duplicados", lambda: check_duplicados(d)),
        ("estaciones", lambda: check_estaciones(d, BARCELONA_CIUTAT)),
        ("cobertura", lambda: check_pueblos(d, towns)),
        ("tamaño", lambda: check_tamano(path)),
        ("día incompleto", lambda: check_dia_incompleto(d, PRODUCTOS_RODALIES, FAMILIA_RODALIES)),
    ):
        failures += [f"rodalies.json · {prefix}: {e}" for e in fn()]
    return failures


def run_fgc(path, towns=PUEBLOS_FGC):
    """The rules of rodalies.json for fgc.json: shape, today and tomorrow, FGC trains, Barcelona (Plaça de Catalunya or
    Plaça Espanya), no duplicates, stations, its towns, size and no day short of two lines or more."""
    d, load_errs = load(path)
    if load_errs:
        return load_errs
    failures = []
    for prefix, fn in (
        ("shape", lambda: check_top_level(d, FUENTE_FGC)),
        ("dias", lambda: check_dias_rodalies(d)),
        ("trenes", lambda: check_trenes(d, PRODUCTOS_FGC)),
        ("barcelona", lambda: check_toca_barcelona(d, {"PC", "PE"})),
        ("duplicados", lambda: check_duplicados(d)),
        ("estaciones", lambda: check_estaciones(d, BARCELONA_FGC)),
        ("cobertura", lambda: check_pueblos(d, towns)),
        ("tamaño", lambda: check_tamano(path)),
        ("día incompleto", lambda: check_dia_incompleto(d, PRODUCTOS_FGC, FAMILIA_FGC, finde=True)),
    ):
        failures += [f"fgc.json · {prefix}: {e}" for e in fn()]
    return failures


def avisos(lines, fichero="red.json", titulo="Día con pocos trenes",
           forma="día incompleto: {} (published anyway: one line alone, probably works)"):
    """Warnings that do not stop the robot: on stderr and, in GitHub Actions, as an annotation and in the run summary."""
    import os
    for line in lines:
        msg = forma.format(line)
        print(f"aviso: {msg}", file=sys.stderr)
        if os.environ.get("GITHUB_ACTIONS"):
            print(f"::warning title={titulo} en {fichero}::{msg}")
        if os.environ.get("GITHUB_STEP_SUMMARY"):
            with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as f:
                f.write(f"- ⚠️ {msg}\n")


AVISO_DIAS = 7   # warn when the published timetable runs out within a week


def caducidad(d, hoy):
    """Days after hoy that still have a real timetable, and the last of them. Past it, the site shows the last day of
    the same kind with the «horari aproximat» note: the robot has not published for a while."""
    import datetime as dt
    ultimo = max(iso_date(k) for k in d.get("dias", {}))
    return (ultimo - hoy).days, ultimo


def main_caducidad(args):
    """--caducidad [--hoy AAAA-MM-DD] [path]: fails when the timetable has AVISO_DIAS days left or fewer."""
    import datetime as dt
    from zoneinfo import ZoneInfo
    hoy = dt.datetime.now(ZoneInfo("Europe/Madrid")).date()
    if "--hoy" in args:
        i = args.index("--hoy"); hoy = iso_date(args[i + 1]); del args[i:i + 2]
    d, errs = load(pathlib.Path(args[0]) if args else root / "data/red.json")
    if errs:
        print("FAIL\n  " + "\n  ".join(errs)); sys.exit(1)
    quedan, ultimo = caducidad(d, hoy)
    msg = f"timetable until {ultimo.isoformat()}: {quedan} days left after {hoy.isoformat()} (published {d.get('actualizado')})"
    if quedan <= AVISO_DIAS:
        print(f"FAIL · caducidad: {msg}. The daily robot has not published for {(hoy - iso_date(d['actualizado'])).days} days; "
              "after that day the site only shows an approximate timetable")
        sys.exit(1)
    print(f"OK · caducidad: {msg}")


if __name__ == "__main__":
    if "--caducidad" in sys.argv:
        main_caducidad([a for a in sys.argv[1:] if a != "--caducidad"]); sys.exit(0)
    if "--fgc" in sys.argv:
        args = [a for a in sys.argv[1:] if a != "--fgc"]
        fgc_path = pathlib.Path(args[0]) if args else root / "data/fgc.json"
        failures = run_fgc(fgc_path)
        d, _ = load(fgc_path)
        avisos(avisos_dia_incompleto(d or {}, PRODUCTOS_FGC, FAMILIA_FGC, finde=True), "fgc.json")
        avisos(avisos_dias_rodalies(d or {}), "fgc.json", "Días sin trenes", "{}")
        if failures:
            print("FAIL\n  " + "\n  ".join(failures))
            sys.exit(1)
        print("OK · fgc"); sys.exit(0)
    if "--rodalies" in sys.argv:
        args = [a for a in sys.argv[1:] if a != "--rodalies"]
        rod_path = pathlib.Path(args[0]) if args else root / "data/rodalies.json"
        failures = run_rodalies(rod_path)
        d, _ = load(rod_path)
        avisos(avisos_dia_incompleto(d or {}, PRODUCTOS_RODALIES, FAMILIA_RODALIES), "rodalies.json")
        avisos(avisos_dias_rodalies(d or {}), "rodalies.json", "Días sin trenes", "{}")
        if failures:
            print("FAIL\n  " + "\n  ".join(failures))
            sys.exit(1)
        print("OK · rodalies"); sys.exit(0)
    red_path = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else root / "data/red.json"
    trains_path = root / "data/trains.json"
    failures = run(red_path, trains_path)
    d, _ = load(red_path)
    avisos(avisos_dia_incompleto(d or {}))
    if failures:
        print("FAIL\n  " + "\n  ".join(failures))
        sys.exit(1)
    print("OK · datos")
