import json, pathlib, datetime, urllib.request
from zoneinfo import ZoneInfo
P=pathlib.Path
def read(p): return json.loads(P(p).read_text())
def write(p,d): P(p).write_text(json.dumps(d,indent=2)+'\n')
src=read('data/nhl_comparison.json')
ledger=P('data/nhl_espn_ledger.json')
rows=read(ledger) if ledger.exists() else {}
for g in src['games']:
 for k,m in g['models'].items():
  try:
   t=datetime.datetime.fromisoformat(m['updated_at'].replace('Z','+00:00')); start=datetime.datetime.fromisoformat(g['start'].replace('Z','+00:00')); p=float(m['home_probability'])
   if t>=start or not 0<=p<=1: continue
   key=g['id']+':'+k
   rows.setdefault(key,dict(id=g['id'],model=k,home=g['home'],away=g['away'],start=g['start'],probability=p,captured_at=m['updated_at']))
  except (KeyError,ValueError,TypeError): continue
write(ledger,rows)
alias={'LAK':'LA','NJD':'NJ','SJS':'SJ','TBL':'TB','WSH':'WSH','UTA':'UTAH'}
def norm(s): return alias.get(s,s)
days={}
for row in rows.values():
 if 'outcome' in row: continue
 day=datetime.datetime.fromisoformat(row['start'].replace('Z','+00:00')).astimezone(ZoneInfo('America/New_York')).strftime('%Y%m%d')
 if day not in days:
  url='https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/scoreboard?dates='+day
  try:
   with urllib.request.urlopen(url,timeout=30) as f: days[day]=json.load(f)['events']
  except Exception as e: print(day,e); days[day]=[]
 for e in days[day]:
  c=e['competitions'][0]
  if not c['status']['type'].get('completed') or c['status']['type'].get('name')!='STATUS_FINAL': continue
  teams={x['homeAway']:x for x in c['competitors']}
  h,a=teams['home'],teams['away']
  if norm(h['team']['abbreviation'])!=norm(row['home']) or norm(a['team']['abbreviation'])!=norm(row['away']): continue
  if abs((datetime.datetime.fromisoformat(e['date'].replace('Z','+00:00'))-datetime.datetime.fromisoformat(row['start'].replace('Z','+00:00'))).total_seconds())>7200: continue
  hs,as_=int(h['score']),int(a['score'])
  if hs==as_: continue
  row.update(outcome=int(hs>as_),home_score=hs,away_score=as_,espn_id=e['id'])
  break
write(ledger,rows)
groups={}
for row in rows.values():
 if 'outcome' not in row or row['probability']==.5: continue
 g=groups.setdefault(row['model'],dict(wins=0,calls=0,brier=0))
 p,y=row['probability'],row['outcome'];g['calls']+=1;g['wins']+=int((p>.5)==bool(y));g['brier']+=(p-y)**2
for g in groups.values(): g['accuracy']=g['wins']/g['calls'];g['brier']/=g['calls']
write('data/nhl_espn_results.json',dict(updated_at=datetime.datetime.now(datetime.timezone.utc).isoformat(),models=groups))

# Additional independent moneyline archives; never infer missing historical picks.
extra=P('data/espn_model_ledger.json')
records=read(extra) if extra.exists() else {}
def capture(sport,model,event,start,stamp,p):
 try:
  p=float(p)
  if not 0<=p<=1 or datetime.datetime.fromisoformat(stamp.replace('Z','+00:00'))>=datetime.datetime.fromisoformat(start.replace('Z','+00:00')): return
  records.setdefault(':'.join([sport,model,str(event)]),dict(sport=sport,model=model,id=str(event),start=start,captured_at=stamp,probability=p))
 except (ValueError,TypeError,AttributeError): return
if P('data/mlball/nba.json').exists():
 d=read('data/mlball/nba.json')
 if d.get('gate_publishable'):
  for g in d.get('games',[]):
   if g.get('forecast_phase')=='pregame': capture('NBA','ML Ball',g['game_id'],g['tip_utc'],d['exported_utc'],g['p_home'])
if P('feed/armchairlogan_kenny_archive.json').exists():
 for g in read('feed/armchairlogan_kenny_archive.json').get('games',[]):
  capture('NFL','Kenny / ArmchairLogan comparison',g['event_id'],g['kickoff'],g['captured_at'],g['home_win'])
cache={}
for row in records.values():
 if 'outcome' in row: continue
 start=datetime.datetime.fromisoformat(row['start'].replace('Z','+00:00'))
 if start>datetime.datetime.now(datetime.timezone.utc): continue
 day=start.astimezone(ZoneInfo('America/New_York')).strftime('%Y%m%d')
 league={'NBA':'basketball/nba','NFL':'football/nfl'}[row['sport']]
 key=(league,day)
 if key not in cache:
  try:
   with urllib.request.urlopen('https://site.api.espn.com/apis/site/v2/sports/'+league+'/scoreboard?dates='+day,timeout=30) as f: cache[key]=json.load(f)['events']
  except Exception as e: print(key,e);cache[key]=[]
 for e in cache[key]:
  if str(e['id'])!=row['id']: continue
  c=e['competitions'][0]
  if not c['status']['type'].get('completed') or c['status']['type'].get('name')!='STATUS_FINAL': continue
  teams={t['homeAway']:t for t in c['competitors']}
  h,a=int(teams['home']['score']),int(teams['away']['score'])
  row.update(home_score=h,away_score=a,outcome=1 if h>a else 0 if h<a else None)
write(extra,records)
report={}
for row in records.values():
 g=report.setdefault(row['sport'],{}).setdefault(row['model'],dict(wins=0,losses=0,pushes=0,pending=0,brier_sum=0,calls=0))
 if 'outcome' not in row: g['pending']+=1;continue
 y,p=row['outcome'],row['probability']
 if y is None: g['pushes']+=1;continue
 if p==.5: continue
 g['calls']+=1;g['wins' if (p>.5)==bool(y) else 'losses']+=1;g['brier_sum']+=(p-y)**2
for models in report.values():
 for g in models.values(): g['brier']=g['brier_sum']/g['calls'] if g['calls'] else None
write('data/espn_model_results.json',report)
