"""Offline replay of the collection, archive and homepage quote paths."""
import json
from datetime import datetime, timedelta, timezone
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from scripts.capture_market_batch import run
from scripts.fetch_nba_sgo_props import publish_batch
from scripts.normalize_sportsbook_quotes import normalize
from scripts.three_sport_pipeline_health import audit
from scripts.convert_ncaab_sgo_odds import convert

NOW = datetime(2026, 12, 17, 22, tzinfo=timezone.utc)
START = (NOW + timedelta(hours=2)).isoformat()


def fixture(sport="basketball_nba"):
    return dict(sport=sport, source="sportsgameodds-v2", status="ok", fetched_at=NOW.isoformat(),
                odds=[dict(event="Visitors @ Hosts", event_id="one", selection=s, market="h2h",
                           bookmaker=b, price=-110, commence_time=START, updated_at=NOW.isoformat())
                      for s in ("Visitors", "Hosts") for b in ("draftkings", "fanduel")])


def prop(league, stat):
    quote = dict(available=True, odds="-112", overUnder="2.5", lastUpdatedAt=NOW.isoformat())
    line = dict(statID=stat, statEntityID="p", periodID="game", betTypeID="ou", sideID="over",
                byBookmaker={"draftkings": quote})
    return {"success": True, "data": [dict(leagueID=league, eventID="one", status=dict(startsAt=START),
            players={"p": dict(name="Player", teamID="A")}, odds={"odd": line},
            teams={"away": dict(teamID="A", names={"long": "Visitors"}),
                   "home": dict(teamID="H", names={"long": "Hosts"})})]}


class Availability(unittest.TestCase):
    def test_prop_types_and_preservation(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            for league, sport, stat, expected in [
                ("NCAAB", "basketball_ncaab", "points", "player_points"),
                ("NBA", "basketball_nba", "rebounds", "player_rebounds"),
                ("NFL", "americanfootball_nfl", "passing_yards", "player_pass_yds"),
                ("NHL", "icehockey_nhl", "goals+assists", "player_points"),
                ("NHL", "icehockey_nhl", "points", "player_goals"),
                ("NHL", "icehockey_nhl", "shots_onGoal", "player_shots_on_goal")]:
                d = prop(league, stat)
                self.assertEqual(publish_batch(d, NOW, sport, league, root), 1)
                dest = root / (league.lower() + "_props.json")
                before = dest.read_text()
                row = json.loads(before)["odds"][0]
                self.assertEqual((row["event"], row["team"], row["market"]), ("Visitors @ Hosts", "Visitors", expected))
                d["data"][0]["players"]["p"]["teamID"] = "other"
                self.assertEqual(publish_batch(d, NOW, sport, league, root), 0)
                self.assertEqual(publish_batch(prop(league, stat), NOW + timedelta(hours=3), sport, league, root), 0)
                self.assertEqual(dest.read_text(), before)

    def test_sgo_joins_only_fresh_exact_market_contracts(self):
        feed = fixture()
        self.assertEqual(normalize({"NBA": feed}, NOW)["counts"]["NBA"], 4)
        for k, v in (("sport", "basketball_ncaab"), ("selection", "Other"), ("point", 2.5), ("player","Player")):
            bad = fixture()
            bad["odds"][0][k] = v
            self.assertEqual(normalize({"NBA": bad}, NOW)["counts"]["NBA"], 3)
        self.assertEqual(normalize({"NBA": feed}, NOW + timedelta(minutes=16))["quotes"], [])

    def test_archive_is_idempotent_and_requires_independent_books(self):
        for sport in ["basketball_nba", "americanfootball_nfl", "icehockey_nhl"]:
            with TemporaryDirectory() as tmp:
                root = Path(tmp)
                path = root / (sport + ".json")
                path.write_text(json.dumps(fixture(sport)))
                self.assertEqual(run(sport, root, NOW), 2)
                self.assertEqual(run(sport, root, NOW + timedelta(seconds=2)), 0)
                self.assertEqual(run(sport, root, NOW + timedelta(hours=3)), 0)
                market = json.loads((root / (sport + "_market_consensus.json")).read_text())
                self.assertEqual(market["events_with_2plus_books"], 1)
                self.assertEqual(market["events"][0]["home_consensus_no_vig"], 0.5)
                self.assertIn("no_dated_forecasts", next(s for s in audit(root, NOW)["sports"] if s["sport"]==sport)["issues"])

    def test_wrong_sides_and_mismatched_lines(self):
        d = fixture("basketball_ncaab")
        for x in d["odds"]:
            x.update(market="spreads", point=3.5, sport=d["sport"])
        with self.assertRaises(ValueError):
            convert(d, NOW)
        for x in d["odds"]:
            if x["selection"] == "Hosts":
                x.update(point=-3.5)
        self.assertEqual(len(convert(d, NOW)["events"]), 1)
