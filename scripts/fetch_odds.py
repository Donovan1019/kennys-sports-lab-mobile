#!/usr/bin/env python3
"""Manual, free-quota odds snapshot publisher. API key stays in GitHub Actions secrets."""
import json, os, sys, urllib.parse, urllib.request, urllib.error
from datetime import datetime, timezone, timedelta
from pathlib import Path

SPORTS={"basketball_wnba","americanfootball_nfl","americanfootball_ncaaf","basketball_nba","basketball_ncaab","baseball_mlb","icehockey_nhl","soccer_epl","mma_mixed_martial_arts"}
MARKETS={"h2h","spreads","totals"}
BOOKS = ("fanduel", "draftkings", "betmgm")
PROP_MARKETS={"player_pass_yds","player_pass_tds","player_rush_yds","player_reception_yds","player_receptions","player_anytime_td"}
def validate_rows(rows, sport, now=None):
    """Reject empty or stale NFL moneyline responses before overwriting saved data."""
    if sport != "americanfootball_nfl":
        return True
    now = now or datetime.now(timezone.utc)
    for row in rows:
        if row.get("market") != "h2h" or row.get("bookmaker") not in BOOKS:
            continue
        try:
            kickoff = datetime.fromisoformat(row["commence_time"].replace("Z", "+00:00"))
            updated = datetime.fromisoformat(row["updated_at"].replace("Z", "+00:00"))
            if kickoff.tzinfo is None or updated.tzinfo is None:
                continue
            if kickoff <= now or updated > now + timedelta(minutes=2):
                continue
            if now - updated > timedelta(hours=8):
                continue
            if not isinstance(row.get("price"), (int, float)):
                continue
            return True
        except (ValueError, TypeError, AttributeError, KeyError):
            continue
    return False

def fresh_rows(rows, now=None, max_age_hours=8):
    """Retain only valid recent pregame supported sportsbook sportsbook quotes."""
    now = now or datetime.now(timezone.utc)
    fresh = []
    for row in rows:
        if row.get("bookmaker") not in BOOKS:
            continue
        try:
            kickoff = datetime.fromisoformat(str(row["commence_time"]).replace("Z", "+00:00"))
            quote = datetime.fromisoformat(str(row["updated_at"]).replace("Z", "+00:00"))
            if kickoff.tzinfo is None or quote.tzinfo is None:
                continue
            if kickoff <= now or quote > now + timedelta(minutes=2):
                continue
            if now - quote > timedelta(hours=max_age_hours):
                continue
            price = row.get("price")
            if isinstance(price, bool) or not isinstance(price, (int, float)):
                continue
            if not (-100000 < price <= -100 or 100 <= price < 100000):
                continue
            fresh.append(row)
        except (ValueError, TypeError, AttributeError, KeyError, OverflowError):
            continue
    return fresh

def upcoming_rows(rows, now=None):
    """Keep only selections for future events with timezone-aware kickoff times."""
    now = now or datetime.now(timezone.utc)
    filtered = []
    for row in rows:
        try:
            kickoff = datetime.fromisoformat(str(row.get("commence_time", "")).replace("Z", "+00:00"))
            if kickoff.tzinfo is not None and kickoff > now:
                filtered.append(row)
        except (ValueError, TypeError, AttributeError):
            continue
    return filtered

def validate_mma_pairs(rows, now=None):
    """Require a complete same-book, two-fighter pre-fight MMA moneyline market."""
    if not rows:
        return False
    now = now or datetime.now(timezone.utc)
    groups = {}
    for row in fresh_rows(upcoming_rows(rows, now), now, max_age_hours=0.25):
        if row.get("market") != "h2h" or not row.get("event_id"):
            continue
        key = (str(row["event_id"]), row["bookmaker"])
        groups.setdefault(key, set()).add(str(row.get("selection") or "").strip().casefold())
    return any(len(selections) == 2 and "" not in selections for selections in groups.values())

def main():
    key=os.environ.get("THE_ODDS_API_KEY")
    if not key:
        print("THE_ODDS_API_KEY missing: configure Actions repository secret.")
        return 2
    sport=os.getenv("ODDS_SPORT","americanfootball_nfl")
    markets=os.getenv("ODDS_MARKETS","h2h")
    if sport not in SPORTS or not set(markets.split(",")).issubset(MARKETS):
        print("Unsupported sport or market selection");return 2
    if set(markets.split(",")) & PROP_MARKETS:
        print("Player props require event-level endpoint and separate credit accounting; no unsupported request sent")
        return 2
    params=urllib.parse.urlencode({"apiKey":key,"regions":"us","bookmakers":",".join(BOOKS),"markets":markets,"oddsFormat":"american"})
    req=urllib.request.Request("https://api.the-odds-api.com/v4/sports/"+sport+"/odds?"+params,headers={"User-Agent":"KennysSportsLab/1.0"})
    try:
        with urllib.request.urlopen(req,timeout=30) as response:
            events=json.load(response)
            remaining=response.headers.get("x-requests-remaining")
    except urllib.error.HTTPError as err:
        print("Odds provider returned HTTP",err.code,"(no snapshot published)")
        return 1
    except Exception as err:
        print("Odds provider unavailable:",type(err).__name__)
        return 1
    if remaining is not None:
        try:
            if int(remaining) <= 0:
                print("Odds provider reports quota exhausted after this request; no further requests should be scheduled until reset")
        except (ValueError, TypeError):
            print("Odds provider remaining quota header could not be parsed")
    if not isinstance(events,list):
        print("Unexpected API response");return 1
    rows=[]
    for event in events:
        for book in event.get("bookmakers",[]):
            if book.get("key") not in BOOKS:continue
            for market in book.get("markets",[]):
                for outcome in market.get("outcomes",[]):
                    rows.append({"event":str(event.get("away_team",""))+" @ "+str(event.get("home_team","")),"event_id":event.get("id"),"commence_time":event.get("commence_time"),"sport":sport,"market":market.get("key"),"description":outcome.get("description"),"player":outcome.get("description"),"selection":outcome.get("name"),"point":outcome.get("point"),"price":outcome.get("price"),"bookmaker":book.get("key"),"updated_at":market.get("last_update") or book.get("last_update")})
    if not rows:
        print("Odds response contains no supported sportsbook selections; existing snapshot retained")
        return 1
    rows = upcoming_rows(rows)
    if not rows:
        print("Odds response has no upcoming events; existing snapshot retained")
        return 1
    rows = fresh_rows(rows)
    if not rows:
        print("Odds response has no fresh valid pregame supported sportsbook quotes; existing snapshot retained")
        return 1
    if sport == "mma_mixed_martial_arts" and not validate_mma_pairs(rows):
        print("MMA odds response lacks a fresh complete same-book two-fighter moneyline; existing snapshot retained")
        return 1
    if not validate_rows(rows, sport):
        print("NFL odds response has no fresh pregame supported sportsbook moneylines; existing snapshot retained")
        return 1
    output={"source":"the-odds-api-v4","status":"ok","sport":sport,"markets_requested":markets.split(","),"fetched_at":datetime.now(timezone.utc).isoformat(),"remaining_credits":remaining,"odds":rows}
    path=Path("feed") / ("ladder_mma.json" if sport=="mma_mixed_martial_arts" and os.getenv("LADDER_MMA")=="true" else sport+".json")
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_text(json.dumps(output,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    if sport != "mma_mixed_martial_arts" and os.getenv("SGO_SKIP_LATEST")!="true":
        Path("feed/latest.json").write_text(json.dumps(output,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    print("Saved",len(rows),"selections. Remaining free credits:",remaining)
    return 0
if __name__=="__main__":sys.exit(main())
