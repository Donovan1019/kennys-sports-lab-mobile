import unittest
from datetime import datetime, timezone, timedelta
from scripts.build_model_market_decisions import build

NOW = datetime(2026, 11, 15, 15, tzinfo=timezone.utc)
TIP = (NOW + timedelta(hours=4)).isoformat()
QUOTE = (NOW - timedelta(minutes=5)).isoformat()


def odds(sport="basketball_nba"):
    return {"status": "ok", "source": "sportsgameodds-v2", "sport": sport, "fetched_at": NOW.isoformat(), "odds": [{"market": "h2h", "bookmaker": "draftkings", "event_id": "abc",
                      "event": "Away @ Home", "selection": "Home", "price": -110,
                      "commence_time": TIP, "updated_at": QUOTE}]}


class DecisionFeedTests(unittest.TestCase):
    def test_nba_validated_positive_ev(self):
        model = {"status": "validated", "calibration_passed": True, "generated_at": NOW.isoformat(),
                 "predictions": [{"event_id": "abc", "event": "Away @ Home", "commence_time": TIP, "team": "Home", "win_probability": .60}]}
        result = build({"basketball_nba": (odds(), model)}, NOW)["decisions"][0]
        self.assertEqual(result["bet_status"], "PROVISIONAL")
        self.assertNotIn("expected_value", result)
        self.assertEqual(result["model_status"], "READY")

    def test_ncaab_research_is_visible_but_not_betting_ready(self):
        model = {"status": "RESEARCH_ONLY", "generated_at": NOW.isoformat(),
                 "predictions": [{"event_id": "abc", "event": "Away @ Home", "commence_time": TIP, "team": "Home", "win_probability": .60}]}
        result = build({"basketball_ncaab": (odds("basketball_ncaab"), model)}, NOW)["decisions"][0]
        self.assertEqual(result["model_status"], "READY")
        self.assertEqual(result["bet_status"], "PROVISIONAL")
        self.assertNotIn("expected_value", result)

    def test_stale_odds_snapshot_is_excluded(self):
        snapshot = odds()
        snapshot["fetched_at"] = (NOW - timedelta(days=2)).isoformat()
        model = {"status": "validated", "calibration_passed": True, "generated_at": NOW.isoformat(),
                 "predictions": [{"event_id": "abc", "event": "Away @ Home", "commence_time": TIP, "team": "Home", "win_probability": .60}]}
        result = build({"basketball_nba": (snapshot, model)}, NOW)
        self.assertEqual(result["status"], "unavailable")
        self.assertEqual(result["decisions"], [])

    def test_stale_model_snapshot_is_excluded(self):
        model = {"status": "validated", "calibration_passed": True,
                 "generated_at": (NOW - timedelta(days=2)).isoformat(),
                 "predictions": [{"event_id": "abc", "event": "Away @ Home", "commence_time": TIP, "team": "Home", "win_probability": .60}]}
        result = build({"basketball_nba": (odds(), model)}, NOW)
        self.assertEqual(result["status"], "unavailable")
        self.assertEqual(result["decisions"], [])

    def test_future_model_snapshot_is_excluded(self):
        model = {"status": "validated", "calibration_passed": True,
                 "generated_at": (NOW + timedelta(hours=1)).isoformat(),
                 "predictions": [{"event_id": "abc", "event": "Away @ Home", "commence_time": TIP, "team": "Home", "win_probability": .60}]}
        self.assertEqual(build({"basketball_nba": (odds(), model)}, NOW)["decisions"], [])

    def test_empty_feed_reports_unavailable(self):
        result = build({}, NOW)
        self.assertEqual(result["status"], "unavailable")
        self.assertEqual(result["decisions"], [])

    def test_unavailable_odds_do_not_publish(self):
        snapshot = odds()
        snapshot["status"] = "unavailable"
        model = {"status": "validated", "calibration_passed": True, "generated_at": NOW.isoformat(),
                 "predictions": [{"event_id": "abc", "event": "Away @ Home", "commence_time": TIP, "team": "Home", "win_probability": .6}]}
        self.assertEqual(build({"basketball_nba": (snapshot, model)}, NOW)["decisions"], [])

    def test_completed_games_excluded(self):
        expired = odds()
        expired["odds"][0]["commence_time"] = (NOW - timedelta(hours=1)).isoformat()
        self.assertEqual(build({"basketball_nba": (expired, {"generated_at": NOW.isoformat(), "status": "validated", "calibration_passed": True,
                         "predictions": [{"event_id": "abc", "event": "Away @ Home", "commence_time": TIP, "team": "Home", "win_probability": .6}]})}, NOW)["decisions"], [])




class CurrentComparisons(unittest.TestCase):
    def test_exact_join_all_sports_and_quote_expiry(self):
        from scripts.build_model_market_decisions import SPORTS
        for sport in SPORTS:
            row = dict(event_id="abc", event="Away @ Home", commence_time=TIP,
                       team="Home", win_probability=.60, status="RESEARCH_ONLY",
                       home_win_probability=.60, away_win_probability=.40)
            model = dict(sport=sport, generated_at=NOW.isoformat(), predictions=[row],
                         status="validated" if sport=="basketball_nba" else "RESEARCH_ONLY",
                         calibration_passed=sport=="basketball_nba")
            book = odds(sport)
            def decisions():
                return build({sport: (book,model)},NOW)["decisions"]
            self.assertEqual(decisions()[0]["offered_odds"],-110)
            for delta in (-901, 1):
                book["odds"][0]["updated_at"]=(NOW+timedelta(seconds=delta)).isoformat()
                result=decisions()[0]
                self.assertEqual(result["model_probability"],.60)
                self.assertNotIn("offered_odds",result)
                self.assertNotIn("expected_value",result)
            book["odds"][0]["updated_at"]=QUOTE
            for key,value in (("event","Home @ Away"),("commence_time",QUOTE),("event_id","other")):
                old=row[key]
                row[key]=value
                self.assertEqual(decisions(),[])
                row[key]=old
            del model["generated_at"]
            self.assertEqual(decisions(),[])

    def test_football_batch_covers_weekend_without_extra_pages(self):
        import sys
        from pathlib import Path
        from unittest.mock import patch
        with patch.object(sys, "path", [str(Path(__file__).resolve().parent), *sys.path]):
            from fetch_sportsgameodds import window_days
        self.assertEqual(window_days("americanfootball_nfl",True),3)
        self.assertEqual(window_days("basketball_nba",True),1)
        self.assertEqual(window_days("americanfootball_nfl",False),7)


if __name__ == "__main__":
    unittest.main()
