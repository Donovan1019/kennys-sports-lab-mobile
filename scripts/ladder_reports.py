"""Screen only upcoming slates with player prices. No sportsbook calls or credentials."""
import json
import shutil
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path
from scripts import nba_game_reports as nba
from scripts.fetch_nfl_injury_observations import parse

from scripts.ladder_slate import LEAGUES as SLATE
LEAGUES = {**{k:SLATE[k] for k in ('mlb','wnba','ncaaf','epl')},'nba': ('basketball_nba', 'basketball/nba'),
           'nhl': ('icehockey_nhl', 'hockey/nhl'),
           'nfl': ('americanfootball_nfl', 'football/nfl'),
           'ncaab': ('basketball_ncaab', 'basketball/mens-college-basketball')}
FEED = Path('feed')
WORK = Path('data/ladder_checks')


def read(path):
    try:
        return json.loads(path.read_text())
    except (ValueError, OSError):
        return {}


def pending(league, now, root=FEED):
    slug = LEAGUES[league][0]
    prices = read(root / (league + '_props.json'))
    if prices.get('sport') != slug or prices.get('status') != 'ok' or not prices.get('odds'):
        prices = read(root / (slug + '.json'))
        if prices.get('sport') != slug or prices.get('status') != 'ok' or not prices.get('odds'):
            return False
    calendar = read(root / (slug + '_line_movement.json'))
    if root==FEED:
        calendar = read(WORK / (league + '_schedule.json')) or calendar
    for game in calendar.get('current_slate', []):
        if game.get('schedule_source') != 'ESPN scoreboard':
            continue
        try:
            start = datetime.fromisoformat(game['event_start'].replace('Z', '+00:00'))
            if start > now and start.astimezone(nba.EAST).date() == now.astimezone(nba.EAST).date():
                return True
        except (KeyError, TypeError, ValueError, AttributeError):
            continue
    return False


def screen(payload, league, now):
    # Same league-grouped format as the existing ESPN NFL collector.
    parsed = parse(payload, now.isoformat())
    teams, rejected = {}, parsed['invalid_records']
    for row in parsed['injuries']:
        team = row.get('team')
        reported = datetime.fromisoformat(row['reported_at'].replace('Z', '+00:00'))
        if not isinstance(team, str) or not team.strip() or reported > now:
            rejected += 1
            continue
        teams.setdefault(team.strip(), []).append(dict(name=row['player'], status=row['status'],
                                                    id=row['espn_athlete_id']))
    if not teams:
        raise ValueError('No valid team listings')
    return dict(league=league, checked=now.isoformat(), teams=teams, invalid=rejected,
                source='https://site.api.espn.com/apis/site/v2/sports/' + LEAGUES[league][1] + '/injuries')


def supplemental(league):
    url = 'https://site.api.espn.com/apis/site/v2/sports/' + LEAGUES[league][1] + '/injuries'
    request = urllib.request.Request(url, headers={'User-Agent': 'KennysSportsLab/1.0'})
    with urllib.request.urlopen(request, timeout=12) as response:
        raw = response.read(8000001)
        if len(raw) > 8000000:
            raise ValueError('Oversized ESPN report')
    result = screen(json.loads(raw), league, datetime.now(timezone.utc))
    print(league, 'ESPN injury screen', len(result['teams']), 'teams,',
          sum(map(len, result['teams'].values())), 'listings,', result['invalid'], 'invalid')
    (WORK / (league + '.json')).write_text(json.dumps(result))


def official():
    # Stage separately so the hourly NBA publisher remains the only owner of its feed.
    dest = WORK / 'nba_official.json'
    previous = FEED / 'nba_injury_reports.json'
    if previous.exists():
        shutil.copyfile(previous, dest)
        stamp = read(dest).get('published_at')
        if stamp and timedelta() <= datetime.now(timezone.utc) - datetime.fromisoformat(stamp) < timedelta(minutes=15):
            return
    nba.generate(dest)


def attempt(job):
    try:
        if job == 'official':
            official()
        else:
            supplemental(job)
    except Exception as exc:
        print(job, 'injury screen unavailable:', type(exc).__name__, str(exc)[:180])


def main():
    WORK.mkdir(parents=True, exist_ok=True)
    now = datetime.now(timezone.utc)
    jobs = [league for league in LEAGUES if pending(league, now)]
    if 'nba' in jobs:
        jobs.append('official')
    for name in [*LEAGUES, 'nba_official']:
        (WORK / (name + '.json')).unlink(missing_ok=True)
    with ThreadPoolExecutor(max_workers=5) as executor:
        list(executor.map(attempt, jobs))


if __name__ == '__main__':
    main()
