import json, math
from datetime import datetime, timezone
from pathlib import Path
from urllib.request import Request, urlopen
URL="https://shadowcrypts.com/api/predictions?league=nba"
def parse(t): return datetime.fromisoformat(t.replace("Z","+00:00"))
def main():
    now=datetime.now(timezone.utc)
    with urlopen(Request(URL,headers={"User-Agent":"KennySportsLab/1.0","Accept":"application/json"}),timeout=30) as res: data=json.load(res)
    now=datetime.now(timezone.utc)
    stamp=parse(data["generatedAt"])
    if not 0 <= (now-stamp).total_seconds() <= 3600: raise ValueError("Stale source")
    games=[]
    for league in data["leagues"]:
        if league["league"]!="nba": continue
        for g in league["predictions"]:
            if g["state"]!="pre" or parse(g["start"])<=now: continue
            m=g.get("ratingModel") or {}
            p=m.get("homeWinProbability"); s=m.get("homeSpread")
            if not isinstance(p,(int,float)) or not 0<=p<=1 or not isinstance(s,(int,float)) or not math.isfinite(s): continue
            games.append(dict(event_id=g["id"],home=g["home"]["name"],away=g["away"]["name"],tip_utc=g["start"],home_probability=p,home_margin=-s,total=None,market_reference=g.get("market"),factors=g.get("factors"),basis="ratingModel"))
    if not games: raise RuntimeError("No valid forecasts")
    path=Path("data/shadowcrypts/nba.json");path.parent.mkdir(parents=True,exist_ok=True)
    path.write_text(json.dumps(dict(source=URL,generated_at=data["generatedAt"],retrieved_at=now.isoformat(),research_only=True,games=games),indent=2)+"\n")
if __name__=="__main__": main()
