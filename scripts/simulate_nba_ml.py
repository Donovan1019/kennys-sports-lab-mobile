#!/usr/bin/env python3
"""Deterministic NBA ML Monte Carlo audit. Diagnostics only; no betting certification."""
import datetime as dt
import hashlib
import itertools
import json
import math
import pathlib
import random

def decimal(price):
    return 1 + (100 / -price if price < 0 else price / 100)

def stamp(value):
    try:
        t=dt.datetime.fromisoformat(value.replace("Z","+00:00"))
        return t if t.tzinfo else None
    except (ValueError, AttributeError, TypeError, OverflowError):
        return None

def build(odds, model, readiness, now, draws=10000, historical=None):
    report={"status":"unavailable","generated_at":now.isoformat(),"draws":draws,"games":[],"parlays":[],"betting_eligible":False,"blockers":[]}
    required=("odds_fresh","model_fresh_and_calibrated","schedule_evidence_fresh","pregame_odds_archiving_active","historical_pregame_odds_backtest","closing_line_value_verified","injury_lineup_rest_confirmed","executable_same_book_parlay_quote","correlation_stress_test_verified")
    report["blockers"]=[key for key in required if readiness.get("checks",{}).get(key) is not True]
    historical = historical or {}
    roi = historical.get("paper_roi")
    count = historical.get("paper_selected_events")
    if (historical.get("status") == "research_only"
            and isinstance(roi, (int, float)) and not isinstance(roi, bool)
            and isinstance(count, int) and not isinstance(count, bool) and count > 0):
        report["historical_research"] = {"status": "research_only", "paper_roi": roi, "paper_selected_events": count}
        if roi < 0:
            report["blockers"].append("negative_historical_paper_roi")
    if (model.get("status")!="validated" or model.get("calibration_passed") is not True
            or odds.get("status")!="ok" or odds.get("sport")!="basketball_nba"
            or model.get("sport")!="basketball_nba"
            or odds.get("source") not in ("sportsgameodds-v2", "the-odds-api-v4")
            or not isinstance(model.get("predictions"),list) or not isinstance(odds.get("odds"),list)):
        report["blockers"].append("validated_model_or_odds_missing")
        return report
    generated, fetched = stamp(model.get("generated_at")), stamp(odds.get("fetched_at"))
    if (any(not t or not 0 <= (now-t).total_seconds() <= 900 for t in (generated, fetched))
            or abs((generated-fetched).total_seconds()) > 600):
        report["blockers"].append("stale_or_invalid_feed")
        return report
    report.update(odds_fetched_at=fetched.isoformat(), model_generated_at=generated.isoformat())
    predictions = {}
    for row in model["predictions"]:
        if not isinstance(row,dict):
            continue
        eid,team,p = row.get("event_id"),row.get("team"),row.get("win_probability")
        if (not isinstance(eid,str) or not isinstance(team,str) or type(p) not in (int,float)
                or not 0 < p < 1):
            continue
        key = (eid,team)
        predictions[key] = None if key in predictions else (row.get("event"),stamp(row.get("commence_time")),p)
    groups, identities, participants = {}, {}, {}
    for r in odds["odds"]:
        if not isinstance(r,dict) or r.get("market")!="h2h":
            continue
        eid,book,event = r.get("event_id"),r.get("bookmaker"),r.get("event")
        tip,updated = stamp(r.get("commence_time")),stamp(r.get("updated_at"))
        price = r.get("price")
        if (not isinstance(eid,str) or not eid.strip() or not isinstance(event,str)
                or r.get("sport","basketball_nba")!="basketball_nba" or r.get("point") is not None
                or r.get("player") or book not in ("draftkings","fanduel","betmgm")
                or not tip or tip<=now or not updated or updated>fetched or (now-updated).total_seconds()>900
                or type(price) not in (int,float) or not 100<=abs(price)<100000 or int(price)!=price):
            continue
        identities.setdefault(eid,set()).add((event,tip))
        groups.setdefault((eid,book),[]).append(r)
    for (event,book),rows in groups.items():
        if len(rows)!=2 or len(identities[event])!=1:
            continue
        name,tip = next(iter(identities[event]))
        names = name.split(" @ ")
        if (len(names)!=2 or not all(t.strip() for t in names) or names[0]==names[1]
                or any(sum(r.get("selection")==t for r in rows)!=1 for t in names)):
            continue
        pair = [predictions.get((event,t)) for t in names]
        if any(not item or item[:2]!=(name,tip) for item in pair) or abs(sum(item[2] for item in pair)-1)>1e-5:
            continue
        participants[event] = {t.strip().casefold() for t in names}
        for r in rows:
            p=predictions[(event,r["selection"])][2]
            price=int(r["price"])
            seed=int(hashlib.sha256((event+book+str(r["selection"])).encode()).hexdigest()[:16],16)
            rng=random.Random(seed)
            mc=sum(rng.random()<p for _ in range(draws))/draws
            report["games"].append({"event_id":event,"event":name,"commence_time":tip.isoformat(),"updated_at":r["updated_at"],"team":r["selection"],"bookmaker":book,"price":price,"model_probability":p,"mc_probability":round(mc,5),"mc_standard_error":round(math.sqrt(mc*(1-mc)/draws),6),"fair_decimal":round(1/p,4),"single_leg_ev":round(p*decimal(price)-1,5),"stress_ev_minus_3pp":round(max(.001,p-.03)*decimal(price)-1,5),"stress_ev_minus_5pp":round(max(.001,p-.05)*decimal(price)-1,5),"betting_eligible":False})
    if not report["games"]:
        report["blockers"].append("no_matching_fresh_two_sided_prices")
        return report
    # Generate each length independently: avoid using a longshot as the anchor
    # for every longer parlay. Conservative research is not betting certification.
    # Independent Elo remains the prediction source. Market prices are used only
    # as an anomaly screen, never to fit or overwrite model probabilities.
    # Compare two-way no-vig implied probabilities within the same book/event.
    by_market={}
    for g in report["games"]:
        by_market.setdefault((g["event_id"],g["bookmaker"]),[]).append(g)
    for sides in by_market.values():
        if len(sides)!=2:continue
        implied=[1/decimal(g["price"]) for g in sides]
        total=sum(implied)
        if total<=0:continue
        for g,ip in zip(sides,implied):
            g["market_no_vig_probability"]=round(ip/total,6)
            g["model_market_gap_pp"]=round(100*(g["model_probability"]-ip/total),2)
            g["market_divergence_flag"]=abs(g["model_probability"]-ip/total)>0.15
    report["market_divergence_flags"]=sum(bool(g.get("market_divergence_flag")) for g in report["games"])
    if report["market_divergence_flags"]:
        report["blockers"].append("large_model_market_probability_disagreement")
    for book in sorted({g["bookmaker"] for g in report["games"]}):
        candidates=[g for g in report["games"] if g["bookmaker"]==book
                    and g["price"]<0 and not g.get("market_divergence_flag",True) and g["model_probability"]>=0.60
                    and g["stress_ev_minus_3pp"]>0]
        for count in range(2,6):
            combinations=(combo for combo in itertools.combinations(candidates,count)
                          if len(set().union(*(participants[g["event_id"]] for g in combo)))==2*count)
            # Rank by joint model hit probability, not largest payout or single-leg EV.
            legs=max(combinations,key=lambda combo:math.prod(g["model_probability"] for g in combo),default=None)
            if legs is None:continue
            rng=random.Random(1984+count+sum(map(ord,book)))
            mc=sum(all(rng.random()<leg["model_probability"] for leg in legs) for _ in range(draws))/draws
            report["parlays"].append({"bookmaker":book,"legs":[{"event_id":g["event_id"],"team":g["team"]} for g in legs],
                "independent_mc_probability":round(mc,5),
                "independent_model_product":round(math.prod(g["model_probability"] for g in legs),5),
                "stress_probability_minus_3pp":round(math.prod(g["model_probability"]-.03 for g in legs),5),
                "correlation_verified":False,"executable_parlay_quote_verified":False,"betting_eligible":False})
    report["status"]="simulated_not_bet_eligible"
    report["blockers"]=sorted(set(report["blockers"]+["correlation_model_unverified","executable_parlay_quote_unavailable"]))
    return report

def main():
    def load(p):
        try:
            data=json.loads(pathlib.Path(p).read_text())
            return data if isinstance(data,dict) else {}
        except (OSError,ValueError):return {}
    result=build(load("feed/basketball_nba.json"),load("feed/nba_ml_predictions.json"),load("feed/nba_ml_betting_readiness.json"),dt.datetime.now(dt.timezone.utc),historical=load("feed/nba_ml_outcome_market_audit.json"))
    result["reason"] = ("Independent-game research only. Lineups, correlation and executable parlay quotes are unverified."
                        if result["games"] else "No matched current forecast and two-sided price. See blockers.")
    p=pathlib.Path("feed/nba_ml_simulation_audit.json");p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(result,indent=2)+"\n")
    print(result["status"],len(result["games"]),"games",len(result["parlays"]),"parlays")
if __name__=="__main__":main()
