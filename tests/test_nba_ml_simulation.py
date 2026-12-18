import datetime as dt
import unittest
from scripts.simulate_nba_ml import build

NOW=dt.datetime(2026,10,30,20,tzinfo=dt.timezone.utc)
def fixture():
    t="2026-10-30T20:00:00+00:00"
    odds={"source":"sportsgameodds-v2","sport":"basketball_nba","status":"ok","fetched_at":t,"odds":[]}
    model={"sport":"basketball_nba","status":"validated","calibration_passed":True,"generated_at":t,"predictions":[]}
    for i in range(5):
        eid="game"+str(i);a="Away"+str(i);h="Home"+str(i)
        model["predictions"] += [{"event_id":eid,"team":h,"win_probability":.75},{"event_id":eid,"team":a,"win_probability":.25}]
        for pred in model["predictions"][-2:]:
            pred.update(event=a+" @ "+h, commence_time="2026-10-31T00:00:00Z")
        for team,price in ((h,-200),(a,180)):
            odds["odds"].append({"market":"h2h","event_id":eid,"event":a+" @ "+h,"selection":team,"price":price,"bookmaker":"draftkings","commence_time":"2026-10-31T00:00:00+00:00","updated_at":t})
    return odds,model
class TestSimulation(unittest.TestCase):
    def test_reproducible_and_fail_closed(self):
        odds,model=fixture();a=build(odds,model,{"checks":{}},NOW,1000);b=build(odds,model,{"checks":{}},NOW,1000)
        self.assertEqual(a,b);self.assertEqual(len(a["games"]),10);self.assertEqual(len(a["parlays"]),4)
        self.assertTrue(all(not p["betting_eligible"] for p in a["parlays"]))
        self.assertTrue(all(len(set(x["event_id"] for x in p["legs"]))==len(p["legs"]) for p in a["parlays"]))
        self.assertTrue(all(p["bookmaker"]=="draftkings" for p in a["parlays"]))
    def test_conservative_scenarios_exclude_longshots(self):
        odds, model = fixture()
        # Simulate an apparently attractive +312 underdog with inflated model EV.
        model["predictions"][0]["win_probability"] = .41
        model["predictions"][1]["win_probability"] = .59
        for row in odds["odds"]:
            if row["event_id"] == "game0":
                row["price"] = 312 if row["selection"] == "Home0" else -396
        result = build(odds, model, {"checks": {}}, NOW, 100)
        self.assertGreater(result["market_divergence_flags"], 0)
        self.assertIn("large_model_market_probability_disagreement", result["blockers"])
        for parlay in result["parlays"]:
            self.assertNotIn("Home0", [leg["team"] for leg in parlay["legs"]])
            self.assertNotIn("Away0", [leg["team"] for leg in parlay["legs"]])
            self.assertTrue(all(next(g for g in result["games"]
                if g["event_id"] == leg["event_id"] and g["team"] == leg["team"]
                and g["bookmaker"] == parlay["bookmaker"])["model_probability"] >= .60
                for leg in parlay["legs"]))

    def test_freshness_and_pair_identity(self):
        for change in ({"updated_at": (NOW-dt.timedelta(seconds=901)).isoformat()},
                       {"updated_at": (NOW+dt.timedelta(seconds=1)).isoformat()},
                       {"price": -90}, {"price": "bad"}, {"price": -105.5},
                       {"bookmaker":"unknown"}, {"sport":"icehockey_nhl"},
                       {"event":"Home0 @ Away0"}, {"commence_time":"2026-10-31T00:01:00Z"}):
            odds,model=fixture()
            odds["odds"][0].update(change)
            result=build(odds,model,{},NOW,100)
            self.assertEqual(len(result["games"]),8,change)
            self.assertFalse(any(x["event_id"]=="game0" for x in result["games"]))
        odds,model=fixture()
        later=NOW+dt.timedelta(seconds=901)
        self.assertEqual(build(odds,model,{},later)["status"],"unavailable")
        model["predictions"]=[]
        self.assertEqual(build(odds,model,{},NOW)["status"],"unavailable")

    def test_second_provider_id_cannot_duplicate_a_matchup(self):
        odds,model=fixture()
        for rows in (odds["odds"],model["predictions"]):
            rows.extend(dict(r,event_id="alias") for r in rows[:2])
        result=build(odds,model,{},NOW,100)
        self.assertTrue(result["parlays"])
        for parlay in result["parlays"]:
            teams=[leg["team"] for leg in parlay["legs"]]
            self.assertEqual(len(teams),len(set(teams)))

    def test_stale_fails_closed(self):
        odds,model=fixture();odds["fetched_at"]="2026-10-01T00:00:00+00:00"
        self.assertEqual(build(odds,model,{},NOW)["status"],"unavailable")
    def test_invalid_model_fails_closed(self):
        odds,model=fixture();model["calibration_passed"]=False
        self.assertEqual(build(odds,model,{},NOW)["games"],[])
class TestHistoricalRisk(unittest.TestCase):
    def test_negative_paper_roi_is_blocked(self):
        odds, model = fixture()
        result = build(odds, model, {"checks": {}}, NOW, 100, historical={
            "status": "research_only", "paper_roi": -0.386712, "paper_selected_events": 26})
        self.assertEqual(result["historical_research"]["paper_selected_events"], 26)
        self.assertIn("negative_historical_paper_roi", result["blockers"])
        self.assertFalse(result["betting_eligible"])

    def test_missing_research_not_fabricated(self):
        odds, model = fixture()
        result = build(odds, model, {"checks": {}}, NOW, 100)
        self.assertNotIn("historical_research", result)
        self.assertNotIn("negative_historical_paper_roi", result["blockers"])

if __name__=="__main__":unittest.main()
