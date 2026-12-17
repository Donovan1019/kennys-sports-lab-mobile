"""Publish ESPN team directories and rosters for the matchup player view."""
import argparse
import concurrent.futures
import json
import time
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path("feed")
PATHS = {
    "NBA": "basketball/nba",
    "NFL": "football/nfl",
    "NHL": "hockey/nhl",
    "NCAAB": "basketball/mens-college-basketball",
    "WNBA": "basketball/wnba",
}
TEAM_FIELDS = ("id", "displayName", "shortDisplayName", "location", "abbreviation", "logos", "color", "alternateColor")
PLAYER_FIELDS = ("id", "displayName", "headshot", "position", "jersey", "lastName")


def get(path):
    url = "https://site.api.espn.com/apis/site/v2/sports/" + path
    for attempt in range(2):
        try:
            with urllib.request.urlopen(url, timeout=20) as response:
                return json.load(response)
        except (OSError, ValueError):
            if attempt:
                raise
            time.sleep(1)


def norm(value):
    return "".join(c for c in str(value).lower() if c.isalnum())


def college_teams(teams, schedule, now):
    names = set()
    for game in schedule.get("current_slate", []):
        if game.get("schedule_source") != "ESPN scoreboard" or not game.get("event_id"):
            continue
        start = datetime.fromisoformat(game["event_start"].replace("Z", "+00:00"))
        if start > now:
            names.update(norm(game[side]) for side in ("away", "home"))
    return [team for team in teams if norm(team["displayName"]) in names]


def other_opponents(teams, schedule, now):
    """Admit only unambiguous schedule IDs outside the primary directory."""
    from collections import defaultdict
    by_name, by_id = defaultdict(set), defaultdict(set)
    for team in teams:
        ident, name = str(team["id"]), norm(team["displayName"])
        by_id[ident].add(name)
        by_name[name].add(ident)
    extra = {}
    for game in schedule.get("current_slate", []):
        if game.get("schedule_source") != "ESPN scoreboard" or not game.get("event_id"):
            continue
        if datetime.fromisoformat(game["event_start"].replace("Z", "+00:00")) <= now:
            continue
        for side in ("home", "away"):
            ident = str(game.get("espn_team_ids", {}).get(side, ""))
            name = norm(game.get(side, ""))
            if not ident.isdigit() or not name or name in ("tbd", "tba"):
                continue
            by_id[ident].add(name)
            by_name[name].add(ident)
            extra[ident] = {"id": ident, "displayName": game[side], "from_schedule": True}
    known = {str(t["id"]) for t in teams}
    return [team for ident, team in extra.items() if ident not in known and len(by_id[ident]) == 1
            and len(by_name[norm(team["displayName"])]) == 1]


def roster(path, team):
    ident = str(team["id"])
    data = get(path + "/teams/" + ident + "/roster")
    returned = data.get("team") or {}
    if str(returned.get("id")) != ident:
        raise ValueError("Unexpected team ID for " + ident)
    if team.get("from_schedule"):
        current = datetime.now(timezone.utc).astimezone(ZoneInfo("America/New_York"))
        season = current.year + int(current.month >= 7)
        if (norm(returned.get("displayName", "")) != norm(team["displayName"])
                or data.get("season", {}).get("year") != season):
            raise ValueError("Unverified college opponent or season for " + ident)
        for key in ("abbreviation", "location", "shortDisplayName", "color", "alternateColor"):
            if returned.get(key):
                team[key] = returned[key]
        logo = returned.get("logo") or ""
        if logo.startswith("https://a.espncdn.com/"):
            team["logos"] = [{"href": logo}]
    players = {}
    for group in data["athletes"]:
        for player in group.get("items", [group]):
            if not player.get("id") or not player.get("displayName"):
                continue
            key = str(player["id"])
            entry = {k: player[k] for k in PLAYER_FIELDS if k in player}
            if key in players and players[key]["displayName"] != entry["displayName"]:
                raise ValueError("Conflicting player identity")
            players[key] = entry
    return {"status": "OK" if players else "UNAVAILABLE", "players": list(players.values())}


def publish(league):
    path = PATHS[league]
    now = datetime.now(timezone.utc)
    suffix = "/teams?groups=50&limit=1000" if league == "NCAAB" else "/teams?limit=1000"
    raw = get(path + suffix)["sports"][0]["leagues"][0]["teams"]
    teams = [x["team"] for x in raw]
    if not teams or len({str(t["id"]) for t in teams}) != len(teams):
        raise ValueError("Empty or ambiguous team directory")
    selected = teams
    if league == "NCAAB":
        schedule = json.loads((ROOT / "basketball_ncaab_line_movement.json").read_text())
        teams.extend(other_opponents(teams, schedule, now))
        selected = college_teams(teams, schedule, now)
        if not selected:
            if schedule.get("current_slate"):
                raise ValueError("No directory matches for the college schedule")
            print("NCAAB has no upcoming games. Retaining previous directory.")
            return
    dest = ROOT / ("team_directory_" + league.lower() + ".json")
    old = json.loads(dest.read_text()) if dest.exists() else {}
    rosters = {}
    # Don't give an old player's number a fresh timestamp on a network failure.
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        futures = {pool.submit(roster, path, t): str(t["id"]) for t in selected}
        for job in concurrent.futures.as_completed(futures):
            ident = futures[job]
            try:
                record = job.result()
            except (OSError, ValueError, KeyError, TypeError) as exc:
                print(league, ident, "UNAVAILABLE", str(exc))
                record = {"status": "UNAVAILABLE", "players": []}
            if not record["players"] and old.get("rosters", {}).get(ident, {}).get("players"):
                raise ValueError("Incomplete roster for " + ident + ". Retaining prior directory.")
            rosters[ident] = record
    count = sum(r["status"] == "OK" for r in rosters.values())
    if not count:
        raise ValueError("All selected rosters unavailable")
    out = {
        "generated_at": now.isoformat(),
        "teams": [{k: t[k] for k in TEAM_FIELDS if k in t} for t in teams],
        "rosters": {str(t["id"]): rosters[str(t["id"])] for t in selected},
    }
    temp = dest.with_suffix(".tmp")
    temp.write_text(json.dumps(out, separators=(",", ":")))
    temp.replace(dest)
    print(league, len(teams), "teams,", count, "of", len(selected), "selected rosters available")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--league", choices=PATHS)
    league = parser.parse_args().league
    failed = []
    for name in [league] if league else PATHS:
        try:
            publish(name)
        except Exception as exc:
            print(name, "UNAVAILABLE", exc)
            failed.append(name)
    if failed:
        raise SystemExit("Retained previous directories for " + ", ".join(failed))


if __name__ == "__main__":
    main()
