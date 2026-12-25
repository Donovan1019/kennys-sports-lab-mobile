"""Conservative NFL weather screening; no uncalibrated projection adjustments."""
from datetime import datetime, timezone
import json
from pathlib import Path

def assess(game, fetched_at, now=None):
    now = now or datetime.now(timezone.utc)
    result = {"event_id": game.get("event_id"), "kickoff": game.get("kickoff"),
              "teams": game.get("teams"), "stadium": game.get("stadium"),
              "projection_adjustment": None, "calibration": "UNVERIFIED", "alerts": []}
    try:
        age = (now - datetime.fromisoformat(fetched_at.replace("Z", "+00:00"))).total_seconds()
        if not 0 <= age <= 6*3600:
            raise ValueError("Forecast stale or timestamp invalid")
        if game.get("status") != "reported":
            raise ValueError("Forecast unavailable")
        kickoff = datetime.fromisoformat(game["kickoff"].replace("Z", "+00:00"))
        if kickoff <= now:
            result.update(status="PASS", reason="Game already started")
            return result
        roof = game.get("roof_status")
        if roof in ("fixed", "closed"):
            result.update(status="COMPLETE", exposure="indoor", alerts=[])
            return result
        if roof != "open":
            raise ValueError("Outdoor exposure not confirmed")
        rows = game["hourly"]
        rows = [r for r in rows if 0 <= (datetime.fromisoformat(r["time_utc"].replace("Z","+00:00"))-kickoff).total_seconds() <= 4*3600]
        if len(rows) < 4:
            raise ValueError("Incomplete game-window forecast")
        wind = max(float(r["wind_speed_10m"]) for r in rows)
        gust = max(float(r["wind_gusts_10m"]) for r in rows)
        cold = min(float(r["temperature_2m"]) for r in rows)
        codes = {int(r["weather_code"]) for r in rows}
        alerts = []
        if wind >= 15 or gust >= 30:
            alerts.append({"condition":"wind", "markets":["passing yards","receiving yards","field goals","game total"], "note":"Review deep-route exposure and short-area target distribution; direction and magnitude not calibrated."})
        if codes & {63,65,67,81,82,95,96,99}:
            alerts.append({"condition":"rain or storm", "markets":["passing efficiency","turnovers","game total"], "note":"Review ball security and field conditions."})
        if codes & {71,73,75,77,85,86}:
            alerts.append({"condition":"snow", "markets":["offensive efficiency","kicking","game total"], "note":"Review surface and accumulation."})
        if cold < 20:
            alerts.append({"condition":"cold", "markets":["passing efficiency","kicking"], "note":"Review team-specific cold-weather history."})
        result.update(status="COMPLETE", exposure="outdoor", alerts=alerts,
                      max_wind_mph=wind,max_gust_mph=gust,min_temperature_f=cold)
    except (ValueError, TypeError, KeyError, AttributeError) as exc:
        result.update(status="UNAVAILABLE", reason=str(exc))
    return result

def main():
    source = json.loads(Path("feed/armchairlogan_weather.json").read_text())
    rows = [assess(g, source.get("fetched_at")) for g in source["games"]]
    Path("feed/nfl_weather_intelligence.json").write_text(json.dumps({
        "generated_at":datetime.now(timezone.utc).isoformat(),
        "source_fetched_at":source.get("fetched_at"),"games":rows}, indent=2))

if __name__ == "__main__":
    main()
