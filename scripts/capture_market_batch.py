"""Archive fresh paired quotes at their real observation time, then run existing models."""
from datetime import datetime, timezone, timedelta
import json
from pathlib import Path

from scripts.archive_paired_moneylines import append_snapshot
from scripts.audit_odds_integrity import parse_time
from scripts.forecast_ledger import record
from scripts.line_movement_capture import capture
from scripts.market_consensus import summarize
from scripts.market_quality_screen import screen
from scripts.nfl_pregame_research import forecasts as football
from scripts.pregame_research import forecasts as indoor

SPORTS = {"basketball_nba": "nba", "icehockey_nhl": "nhl", "americanfootball_nfl": "nfl",
          "basketball_ncaab": "ncaab"}


def run(sport, root=Path("feed"), now=None):
    league = SPORTS[sport]
    now = now or datetime.now(timezone.utc)

    def read(name):
        path = root / (name + ".json")
        return json.loads(path.read_text()) if path.exists() else {}

    def save(suffix, obj):
        path = root / (sport + "_" + suffix + ".json")
        tmp = path.with_suffix(".tmp")
        tmp.write_text(json.dumps(obj, allow_nan=False, indent=2) + "\n")
        tmp.replace(path)

    feed = read(sport)
    stamp = parse_time(feed.get("fetched_at"))
    if (feed.get("sport") != sport or feed.get("status") != "ok" or not stamp
            or not timedelta(0) <= now - stamp <= timedelta(minutes=15)
            or feed.get("source") not in {"sportsgameodds-v2", "the-odds-api-v4"}):
        return 0
    rows = [r for r in feed.get("odds", []) if isinstance(r, dict) and r.get("sport", sport) == sport
            and r.get("bookmaker") in {"draftkings", "fanduel", "betmgm"} and not r.get("player")
            and (parse_time(r.get("commence_time")) or now) > now]
    identities = {}
    for row in rows:
        identities.setdefault(row.get("event_id"), set()).add((row.get("event"), row.get("commence_time")))
    feed["odds"] = [r for r in rows if len(identities[r.get("event_id")]) == 1]
    pairs = capture(feed, now)
    if pairs:
        archive = read(sport + "_core_movement_archive").get("quotes", [])
        keys = {json.dumps(r, sort_keys=True) for r in archive}
        added = [r for r in pairs if json.dumps(r, sort_keys=True) not in keys]
        if added:
            save("core_movement_archive", {"quotes": archive + added})
    if league == "ncaab":
        return len(pairs)
    paired = append_snapshot(read(sport + "_paired_moneyline_archive"), feed, stamp)
    if not paired.pop("added"):
        return 0
    save("paired_moneyline_archive", paired)
    # Use the current slate only. Never mix old kickoffs or rescheduled events.
    current = {"quotes": [q for q in paired["quotes"] if q["captured_at"] == stamp.isoformat()]}
    market = summarize(current, now)
    save("market_consensus", market)
    save("market_screen", screen(None, market))
    games = read(league + "_completed_games").get("games", [])
    if league == "nfl":
        study = football(games, market, now)
    else:
        holdout = read("nba_backtest").get("chronological_holdout", {})
        scale = holdout.get("logistic_scale") if holdout.get("holdout_pass") is True else None
        study = indoor(sport, games, market, now, scale)
    save("pregame_research", study)
    ledger = record(read(sport + "_forecast_ledger"), study, feed, now)
    if ledger.pop("added"):
        save("forecast_ledger", ledger)
    print(sport, len(current["quotes"]), "paired moneylines,", len(market["events"]),
          "two-book comparisons,", study["forecast_count"], "research forecasts")
    return len(current["quotes"])


if __name__ == "__main__":
    import sys
    run(sys.argv[1])
