import json, math
from datetime import datetime, timezone
from zoneinfo import ZoneInfo
from pathlib import Path
from urllib.request import Request,urlopen
URL="https://basketlog-app.com/api/v1/predictions"
def main():
    now=datetime.now(timezone.utc)
    day=now.astimezone(ZoneInfo("America/New_York")).strftime("%Y%m%d")
    with urlopen(Request(URL+"?date="+day,headers={"User-Agent":"KennySportsLab/1.0","Accept":"application/json"}),timeout=30) as res: data=json.load(res)
    if data["date"]!=day: raise ValueError("Wrong slate")
    games=[]
    for g in data["games"]:
        if g["status"]!="scheduled" or datetime.fromisoformat(g["tipoff"].replace("Z","+00:00"))<=now: continue
        p=float(g["home_win_probability"]); h=float(g["projected_score"]["home"]); a=float(g["projected_score"]["away"])
        if not 0<=p<=1 or not all(math.isfinite(v) and v>0 for v in (h,a)): continue
        games.append(dict(event_id=g["id"],home=g["home"]["name"],away=g["away"]["name"],tip_utc=g["tipoff"],home_probability=p,home_margin=h-a,total=h+a))
    if not games: raise RuntimeError("No valid upcoming games")
    path=Path("data/basketlog/nba.json");path.parent.mkdir(parents=True,exist_ok=True)
    path.write_text(json.dumps(dict(source=URL,attribution="https://basketlog-app.com",license="CC BY 4.0",retrieved_at=now.isoformat(),forecast_timestamp_verified=False,research_only=True,games=games),indent=2)+"\n")
if __name__=="__main__": main()
