import unittest
from datetime import datetime, timezone
from scripts.line_movement_research import movement


def quote(time, probability, book="a"):
    return {"event_id": "e", "bookmaker": book, "away": "Away", "home": "Home",
            "captured_at": time, "home_no_vig": probability}


class MovementTests(unittest.TestCase):
    def report(self, quotes):
        # Only a verified pregame baseline supplies an authoritative start.
        stamp = "2026-10-21T12:00:00+00:00"
        ledger = {"baselines": [{
            "event_id": "e", "event_start": "2026-10-21T13:00:00+00:00",
            "quote_at": stamp, "forecast_at": stamp, "status": "verified_pregame_quote",
        }]}
        return movement({"quotes": quotes}, ledger, datetime(2026, 10, 21, 12, 15, tzinfo=timezone.utc))

    def test_requires_two_snapshots(self):
        self.assertEqual(self.report([quote("2026-10-21T12:00:00+00:00", .5)])["series"], [])

    def test_signed_movement(self):
        rows = [quote("2026-10-21T12:00:00+00:00", .5), quote("2026-10-21T12:10:00+00:00", .53)]
        self.assertEqual(movement({"quotes": rows})["series"], [])
        result = self.report(rows)["series"][0]
        self.assertAlmostEqual(result["home_probability_change_pp"], 3)
        self.assertFalse(result["is_verified_closing_line"])

    def test_no_cross_book_mix(self):
        rows = [quote("2026-10-21T12:00:00+00:00", .5), quote("2026-10-21T12:10:00+00:00", .53, "b")]
        self.assertEqual(self.report(rows)["series"], [])


if __name__ == "__main__":
    unittest.main()
