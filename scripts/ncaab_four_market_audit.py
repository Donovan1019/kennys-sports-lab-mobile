"""Run from repo root. Set NCAAB_PROP_ARCHIVE to a directory of original feed snapshots.
Without that directory, read revisions of the prop feed from the local Git history.
"""
import bisect
import collections
import datetime as dt
import json
import itertools
import math
import os
from pathlib import Path
import statistics as st
import subprocess
import unicodedata
from zoneinfo import ZoneInfo
from ncaab_research_backtest import evaluate, season_key

ET = ZoneInfo("America/New_York")
MARKETS = {"player_points": ("PTS",), "player_rebounds": ("REB",), "player_assists": ("AST",),
           "player_threes": ("3PT",), "player_points_rebounds": ("PTS","REB"),
           "player_points_assists": ("PTS","AST"), "player_rebounds_assists": ("REB","AST"),
           "player_points_rebounds_assists": ("PTS","REB","AST")}
def read(p):
    return json.loads(Path(p).read_text())
def name(s):
    return ''.join(c for c in unicodedata.normalize('NFKD',s or '').lower() if c.isalnum())
def stamp(s):
    x=dt.datetime.fromisoformat(s.replace('Z','+00:00'))
    if x.utcoffset() is None: raise ValueError('timestamp without zone')
    return x
def day(t):
    return t.astimezone(ET).date().isoformat()
def payout(price):
    return price/100 if price>0 else -100/price
def record(out, key, result, price):
    d=out.setdefault(key,dict(wins=0,losses=0,pushes=0,units=0))
    k='wins' if result>0 else 'losses' if result<0 else 'pushes'
    d[k]+=1
    d['units']+=payout(price) if result>0 else -1 if result<0 else 0
def team_resolver(games):
    aliases=collections.defaultdict(set)
    for g in games:
        for t in g['teams']:
            aliases[name(t['name'])].add(t['id'])
    for t in read('feed/team_directory_ncaab.json')['teams']:
        for field in ('displayName','shortDisplayName','location','abbreviation'):
            if t.get(field):aliases[name(t[field])].add(str(t['id']))
    def resolve(label):
        ids=aliases.get(name(label),set())
        return next(iter(ids)) if len(ids)==1 else None
    return resolve
def audit():
    games=read('data/ncaab_espn_history.json')['games']
    resolve=team_resolver(games)
    rows,_=evaluate(games)
    lookup={g['event_id']:g for g in games}
    fixtures=collections.defaultdict(list)
    residuals={'margin':[],'total':[]}
    tests=[]
    season=max(r['season'] for r in rows)
    for r in rows:
        sides={t['homeAway']:t for t in lookup[r['event_id']]['teams']}
        if set(sides)!={'home','away'}: continue
        sign=1 if sides['home']['id']==r['a_id'] else -1
        pm=sign*(r['a_pred']-r['b_pred']); am=sign*(r['a_actual']-r['b_actual'])
        pt,at=r['total_pred'],r['total_actual']
        if r['season']<season:
            residuals['margin'].append(am-pm);residuals['total'].append(at-pt)
        else:
            tests.append((pm,am,pt,at))
            key=(r['date'],sides['home']['id'],sides['away']['id'])
            fixtures[key].append((r['event_id'],pm,am,pt,at))
    for v in residuals.values():v.sort()
    if not tests or not all(residuals.values()):raise ValueError('Two seasons required')
    bias={k:st.mean(v) for k,v in residuals.items()}
    errors={}
    for i,k in [(0,'margin'),(2,'total')]:
        errors[k]=[st.mean(abs(t[i]+offset-t[i+1]) for t in tests) for offset in (0,bias[k])]
    latest={}
    for q in read('feed/basketball_ncaab_core_movement_archive.json')['quotes']:
        if q['bookmaker']!='draftkings' or q['market'] not in ('h2h','spreads','totals'):continue
        tip,seen=map(stamp,(q['event_start'],q['captured_at']))
        fixture=fixtures.get((day(tip),resolve(q['home']),resolve(q['away'])),[])
        if not(seen<tip and day(seen)==day(tip) and len(fixture)==1):continue
        key=(fixture[0][0],q['market'])
        if key not in latest or latest[key][0]<seen:latest[key]=(seen,q,fixture[0])
    grades={};coverage=collections.Counter();briers=[];blend_grades={}; quote_errors=collections.defaultdict(list)
    for (_,market),(_,q,(_,pm,am,pt,at)) in latest.items():
        point=q['point'] or 0
        actual,res=(at-point,'total') if market=='totals' else (am+point,'margin')
        # Round simulated scores to integer margins/totals before evaluating each line.
        line=point if market=='totals' else -point
        base=pt if market=='totals' else pm
        samples=residuals[res];n=len(samples)
        hi=1-bisect.bisect_left(samples,math.floor(line)+.5-base)/n
        lo=bisect.bisect_left(samples,math.ceil(line)-.5-base)/n
        if market=='h2h' and hi+lo:
            hi,lo=hi/(hi+lo),lo/(hi+lo)
            briers.append(((hi-(am>0))**2,(q['home_no_vig']-(am>0))**2))
        if market!='h2h':
            adjusted=base+bias[res]
            consensus=(adjusted+line)/2
            observed=at if market=='totals' else am
            quote_errors[market].append([abs(x-observed) for x in (adjusted,consensus,line)])
        # Fixed 50/50 market shrinkage uses the paired, same-line price at decision time.
        push=1-hi-lo
        book=q['home_no_vig']
        blended=[(hi+book*(1-push))/2,(lo+(1-book)*(1-push))/2]
        prices=[q['first_price'],q['second_price']]
        edges=[blended[i]*payout(prices[i])-blended[1-i] for i in (0,1)]
        pick=int(edges[1]>edges[0])
        if edges[pick]>0:record(blend_grades,market,actual*(-1 if pick else 1),prices[pick])
        coverage[market]+=1
        prices=[q['first_price'],q['second_price']]
        ev=[hi*payout(prices[0])-lo,lo*payout(prices[1])-hi]
        side=int(ev[1]>ev[0])
        if ev[side]>0:record(grades,market,actual*(-1 if side else 1),prices[side])
    return dict(season=season,through=max(r['date'] for r in rows),training=len(residuals['margin']),holdout=len(tests),bias=bias,mae=errors,
                coverage=coverage,team_grades=grades,blend_grades=blend_grades,
                quote_mae={k:list(map(st.mean,zip(*v))) for k,v in quote_errors.items()},brier=[st.mean(x) for x in zip(*briers)]),fixtures,lookup,resolve

def snapshots():
    directory=os.getenv('NCAAB_PROP_ARCHIVE')
    if directory:
        for p in sorted(Path(directory).glob('*.json')):yield read(p)
    else:
        path='feed/ncaab_props.json'
        revisions=subprocess.check_output(['git','log','--format=%H','--',path],text=True).splitlines()
        for sha in revisions:
            content=subprocess.run(['git','show',sha+':'+path],capture_output=True)
            if content.returncode==0:yield json.loads(content.stdout)

def players(report,fixtures,lookup,resolve):
    box=read(os.getenv('NCAAB_BOX','data/ncaab_player_boxscores.json'))['rows']
    logs=collections.defaultdict(list); forecasts={}; errors=collections.defaultdict(list)
    for r in box:
        logs[(r['canonical_player_id'],r['team_id'],season_key(r['date']))].append(r)
    for (_,team,season),entries in logs.items():
        if season!=report['season']:continue
        history=[]
        for date,group in itertools.groupby(sorted(entries,key=lambda r:r['date']),lambda r:r['date']):
            pending=[]
            for r in group:
                stats=r['statistics']
                try:
                    mins=float(stats['MIN'])
                    if mins<=0:continue
                except (TypeError,KeyError,ValueError):continue
                values={}
                for k,parts in MARKETS.items():
                    try: values[k]=sum(int(str(stats[x]).split('-')[0]) for x in parts)
                    except (ValueError,KeyError,TypeError):continue
                pending.append((mins,values))
                if len(history)<5:continue
                for k,v in values.items():
                    prev=history[-5:]
                    if any(k not in x for _,x in prev):continue
                    avg=st.mean(x[k] for _,x in prev)
                    projected=sum(x[k] for _,x in prev)/sum(m for m,_ in prev)*st.median(m for m,_ in prev)
                    errors[k].append((abs(avg-v),abs(projected-v)))
                    forecasts.setdefault((r['event_id'],team,name(r['player_name']),k),[]).append((avg,v))
            history.extend(pending)
    report['player_mae']={k:[len(v),*(st.mean(c) for c in zip(*v))] for k,v in errors.items()}
    report['box_rows']=len(box)
    pairs=collections.defaultdict(dict); nfiles=0
    for d in snapshots():
        nfiles+=1
        if d.get('status')!='ok':continue
        seen=stamp(d['fetched_at'])
        for q in d.get('odds',[]):
            if q.get('bookmaker')!='draftkings' or q.get('market') not in MARKETS:continue
            tip=stamp(q['commence_time'])
            if not(q.get('updated_at') and stamp(q['updated_at'])<=seen<tip and day(seen)==day(tip)):continue
            away,sep,home=q['event'].partition(' @ ')
            matches=fixtures.get((day(tip),resolve(home),resolve(away)),[])
            if not sep or len(matches)!=1:continue
            eid=matches[0][0]; teams=[t for t in lookup[eid]['teams'] if t['id']==resolve(q['team'])]
            if len(teams)!=1:continue
            key=(eid,teams[0]['id'],name(q['player']),q['market'])
            if len(forecasts.get(key,[]))!=1:continue
            pairs[(key,seen,q['point'])][q['selection']]=q['price']
    # One observation per player/game/market. Latest paired quote, most balanced line.
    chosen={}
    for (key,seen,line),prices in pairs.items():
        if set(prices)!={'Over','Under'}:continue
        rank=(seen,-abs(1/(1+payout(prices['Over']))-1/(1+payout(prices['Under']))),-line)
        if key not in chosen or rank>chosen[key][0]:chosen[key]=(rank,line,prices)
    offered={}
    for (key,seen,line),prices in pairs.items():
        avg,_=forecasts[key][0]
        side='Over' if avg>line else 'Under'
        if avg==line or side not in prices:continue
        price=prices[side]
        rank=(seen,-abs(1/(1+payout(price))-.5),-line)
        if key not in offered or rank>offered[key][0]:offered[key]=(rank,line,side,price)
    single={};single_events=set()
    for key,(_,line,side,price) in offered.items():
        _,actual=forecasts[key][0]
        record(single,key[-1],(actual-line)*(1 if side=='Over' else -1),price)
        single_events.add(key[0])
    report.update(prop_matched_quote_lines=len(pairs),prop_offered_grades=single,prop_offered_games=len(single_events))
    grades={};events=set()
    for key,(_,line,prices) in chosen.items():
        avg,v=forecasts[key][0]
        if avg==line:continue
        over=avg>line
        record(grades,key[-1],(v-line)*(1 if over else -1),prices['Over' if over else 'Under'])
        events.add(key[0])
    report.update(prop_revisions=nfiles,prop_games=len(events),prop_grades=grades)
if __name__=='__main__':
    report,fixtures,lookup,resolve=audit()
    players(report,fixtures,lookup,resolve)
    print(json.dumps(report,indent=2))
