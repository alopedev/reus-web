"""The same physical train never reaches the board twice (rule 6 of check_datos.py). Run: python3 -m unittest discover -s scripts/test"""
import pathlib, sys, unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
import check_datos, extract_red

# Renfe's AV_LD feed of 11-10-2026: the R16 leaving França at 19:15 under two numbers. 18055 ends
# at Tortosa and lets you off everywhere; 18189 is the same train sold through to Ulldecona and
# Vinaròs (no drop-off before Tortosa, where it waits 8 minutes). Vinaròs is outside Catalonia.
R16_18055 = [["79400", 1155, 1155], ["71802", 1166, 1166], ["71801", 1173, 1173], ["71600", 1219, 1219],
             ["71503", 1229, 1229], ["71502", 1232, 1232], ["71500", 1244, 1244], ["71401", 1252, 1252],
             ["65422", 1265, 1265], ["65420", 1277, 1277], ["65405", 1289, 1289], ["65404", 1299, 1299],
             ["65403", 1306, 1306], ["65402", 1313, 1313], ["65401", 1320, 1320], ["65400", 1332, 1332]]
R16_18189 = [["79400", 1155, 1155], ["71802", 1165, 1166], ["71801", 1171, 1173], ["71600", 1218, 1219],
             ["71503", 1228, 1229], ["71502", 1232, 1232], ["71500", 1242, 1244], ["71401", 1252, 1252],
             ["65422", 1264, 1265], ["65420", 1276, 1277], ["65405", 1288, 1289], ["65404", 1298, 1299],
             ["65403", 1305, 1306], ["65402", 1312, 1313], ["65400", 1332, 1340], ["65314", 1371, 1372]]


def red(*trains):
    return {"trenes": [{"n": n, "p": "R16", "s": s} for n, s in trains],
            "dias": {"2026-10-13": list(range(len(trains)))}}


class Rule6(unittest.TestCase):
    def test_one_train_under_two_numbers_is_a_duplicate_even_if_one_waits_where_the_other_ends(self):
        errs = check_datos.check_duplicados(red(("18055", R16_18055), ("18189", R16_18189)))
        self.assertEqual(len(errs), 1, errs)
        self.assertIn("same physical train", errs[0])

    def test_two_trains_an_hour_apart_are_not(self):
        later = [[sid, a + 60, e + 60] for sid, a, e in R16_18055]
        self.assertEqual(check_datos.check_duplicados(red(("18055", R16_18055), ("18057", later))), [])


class OnePerTrain(unittest.TestCase):
    """extract_red.py keeps one train per physical train, without losing a town it serves."""

    def test_the_r16_of_19_15_is_one_train_that_still_reaches_camp_redo_and_ulldecona(self):
        trenes = [{"n": "18055", "p": "R16", "s": R16_18055}, {"n": "18189", "p": "R16", "s": R16_18189}]
        trenes, dias = extract_red.one_per_train(trenes, {"2026-10-13": {0, 1}})
        self.assertEqual(len(dias["2026-10-13"]), 1)
        t = trenes[min(dias["2026-10-13"])]
        self.assertEqual(t["n"], "18055")   # the number that lets you off everywhere
        stops = {sid: (a, e) for sid, a, e in t["s"]}
        self.assertEqual(stops["65401"], (1320, 1320))   # Camp-redó, only in 18055
        self.assertEqual(stops["65400"], (1332, 1340))   # Tortosa: arrives, waits, goes on
        self.assertEqual(stops["65314"], (1371, 1372))   # Ulldecona, only in 18189
        self.assertEqual([sid for sid, _a, _e in t["s"]][-3:], ["65401", "65400", "65314"])

    def test_a_train_running_alone_on_other_days_stays_as_it_is(self):
        trenes = [{"n": "18055", "p": "R16", "s": R16_18055}, {"n": "18189", "p": "R16", "s": R16_18189}]
        trenes, dias = extract_red.one_per_train(trenes, {"2026-10-13": {0, 1}, "2026-10-14": {0}})
        self.assertEqual([trenes[i]["s"] for i in dias["2026-10-14"]], [R16_18055])


# Renfe's feeds of 22-12-2026, 04-01-2027: the R15 from Riba-roja that leaves Reus at 20:06 for Sants.
# AV_LD gives 17056 every day; Rodalies gives it twice that Monday, once with AV_LD's times (5168L30556R15)
# and once leaving Riba-roja 14 minutes later (5168L17056R15), the same from Marçà-Falset on. Two R15 can't
# both leave Sants at 21:39 and Passeig de Gràcia at 21:44: the robot stopped (parity: "repeated 20:06->21:37").
TAIL = [["71307", 1194, 1194], ["71400", 1204, 1206], ["71401", 1215, 1215], ["71500", 1224, 1226],
        ["71502", 1235, 1235], ["71503", 1239, 1240], ["71600", 1249, 1250], ["71700", 1261, 1262],
        ["71801", 1297, 1299], ["71802", 1303, 1304], ["79400", 1314, 1314]]
R15_17056 = [["71208", 1097, 1097], ["71209", 1107, 1107], ["71210", 1116, 1116], ["71211", 1125, 1126],
             ["71300", 1142, 1143], ["71302", 1158, 1158], ["71303", 1169, 1170]] + TAIL
R15_LATE = [["71208", 1111, 1111], ["71209", 1121, 1122], ["71210", 1128, 1128], ["71211", 1138, 1138],
            ["71300", 1150, 1151], ["71302", 1165, 1165], ["71303", 1174, 1175]] + [list(x) for x in TAIL]
R15_LATE[7][1] = 1201   # Reus: arrives earlier and waits


class SameSlotInBarcelona(unittest.TestCase):
    def test_two_r15_leaving_sants_and_gracia_at_the_same_minute_are_one_train(self):
        trenes = [{"n": "17056", "p": "R15", "f": "30556", "s": R15_17056},
                  {"n": "5168L17056R15", "p": "R15", "s": R15_LATE}]
        trenes, dias = extract_red.one_per_train(trenes, {"2027-01-04": {0, 1}, "2027-01-03": {0}})
        self.assertEqual(len(dias["2027-01-04"]), 1)
        self.assertEqual(trenes[min(dias["2027-01-04"])]["s"], R15_17056)   # AV_LD's, the one every other day has
        self.assertEqual(dias["2027-01-04"], dias["2027-01-03"])

    def test_two_trains_a_few_minutes_apart_in_barcelona_stay_two(self):
        later = [[sid, a + 5, e + 5] for sid, a, e in R15_LATE]
        trenes = [{"n": "17056", "p": "R15", "s": R15_17056}, {"n": "17058", "p": "R15", "s": later}]
        trenes, dias = extract_red.one_per_train(trenes, {"2027-01-04": {0, 1}})
        self.assertEqual(len(dias["2027-01-04"]), 2)


if __name__ == "__main__":
    unittest.main()
