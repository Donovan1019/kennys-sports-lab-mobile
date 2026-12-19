"""Stage ESPN fixtures, scores and supplemental prices for the existing batch."""
import json
import os
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone, timedelta
from pathlib import Path
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

EAST = ZoneInfo('America/New_York')
WORK = Path('data/ladder_checks')
FEED = Path('feed')
LEAGUES = {
    'wnba': ('basketball_wnba','basketball/wnba'),
    'mlb': ('baseball_mlb','baseball/mlb'),
    'ncaaf': ('americanfootball_ncaaf','football/college-football'),
    'epl': ('soccer_epl','soccer/eng.1'),
    'nba': ('basketball_nba','basketball/nba'),
    'nfl': ('americanfootball_nfl','football/nfl'),
    'nhl': ('icehockey_nhl','hockey/nhl'),
    'ncaab': ('basketball_ncaab','basketball/mens-college-basketball'),
    'ufc': ('mma_mixed_martial_arts','mma/ufc'),
    'pfl': ('mma_mixed_martial_arts','mma/pfl'),
}
EXTRA = ('wnba','mlb','ncaaf','epl','ufc','pfl')


def read(path):
    try:
        return json.loads(path.read_text())
    except (OSError, ValueError):
        return {}


def stamp(t):
    return datetime.fromisoformat(t.replace('Z','+00:00'))


def get(league, suffix):
    url = 'https://site.api.espn.com/apis/site/v2/sports/'+LEAGUES[league][1]+'/'+suffix
    with urlopen(Request(url,headers={'User-Agent':'KennysSportsLab/1.0'}),timeout=7) as res:
        return json.loads(res.read(16000000))


def parse(event, c, mma=False):
    sides = c['competitors']
    if len(sides)!=2:
        raise ValueError('Not a pair')
    status = c['status']['type']
    row = dict(event_id=str(c['id']), date=c.get('date') or event['date'])
    for i, side in enumerate(sides):
        pos = ('away','home')[i] if mma else side['homeAway']
        entity = side['athlete' if mma else 'team']
        row[pos] = entity['displayName']
        row[pos+'_id'] = str(entity['id'])
        if status.get('completed') is True:
            if mma:
                if not isinstance(side.get('winner'),bool):
                    raise ValueError('Missing bout outcome')
                score = int(side['winner'])
            else:
                score = side['score']
                if isinstance(score,dict):
                    score = score['value']
            if not float(score).is_integer() or float(score)<0:
                raise ValueError('Invalid score')
            row[pos+'_score'] = int(score)
    if mma and not c.get('date'):
        raise ValueError('No bout start')
    if not row.get('away') or not row.get('home') or row['home']==row['away']:
        raise ValueError('Missing identity')
    if mma and status.get('completed') and row['away_score']+row['home_score']!=1:
        raise ValueError('No winner')
    if status.get('completed') and status.get('state')=='post':
        return 'post',row
    if status.get('name')=='STATUS_SCHEDULED' and status.get('state')=='pre':
        return 'pre',row
    return None,row


def rows(payload, mma=False):
    for event in payload.get('events',[]):
        for c in event.get('competitions',[]):
            try:
                yield parse(event,c,mma)
            except (KeyError,TypeError,ValueError):
                continue


def board(league, now):
    local = now.astimezone(EAST)
    suffix = 'scoreboard?limit=500&dates='+local.strftime('%Y%m%d')
    if league in ('ncaaf','ncaab'):
        suffix += '&groups='+('80' if league=='ncaaf' else '50')
    mma = league in ('ufc','pfl')
    games = []
    for state,r in rows(get(league,suffix),mma):
        start = stamp(r['date'])
        if state!='pre' or start<=now or start.astimezone(EAST).date()!=local.date():
            continue
        games.append(dict(r,event_id='espn-'+r['event_id'],event_start=r['date'],
                          schedule_source='ESPN scoreboard',confirmed=True,checked=now.isoformat()))
    if mma:
        # A shared main-card timestamp cannot identify an individual fight start.
        games = [g for g in games if sum(stamp(h['date'])==stamp(g['date']) for h in games)==1]
    return games


def price(slug):
    env = dict(os.environ,ODDS_SPORT=slug,SGO_SKIP_LATEST='true',SGO_PLAYER_PROPS='false',
               ODDS_MARKETS='h2h' if slug.startswith('mma') else 'h2h,spreads,totals')
    if slug.startswith('mma'):
        env['LADDER_MMA']='true'
    if not slug.startswith(('mma','soccer')) and env.get('SPORTSGAMEODDS_API_KEY'):
        if subprocess.run([sys.executable,'scripts/fetch_sportsgameodds.py'],env=env,timeout=40).returncode==0:
            return
    if env.get('THE_ODDS_API_KEY'):
        subprocess.run([sys.executable,'scripts/fetch_odds.py'],env=env,timeout=40)


def extend(league,now):
    slug,_ = LEAGUES[league]
    mma = league in ('ufc','pfl')
    path = FEED/(league+'_ladder_finals.json')
    scheduled = WORK/(league+'_schedule.json')
    scheduled.unlink(missing_ok=True)
    games = board(league,now)
    if mma:
        card = read(Path('data/pfl/events.json')) if league=='pfl' else read(FEED/'ufc_research.json')
        pairs = [({b['red'],b['blue']},b['start_time']) for b in card.get('fights',[])]
        pairs.extend(({f['name'] for f in b['fighters']},b['startTime']) for e in card.get('events',[])
                     for b in e.get('bouts',[]) if b.get('status')=='scheduled' and b.get('startTime'))
        games = [g for g in games if any(names=={g['home'],g['away']} and stamp(t)==stamp(g['date']) for names,t in pairs)]
    scheduled.write_text(json.dumps({'current_slate':games}))
    history = read(FEED/'club1000_history.json') if (FEED/'club1000_history.json').exists() else []
    pending = {r['date'] for r in history for leg in r['legs'] if leg.get('kind')=='game'
               and leg['league']==league.upper() and leg['result']=='PENDING' and r['date']<now.astimezone(EAST).date().isoformat()}
    prices = read(FEED/('ladder_mma.json' if mma else slug+'.json'))
    if mma:
        prices = max([prices,read(FEED/(slug+'.json'))],key=lambda r:r.get('fetched_at',''))
    if not pending and (not games or not prices.get('odds') or not timedelta()<=now-stamp(prices['fetched_at'])<timedelta(minutes=15)):
        return
    scores = {}
    for date in sorted(pending)[-4:]:
        suffix='scoreboard?limit=500&dates='+date.replace('-','')
        if league in ('ncaaf','ncaab'):
            suffix+='&groups='+('80' if league=='ncaaf' else '50')
        for state,r in rows(get(league,suffix),mma):
            if state=='post':
                scores[r['event_id']]=r
    ids = set()
    for g in games:
        if any(stamp(q['commence_time'])==stamp(g['date']) for q in prices.get('odds',[]) if q.get('commence_time')):
            ids.update([g['home_id'],g['away_id']])
    def finals(i):
        try:
            if not i.isdigit():
                return []
            if mma:
                return [r for state,r in rows(get(league,'athletes/'+i+'/schedule'),True) if state=='post']
            return [r for state,r in rows(get(league,'teams/'+i+'/schedule')) if state=='post']
        except (ValueError,OSError,KeyError,TypeError):
            return []
    with ThreadPoolExecutor(max_workers=4) as pool:
        for records in pool.map(finals,sorted(ids)[:48]):
            for r in records:
                scores[r['event_id']]=r
    print(league,'upcoming',len(games),'final scores',len(scores))
    if scores:
        path.write_text(json.dumps(dict(league=league,source='espn-public-completed-league-games',
            fetched_at=datetime.now(timezone.utc).isoformat(),games=list(scores.values()))))


def main():
    WORK.mkdir(parents=True,exist_ok=True)
    now=datetime.now(timezone.utc)
    def stage(league):
        try:
            if '--extra-prices' in sys.argv:
                return LEAGUES[league][0] if board(league,now) else None
            extend(league,now)
        except Exception as exc:
            print(league,'slate unavailable',type(exc).__name__)
    with ThreadPoolExecutor(max_workers=3) as pool:
        slugs=set(pool.map(stage,EXTRA if '--extra-prices' in sys.argv else LEAGUES))
    for slug in sorted(slugs-{None}):
        try:
            price(slug)
        except (OSError,subprocess.TimeoutExpired):
            print(slug,'supplement unavailable')


if __name__=='__main__':
    main()
