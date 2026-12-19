import io
import sys
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from fetch_sportsgameodds import ufc_problem, ufc_query, ufc_pairs

NOW = datetime(2026, 12, 19, 16, tzinfo=timezone.utc)


def stamp(minutes):
    return (NOW+timedelta(minutes=minutes)).isoformat()


FIGHT = dict(id="123", red="First", blue="Sécond", start_time=stamp(38000))
CARD = dict(sport="UFC", generated_at=stamp(-10), fights=[FIGHT])
A = dict(event_id="test", event="First @ Second", bookmaker="draftkings", market="h2h",
         selection="First", price=-115, commence_time=stamp(38000), updated_at=stamp(-3))
B = dict(A, selection="Second", price=105)


class CombatOddsTests(unittest.TestCase):
    def test_bounded_request_and_redacted_provider_diagnostics(self):
        self.assertEqual(ufc_query(), dict(leagueID="UFC", started="false", oddsAvailable="true", limit="24"))
        self.assertEqual(ufc_problem(io.BytesIO(b'{"error":"League not in plan X-SECRET"}')), "PLAN_LEAGUE")
        self.assertEqual(ufc_problem(io.BytesIO(b"html")), "UNAVAILABLE")

    def test_complete_active_pairs_only(self):
        self.assertEqual(ufc_pairs([A,B], CARD, NOW), [A,B])
        for changes in [dict(bookmaker="fanduel"),dict(updated_at=stamp(-16)),dict(updated_at=stamp(1)),
                        dict(commence_time=stamp(37999)),dict(selection="Other"),dict(event_id="rematch")]:
            self.assertFalse(ufc_pairs([A,dict(B, **changes)], CARD, NOW))
        for changes in [dict(generated_at=stamp(-1500)),dict(fights=[dict(FIGHT,blue="Other")]),
                        dict(fights=[FIGHT,FIGHT]),dict(fights=[dict(FIGHT,start_time=stamp(0))])]:
            self.assertFalse(ufc_pairs([A,B], dict(CARD,**changes), NOW))
