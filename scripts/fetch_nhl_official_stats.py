#!/usr/bin/env python3
"""Manual NHL official game boxscore ingestion. Does not use ESPN zero SOG fields."""
import json, os, sys, urllib.request
from pathlib import Path
from datetime import date, datetime, timedelta, timezone

BASE="https://api-web.nhle.com/v1"
def fetch(url):
    req=urllib.request.Request(url,headers={"User-Agent":"KennysSportsLab/1.0","Accept":"application/json"})
    with urllib.request.urlopen(req,timeout=25) as response:
        data=response.read(6000000)
    return json.loads(data)
def integer(value):
    if isinstance(value,bool):return None
    try:
        x=float(value)
        return int(x) if x>=0 and x.is_integer() else None
    except (ValueError,TypeError):return None
def parse_boxscore(payload,game_id,game_date):
    if not isinstance(payload,dict):raise ValueError("Invalid NHL boxscore")
    rows=[]
    for side in ("awayTeam","homeTeam"):
        team=payload.get(side) or {}
        team_code=team.get("abbrev") or ""
        if isinstance(team_code,dict):team_code=team_code.get("default","")
        if not isinstance(team_code,str):team_code=""
        other=payload.get("homeTeam" if side=="awayTeam" else "awayTeam") or {}
        opponent_abbr=other.get("abbrev") or ""
        if isinstance(opponent_abbr,dict):opponent_abbr=opponent_abbr.get("default","")
        if not isinstance(opponent_abbr,str):opponent_abbr=""
        grouped=(payload.get("playerByGameStats") or {}).get("awayTeam" if side=="awayTeam" else "homeTeam") or {}
        for position in ("forwards","defense","goalies"):
            for player in grouped.get(position) or []:
                pid=player.get("playerId")
                name=player.get("name") or {}
                if isinstance(name,dict):name=(name.get("default") or "")
                if not name:name=((player.get("firstName") or {}).get("default","")+" "+(player.get("lastName") or {}).get("default","")).strip()
                if not pid or not name:continue
                vals={}
                for source,target in (("goals","Goals"),("assists","Assists"),("sog","Shots on goal"),("saves","Saves"),("blockedShots","Blocked shots"),("hits","Hits"),("powerPlayGoals","Power-play goals"),("powerPlayPoints","Power-play points"),("shotsAgainst","Shots against")):
                    v=integer(player.get(source))
                    if v is not None:vals[target]=v
                clock=str(player.get("toi") or "").split(":")
                if vals and len(clock)==2 and all(x.isdecimal() for x in clock) and int(clock[1])<60:
                    minutes=int(clock[0])+int(clock[1])/60
                    if 0<minutes<=120:vals["Time on ice"]=round(minutes,3)
                if "Goals" in vals and "Assists" in vals:vals["Points"]=vals["Goals"]+vals["Assists"]
                if "Goals" in vals:vals["Anytime goal"]=int(vals["Goals"]>=1)
                if "Points" in vals:vals["Multi-point game"]=int(vals["Points"]>=2)
                # A credited goal with fewer recorded SOG is an inconsistent source row.
                # Quarantine only the SOG field, not the independently reported goal.
                quality_flags=[]
                if "Goals" in vals and "Shots on goal" in vals and vals["Shots on goal"]<vals["Goals"]:
                    quality_flags.append("sog_below_goals")
                    vals.pop("Shots on goal")
                if not vals:continue
                rows.append({"id":str(pid),"name":name,"team":team_code,"game_id":str(game_id),"date":game_date,"values":vals,"home_away":"home" if side=="homeTeam" else "away","position_group":position,"quality_flags":quality_flags,**({"opponent_abbr":opponent_abbr} if opponent_abbr else {})})
    return rows
def main():
    days=int(os.environ.get("LOOKBACK_DAYS","14"))
    if not 1<=days<=400:raise ValueError("Lookback must be 1-400")
    start_text=os.environ.get("START_DATE","").strip()
    if start_text:
        try:
            start_day=date.fromisoformat(start_text)
        except ValueError:
            try:
                start_day=datetime.strptime(start_text,"%B %d, %Y").date()
            except ValueError as exc:
                raise ValueError("START_DATE must be YYYY-MM-DD (e.g. 2026-10-06) or Month D, YYYY") from exc
    else:
        start_day=date.today()
    if start_day>date.today():raise ValueError("START_DATE cannot be in the future")
    path=Path("feed/nhl_official_player_stats.json")
    prior={}
    if path.exists():
        previous=json.loads(path.read_text())
        if previous.get("source")=="nhl-official-boxscore":
            for p in previous.get("players",[]):
                for g in p.get("games",[]):
                    prior[(p["id"],g["game_id"])]={"id":p["id"],"name":p["name"],"team":p["team"],**g}
    parsed=0;checked=0;skipped=0;errors=[]
    existing_games={gid for _,gid in prior}
    by_game={}
    for row in prior.values():
        by_game.setdefault(str(row["game_id"]),[]).append(row)
    for offset in range(days):
        day=start_day-timedelta(days=offset)
        try:
            schedule=fetch(f"{BASE}/score/{day.isoformat()}")
            games=schedule.get("games") or []
        except Exception as exc:
            errors.append({"date":day.isoformat(),"error":str(exc)[:180]});continue
        for game in games:
            gid=game.get("id")
            state=game.get("gameState")
            if not gid or state not in ("FINAL","OFF"):continue
            checked+=1
            home=(game.get("homeTeam") or {}).get("abbrev") or ""
            away=(game.get("awayTeam") or {}).get("abbrev") or ""
            if isinstance(home,dict):home=home.get("default","")
            if isinstance(away,dict):away=away.get("default","")
            if isinstance(home,str) and isinstance(away,str):
                home,away=home.strip().upper(),away.strip().upper()
                if home and away and home!=away:
                    for cached in by_game.get(str(gid),[]):
                        team=str(cached.get("team") or "").strip().upper()
                        if team==home:cached["opponent_abbr"]=away
                        elif team==away:cached["opponent_abbr"]=home
            if str(gid) in existing_games:
                skipped+=1
                # Backfill only the missing workload field inside the normal lookback.
                missing=[r for r in by_game.get(str(gid),[]) if r.get("position_group")!="goalies"
                         and "Time on ice" not in r["values"]]
                if missing and (date.today()-day).days<31:
                    try:
                        box=fetch(f"{BASE}/gamecenter/{gid}/boxscore")
                        fresh={r["id"]:r for r in parse_boxscore(box,gid,day.isoformat())}
                        for cached in missing:
                            row=fresh.get(str(cached["id"]))
                            if row and row["team"]==cached["team"] and "Time on ice" in row["values"]:
                                cached["values"]["Time on ice"]=row["values"]["Time on ice"]
                    except Exception as exc:
                        errors.append({"game_id":gid,"error":str(exc)[:180]})
                continue
            try:
                box=fetch(f"{BASE}/gamecenter/{gid}/boxscore")
                rows=parse_boxscore(box,gid,day.isoformat())
                if not rows:raise ValueError("No valid player stats")
                for row in rows:prior[(row["id"],row["game_id"])]=row
                parsed+=1
            except Exception as exc:errors.append({"game_id":gid,"error":str(exc)[:180]})
    if not prior:raise SystemExit(f"No NHL official records: checked={checked}, parsed={parsed}, errors={errors[:5]}")
    players={}
    for row in prior.values():
        pid=row["id"]
        p=players.setdefault(pid,{"id":pid,"name":row["name"],"team":row["team"],"games":[]})
        p["name"]=row["name"];p["team"]=row["team"]
        p["games"].append({k:row[k] for k in ("game_id","date","values","home_away","position_group","quality_flags","opponent_abbr") if k in row})
    for p in players.values():p["games"].sort(key=lambda g:(g["date"],g["game_id"]))
    flags=[{"player":p["name"],"game_id":g["game_id"],"date":g["date"],"flags":g["quality_flags"]} for p in players.values() for g in p["games"] if g.get("quality_flags")]
    sog=[g["values"]["Shots on goal"] for p in players.values() for g in p["games"] if "Shots on goal" in g["values"]]
    if not sog or not any(x>0 for x in sog):
        raise SystemExit(f"NHL SOG sanity check failed: records={len(sog)} nonzero={sum(x>0 for x in sog)} parsed_games={parsed} checked={checked} sample_errors={errors[:3]}; official snapshot not overwritten")
    output={"source":"nhl-official-boxscore","sport":"nhl","fetched_at":datetime.now(timezone.utc).isoformat(),
            "completed_games_checked":checked,"games_parsed":parsed,"cached_games_skipped":skipped,"batch_start_date":start_day.isoformat(),"lookback_days":days,"errors":errors[:100],
            "sog_observations":len(sog),"sog_nonzero":sum(x>0 for x in sog),
            "quality_exceptions":flags[:100],"quality_exception_count":len(flags),
            "players":sorted(players.values(),key=lambda p:p["name"])}
    path.parent.mkdir(exist_ok=True)
    path.write_text(json.dumps(output,separators=(",",":"))+"\n")
    print(f"NHL OFFICIAL: players={len(players)}, games={parsed}/{checked}, cached={skipped}, SOG records={len(sog)}, nonzero={sum(x>0 for x in sog)}, errors={len(errors)}, flagged={len(flags)}")
if __name__=="__main__":sys.exit(main())
