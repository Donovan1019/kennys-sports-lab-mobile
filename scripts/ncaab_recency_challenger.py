#!/usr/bin/env python3
"""Compare fixed recency-weighted efficiency challenger with existing NCAA baseline.
Strict prior-day inputs, same season, identical evaluation games. No market calls."""
import collections
import json
import statistics
from pathlib import Path
from scripts.ncaab_research_backtest import evaluate, eligible_game, season_key, team_key, summarize, MIN_HISTORY

def compare(games):
    unique = {g["event_id"]:g for g in games if g.get("event_id") and eligible_game(g)}
    baseline,_ = evaluate(list(unique.values()))
    reference = {r["event_id"]:r for r in baseline}
    days=collections.defaultdict(list)
    for g in unique.values(): days[g["date"]].append(g)
    history=collections.defaultdict(list)
    season=None
    challenger=[]
    def weighted(rows,key):
        rows=rows[-15:]
        weights=[0.9**(len(rows)-1-i) for i in range(len(rows))]
        return sum(w*r[key] for w,r in zip(weights,rows))/sum(weights)
    for day in sorted(days):
        if season_key(day)!=season:
            history.clear()
            season=season_key(day)
        for g in days[day]:
            a,b=g["teams"]
            aa,bb=history[team_key(a)],history[team_key(b)]
            if g["event_id"] not in reference or min(len(aa),len(bb))<MIN_HISTORY: continue
            pace=(weighted(aa,"pace")+weighted(bb,"pace"))/2
            ap=pace*(weighted(aa,"off")+weighted(bb,"def"))/200
            bp=pace*(weighted(bb,"off")+weighted(aa,"def"))/200
            challenger.append(dict(reference[g["event_id"]],a_pred=ap,b_pred=bp,total_pred=ap+bp))
        for g in days[day]:
            a,b=g["teams"]
            pace=(a["possessions_est"]+b["possessions_est"])/2
            for t,o in ((a,b),(b,a)):
                history[team_key(t)].append(dict(pace=pace,off=100*t["points"]/t["possessions_est"],def_=0,**{"def":100*o["points"]/o["possessions_est"]}))
    paired=[reference[r["event_id"]] for r in challenger]
    return {"status":"RESEARCH_ONLY","baseline":summarize(paired),"challenger":summarize(challenger),"paired_games":len(paired),"decay":0.9,"promotion_allowed":False,"limitations":["Fixed recency challenger only; no opponent adjustment or probability calibration","Historical comparison is not a prospective holdout"],"paid_api_calls":0}

if __name__=="__main__":
    result=compare(json.loads(Path("data/ncaab_espn_history.json").read_text()).get("games",[]))
    Path("backtests/reports/ncaab_recency_challenger.json").write_text(json.dumps(result,indent=2)+"\n")
    print(json.dumps(result,indent=2))
