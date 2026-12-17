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
