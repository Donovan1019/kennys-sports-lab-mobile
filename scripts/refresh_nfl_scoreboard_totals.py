"""Save pregame NFL totals from the ESPN scoreboard with their source attribution."""
import json
from datetime import datetime, timezone
from pathlib import Path
from urllib.request import urlopen
from zoneinfo import ZoneInfo

now = datetime.now(timezone.utc)
today = now.astimezone(ZoneInfo("America/New_York")).date()
dates = today.strftime("%Y%m%d")
url = "https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?dates=" + dates
with urlopen(url, timeout=25) as response:
    events = json.load(response)["events"]

games = []
for event in events:
    for contest in event.get("competitions", []):
        if contest["status"]["type"]["state"] != "pre":
            continue
        for offer in contest.get("odds", []):
            book = offer.get("provider", {}).get("name")
            line = offer.get("overUnder")
            if book not in ("DraftKings", "FanDuel") or not isinstance(line, (int, float)) or line <= 0:
                continue
            prices = {}
            for side in ("over", "under"):
                selection = offer.get("total", {}).get(side, {}).get("close", {})
                if str(selection.get("line", "")).lower().lstrip("ou") in (str(line), f"{line:g}"):
                    prices[side] = selection.get("odds")
            games.append(dict(id=event["id"], date=event["date"], book=book, line=line, **prices))
if not games:
    raise SystemExit("No named pregame NFL totals returned")
path = Path("feed/nfl_scoreboard_totals.json")
path.write_text(json.dumps({"observed_at": now.isoformat(), "games": games}, indent=2) + "\n")
