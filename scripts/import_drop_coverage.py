import json, math
from datetime import datetime, timezone
from pathlib import Path
from urllib.request import urlopen, Request

URL = "https://thedropcoverage.com/data/games.json"
def main():
    now = datetime.now(timezone.utc)
    with urlopen(Request(URL, headers={"User-Agent":"KennySportsLab/1.0"}), timeout=30) as response:
        data = json.load(response)
    games = []
    for row in data["games"]:
        try:
            tip = datetime.fromisoformat(row["start"].replace("Z","+00:00"))
            p,h,a,t = (float(row[k]) for k in ("p_home","pred_home","pred_away","total"))
            if tip <= now or not all(math.isfinite(x) for x in (p,h,a,t)) or not 0 <= p <= 1 or min(h,a)<=0 or abs(h+a-t)>2:
                continue
            games.append(dict(home=row["home"],away=row["away"],tip_utc=tip.isoformat(),home_probability=p,home_margin=h-a,total=t,projected_home=h,projected_away=a,injuries=row.get("out")))
        except (ValueError,TypeError,KeyError,AttributeError):
            continue
    if not games:
        raise RuntimeError("No valid upcoming forecasts; refusing to overwrite prior snapshot")
    path=Path("data/drop_coverage/nba.json")
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_text(json.dumps(dict(source=URL,attribution="https://thedropcoverage.com",retrieved_at=now.isoformat(),forecast_timestamp_verified=False,research_only=True,games=games),indent=2)+"\n")
    print("Imported",len(games),"upcoming forecasts")
if __name__=="__main__":
    main()
