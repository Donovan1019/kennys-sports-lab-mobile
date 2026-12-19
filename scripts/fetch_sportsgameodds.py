#!/usr/bin/env python3
"""SportsGameOdds v2 -> Kenny's canonical pregame DK/FD odds feed.

One page per invocation to conserve event-object credits; UFC deployment trigger. Fail closed on absent
or stale quotes; never use consensus/fair odds as sportsbook prices.
"""
import json
import re
import unicodedata
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

from fetch_nba_sgo_props import publish_batch
from fetch_odds import fresh_rows, upcoming_rows, validate_rows, validate_mma_pairs

LEAGUES = {
    "americanfootball_nfl": "NFL",
    "americanfootball_ncaaf": "NCAAF",
    "basketball_nba": "NBA",
    "basketball_wnba": "WNBA",
    "basketball_ncaab": "NCAAB",
    "baseball_mlb": "MLB",
    "icehockey_nhl": "NHL",
    "mma_mixed_martial_arts": "UFC",
}
BOOKS = ("draftkings", "fanduel")


def american(value):
    try:
        number = int(str(value).strip())
    except (TypeError, ValueError):
        return None
    return number if (100 <= number < 100000 or -100000 < number <= -100) else None


def team_name(event, side):
    obj = event.get("teams", {}).get(side, {})
    if not isinstance(obj, dict):
        return None
    names = obj.get("names") or {}
    return names.get("long") or names.get("medium") or obj.get("teamID")


def normalize(payload, sport, now=None, diagnostics=None):
    now = now or datetime.now(timezone.utc)
    if not isinstance(payload, dict) or payload.get("success") is not True or not isinstance(payload.get("data"), list):
        raise ValueError("Invalid SportsGameOdds response")
    counts = {"events_returned": len(payload["data"]), "matching_league": 0, "upcoming_with_teams": 0, "matching_market": 0, "available_book_quotes": 0, "valid_price_quotes": 0, "eligible_after_time_checks": 0}
    rows = []
    for event in payload["data"]:
        if not isinstance(event, dict) or event.get("leagueID") != LEAGUES[sport]:
            continue
        counts["matching_league"] += 1
        status = event.get("status") or {}
        if status.get("started") or status.get("ended") or status.get("cancelled") or status.get("completed"):
            continue
        event_id = event.get("eventID")
        away, home = team_name(event, "away"), team_name(event, "home")
        kickoff = status.get("startsAt")
        if not all((event_id, away, home, kickoff)):
            continue
        counts["upcoming_with_teams"] += 1
        for odd in (event.get("odds") or {}).values():
            if not isinstance(odd, dict) or odd.get("periodID") not in ("game", "match", "fight") or (sport != "mma_mixed_martial_arts" and odd.get("statID") != "points"):
                continue
            bet_type, side = odd.get("betTypeID"), odd.get("sideID")
            if bet_type == "ml" and side in ("home", "away"):
                market, selection, point_field = "h2h", home if side == "home" else away, None
            elif sport == "mma_mixed_martial_arts":
                continue  # Do not infer totals/props from unverified UFC market identifiers.
            elif bet_type == "sp" and side in ("home", "away"):
                market, selection, point_field = "spreads", home if side == "home" else away, "spread"
            elif bet_type == "ou" and side in ("over", "under") and odd.get("statEntityID") == "all":
                market, selection, point_field = "totals", side.title(), "overUnder"
            else:
                continue
            # A consensus-only line has no sportsbook market to count.
            quotes = odd.get("byBookmaker")
            if not isinstance(quotes, dict) or not any(isinstance(quotes.get(book), dict) for book in BOOKS):
                continue
            counts["matching_market"] += 1
            for book in BOOKS:
                quote = quotes.get(book)
                if not isinstance(quote, dict) or quote.get("available") is not True:
                    continue
                primary = quote
                alternatives = primary.get("altLines") if point_field else None
                for quote in [primary] + (alternatives if isinstance(alternatives,list) else []):
                    if not isinstance(quote,dict) or quote.get("available") is not True:
                        continue
                    counts["available_book_quotes"] += 1
                    price = american(quote.get("odds"))
                    if price is None:
                        continue
                    point = None
                    if point_field:
                        try:
                            point = float(quote[point_field])
                        except (TypeError, ValueError, KeyError):
                            continue
                        if not -10000 < point < 10000:
                            continue
                    counts["valid_price_quotes"] += 1
                    rows.append({
                        "event": away + " @ " + home, "event_id": str(event_id),
                        "commence_time": kickoff, "sport": sport, "market": market,
                        "description": None, "player": None, "selection": selection,
                        "point": point, "price": price, "bookmaker": book,
                        "updated_at": quote.get("lastUpdatedAt") or primary.get("lastUpdatedAt"),
                        **({"alternate": True} if quote is not primary else {}),
                    })
    rows = fresh_rows(upcoming_rows(rows, now), now)
    counts["eligible_after_time_checks"] = len(rows)
    if diagnostics is not None:
        diagnostics.update(counts)
    return rows


def window_days(sport, batch):
    # Friday mornings can be more than 24 hours from the first NFL kickoff.
    # Match the player feed horizon without increasing the one-page batch limit.
    if not batch:
        return 7
    return 3 if sport == "americanfootball_nfl" else 1


MMA = "mma_mixed_martial_arts"


def ufc_query():
    # A single capped page. UFC events do not require team-sport filters.
    # Validate time, actual bookmaker and active card locally before publication.
    return {"leagueID": "UFC", "started": "false", "oddsAvailable": "true", "limit": "24"}


def ufc_problem(error):
    """Report only fixed diagnostic labels. Never log a request, key or response body."""
    try:
        data = json.loads(error.read(4096))
        message = str(data.get("error") or data.get("message") or "").lower()
    except (ValueError, AttributeError, OSError):
        return "UNAVAILABLE"
    labels = []
    for label, words in [
        ("PLAN", ["subscription", "plan", "tier", "upgrade", "access", "entitled", "permission"]),
        ("LEAGUE", ["league", "ufc", "mma"]),
        ("NO_EVENTS", ["no event", "no data", "no match"]),
        ("DATE", ["date", "startsafter", "startsbefore"]),
        ("LIMIT", ["limit", "quota", "usage", "credit"]),
        ("AUTH", ["api key", "apikey", "authorization"]),
        ("BOOK", ["bookmaker"]),
        ("PARAMETER", ["parameter", "invalid", "required", "query", "unsupported"]),
    ]:
        if any(word in message for word in words):
            labels.append(label)
    return "_".join(labels) or "UNAVAILABLE"


def ufc_pairs(rows, card, now):
    def name(value):
        plain = unicodedata.normalize("NFKD", str(value or "")).lower()
        return re.sub("[^a-z0-9]", "", plain)

    def instant(value):
        try:
            dt = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
            return dt if dt.tzinfo else None
        except ValueError:
            return None

    stamp = instant(card.get("generated_at"))
    if card.get("sport") != "UFC" or not stamp or not timedelta(0) <= now-stamp <= timedelta(hours=24):
        return []
    groups = {}
    for row in rows:
        start, updated = instant(row.get("commence_time")), instant(row.get("updated_at"))
        if not start or start <= now or not updated or not timedelta(0) <= now-updated <= timedelta(minutes=15):
            continue
        if row.get("bookmaker") not in BOOKS or row.get("market") != "h2h" or not row.get("event_id"):
            continue
        sides = {name(x) for x in row.get("event", "").split(" @ ")}
        if len(sides) != 2 or "" in sides or name(row.get("selection")) not in sides:
            continue
        matches = [f for f in card.get("fights", []) if f.get("id") and
                   {name(f.get("red")), name(f.get("blue"))} == sides and
                   (t := instant(f.get("start_time"))) and t > now and
                   abs(t-start) <= timedelta(minutes=90)]
        if len(matches) != 1:
            continue
        key = (matches[0]["id"], row["bookmaker"], row["event_id"], start)
        groups.setdefault(key, []).append(row)
    return [row for pair in groups.values() if len(pair) == 2 and
            len({name(r["selection"]) for r in pair}) == 2 for row in pair]


def main():
    key = os.getenv("SPORTSGAMEODDS_API_KEY")
    sport = os.getenv("ODDS_SPORT", "basketball_nba")
    requested = set(os.getenv("ODDS_MARKETS", "h2h").split(","))
    if sport == "mma_mixed_martial_arts" and requested != {"h2h"}:
        print("SportsGameOdds UFC: only verified two-fighter h2h supported")
        return 2
    if not key or sport not in LEAGUES or not requested or not requested <= {"h2h", "spreads", "totals"}:
        print("SportsGameOdds: missing key, unsupported league or markets")
        return 2
    now = datetime.now(timezone.utc)
    batch = os.getenv("SGO_BATCH") == "true" and LEAGUES[sport] in ("NBA", "NFL", "NHL", "NCAAB")
    params = urllib.parse.urlencode(ufc_query() if sport == MMA else {
        "leagueID": LEAGUES[sport], "type": "match", "started": "false",
        "oddsAvailable": "true", "bookmakerID": ",".join(BOOKS),
        "startsAfter": now.isoformat(), "startsBefore": (now + timedelta(days=window_days(sport, batch))).isoformat(),
        "limit": "24" if batch else "100", "includeAltLines": "true" if batch else "false",
    })
    req = urllib.request.Request(
        "https://api.sportsgameodds.com/v2/events?" + params,
        headers={"x-api-key": key, "User-Agent": "KennysSportsLab/1.0"},
    )
    try:
        with urllib.request.urlopen(req, timeout=25) as response:
            payload = json.load(response)
    except urllib.error.HTTPError as error:
        if sport == MMA:
            print(f"::warning::UFC odds unavailable (HTTP {error.code}, {ufc_problem(error)}). Prior snapshot retained.")
        else:
            print("SportsGameOdds HTTP", error.code, "- existing snapshot retained")
        return 1
    except (OSError, ValueError) as error:
        print("SportsGameOdds request failed:", type(error).__name__)
        return 1
    now = datetime.now(timezone.utc)
    if os.getenv("SGO_PLAYER_PROPS") == "true" and LEAGUES[sport] in ("NBA", "NFL", "NHL", "NCAAB"):
        try:
            count = publish_batch(payload, now, sport, LEAGUES[sport])
            print(sport, "fresh player quotes:", count)
            if not count:
                print("::warning::No supported fresh player quotes. Prior snapshot preserved.")
        except (KeyError, ValueError, TypeError, AttributeError) as exc:
            print("::warning::Player feed rejected, retaining prior snapshot:", type(exc).__name__)
    try:
        diagnostics = {}
        rows = [row for row in normalize(payload, sport, now, diagnostics) if row["market"] in requested]
        print("SportsGameOdds diagnostic counts:", json.dumps(diagnostics, sort_keys=True), "requested_market_rows:", len(rows))
    except (ValueError, TypeError, KeyError) as error:
        print("SportsGameOdds normalization rejected:", type(error).__name__)
        return 1
    if sport == MMA:
        try:
            card = json.loads(Path("feed/ufc_research.json").read_text())
            rows = ufc_pairs(rows, card, now)
            print("UFC exact fresh sportsbook pairs:", len(rows)//2)
        except (OSError, ValueError, TypeError, AttributeError):
            print("::warning::UFC schedule unverified. Retained old odds without updating their timestamp.")
            return 1
    if not rows or not validate_rows(rows, sport, now) or (sport == "mma_mixed_martial_arts" and not validate_mma_pairs(rows, now)):
        print("SportsGameOdds: no eligible fresh pregame DK/FD quotes; existing snapshot retained")
        return 1
    output = {
        "source": "sportsgameodds-v2", "status": "ok", "sport": sport,
        "markets_requested": sorted(requested), "fetched_at": now.isoformat(),
        "odds": rows,
    }
    # Keep alternates out of primary-line consensus and movement feeds.
    if batch:
        Path("data/ladder_checks").mkdir(parents=True,exist_ok=True)
        Path("data/ladder_checks",sport+"_alts.json").write_text(json.dumps(
            dict(output,odds=[row for row in rows if row.get("alternate")])))
        output["odds"] = [row for row in rows if not row.get("alternate")]
        if not output["odds"]:
            return 1
    path = Path("feed") / (sport + ".json")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(output, indent=2) + "\n", encoding="utf-8")
    if sport != "mma_mixed_martial_arts" and os.getenv("SGO_SKIP_LATEST") != "true":
        Path("feed/latest.json").write_text(json.dumps(output, indent=2) + "\n", encoding="utf-8")
    print("SportsGameOdds: published", len(rows), "fresh DK/FD quotes")
    return 0


if __name__ == "__main__":
    sys.exit(main())
