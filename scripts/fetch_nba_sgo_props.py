#!/usr/bin/env python3
"""Parse full-game DK/FD player props from SportsGameOdds. Keep the NBA CLI."""
import json
import os
import sys
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

BOOKS = ("draftkings", "fanduel")
OUTPUT = Path("feed/nba_props.json")

def parse_time(value):
    try:
        d = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        return d if d.tzinfo else None
    except (ValueError, TypeError):
        return None

def price(value):
    try:
        n = int(str(value).strip())
        return n if 100 <= abs(n) < 100000 else None
    except (ValueError, TypeError):
        return None

def player_name(event, entity):
    player = (event.get("players") or {}).get(entity) or {}
    names = player.get("names") or {}
    return names.get("display") or names.get("long") or player.get("name")

# https://sportsgameodds.com/docs/data-types/stats
# Hockey "points" counts goals. Player points require goals + assists.
STATS = {
    "NBA": {"points": "player_points", "rebounds": "player_rebounds",
            "assists": "player_assists", "points+rebounds": "player_points_rebounds",
            "points+assists": "player_points_assists", "rebounds+assists": "player_rebounds_assists",
            "points+rebounds+assists": "player_points_rebounds_assists",
            "pra": "player_points_rebounds_assists", "threePointersMade": "player_threes"},
    "NFL": {"passing_yards": "player_pass_yds", "passing_touchdowns": "player_pass_tds",
            "rushing_yards": "player_rush_yds", "receiving_yards": "player_reception_yds",
            "receiving_receptions": "player_receptions"},
    "NHL": {"points": "player_goals", "goals+assists": "player_points",
            "assists": "player_assists", "shots_onGoal": "player_shots_on_goal"},
}


# Same full-game basketball markets. No separate provider request.
STATS["NCAAB"] = STATS["NBA"].copy()


def normalize(payload, now, league="NBA"):

    if payload.get("success") is not True or not isinstance(payload.get("data"), list):
        raise ValueError("invalid SportsGameOdds response")
    rows = []
    for event in payload["data"]:
        if not isinstance(event, dict) or event.get("leagueID") != league:
            continue
        status = event.get("status") or {}
        start = parse_time(status.get("startsAt"))
        if not start or not now < start <= now + timedelta(days=3) or any(status.get(k) for k in ("started", "ended", "cancelled", "completed")):
            continue
        event_id = event.get("eventID")
        if not event_id:
            continue
        teams = event.get("teams") or {}
        names = {side: (t.get("names") or {}).get("long") or (t.get("names") or {}).get("medium")
                 for side, t in teams.items() if isinstance(t, dict) and side in ("home", "away")}
        label = (names["away"] + " @ " + names["home"]
                 if names.get("away") and names.get("home") else str(event_id))
        for odd in (event.get("odds") or {}).values():
            if not isinstance(odd, dict) or odd.get("periodID") != "game" or odd.get("betTypeID") != "ou" or odd.get("sideID") not in ("over", "under"):
                continue
            market = STATS[league].get(odd.get("statID"))
            if market is None:
                continue
            entity = odd.get("statEntityID")
            if not entity or entity in ("all", "home", "away"):
                continue
            name = player_name(event, entity)
            if not isinstance(name, str) or not name.strip():
                continue
            team_id = event["players"][entity].get("teamID")
            sides = [s for s in names if team_id and teams[s].get("teamID") == team_id]
            if team_id and teams and len(sides) != 1:
                continue
            team = names[sides[0]] if sides else None
            for book in BOOKS:
                q = (odd.get("byBookmaker") or {}).get(book) or {}
                if not isinstance(q, dict):
                    continue
                for quote in [q] + list(q.get("altLines") or []):
                    if not isinstance(quote, dict) or quote.get("available") is not True:
                        continue
                    updated = parse_time(quote.get("lastUpdatedAt") or q.get("lastUpdatedAt"))
                    if not updated or not now-timedelta(hours=2) <= updated <= now:
                        continue
                    try:
                        point = float(quote.get("overUnder"))
                    except (ValueError, TypeError):
                        continue
                    p = price(quote.get("odds"))
                    if (p is None or abs(p) >= 100000 or not 0 < point < (1000 if league == "NFL" else 100)
                            or not (point * 2).is_integer() or isinstance(quote.get("overUnder"), bool)):
                        continue
                    rows.append({"event_id": str(event_id), "event": label, "player_id": str(entity), "team": team, "commence_time": start.isoformat(), "market": "player_points_alternate" if market == "player_points" and quote is not q else market, "player": name, "selection": odd["sideID"].title(), "point": point, "price": p, "bookmaker": book, "updated_at": updated.isoformat()})
    return rows


def prop_line_coverage(rows):
    """Count distinct lines within one capture, keeping each book independent."""
    lines = {book: {} for book in BOOKS}
    for row in rows:
        key = (row["event_id"], row["player_id"], row["market"], row["point"])
        lines[row["bookmaker"]].setdefault(key, set()).add(row["selection"])
    return {
        book: {
            "paired": sum(sides == {"Over", "Under"} for sides in markets.values()),
            "over_only": sum(sides == {"Over"} for sides in markets.values()),
            "under_only": sum(sides == {"Under"} for sides in markets.values()),
        }
        for book, markets in lines.items()
    }


def publish_batch(payload, now, sport, league, root=Path("feed")):
    """Consume the existing events response without another provider request."""
    if league not in STATS:
        return 0
    rows = [r for r in normalize(payload, now, league)
            if r["event"].count(" @ ") == 1 and r["event"].split(" @ ")[0] != r["event"].split(" @ ")[1]]
    if not rows:
        return 0
    path = root / (league.lower() + "_props.json")
    path.parent.mkdir(parents=True, exist_ok=True)
    data = {"source": "sportsgameodds-v2-player-props", "sport": sport, "status": "ok",
            "fetched_at": now.isoformat(), "books": list(BOOKS),
            "markets_requested": sorted(set(STATS[league].values())), "odds": rows}
    if league == "NCAAB":
        data["line_coverage_by_book"] = prop_line_coverage(rows)
    tmp = path.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(data, separators=(",", ":"), allow_nan=False), encoding="utf-8")
    tmp.replace(path)
    return len(rows)

def main():
    key = os.getenv("SPORTSGAMEODDS_API_KEY")
    if not key:
        print("SPORTSGAMEODDS_API_KEY missing; existing feed retained")
        return 2
    now = datetime.now(timezone.utc)
    query = urllib.parse.urlencode({"leagueID": "NBA", "type": "match", "started": "false", "oddsAvailable": "true", "bookmakerID": ",".join(BOOKS), "startsAfter": now.isoformat(), "startsBefore": (now+timedelta(days=3)).isoformat(), "includeAltLines": "true", "limit": "10"})
    request = urllib.request.Request("https://api.sportsgameodds.com/v2/events?" + query, headers={"x-api-key": key, "User-Agent": "KennysSportsLab/1.0"})
    try:
        with urllib.request.urlopen(request, timeout=40) as response:
            payload = json.load(response)
        rows = normalize(payload, now)
    except Exception as exc:
        print("SportsGameOdds NBA props failed:", type(exc).__name__, str(exc)[:120])
        return 1
    if not rows:
        print("SportsGameOdds returned no available fresh DK/FD player points props; existing feed retained")
        return 1
    data = {"sport": "basketball_nba", "source": "sportsgameodds-v2-player-props", "fetched_at": now.isoformat(), "markets_requested": ["player_points", "player_points_alternate", "player_points_rebounds_assists"], "books": list(BOOKS), "odds": rows}
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    tmp = OUTPUT.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(data, separators=(",", ":")), encoding="utf-8")
    tmp.replace(OUTPUT)
    print("Published", len(rows), "SportsGameOdds player points quotes")
    return 0

if __name__ == "__main__":
    sys.exit(main())
