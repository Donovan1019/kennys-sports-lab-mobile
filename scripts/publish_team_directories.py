import json, pathlib, urllib.request, concurrent.futures, datetime
root=pathlib.Path('feed')
paths={'NBA':('basketball/nba','basketball_nba'),'NFL':('football/nfl','americanfootball_nfl'),'NHL':('hockey/nhl','icehockey_nhl'),'NCAAB':('basketball/mens-college-basketball','basketball_ncaab'),'WNBA':('basketball/wnba',None)}
def get(path):
    with urllib.request.urlopen('https://site.api.espn.com/apis/site/v2/sports/'+path,timeout=20) as r: return json.load(r)
def norm(s): return ''.join(c for c in str(s).lower() if c.isalnum())
now=datetime.datetime.now(datetime.timezone.utc)
for league,(path,feed) in paths.items():
    try:
        teams=get(path+'/teams?groups=50&limit=1000' if league=='NCAAB' else path+'/teams?limit=1000')['sports'][0]['leagues'][0]['teams']
        teams=[x['team'] for x in teams]
        names=set()
        if feed:
            for g in json.loads((root/(feed+'_line_movement.json')).read_text()).get('current_slate',[]):
                try:
                    if datetime.datetime.fromisoformat(g['event_start'].replace('Z','+00:00'))>now: names.update([g['home'],g['away']])
                except (ValueError,KeyError): pass
        selected=[t for t in teams if league!='NCAAB' or norm(t.get('displayName','')) in {norm(n) for n in names}]
        def roster(t):
            try:
                data=get(path+'/teams/'+str(t['id'])+'/roster')
                players=[p for x in data.get('athletes',[]) for p in x.get('items',[x]) if p.get('displayName')]
                return str(t['id']),{'status':'OK' if players else 'UNAVAILABLE','players':[{k:p[k] for k in ('id','displayName','headshot','position','jersey','lastName') if k in p} for p in players]}
            except Exception: return str(t['id']),{'status':'UNAVAILABLE','players':[]}
        with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool: rosters=dict(pool.map(roster,selected))
        out={'generated_at':now.isoformat(),'teams':[{k:t[k] for k in ('id','displayName','shortDisplayName','location','abbreviation','logos','color','alternateColor') if k in t} for t in teams],'rosters':rosters}
        (root/('team_directory_'+league.lower()+'.json')).write_text(json.dumps(out,separators=(',',':')))
        print(league,len(teams),sum(v['status']=='OK' for v in rosters.values()))
    except Exception as e: print(league,'UNAVAILABLE',str(e))
