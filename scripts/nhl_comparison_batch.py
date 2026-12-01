import json, os, urllib.request, datetime, pathlib, math
from zoneinfo import ZoneInfo
ROOT=pathlib.Path("data")
NOW=datetime.datetime.now(datetime.timezone.utc)
DAY=NOW.astimezone(ZoneInfo("America/New_York")).date().isoformat()
def get(url):
    with urllib.request.urlopen(urllib.request.Request(url,headers={"User-Agent":"KSL comparison/1.0"}),timeout=30) as r:
        return json.load(r)
def write(path,data):
    path.parent.mkdir(parents=True,exist_ok=True)
    tmp=path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data,indent=2,allow_nan=False)+"\n")
    tmp.replace(path)
def puckcast():
    key=os.environ.get("PUCKAPI_API_KEY")
    if not key: raise ValueError("PUCKAPI_API_KEY secret missing")
    req=urllib.request.Request("https://mcp.puckapi.com/v1/get_predictions",data=b"{}",headers={"Content-Type":"application/json","x-api-key":key},method="POST")
    with urllib.request.urlopen(req,timeout=30) as response:
        d=json.load(response)["data"]
    rows=[]
    for g in d["games"]:
        if g["gameDate"]!=DAY: continue
        p=float(g["homeWinProb"]); q=float(g["awayWinProb"])
        if not (0<=p<=1 and 0<=q<=1 and abs(p+q-1)<0.001): raise ValueError("Invalid PuckCast probabilities")
        rows.append({"id":g["gameId"],"home":g["homeTeam"],"away":g["awayTeam"],"home_probability":p,"grade":g.get("grade")})
    return {"updated_at":d["generatedAt"],"model_version":d.get("modelVersion"),"games":rows}
def public_predictions(provider,games):
    import re
    from html.parser import HTMLParser
    class Plain(HTMLParser):
        def __init__(self): super().__init__(); self.parts=[]; self.skip=0
        def handle_starttag(self,tag,attrs):
            if tag in ("script","style"): self.skip+=1
        def handle_endtag(self,tag):
            if tag in ("script","style"): self.skip=max(0,self.skip-1)
        def handle_data(self,data):
            if not self.skip: self.parts.append(data)
    url={"puckpreview":"https://puckpreview.com/games/"+DAY+"/","valuepuck":"https://valuepuck.com/","dimers":"https://www.dimers.com/nhl/predictions"}[provider]
    with urllib.request.urlopen(urllib.request.Request(url,headers={"User-Agent":"KSL comparison/1.0"}),timeout=30) as response:
        parser=Plain(); parser.feed(response.read().decode("utf-8"))
    s=" ".join(" ".join(parser.parts).split())
    names={"ANA":"Ducks","BOS":"Bruins","BUF":"Sabres","CAR":"Hurricanes","CBJ":"Blue Jackets","CGY":"Flames","CHI":"Blackhawks","COL":"Avalanche","DAL":"Stars","DET":"Red Wings","EDM":"Oilers","FLA":"Panthers","LAK":"Kings","MIN":"Wild","MTL":"Canadiens","NJD":"Devils","NSH":"Predators","NYI":"Islanders","NYR":"Rangers","OTT":"Senators","PHI":"Flyers","PIT":"Penguins","SEA":"Kraken","SJS":"Sharks","STL":"Blues","TBL":"Lightning","TOR":"Maple Leafs","UTA":"Mammoth","VAN":"Canucks","VGK":"Golden Knights","WPG":"Jets","WSH":"Capitals"}
    date=NOW.astimezone(ZoneInfo("America/New_York")).strftime("%b %d").replace(" 0"," ")
    if date not in s: raise ValueError("Source date not found")
    if provider=="valuepuck":
        m=re.search(r"Today\s+"+re.escape(date)+r"\b(.*?)(?:Tomorrow|All predictions|Who Will Score|$)",s,re.I)
        if not m: raise ValueError("Today's section missing")
        s=m.group(1)
    rows=[]
    for gid,g in games.items():
        a,h=g["away"],g["home"]
        if provider=="puckpreview":
            pattern=r"\b"+re.escape(names[a])+r"\s+"+re.escape(names[h])+r"\s+(\d+(?:\.\d+)?)\s*%\s*(\d+(?:\.\d+)?)\s*%\s*"+a+r"\b"
        elif provider=="dimers":
            pattern=r"\b"+re.escape(names[a])+r"\s*(\d+(?:\.\d+)?)%\s+(?:\d+¢|[+-]\d+)\s*"+re.escape(names[h])+r"\s*(\d+(?:\.\d+)?)%"
        else:
            pattern=r"\b"+a+r"\s+\d{1,2}:\d{2}\s*(?:AM|PM)\s*@\s*"+h+r"\s*(\d+(?:\.\d+)?)\s*%\s*prediction\s*(\d+(?:\.\d+)?)\s*%"
        pairs=set(re.findall(pattern,s,re.I))
        if len(pairs)!=1: continue
        x,y=map(float,next(iter(pairs)))
        if abs(x+y-100)>0.11: continue
        rows.append({"id":gid,"away":a,"home":h,"home_probability":y/(x+y)})
    if not rows: raise ValueError("No validated public prediction rows")
    return {"updated_at":NOW.isoformat(),"games":rows}
def kennys(games):
    doc=json.loads(pathlib.Path("feed/nhl_ml_predictions.json").read_text())
    names=dict(zip("ANA BOS BUF CAR CBJ CGY CHI COL DAL DET EDM FLA LAK MIN MTL NJD NSH NYI NYR OTT PHI PIT SEA SJS STL TBL TOR UTA VAN VGK WPG WSH".split(),"Ducks|Bruins|Sabres|Hurricanes|Blue Jackets|Flames|Blackhawks|Avalanche|Stars|Red Wings|Oilers|Panthers|Kings|Wild|Canadiens|Devils|Predators|Islanders|Rangers|Senators|Flyers|Penguins|Kraken|Sharks|Blues|Lightning|Maple Leafs|Mammoth|Canucks|Golden Knights|Jets|Capitals".split("|")))
    rows=[]
    for g in games.values():
        matches=[]
        for p in doc["predictions"]:
            teams=p.get("event","").split(" @ ")
            if len(teams)!=2 or not teams[0].endswith(" "+names[g["away"]]) or not teams[1].endswith(" "+names[g["home"]]): continue
            delta=abs((datetime.datetime.fromisoformat(p["commence_time"].replace("Z","+00:00"))-datetime.datetime.fromisoformat(g["start"].replace("Z","+00:00"))).total_seconds())
            if delta<=1800 and p.get("status")=="RESEARCH_ONLY": matches.append(p)
        if len(matches)==1:
            p=matches[0]
            rows.append({"id":g["id"],"away":g["away"],"home":g["home"],"home_probability":p["home_win_probability"],"simulation_iterations":p.get("simulation_iterations"),"simulation_home_probability":p.get("simulation_home_probability"),"calibration_status":p.get("calibration_status"),"goalie_status":p.get("goalie_status")})
    return {"updated_at":doc["generated_at"],"games":rows}
def main():
    schedule=get("https://api-web.nhle.com/v1/score/"+DAY)
    games={str(g["id"]):{"id":str(g["id"]),"away":g["awayTeam"]["abbrev"],"home":g["homeTeam"]["abbrev"],"start":g["startTimeUTC"],"state":g["gameState"],"away_score":g["awayTeam"].get("score"),"home_score":g["homeTeam"].get("score"),"models":{}} for g in schedule["games"]}
    archive=ROOT/"nhl_comparison_history"
    previous=archive/(DAY+".json")
    if not previous.exists(): previous=ROOT/"nhl_comparison.json"
    if previous.exists():
        old=json.loads(previous.read_text())
        if old.get("date")==DAY:
            for row in old["games"]:
                if row["id"] in games and row["home"]==games[row["id"]]["home"] and row["away"]==games[row["id"]]["away"]:
                    games[row["id"]]["models"]=row["models"]
    status={}
    for provider in ("puckcast","puckpreview","valuepuck","moneypuck","dimers","kennys"):
        path=ROOT/provider/"nhl.json"
        try:
            doc=kennys(games) if provider=="kennys" else puckcast() if provider=="puckcast" and games else public_predictions(provider,games) if provider in ("puckpreview","valuepuck","dimers") and games else json.loads(path.read_text())
            stamp=datetime.datetime.fromisoformat(doc["updated_at"].replace("Z","+00:00"))
            if not 0 <= (NOW-stamp).total_seconds() <= 86400: raise ValueError("Stale or future snapshot")
            seen=set()
            for row in doc["games"]:
                gid=str(row["id"])
                if gid not in games or gid in seen: continue
                g=games[gid]
                if row["home"]!=g["home"] or row["away"]!=g["away"]: continue
                p=float(row["home_probability"])
                if not math.isfinite(p) or not 0<=p<=1: continue
                if NOW >= datetime.datetime.fromisoformat(g["start"].replace("Z","+00:00")) or g["state"] not in ("FUT","PRE"): continue
                if stamp >= datetime.datetime.fromisoformat(g["start"].replace("Z","+00:00")): continue
                g["models"][provider]={"home_probability":p,"away_probability":1-p,"updated_at":stamp.isoformat()}
                if provider=="kennys":
                    g["models"][provider].update({k:row.get(k) for k in ("simulation_iterations","simulation_home_probability","calibration_status","goalie_status")})
                seen.add(gid)
            status[provider]={"status":"PASS" if seen and len(seen)==len(games) else "UNVERIFIED","matched":len(seen),"scheduled":len(games)}
        except Exception as e:
            status[provider]={"status":"UNAVAILABLE","reason":str(e)}
    for g in games.values():
        probs=[m["home_probability"] for m in g["models"].values()]
        g["consensus"]=None if len(probs)<2 else {"home_probability":sum(probs)/len(probs),"home_votes":sum(p>.5 for p in probs),"away_votes":sum(p<.5 for p in probs),"models":len(probs)}
    write(ROOT/"nhl_comparison.json",{"date":DAY,"updated_at":NOW.isoformat(),"providers":status,"games":list(games.values())})
    write(archive/(DAY+".json"),json.loads((ROOT/"nhl_comparison.json").read_text()))
    results={}
    for p in sorted(archive.glob("*.json")):
        d=json.loads(p.read_text())
        if d["date"]<DAY and any(g["state"] not in ("OFF","FINAL") for g in d["games"]):
            try:
                scores={str(g["id"]):g for g in get("https://api-web.nhle.com/v1/score/"+d["date"])["games"]}
                for g in d["games"]:
                    s=scores.get(g["id"],{})
                    if s.get("gameState") in ("OFF","FINAL"):
                        g.update(state=s["gameState"],away_score=s["awayTeam"]["score"],home_score=s["homeTeam"]["score"])
                write(p,d)
            except Exception as e: print("Settlement deferred",d["date"],str(e))
        for g in d["games"]:
            if g["state"] not in ("OFF","FINAL") or g["home_score"] is None or g["away_score"] is None or g["home_score"]==g["away_score"]: continue
            y=int(g["home_score"]>g["away_score"])
            for name,m in g["models"].items():
                prob=m["home_probability"]
                r=results.setdefault(name,{"games":0,"calls":0,"wins":0,"brier_sum":0})
                r["games"]+=1
                r["brier_sum"]+=(prob-y)**2
                if prob!=.5:
                    r["calls"]+=1
                    r["wins"]+=int((prob>.5)==bool(y))
    for r in results.values():
        r["brier"]=r["brier_sum"]/r["games"]
        r["accuracy"]=r["wins"]/r["calls"] if r["calls"] else None
    write(ROOT/"nhl_comparison_results.json",{"updated_at":NOW.isoformat(),"models":results})
if __name__=="__main__": main()
