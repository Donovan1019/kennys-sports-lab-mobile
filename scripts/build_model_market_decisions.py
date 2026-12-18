"""Cross-sport independent prediction and pricing decisions; never infer models from odds."""
import json
from datetime import datetime, timezone
from pathlib import Path
from scripts.model_market_pricing import evaluate
from scripts.build_market_edges import timestamp

SPORTS = {
    "americanfootball_nfl": ("nfl_ml_predictions.json", "NFL"),
    "basketball_nba": ("nba_ml_predictions.json", "NBA"),
    "basketball_ncaab": ("ncaab_ml_predictions.json", "NCAAB"),
    "icehockey_nhl": ("nhl_ml_predictions.json", "NHL"),
}


def predictions_for(sport, model):
    result = {}
    if sport == "basketball_nba" and not (model.get("status") == "validated" and model.get("calibration_passed") is True):
        return result
    for row in model.get("predictions", []):
        if not isinstance(row, dict):
            continue
        eid = row.get("event_id")
        if not isinstance(eid, str) or not eid.strip():
            continue
        if sport == "icehockey_nhl":
            if row.get("status") != "RESEARCH_ONLY" or not isinstance(row.get("event"), str) or " @ " not in row["event"]:
                continue
            away, home = row["event"].split(" @ ", 1)
            for team, key in ((away, "away_win_probability"), (home, "home_win_probability")):
                result[(str(eid), team)] = row.get(key)
        elif isinstance(row.get("team"), str):
            result[(str(eid), row.get("team"))] = row.get("win_probability")
    return result


def build(snapshots, now=None):
    now = now or datetime.now(timezone.utc)
    decisions = []
    for sport, (odds, model) in snapshots.items():
        if sport not in SPORTS or not isinstance(odds, dict) or not isinstance(model, dict):
            continue
        if (odds.get("status") != "ok" or odds.get("sport") != sport
                or odds.get("source") not in ("sportsgameodds-v2", "the-odds-api-v4")
                or model.get("sport", sport) != sport
                or model.get("status") not in ("validated", "research_only", "RESEARCH_ONLY")
                or not isinstance(odds.get("odds"), list) or not isinstance(model.get("predictions"), list)):
            continue
        model_time = timestamp(model.get("generated_at"))
        fetched_time = timestamp(odds.get("fetched_at"))
        if any(not t or not 0 <= (now - t).total_seconds() <= 86400 for t in (model_time, fetched_time)):
            continue
        mapping = predictions_for(sport, model)
        # A recycled provider ID or a changed start must not attach an old forecast.
        identities = {}
        for item in model["predictions"]:
            if isinstance(item, dict) and isinstance(item.get("event_id"), str):
                event = item.get("event")
                identities.setdefault(item["event_id"], set()).add((
                    event if isinstance(event, str) else None, timestamp(item.get("commence_time"))))
        for row in odds["odds"]:
            if not isinstance(row, dict) or row.get("market") != "h2h" or row.get("bookmaker") not in ("draftkings", "fanduel"):
                continue
            tip = timestamp(row.get("commence_time"))
            event, eid = row.get("event"), row.get("event_id")
            teams = event.split(" @ ") if isinstance(event, str) else []
            if (not tip or tip <= now or not isinstance(eid, str) or not eid.strip()
                    or row.get("sport", sport) != sport or row.get("player") or row.get("point") is not None
                    or len(teams) != 2 or not all(t.strip() for t in teams) or teams[0] == teams[1]
                    or row.get("selection") not in teams or identities.get(eid) != {(event, tip)}):
                continue
            p = mapping.get((eid, row["selection"]))
            if type(p) not in (int, float) or not 0 < p < 1:
                continue
            price, updated = row.get("price"), timestamp(row.get("updated_at"))
            current = (type(price) in (int, float) and 100 <= abs(price) < 100000 and int(price) == price
                       and updated is not None and updated <= fetched_time and (now-updated).total_seconds() <= 900)
            # Research baselines remain visible as projections, but are never bet-certified.
            validated = sport == "basketball_nba" and model.get("status") == "validated" and model.get("calibration_passed") is True
            result = evaluate(p, row.get("price"), independent_model=True,
                              model_verified=True, event_verified=True,
                              price_verified=current, max_price_age_minutes=15,
                              odds_timestamp=row.get("updated_at"), now=now)
            if validated and result["bet_status"] == "BETTING_READY":
                # A positive point estimate is not a validated robust edge.
                result["bet_status"] = "PROVISIONAL"
                result["reason"] = "Model uncertainty and lineup certification unavailable"
                result.pop("expected_value", None)
                result.pop("edge_probability_points", None)
            if not validated and current and result["model_status"] == "READY":
                result["bet_status"] = "PROVISIONAL"
                result["reason"] = "Independent research projection is not calibrated for betting"
                for field in ("expected_value", "edge_probability_points"):
                    result.pop(field, None)
            decisions.append({"sport": sport, "event_id": row.get("event_id"),
                              "event": row.get("event"), "start_time": row.get("commence_time"),
                              "selection": row.get("selection"), "bookmaker": row.get("bookmaker"),
                              "model_source": model.get("model", model.get("model_version", "independent")),
                              "model_generated_at": model_time.isoformat(),
                              "odds_timestamp": row.get("updated_at") if current else None,
                              "research_only": not validated, **result})
    return {"generated_at": now.isoformat(), "status": "ok" if decisions else "unavailable",
            "reason": None if decisions else "No verified upcoming independent projections",
            "decisions": decisions}


def main():
    root = Path(__file__).resolve().parents[1]
    snapshots = {}
    for sport, (filename, _) in SPORTS.items():
        try:
            odds = json.loads((root / "feed" / (sport + ".json")).read_text())
            model = json.loads((root / "feed" / filename).read_text())
            snapshots[sport] = (odds, model)
        except (OSError, ValueError):
            continue
    output = build(snapshots)
    target = root / "feed" / "model_market_decisions.json"
    target.write_text(json.dumps(output, indent=2) + "\n")
    print("Published", len(output["decisions"]), "independent market comparisons")


if __name__ == "__main__":
    main()
