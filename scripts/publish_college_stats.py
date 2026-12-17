"""Extract recent verified college appearances for the mobile player view."""
import json
import re
from collections import defaultdict
from datetime import date, datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

EAST = ZoneInfo("America/New_York")
FEED = Path("feed")
DATA = Path("data")


def values(stats):
    if not all(str(stats.get(key, "")).isdigit() for key in ("MIN", "PTS", "REB", "AST")):
        return None
    minutes, pts, reb, ast = [int(stats[key]) for key in ("MIN", "PTS", "REB", "AST")]
    shooting = re.fullmatch(r"(\d+)-(\d+)", str(stats.get("3PT", "")))
    if not minutes or not shooting:
        return None
    made, attempts = map(int, shooting.groups())
    if made > attempts or 3 * made > pts:
        return None
    return dict(Points=pts, Rebounds=reb, Assists=ast, Threes=made, PRA=pts + reb + ast, Minutes=minutes)


def recent_games(box, audit, history, directory, now):
    if (audit.get("status") != "PASS" or audit.get("errors") or box.get("provider") != "espn-public"
            or audit.get("player_game_rows") != len(box["rows"])
            or not datetime.fromisoformat(box["fetched_at"]) <= datetime.fromisoformat(audit["generated_at"]) <= now):
        raise ValueError("Missing or mismatched college box score audit")
    teams = defaultdict(set)
    for team_id, team in directory["rosters"].items():
        for player in team.get("players", []):
            teams[str(player["id"])].add((str(team_id), player["displayName"]))
    eligible = {pid: next(iter(ids)) for pid, ids in teams.items() if len(ids) == 1}
    completed = {str(g["event_id"]): (g["date"], {str(t["id"]) for t in g["teams"]})
                 for g in history["games"] if len(g.get("teams", [])) == 2
                 and all(isinstance(t.get("points"), (int, float)) for t in g["teams"])}
    today = now.astimezone(EAST).date()
    season = date(today.year if today.month >= 7 else today.year - 1, 7, 1)
    seen = set()
    games = defaultdict(list)
    for row in box["rows"]:
        pid, team = str(row["provider_player_id"]), str(row["team_id"])
        if eligible.get(pid) != (team, row["player_name"]):
            continue
        eid = str(row["event_id"])
        day = row["date"]
        if not season.isoformat() <= day < today.isoformat():
            continue
        if (row["canonical_player_id"] != "espn:" + pid or row["provider"] != "espn-public"
                or eid not in completed or day != completed[eid][0] or team not in completed[eid][1]
                or (eid, pid) in seen):
            raise ValueError("Conflicting player, team or completed game identity")
        seen.add((eid, pid))
        stats = values(row.get("statistics") or {})
        if stats:
            games[pid].append(dict(date=day, event_id=eid, values=stats))
    players = []
    for pid, rows in sorted(games.items()):
        team, name = eligible[pid]
        rows.sort(key=lambda r: (r["date"], r["event_id"]), reverse=True)
        players.append(dict(id=pid, name=name, team_id=team, games=rows[:10]))
    return dict(source="ESPN college box scores", fetched_at=box["fetched_at"],
                season_start=season.isoformat(), research_only=True, players=players)


def publish():
    def read(path):
        return json.loads(path.read_text())
    result = recent_games(read(DATA / "ncaab_player_boxscores.json"), read(DATA / "ncaab_player_integrity.json"),
                          read(DATA / "ncaab_espn_history.json"), read(FEED / "team_directory_ncaab.json"),
                          datetime.now(timezone.utc))
    target = FEED / "ncaab_player_stats.json"
    if not result["players"] and target.exists() and read(target).get("season_start") == result["season_start"]:
        raise ValueError("No verified appearances. Retaining prior player snapshot.")
    tmp = target.with_suffix(".tmp")
    tmp.write_text(json.dumps(result, separators=(",", ":")) + "\n")
    tmp.replace(target)
    print(len(result["players"]), "college players with verified appearances")


if __name__ == "__main__":
    publish()
