#!/usr/bin/env python3
"""Build observed NFL opponent defensive splits from ESPN completed-game box scores.
No inferred ranks or fake player targets. Missing categories stay absent.
"""
import json, re, urllib.request, statistics, time, http.client, urllib.error
from datetime import datetime, timezone
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
BASE='https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event='
FIELDS=['pass_attempts_allowed','completions_allowed','passing_yards_allowed','passing_tds_allowed','rush_attempts_allowed','rushing_yards_allowed','rushing_tds_allowed','targets_allowed','receptions_allowed','receiving_yards_allowed','receiving_tds_allowed']
def fetch_json(url):
    """Retry transient transport and truncated JSON failures; never suppress final failure."""
    for attempt in range(4):
        try:
            req=urllib.request.Request(url,headers={'User-Agent':'KennysSportsLab/1.0'})
            with urllib.request.urlopen(req,timeout=30) as response:
                return json.load(response)
        except urllib.error.HTTPError as exc:
            if exc.code not in (408,429,500,502,503,504) or attempt==3:raise
        except (http.client.IncompleteRead, urllib.error.URLError, TimeoutError, ConnectionError, json.JSONDecodeError, UnicodeDecodeError):
            if attempt==3:raise
        time.sleep(2**attempt)

def number(v):
    try:return float(str(v).replace(',',''))
    except (TypeError,ValueError):return None
def athlete_position(person, athlete, category):
    """Resolve ESPN athlete position from boxscore or roster metadata; never guess."""
    candidates=[person.get('position'),athlete.get('position'),person.get('positionAbbreviation'),athlete.get('positionAbbreviation')]
    for candidate in candidates:
        if isinstance(candidate,dict):candidate=candidate.get('abbreviation') or candidate.get('name')
        if isinstance(candidate,str) and candidate.strip().lower() in ('qb','rb','wr','te'):
            return candidate.strip().lower()
    return ''

def parse_box(payload, team_rosters=None):
    """Return team keyed observed offensive stats from ESPN boxscore."""
    box=payload.get('boxscore') or {}
    out={}
    # ESPN summary often omits position from statistical rows but supplies it in rosters.
    # Join by stable athlete ID; names and statistical category are not safe identifiers.
    roster_positions=dict(team_rosters or {})
    for roster in (payload.get('rosters') or []) + (box.get('rosters') or []):
        for entry in (roster.get('roster') or roster.get('athletes') or []):
            person=entry.get('athlete') or entry
            athlete_id=person.get('id')
            position=athlete_position(person,entry,'')
            if athlete_id and position:
                roster_positions[str(athlete_id)]=position
    for side in box.get('players') or []:
        team=(side.get('team') or {}).get('displayName')
        if not team:continue
        values={'overall':{},'qb':{},'rb':{},'wr':{},'te':{}}
        for category in side.get('statistics') or []:
            name=str(category.get('name') or category.get('type') or '').lower()
            if 'receiv' in name:name='receiving'
            elif 'rush' in name:name='rushing'
            elif 'pass' in name:name='passing'
            labels=[str(x).strip().lower() for x in category.get('labels') or []]
            for athlete in category.get('athletes') or []:
                raw=athlete.get('stats') or []
                person=athlete.get('athlete') or {}
                position=athlete_position(person,athlete,name) or roster_positions.get(str(person.get('id') or athlete.get('id') or ''),'')
                # Do not infer QB from passing category: RB/WR trick plays exist.
                if name=='receiving' and position not in ('qb','rb','wr','te'):
                    # Position unknown: retain accurate team-wide receiving totals only.
                    position=''
                buckets=[values['overall']] + ([values[position]] if position in ('qb','rb','wr','te') else [])
                for i,label in enumerate(labels):
                    if i>=len(raw):continue
                    value=raw[i]
                    if name=='passing':
                        if label in ('cmp/att','c/att') and '/' in str(value):
                            try:
                                cmp,att=map(int,str(value).split('/')[:2])
                                for bucket in buckets:
                                    bucket['completions_allowed']=bucket.get('completions_allowed',0)+cmp
                                    bucket['pass_attempts_allowed']=bucket.get('pass_attempts_allowed',0)+att
                            except ValueError:pass
                        if label in ('yds','yards'):
                            v=number(value)
                            if v is not None:
                                for bucket in buckets:bucket['passing_yards_allowed']=bucket.get('passing_yards_allowed',0)+v
                        if label in ('td','tds'):
                            v=number(value)
                            if v is not None:
                                for bucket in buckets:bucket['passing_tds_allowed']=bucket.get('passing_tds_allowed',0)+v
                    elif name=='rushing':
                        key={'car':'rush_attempts_allowed','att':'rush_attempts_allowed','yds':'rushing_yards_allowed','td':'rushing_tds_allowed'}.get(label)
                        v=number(value)
                        if key and v is not None:
                            for bucket in buckets:bucket[key]=bucket.get(key,0)+v
                    elif name=='receiving':
                        key={'rec':'receptions_allowed','receptions':'receptions_allowed','tgt':'targets_allowed','tar':'targets_allowed','targets':'targets_allowed','yds':'receiving_yards_allowed','yards':'receiving_yards_allowed','td':'receiving_tds_allowed','tds':'receiving_tds_allowed'}.get(label)
                        v=number(value)
                        if key and v is not None:
                            for bucket in buckets:bucket[key]=bucket.get(key,0)+v
        out[team]=values
    return out
# Individual passers can have negative yardage (including trick-play passers).
# A QB subtotal can therefore exceed the sum of all passers without an aggregation error.
SIGNED_FIELDS={'passing_yards_allowed','rushing_yards_allowed','receiving_yards_allowed'}
def validate_box(box):
    for team,positions in box.items():
        overall=positions['overall']
        for field in FIELDS:
            value=overall.get(field)
            if value is not None and (not isinstance(value,(int,float)) or (value<0 and field not in SIGNED_FIELDS)):raise ValueError(f'Invalid {team} {field}: {value}')
        for position in ('qb','rb','wr','te'):
            for field,value in positions[position].items():
                if field not in FIELDS or not isinstance(value,(int,float)) or (value<0 and field not in SIGNED_FIELDS):raise ValueError(f'Invalid {team} {position} {field}')
                # Signed yardage can be negative for other positions, so a position
                # subtotal may legitimately exceed the net team total.
                if field not in SIGNED_FIELDS and value>overall.get(field,0)+0.01:raise ValueError(f'Position {position} {field} exceeds overall: {team}')

def season_of(dt):
    return dt.year-(1 if dt.month<2 else 0)
def fetch_team_roster(team_id, year):
    """Resolve positions from ESPN season-specific team roster using stable athlete IDs."""
    url=f'https://site.api.espn.com/apis/site/v2/sports/football/nfl/teams/{team_id}/roster?season={year}'
    data=fetch_json(url)
    positions={}
    def visit(value):
        if isinstance(value,list):
            for item in value:visit(item)
        elif isinstance(value,dict):
            athlete=value.get('athlete') if isinstance(value.get('athlete'),dict) else value
            athlete_id=athlete.get('id')
            pos=athlete_position(athlete,value,'')
            if athlete_id and pos:positions[str(athlete_id)]=pos
            for key in ('athletes','items','roster'):
                if key in value:visit(value[key])
    visit(data)
    return positions

def build():
    completed=json.loads((ROOT/'feed/nfl_completed_games.json').read_text())['games']
    odds=json.loads((ROOT/'feed/americanfootball_nfl.json').read_text())['odds']
    upcoming={}
    for o in odds:
        if o.get('event_id') and o.get('event') and o.get('commence_time'):
            parts=o['event'].split(' @ ')
            if len(parts)==2:upcoming[o['event_id']]={'event_id':o['event_id'],'away':parts[0],'home':parts[1],'time':o['commence_time']}
    histories={};errors=[];calls=0;roster_cache={};roster_errors=0
    for game in completed:
        date=datetime.fromisoformat(game['date'].replace('Z','+00:00'))
        if season_of(date) not in (2025,2026):continue
        eid=game.get('event_id')
        if not eid:continue
        try:
            payload=fetch_json(BASE+str(eid))
            calls+=1
            team_rosters={}
            for side in (payload.get('boxscore') or {}).get('players') or []:
                team_id=(side.get('team') or {}).get('id')
                if not team_id:continue
                key=(str(team_id),season_of(date))
                if key not in roster_cache:
                    try:roster_cache[key]=fetch_team_roster(*key)
                    except Exception:roster_cache[key]={};roster_errors+=1
                team_rosters.update(roster_cache[key])
            offensive=parse_box(payload,team_rosters)
            validate_box(offensive)
            for defense,offense in ((game['home'],game['away']),(game['away'],game['home'])):
                stats=offensive.get(offense)
                if stats:histories.setdefault(defense,[]).append((date,stats))
        except Exception as exc:
            errors.append({'event_id':eid,'reason':type(exc).__name__,'detail':str(exc)[:240]})
    events=[]
    for g in upcoming.values():
        kickoff=datetime.fromisoformat(g['time'].replace('Z','+00:00'))
        season=season_of(kickoff)
        matchup={}
        for period,year in (('season',season),('last4',season),('previous',season-1)):
            samples_by_side={}
            for side,team in (('home',g['home']),('away',g['away'])):
                samples=[(date,stats) for date,stats in histories.get(team,[]) if season_of(date)==year and date<kickoff]
                samples.sort(key=lambda x:x[0],reverse=True)
                if period=='last4':samples=samples[:4]
                samples_by_side[side]=samples
            matchup[period]={}
            for position in ('overall','qb','rb','wr','te'):
                sides={}
                for side,samples in samples_by_side.items():
                    agg={}
                    for field in FIELDS:
                        nums=[stats[position][field] for _,stats in samples if field in stats.get(position,{})]
                        if nums:agg[field]={'value':round(statistics.mean(nums),2),'sample_size':len(nums),'games_in_window':len(samples),'coverage_pct':round(100*len(nums)/len(samples),1) if samples else 0}
                    if agg:agg['summary']=str(len(samples))+' eligible '+str(year)+' games · '+position.upper()+' · metric sample counts vary'
                    sides[side]=agg
                matchup[period][position]=sides
        events.append({'event_id':g['event_id'],'away':g['away'],'home':g['home'],'commence_time':g['time'],'matchup_stats':matchup})
    if not histories:raise SystemExit('No valid boxscore history fetched; refusing to replace existing snapshot')
    if errors:
        print('ESPN boxscore fetch errors:',len(errors),'of',len(completed))
        from collections import Counter
        print('Rejection breakdown:',dict(Counter((e['reason'],e.get('detail','')) for e in errors)))
    print('ESPN team-season rosters:',len(roster_cache),'roster fetch errors:',roster_errors,'position IDs:',sum(map(len,roster_cache.values())))
    if not any(stats[p] for games in histories.values() for _,stats in games for p in ('rb','wr','te')):raise SystemExit('No RB/WR/TE position-attributed boxscores; refusing misleading positional snapshot')
    if not any(e['matchup_stats']['season']['overall']['home'] or e['matchup_stats']['season']['overall']['away'] for e in events):raise SystemExit('No observed defensive samples: refusing empty snapshot')
    coverage={p:sum(bool(e['matchup_stats']['season'][p]['home'] or e['matchup_stats']['season'][p]['away']) for e in events) for p in ('overall','qb','rb','wr','te')}
    print('Observed positional coverage:',coverage)
    out={'source':'espn-public-nfl-summary-boxscore','generated_at':datetime.now(timezone.utc).isoformat(),'games_scanned':calls,'games_failed':len(errors),'teams_with_data':len(histories),'position_coverage':coverage,'errors':errors[:20],'events':events}
    path=ROOT/'feed/americanfootball_nfl_defensive_comparison.json'
    path.write_text(json.dumps(out,separators=(',',':'))+chr(10))
    print('Saved',len(events),'event comparisons;',len(histories),'teams;',calls,'box scores;',len(errors),'failed')
if __name__=='__main__':build()
