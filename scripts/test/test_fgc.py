"""FGC (Ferrocarrils de la Generalitat), for anyone in Catalonia (Àlex, 01-12-2026: «FGC primero»). Their trains go
to data/fgc.json, with the same shape as rodalies.json: a train counts if it calls at Plaça de Catalunya or Plaça
Espanya and at a station outside the city of Barcelona; the same timetable on several days is saved once.
Run: python3 -m unittest discover -s scripts/test"""
import json, pathlib, sys, tempfile, unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
import check_datos, extract_fgc


def stops(*xs):
    return [(i + 1, sid, a, e) for i, (sid, a, e) in enumerate(xs)]


def trip(trip_id, line, date, xs):
    return {"trip_id": trip_id, "line": line, "date": date, "stops": xs}


NAMES = {"PE": "Barcelona - Plaça Espanya", "PC": "Barcelona - Plaça Catalunya", "PR": "Provença",
         "SR": "Sarrià", "MG": "Magòria La Campana", "CO": "Cornellà Riera", "MC": "Martorell Central",
         "IG": "Igualada", "SC": "Sant Cugat Centre", "NA": "Terrassa Nacions Unides", "LE": "Lleida",
         "BG": "Balaguer", "ZZ": "Estació nova"}
LL = {"IG": [41.578, 1.63], "SC": [41.468, 2.078]}

# FGC's feed of 01-12-2026, cut to a few stops: an R6 from Plaça Espanya to Igualada
R6 = stops(("PE", 420, 420), ("MG", 423, 423), ("CO", 432, 432), ("MC", 455, 456), ("IG", 530, 530))
R6_LATER = stops(("PE", 480, 480), ("MG", 483, 483), ("CO", 492, 492), ("MC", 515, 516), ("IG", 590, 590))
# an S1 from Plaça de Catalunya to Terrassa, by Sant Cugat
S1 = stops(("PC", 600, 600), ("PR", 602, 602), ("SR", 608, 608), ("SC", 625, 625), ("NA", 650, 650))
# an S1 that turns back at Sarrià: it never leaves Barcelona
S1_SARRIA = stops(("PC", 610, 610), ("PR", 612, 612), ("SR", 618, 618))
# Lleida - La Pobla: never reaches Barcelona
RL2 = stops(("LE", 500, 500), ("BG", 540, 540))

D1, D2 = extract_fgc.dt.date(2026, 12, 3), extract_fgc.dt.date(2026, 12, 4)


def build(trips, names=NAMES):
    return extract_fgc.fgc(list(trips), names)


class FgcTrains(unittest.TestCase):
    def test_a_train_from_placa_espanya_keeps_its_stops_and_its_line(self):
        trenes, dias = build([trip("s1|a", "R6", D1, R6)])
        self.assertEqual(trenes, [{"n": "s1|a", "p": "R6", "s": [list(x[1:]) for x in R6]}])
        self.assertEqual(dias, {"2026-12-03": {0}})

    def test_the_same_timetable_on_two_days_is_saved_once_even_with_another_trip_id(self):
        trenes, dias = build([trip("s1|a", "R6", D1, R6), trip("s2|b", "R6", D2, R6),
                              trip("s1|c", "R6", D1, R6_LATER)])
        self.assertEqual(len(trenes), 2)
        self.assertEqual(dias, {"2026-12-03": {0, 1}, "2026-12-04": {0}})

    def test_a_train_that_never_leaves_barcelona_is_left_out(self):
        trenes, _ = build([trip("s1|d", "S1", D1, S1_SARRIA), trip("s1|e", "S1", D1, S1)])
        self.assertEqual([t["n"] for t in trenes], ["s1|e"])

    def test_a_train_that_never_reaches_barcelona_is_left_out(self):
        self.assertEqual(build([trip("s1|f", "RL2", D1, RL2)]), ([], {}))

    def test_a_station_without_a_comarca_stops_the_script_with_a_clear_message(self):
        with self.assertRaises(SystemExit) as e:
            build([trip("s1|g", "S1", D1, stops(("PC", 600, 600), ("ZZ", 630, 630)))])
        self.assertIn("Estació nova", str(e.exception))
        self.assertIn("COMARCA_FGC", str(e.exception))


class FgcStations(unittest.TestCase):
    def test_city_stations_say_barcelona_and_the_rest_say_their_comarca_and_where_they_are(self):
        trenes, _ = build([trip("s1|e", "S1", D1, S1), trip("s1|a", "R6", D1, R6)])
        est = extract_fgc.stations(trenes, NAMES, LL)
        self.assertEqual(est["PC"], {"nombre": "Barcelona - Plaça Catalunya", "barcelona": True, "lineas": ["S1"]})
        self.assertEqual(est["PR"], {"nombre": "Provença", "barcelona": True, "lineas": ["S1"]})
        self.assertEqual(est["SC"], {"nombre": "Sant Cugat Centre", "comarca": "Vallès Occidental",
                                     "lineas": ["S1"], "ll": [41.468, 2.078]})
        self.assertEqual(est["IG"]["comarca"], "Anoia")
        self.assertEqual(est["CO"]["comarca"], "Baix Llobregat")
        self.assertNotIn("ll", est["CO"])


DAYS = [extract_fgc.dt.date(2026, 12, 1) + extract_fgc.dt.timedelta(i) for i in range(14)]


def fgc_file(tmp, trips):
    trenes, dias = build(trips)
    data = {"fuente": extract_fgc.FUENTE, "actualizado": "2026-12-01",
            "estaciones": extract_fgc.stations(trenes, NAMES, LL), "trenes": trenes,
            "dias": {d: sorted(x) for d, x in sorted(dias.items())}}
    path = pathlib.Path(tmp) / "fgc.json"
    path.write_text(json.dumps(data, ensure_ascii=False))
    return path


def every_day(*pairs):
    return [trip(f"s|{line}{i}{d.day}", line, d, xs) for d in DAYS for i, (line, xs) in enumerate(pairs)]


class FgcRules(unittest.TestCase):
    def test_a_good_file_passes(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = fgc_file(tmp, every_day(("R6", R6), ("S1", S1)))
            self.assertEqual(check_datos.run_fgc(path, towns=["Igualada", "Sant Cugat Centre"]), [])

    def test_a_missing_town_fails(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = fgc_file(tmp, every_day(("R6", R6)))
            errs = check_datos.run_fgc(path, towns=["Igualada", "Sant Cugat Centre"])
            self.assertTrue(any("Sant Cugat Centre" in e for e in errs), errs)

    def test_a_line_that_is_not_fgc_fails(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = fgc_file(tmp, every_day(("R6", R6), ("R15", S1)))
            errs = check_datos.run_fgc(path, towns=["Igualada"])
            self.assertTrue(any("R15" in e for e in errs), errs)

    def test_the_r50_and_r60_count_with_the_r5_and_r6_for_short_days(self):
        # the semi-fast R50 and R60 run a few trains on weekdays only: alone they would look like a broken weekend
        weekday = [d for d in DAYS if d.weekday() < 5]
        trips = every_day(("R6", R6), ("S1", S1)) + [trip(f"s|x{d.day}", "R60", d, R6_LATER) for d in weekday]
        with tempfile.TemporaryDirectory() as tmp:
            path = fgc_file(tmp, trips)
            self.assertEqual(check_datos.run_fgc(path, towns=["Igualada"]), [])
            d = json.loads(path.read_text())
            self.assertEqual(check_datos.avisos_dia_incompleto(d, check_datos.PRODUCTOS_FGC, check_datos.FAMILIA_FGC, finde=True), [])


    def test_a_weekend_or_holiday_timetable_is_no_short_day(self):
        # FGC runs half the S1 and S2 on Sundays and holidays (Àlex's red.json rule 12 would read it as a broken feed)
        trips = [trip(f"s|{k}{d.day}", "S1", d, S1 if k == 0 else [(q, s, a + 15 * k, e + 15 * k) for q, s, a, e in S1])
                 for d in DAYS for k in range(4 if d.weekday() < 5 and d.day != 8 else 1)]
        trips += [trip(f"s|r{d.day}", "R6", d, R6) for d in DAYS]
        trips += [trip(f"s|y{d.day}", "S2", d, R6_LATER) for d in DAYS if d.weekday() < 5]
        with tempfile.TemporaryDirectory() as tmp:
            path = fgc_file(tmp, trips)
            self.assertEqual(check_datos.run_fgc(path, towns=["Igualada"]), [])

    def test_a_line_gone_on_a_weekday_still_fails(self):
        trips = [t for t in every_day(("R6", R6), ("S1", S1), ("S2", R6_LATER))
                 if not (t["date"].day == 3 and t["line"] != "R6")]
        with tempfile.TemporaryDirectory() as tmp:
            path = fgc_file(tmp, trips)
            errs = check_datos.run_fgc(path, towns=["Igualada"])
            self.assertTrue(any("2026-12-03" in e for e in errs), errs)


if __name__ == "__main__":
    unittest.main()
