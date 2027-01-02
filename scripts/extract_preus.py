"""Genera data/preus.json: el precio del billete sencillo de adulto de los trenes con precio fijo (regionales y Avant)
entre Barcelona y cada pueblo de data/red.json, leido de la propia web de venta de Renfe (Alex, 25-12-2026: ver el
precio sin ir a Renfe). Los trenes con precio que cambia con el dia y las plazas (AVE, Euromed, Alvia, Intercity) no
llevan precio: un precio equivocado es peor que ninguno.

Fuente: venta.renfe.com, lo mismo que pide su pagina de resultados (trainEnlacesManager.getTrainsList, DWR). Renfe no
lo publica como datos abiertos; se pide una vez por trayecto y dia, sin prisa.

  python3 scripts/extract_preus.py                   # pide a Renfe y escribe data/preus.json
  python3 scripts/extract_preus.py --dia 2026-12-29  # el dia que se consulta (por defecto, el proximo laborable a 3 dias)
"""
import re


def js_value(text: str):
    """The JavaScript literal of a DWR reply (unquoted keys, strings with \\u escapes, null/true/false) as Python"""
    pos = 0

    def ws():
        nonlocal pos
        while pos < len(text) and text[pos] in " \t\r\n":
            pos += 1

    def value():
        nonlocal pos
        ws()
        c = text[pos]
        if c == "{":
            pos += 1
            out = {}
            ws()
            if text[pos] == "}":
                pos += 1
                return out
            while True:
                ws()
                m = re.compile(r'"([^"]*)"|([A-Za-z_$][\w$]*)').match(text, pos)
                key = m.group(1) if m.group(1) is not None else m.group(2)
                pos = m.end()
                ws()
                assert text[pos] == ":", text[pos - 20:pos + 20]
                pos += 1
                out[key] = value()
                ws()
                if text[pos] == ",":
                    pos += 1
                    continue
                assert text[pos] == "}", text[pos - 20:pos + 20]
                pos += 1
                return out
        if c == "[":
            pos += 1
            out = []
            ws()
            if text[pos] == "]":
                pos += 1
                return out
            while True:
                out.append(value())
                ws()
                if text[pos] == ",":
                    pos += 1
                    continue
                assert text[pos] == "]", text[pos - 20:pos + 20]
                pos += 1
                return out
        if c in "\"'":
            end = pos + 1
            buf = []
            while text[end] != c:
                if text[end] == "\\":
                    nxt = text[end + 1]
                    if nxt == "u":
                        buf.append(chr(int(text[end + 2:end + 6], 16)))
                        end += 6
                        continue
                    buf.append({"n": "\n", "t": "\t", "r": "\r"}.get(nxt, nxt))
                    end += 2
                    continue
                buf.append(text[end])
                end += 1
            pos = end + 1
            return "".join(buf)
        m = re.compile(r"-?\d+(\.\d+)?|null|true|false").match(text, pos)
        assert m, text[pos - 20:pos + 20]
        pos = m.end()
        word = m.group(0)
        return {"null": None, "true": True, "false": False}.get(word, None) if word in ("null", "true", "false") \
            else (float(word) if "." in word else int(word))

    return value()


def callback(reply: str) -> dict:
    """The object handed to r.handleCallback("1","0",{...}) in Renfe's answer"""
    m = re.search(r'handleCallback\("[^"]*","[^"]*",', reply)
    if not m:
        raise ValueError("Renfe no ha contestado con una lista de trenes")
    text = reply[m.end():]
    return js_value(text)


def euros(s: str) -> float:
    return float(s.replace(",", "."))


def trains(reply: str, a: str = None, b: str = None) -> list:
    """Each direct train of the answer: its number, Renfe's product, its kind and the prices it is sold at. Given a trip
    (a to b), only the trains of that trip: Renfe answers for the search its page was last opened on, whatever the call
    asks for (25-12-2026)"""
    out = []
    for group in callback(reply).get("listadoTrenes") or []:
        if a and (group.get("codigoEstacionOrigen"), group.get("codigoEstacionDestino")) != (a, b):
            continue
        for v in group.get("listviajeViewEnlaceBean") or []:
            legs = v.get("trayectos") or []
            if len(legs) != 1:
                continue
            leg = legs[0]
            out.append({"tren": leg["cdgoTren"], "producto": leg["cdgoProducto"], "tipo": leg["tipoTren"],
                        "preus": [euros(t["precioTarifa"]) for t in v.get("tarifasDisponibles") or [] if t.get("precioTarifa")]})
    return out


# kinds of train with one regulated price for a trip (Renfe's tipoTren): the regionals (Regional, Regional Expres,
# Media Distancia) and the Avant. AVE, Euromed, Alvia and Intercity are sold at prices that move with the day
FIXED = re.compile(r"regional|media|^md|avant", re.I)


def fixed(t: dict) -> bool:
    return bool(FIXED.search(t["tipo"])) and len(set(t["preus"])) == 1


def table(readings) -> dict:
    """data/preus.json's prices from the answers read, (a, b, day asked about, answer): per year of that day and per trip
    (its two stations, in order) the one price of each product, and the product of each train number. Each year has
    its own: Renfe sells January's trains at the new year's prices before it begins (25-12-2026). A product or a train
    read with two prices or two products gets none"""
    seen, kinds, avant = {}, {}, set()
    for a, b, day, reply in readings:
        key = "-".join(sorted((a, b)))
        for t in trains(reply, a, b):
            if not fixed(t):
                continue
            seen.setdefault(day[:4], {}).setdefault(key, {}).setdefault(t["producto"], set()).add(t["preus"][0])
            kinds.setdefault(t["tren"], set()).add(t["producto"])
            if re.search("avant", t["tipo"], re.I):
                avant.add(t["producto"])
    preus = {}
    for year, trips in sorted(seen.items()):
        one = {k: {p: next(iter(v)) for p, v in sorted(ps.items()) if len(v) == 1} for k, ps in sorted(trips.items())}
        if any(one.values()):
            preus[year] = {k: v for k, v in one.items() if v}
    return {"preus": preus, "trens": {n: next(iter(p)) for n, p in sorted(kinds.items()) if len(p) == 1}, "avant": sorted(avant)}


# the stations of Barcelona the site offers for the regionals and the fast trains (BCN in src/time.ts, without Placa de
# Catalunya, only Rodalies, nor Placa Espanya, only FGC)
BCN = ("71801", "71802", "79400")


def trips(red: dict) -> list:
    """Every (station of Barcelona, town) that a train of red.json joins directly"""
    out = set()
    for t in red["trenes"]:
        ids = [s[0] for s in t["s"]]
        for b in (i for i in ids if i in BCN):
            out.update((b, i) for i in ids if not red["estaciones"].get(i, {}).get("barcelona"))
    return sorted(out)


# ---- reading Renfe ------------------------------------------------------------------------------------------------

import datetime as dt, http.cookiejar, json, pathlib, random, sys, time, urllib.parse, urllib.request  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "preus.json"
FONT = "Preus: Renfe (venta.renfe.com), bitllet senzill d’adult"
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
SITE = "https://venta.renfe.com/vol"
NAMES = ("atendo sinEnlace plazaH tipoFranjaI tipoFranjaV horaFranjaIda horaFranjaVuelta fechaSalida fechaVuelta "
         "adultos ninos ninosMenores trayecto idaVuelta conMascota conBicicleta origen destino codPromo").split()


class Renfe:
    """One visit to venta.renfe.com, as its results page makes it: the search page (for its cookies), a DWR session,
    and then trainEnlacesManager.getTrainsList for each trip and day"""

    def __init__(self):
        self.jar = http.cookiejar.CookieJar()
        self.op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.jar))
        self.op.addheaders = [("User-Agent", UA), ("Accept-Language", "ca-ES,ca;q=0.9")]
        self.sid = None
        self.batch = 0

    def _post(self, method: str, body: str) -> str:
        req = urllib.request.Request(f"{SITE}/dwr/call/plaincall/{method}.dwr", data=body.encode(),
                                     headers={"Content-Type": "text/plain", "Referer": f"{SITE}/buscarTrenEnlaces.do"})
        return self.op.open(req, timeout=40).read().decode("utf-8", "replace")

    def open(self, a: str, b: str, day: dt.date):
        q = urllib.parse.urlencode({"cdgoOrigen": f"0071,{a},{a}", "cdgoDestino": f"0071,{b},{b}",
                                    "FechaIdaSel": day.strftime("%d/%m/%Y"), "adultos_": 1, "ninos_": 0, "ninosMenores": 0,
                                    "tipoBusqueda": "autocomplete", "currenLocation": "menuBusqueda", "vengoderenfecom": "SI",
                                    "Idioma": "ca", "Pais": "ES"})
        self.op.open(f"{SITE}/buscarTren.do?{q}", timeout=40).read()
        g = self._post("__System.generateId", "callCount=1\nc0-scriptName=__System\nc0-methodName=generateId\nc0-id=0\n"
                       "batchId=0\ninstanceId=0\npage=%2Fvol%2FbuscarTrenEnlaces.do\nscriptSessionId=\nwindowName=\n")
        m = re.search(r'handleCallback\("0","0","([^"]+)"', g)
        if not m:
            raise ValueError("Renfe no ha donat sessió")
        self.jar.set_cookie(http.cookiejar.Cookie(0, "DWRSESSIONID", m.group(1), None, False, "venta.renfe.com", False,
                                                  False, "/vol", True, False, None, False, None, None, {}))
        page = format(int(time.time() * 1000), "x") + "-" + format(int(random.random() * 1e16), "x")
        self.sid = f"{m.group(1)}/{page}"

    def list(self, a: str, b: str, day: dt.date) -> str:
        # Renfe keeps the search in the visit: its list is the one of the last search page opened (25-12-2026)
        self.open(a, b, day)
        self.batch += 1
        vals = ["false"] * 3 + [""] * 4 + [urllib.parse.quote(day.strftime("%d/%m/%Y"), safe=""), "", "1", "0", "0", "I", "",
                                           "false", "false", a, b, ""]
        body = ("callCount=1\nwindowName=\nc0-scriptName=trainEnlacesManager\nc0-methodName=getTrainsList\nc0-id=0\n"
                + "".join(f"c0-e{i + 1}=string:{v}\n" for i, v in enumerate(vals))
                + "c0-param0=Object_Object:{" + ", ".join(f"{n}:reference:c0-e{i + 1}" for i, n in enumerate(NAMES)) + "}\n"
                + f"batchId={self.batch}\ninstanceId=0\npage=%2Fvol%2FbuscarTrenEnlaces.do\nscriptSessionId={self.sid}\n")
        return self._post("trainEnlacesManager.getTrainsList", body)


def days_to_read(today: dt.date) -> list:
    """A weekday and a Saturday, both at least two days ahead: the trains of each kind of day"""
    out, d = [], today + dt.timedelta(days=2)
    while len(out) < 2:
        if (d.weekday() == 1 and not out) or (d.weekday() == 5 and out):
            out.append(d)
        d += dt.timedelta(days=1)
    return out


def read_all(red: dict, days: list, pause: float = 1.0):
    renfe, readings, failed = Renfe(), [], []
    for a, b in trips(red):
        for x, y in ((a, b), (b, a)):
            for day in days:
                for attempt in range(3):
                    try:
                        reply = renfe.list(x, y, day)
                        trains(reply)   # an answer that does not read is a failure, not an empty trip
                        readings.append((x, y, day.isoformat(), reply))
                        break
                    except Exception as e:  # noqa: BLE001
                        if attempt == 2:
                            failed.append((x, y, day.isoformat(), str(e)[:80]))
                        renfe = Renfe()
                        time.sleep(3 * (attempt + 1))
                time.sleep(pause)
                done = len(readings) + len(failed)
                if done % 50 == 0:
                    print(f"{done} consultas, {len(failed)} sin respuesta", file=sys.stderr, flush=True)
    return readings, failed


def main():
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument("--hoy", help="AAAA-MM-DD (por defecto, hoy en Madrid)")
    args = ap.parse_args()
    today = dt.date.fromisoformat(args.hoy) if args.hoy else dt.datetime.now(dt.timezone(dt.timedelta(hours=1))).date()
    red = json.loads((ROOT / "data" / "red.json").read_text())
    days = days_to_read(today)
    readings, failed = read_all(red, days)
    asked = len(readings) + len(failed)
    for f in failed[:20]:
        print("sin respuesta:", *f, file=sys.stderr)
    if not asked or len(failed) > asked * .2:
        sys.exit(f"Renfe no ha contestado {len(failed)} de {asked} consultas: no se escribe {OUT.name}")
    t = table(readings)
    out = {"font": FONT, "llegit": today.isoformat(), "dies": [d.isoformat() for d in days], **t}
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")) + "\n")
    years = ", ".join(f"{len(trips)} trayectos de {y}" for y, trips in t["preus"].items())
    print(f"{OUT.name}: {years}; {len(t['trens'])} trenes, {len(failed)} sin respuesta de {asked}")


if __name__ == "__main__":
    main()
