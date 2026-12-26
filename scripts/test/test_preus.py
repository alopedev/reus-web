"""The price of a ticket, read from Renfe's own sales site (Àlex, 25-12-2026): what venta.renfe.com answers for a trip,
which trains have one fixed price (regionals and Avant) and which a price that moves with the day (AVE, Euromed,
Intercity), and the table the site reads. Run: python3 -m unittest discover -s scripts/test"""
import pathlib, sys, unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
import extract_preus

D = "2026-12-29"


def viaje(tren, producto, tipo, *preus, transbord=False):
    tarifas = ",".join(f'{{codigoTarifa:"X",precioTarifa:"{p}",prestaciones:["Adultos S\\u00F3lo Ida:","Cambios 0%, siguientes 10%."],titulo:"Adulto ida"}}' for p in preus)
    tramo = f'{{cdgoProducto:"{producto}",cdgoTren:"{tren}",tipoTren:"{tipo}",horaSalida:"06:16:00"}}'
    return (f'{{codigoEstacionOrigen:"71801",horaSalida:"06:16",tarifaMinima:{f"\"{preus[0]}\"" if preus else "null"},'
            f'tarifasDisponibles:{"[" + tarifas + "]" if preus else "null"},trayectos:[{tramo}{"," + tramo if transbord else ""}]}}')


def reply(*viajes, a="71801", b="79300"):
    """The answer of trainEnlacesManager.getTrainsList, as the browser gets it (25-12-2026)"""
    return ("throw 'allowScriptTagRemoting is false.';\n(function(){\nvar r=window.dwr._[0];\n//#DWR-INSERT\n//#DWR-REPLY\n"
            'r.handleCallback("1","0",{actEtiqOferta:"SI",listadoTrenes:[{codigoEstacionDestino:"' + b + '",codigoEstacionOrigen:"' + a + '",'
            f'fechaOrigen:"29/12/2026",hayError:false,listviajeViewEnlaceBean:[{",".join(viajes)}]}}]}});\n}})();\n')


class Reply(unittest.TestCase):
    def test_reads_each_train_with_its_product_and_prices(self):
        r = reply(viaje("15900", "R", "Regional", "8,95"), viaje("09737", "016", "AVE", "36,5", "40,15", "64,15"))
        self.assertEqual(extract_preus.trains(r), [
            {"tren": "15900", "producto": "R", "tipo": "Regional", "preus": [8.95]},
            {"tren": "09737", "producto": "016", "tipo": "AVE", "preus": [36.5, 40.15, 64.15]},
        ])


class Table(unittest.TestCase):
    def test_only_trains_with_one_fixed_price_get_one(self):
        girona = reply(viaje("15900", "R", "Regional", "8,95"), viaje("15720", "X", "Regional", "12,0"),
                       viaje("34609", "008", "AVANT", "17,4"), viaje("09737", "016", "AVE", "36,5", "40,15"),
                       viaje("01071", "012", "AVE Euromed", "26,7"))
        t = extract_preus.table([("71801", "79300", D, girona)])
        self.assertEqual(t["preus"], {"2026": {"71801-79300": {"R": 8.95, "X": 12.0, "008": 17.4}}})
        self.assertEqual(t["trens"], {"15900": "R", "15720": "X", "34609": "008"})
        # which products are Avant: a regional train whose number Renfe did not list takes the trip's only other one
        self.assertEqual(t["avant"], ["008"])

    def test_a_trip_is_one_key_whichever_way_it_was_read(self):
        there = reply(viaje("15031", "E", "Regional", "10,2"), a="71801", b="71400")
        back = reply(viaje("15031", "E", "Regional", "10,2"), a="71400", b="71801")
        self.assertEqual(extract_preus.table([("71400", "71801", D, back)])["preus"], {"2026": {"71400-71801": {"E": 10.2}}})
        self.assertEqual(extract_preus.table([("71801", "71400", D, there)])["preus"], {"2026": {"71400-71801": {"E": 10.2}}})

    def test_an_answer_for_another_trip_is_not_taken(self):
        # Renfe answers for the trip its search page was last opened on, whatever the call asks (25-12-2026)
        reus = reply(viaje("15031", "E", "Regional", "10,2"), a="71801", b="71400")
        self.assertEqual(extract_preus.table([("71801", "79300", D, reus)])["preus"], {})

    def test_two_prices_for_the_same_product_and_trip_give_none(self):
        a = reply(viaje("15031", "E", "Regional", "10,2"), a="71801", b="71400")
        pg = reply(viaje("15031", "E", "Regional", "10,2"), a="71802", b="71400")
        b = reply(viaje("15033", "E", "Regional", "11,2"), a="71400", b="71801")
        self.assertEqual(extract_preus.table([("71801", "71400", D, a), ("71802", "71400", D, pg), ("71400", "71801", D, b)])["preus"],
                         {"2026": {"71400-71802": {"E": 10.2}}})


class Years(unittest.TestCase):
    def test_each_year_its_own_prices(self):
        # Renfe sells January's trains at the year's new prices before it begins (25-12-2026: Girona's regional
        # 8,95 € on 29-12, 9,35 € on 02-01)
        dec = reply(viaje("15900", "R", "Regional", "8,95"), a="71801", b="79300")
        jan = reply(viaje("15900", "R", "Regional", "9,35"), a="71801", b="79300")
        t = extract_preus.table([("71801", "79300", "2026-12-29", dec), ("71801", "79300", "2027-01-02", jan)])
        self.assertEqual(t["preus"], {"2026": {"71801-79300": {"R": 8.95}}, "2027": {"71801-79300": {"R": 9.35}}})


class Trips(unittest.TestCase):
    def test_every_station_of_barcelona_with_every_town_its_trains_reach(self):
        red = {"estaciones": {"79400": {"barcelona": True}, "71801": {"barcelona": True}, "79009": {"barcelona": True},
                              "71400": {}, "71307": {}, "79300": {}},
               "trenes": [{"n": "1", "p": "R15", "s": [["79400", 1, 1], ["71801", 9, 9], ["71400", 90, 90], ["71307", 99, 99]]},
                          {"n": "2", "p": "R11", "s": [["79300", 1, 1], ["79009", 50, 50], ["71801", 60, 60]]}]}
        self.assertEqual(extract_preus.trips(red), [("71801", "71307"), ("71801", "71400"), ("71801", "79300"),
                                                    ("79400", "71307"), ("79400", "71400")])


class Days(unittest.TestCase):
    def test_a_weekday_and_a_saturday_two_days_ahead_at_least(self):
        import datetime as dt
        self.assertEqual(extract_preus.days_to_read(dt.date(2026, 12, 25)), [dt.date(2026, 12, 29), dt.date(2027, 1, 2)])
        self.assertEqual(extract_preus.days_to_read(dt.date(2026, 12, 28)), [dt.date(2027, 1, 5), dt.date(2027, 1, 9)])


if __name__ == "__main__":
    unittest.main()
