"""Offline checks for college matchup and roster publication."""
import json
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch

from scripts import publish_team_directories as dirs
from scripts.line_movement_research import verified_schedule

SPORT = "basketball_ncaab"
NOW = datetime(2026, 12, 17, tzinfo=timezone.utc)
GAME = dict(home="West Owls", away="East Falcons", event_start="2026-12-17T19:00:00Z",
            event_id="espn-1", schedule_source="ESPN scoreboard")
TEAMS = [dict(id="7", displayName="West Owls"), dict(id="8", displayName="East Falcons"),
         dict(id="9", displayName="South Bears")]


class MatchupRefresh(unittest.TestCase):
    def test_schedule_filters_bracket_placeholders(self):
        pending = dict(GAME, home="TBD", away="TBD", event_id="espn-2")
        fixtures = verified_schedule(SPORT, [GAME, pending], "OK", NOW)
        self.assertEqual(fixtures, [GAME])
        self.assertEqual(dirs.college_teams(TEAMS, {"current_slate": fixtures}, NOW), TEAMS[:2])

    def test_reject_invalid_responses(self):
        for changed in [dict(event_id="espn-2"), dict(away="Other College"), dict(home=GAME["away"]),
                        dict(event_start="2026-12-16T19:00:00Z"), dict(schedule_source="unknown")]:
            with self.assertRaises(ValueError):
                verified_schedule(SPORT, [GAME, dict(GAME, **changed)], "OK", NOW)
        with self.assertRaises(ValueError):
            verified_schedule(SPORT, [GAME], "UNAVAILABLE", NOW)
        with patch.object(Path, "exists", return_value=True), patch.object(
            Path, "read_text", return_value=json.dumps({"current_slate": [GAME]})
        ):
            with self.assertRaises(ValueError):
                verified_schedule(SPORT, [], "OK", NOW)

    def test_roster_team_and_number(self):
        player = {"id": "112", "displayName": "Alex West", "jersey": "00", "lastName": "West"}
        body = {"team": TEAMS[0], "athletes": [{"items": [player, player]}]}
        with patch.object(dirs, "get", return_value=body):
            self.assertEqual(dirs.roster("college", TEAMS[0])["players"], [player])
            with self.assertRaises(ValueError):
                dirs.roster("college", TEAMS[1])

    def test_partial_outage_keeps_previous_directory(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(dirs, "ROOT", Path(folder)):
            old = dirs.ROOT / "team_directory_nba.json"
            old.write_text(json.dumps({"rosters": {"7": {"players": [{"id": "112"}]}}}))
            before = old.read_bytes()
            teams = {"sports": [{"leagues": [{"teams": [{"team": t} for t in TEAMS]}]}]}
            with patch.object(dirs, "get", return_value=teams), patch.object(
                dirs, "roster", side_effect=OSError("offline")
            ):
                with self.assertRaises(ValueError):
                    dirs.publish("NBA")
            self.assertEqual(old.read_bytes(), before)


class PlayerGameLogs(unittest.TestCase):
    def setUp(self):
        from scripts.publish_college_stats import recent_games
        self.build = recent_games
        self.player = dict(id="1", displayName="Alex West")
        self.directory = {"rosters": {"7": {"players": [self.player]}}}
        self.rows = []
        self.history = {"games": []}
        for i in range(1, 13):
            day = f"2026-12-{i:02d}"
            self.rows.append(dict(provider="espn-public", provider_player_id="1", canonical_player_id="espn:1",
                                  player_name="Alex West", team_id="7", event_id=str(i), date=day,
                                  statistics={"MIN": "15", "PTS": "9", "REB": "4", "AST": "2", "3PT": "2-4"}))
            self.history["games"].append(dict(event_id=str(i), date=day, teams=[dict(id="7", points=80),
                                                                               dict(id="8", points=78)]))
        self.box = dict(provider="espn-public", rows=self.rows, fetched_at="2026-12-16T19:00:00Z")
        self.audit = dict(status="PASS", errors=[], player_game_rows=12, generated_at="2026-12-16T19:05:00Z")

    def output(self):
        return self.build(self.box, self.audit, self.history, self.directory, NOW)["players"]

    def test_latest_appearances_and_scoring(self):
        games = self.output()[0]["games"]
        self.assertEqual(len(games), 10)
        self.assertEqual(games[0]["date"], "2026-12-12")
        self.assertEqual(games[0]["values"]["PRA"], 15)
        self.assertEqual(games[0]["values"]["Threes"], 2)
        self.rows[-1]["statistics"] = {}
        self.rows[-2]["statistics"]["MIN"] = "0"
        self.rows[-3]["statistics"]["3PT"] = "5-4"
        self.rows[-4]["date"] = "2026-12-17"
        self.rows[-5]["team_id"] = "8"
        self.rows[-6]["player_name"] = "Other"
        self.assertEqual(len(self.output()[0]["games"]), 6)

    def test_bad_audit_identity_or_conflicting_event(self):
        for change in [dict(canonical_player_id="espn:2"), dict(event_id="3", date="2026-12-03")]:
            with patch.dict(self.rows[0], change), self.assertRaises(ValueError):
                self.output()
        with patch.dict(self.audit, {"status": "FAIL"}), self.assertRaises(ValueError):
            self.output()
        self.directory["rosters"]["8"] = {"players": [self.player]}
        self.assertEqual(self.output(), [])


class CollegeOpponents(unittest.TestCase):
    def test_extra_teams_are_unique_and_schedule_scoped(self):
        opponent = dict(GAME, away="North Stars", espn_team_ids={"away": "80", "home": "7"})
        def extras(*games):
            return dirs.other_opponents(TEAMS, {"current_slate": games}, NOW)
        self.assertEqual([r["id"] for r in extras(opponent)], ["80"])
        self.assertEqual(extras(opponent, dict(opponent, away="Other Team")), [])
        self.assertEqual(extras(opponent, dict(opponent, espn_team_ids={"away": "81"})), [])
        self.assertEqual(extras(dict(opponent, away="South Bears")), [])
        self.assertEqual(extras(dict(opponent, schedule_source="unknown")), [])
        self.assertEqual(extras(dict(opponent, event_start="2026-12-15T12:00:00Z")), [])
        self.assertEqual(extras(dict(opponent, espn_team_ids={"away": "../untrusted"})), [])

    def test_extra_rosters_require_identity_and_season(self):
        from zoneinfo import ZoneInfo
        now = datetime.now(ZoneInfo("America/New_York"))
        season = now.year + int(now.month >= 7)
        team = {"id": "80", "displayName": "North Stars", "from_schedule": True}
        body = {"team": dict(team, abbreviation="NS"), "season": {"year": season},
                "athletes": [{"id": "300", "displayName": "Example Player", "jersey": "02"}]}
        with patch.object(dirs, "get", return_value=body):
            self.assertEqual(dirs.roster("test", team)["players"][0]["jersey"], "02")
            self.assertEqual(team["abbreviation"], "NS")
            with patch.dict(body["season"], year=season-1), self.assertRaises(ValueError):
                dirs.roster("test", team)
            with patch.dict(body["team"], displayName="Other"), self.assertRaises(ValueError):
                dirs.roster("test", team)

    def test_odds_join_keeps_espn_identifiers(self):
        from scripts.line_movement_schedule import join_schedule
        fixture = dict(GAME, espn_team_ids={"away": "8", "home": "7"})
        rows = join_schedule([dict(GAME, event_id="provider")], [fixture], lambda *args: {}, SPORT, [], NOW)
        self.assertEqual(rows[0]["event_id"], "provider")
        self.assertEqual(rows[0]["espn_team_ids"], fixture["espn_team_ids"])
