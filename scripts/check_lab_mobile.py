"""Smoke-test module chrome and real gallery files in mobile Chrome."""
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from playwright.sync_api import sync_playwright

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

def check():
    import subprocess, json
    saved=Path('feed/ladder_up.json')
    snapshot=json.loads(saved.read_text()) if saved.exists() else None
    subprocess.run(['node','--test','tests/ladder-up.test.cjs','tests/ladder-search.test.cjs'], check=True)
    subprocess.run(['node','scripts/build_ladder.cjs'], check=True)
    server = ThreadingHTTPServer(('127.0.0.1', 0), Quiet)
    Thread(target=server.serve_forever, daemon=True).start()
    base = f'http://127.0.0.1:{server.server_port}/'
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', args=['--no-sandbox'])
        page = browser.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
        page.route('**/*',lambda route: route.continue_() if route.request.url.startswith(base) else route.abort())
        page.set_default_timeout(10000)
        urls = sorted(p.name for p in Path('.').glob('*.html') if 'lab-theme.css' in p.read_text())
        assert len(urls) >= 30
        for path in urls:
            page.goto(base+path,wait_until='domcontentloaded')
            page.wait_for_function("getComputedStyle(document.body).backgroundColor === 'rgb(7, 10, 8)'")
            if path in ('nba.html','nfl.html','nhl.html','ncaab.html'):
                page.locator('.lab-markets summary').click()
                page.locator('.lab-markets select').select_option('prop')
                page.wait_for_function("document.querySelector('.lab-markets p').textContent.length > 0")
                assert page.locator('.lab-markets').evaluate('(e)=>e.scrollWidth<=e.clientWidth+1')
                page.locator('.lab-markets select').select_option('game')
            if path in ('index.html','top-3-consensus.html'):
                page.locator('a[href="./ladder-up.html"]').first.wait_for()
            width = page.evaluate('document.documentElement.scrollWidth')
            assert width<=391, (path,width)
            print(path, width, 'px')
        for sport, ids in {
            'NBA': [3059318,3908809,3202,5041939], 'NFL':[4429615,3916655,4379399,3045282,4612826,3138826],
            'NHL':[3988803,4294163,3151187,3114722,2970615], 'NCAAB':[5103630,5054083,5101849,4897438,4873209]
        }.items():
            for pid in ids:
                src = f'{sport.lower()}-{pid}.webp'
                page.goto(f'{base}players.html?league={sport}&player={pid}',wait_until='domcontentloaded')
                page.locator(f'#spotlight [data-media="render"] img[src$="{src}"]').wait_for()
                print('Loaded',src)
        # Use isolated fixtures to test different schedule and price identifiers.
        from datetime import datetime, timezone, timedelta
        from urllib.parse import urlencode
        def reply(obj):
            return lambda route: route.fulfill(json=obj)
        for sport in ('basketball_nba','americanfootball_nfl','icehockey_nhl','basketball_ncaab'):
            now=datetime.now(timezone.utc)
            tip=(now+timedelta(hours=1)).isoformat()
            game=dict(event_id='espn-1',away='Visitors',home='Hosts',event_start=tip,schedule_source='ESPN scoreboard')
            quote=dict(event_id='book-1',event='Visitors @ Hosts',commence_time=tip,price=-110,
                       updated_at=now.isoformat(),selection='Visitors',market='h2h',bookmaker='draftkings')
            prop=dict(quote,market='player_points',player='Test Player',team='Hosts',point=2.5,selection='Over')
            feed=dict(fetched_at=now.isoformat(),source='sportsgameodds-v2',status='ok',sport=sport,odds=[quote])
            data={sport+'_line_movement':dict(current_slate=[game]),sport:feed,
                  sport.split('_')[1]+'_props':dict(feed,source='sportsgameodds-v2-player-props',odds=[prop])}
            for name, payload in data.items():
                page.route(base+'feed/'+name+'.json',reply(payload))
            page.goto(base+'matchup.html?'+urlencode(dict(sport=sport,event='espn-1',start=tip)),wait_until='domcontentloaded')
            page.locator('#cockpit-nav button',has_text='Markets').click()
            page.locator('.quote-line',has_text='Visitors').wait_for()
            page.locator('#match-tabs button',has_text='Player props').click()
            page.locator('.quote-line',has_text='Test Player').wait_for()
            page.locator('.quote-controls select[aria-label="All players"]').select_option('Test Player')
            assert page.locator('.quote-board').evaluate('(e)=>e.scrollWidth<=e.clientWidth+1')
            print('Verified market tabs',sport)
        # Exercise two-book projections with a controlled clock and expire them on screen.
        now = datetime.now(timezone.utc)
        page.clock.install(time=now)
        tip = (now + timedelta(hours=2)).isoformat()
        stamp = now.isoformat()
        quotes, sides = [], []
        for book in ('draftkings', 'fanduel'):
            for team, price, prob in [('Away', -160, .65), ('Home', 140, .35)]:
                shared = dict(event_id='one',event='Away @ Home',bookmaker=book,price=price,
                              commence_time=tip,updated_at=stamp)
                quotes.append(dict(shared,market='h2h',selection=team))
                sides.append(dict(shared,team=team,model_probability=prob,mc_probability=prob,
                                  single_leg_ev=0,stress_ev_minus_3pp=0))
        feeds = {
            'basketball_nba': dict(status='ok', sport='basketball_nba', fetched_at=stamp,
                                   source='sportsgameodds-v2', odds=quotes),
            'nba_ml_betting_readiness': dict(status='not_bet_eligible',checks={}),
            'nba_ml_simulation_audit': dict(status='simulated_not_bet_eligible', draws=10000,
                                            games=sides, parlays=[], generated_at=stamp,
                                            odds_fetched_at=stamp, model_generated_at=stamp)
        }
        for name,payload in feeds.items():
            page.route(base+'feed/'+name+'.json?*',reply(payload))
        page.route(base+'ml-test', lambda route:route.fulfill(content_type='text/html',
                   body='<p id="nba-ml-status"></p><section id="nba-ml-cards"></section>'))
        page.goto(base+'ml-test')
        page.add_script_tag(url=base+'nba_ml_parlays.js')
        page.get_by_text('Projected game winners',exact=False).wait_for()
        assert 'NO BET-CERTIFIED PARLAY' in page.locator('#nba-ml-status').inner_text()
        page.clock.fast_forward(901000)
        page.get_by_text('ODDS FEED STALE',exact=False).wait_for()
        assert 'Projected game winners' not in page.locator('#nba-ml-cards').inner_text()
        print('Verified two-book projection and 15-minute expiry')
        # Replay the last actual publication at its original clock. Measure
        # synchronous control changes including layout, excluding network time.
        if snapshot and snapshot.get('legs'):
            bench = browser.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
            # Fix only the slate timestamp. Leave performance.now on its real clock.
            epoch=datetime.fromisoformat(snapshot['generated'].replace('Z','+00:00')).timestamp()
            bench.add_init_script(f'Date.now = () => {round(epoch*1000)};')
            bench.route(base+'feed/ladder_up.json*',reply(snapshot))
            bench.goto(base+'ladder-up.html')
            bench.locator('#ticket article').wait_for(timeout=9000)
            timings=bench.evaluate("""()=>{
                const by=id=>document.getElementById(id);
                const targets=[...document.querySelectorAll('[data-goal]')];
                function time(change){
                  const samples=[];
                  for(let i=0;i<9;i++){
                    const start=performance.now();
                    for(let j=0;j<12;j++){
                      change(i*12+j);
                      void by('ticket').offsetHeight;
                    }
                    samples.push((performance.now()-start)/12);
                  }
                  return Number(samples.sort((a,b)=>a-b)[4].toFixed(3));
                }
                const tabs=time(i=>targets[i%3].click());
                const sizes=time(i=>{
                  by('size').value=['0','2','3','4'][i%4];
                  by('size').dispatchEvent(new Event('change'));
                });
                by('size').value='0';
                by('size').dispatchEvent(new Event('change'));
                const live=targets.find(t=>t.querySelector('small').textContent.includes('legs'));
                if(live)live.click();
                const stake=live?time(i=>{
                  by('stake').value=String(i+1);
                  by('stake').dispatchEvent(new Event('input'));
                }):null;
                return {tabs,sizes,stake};
            }""")
            print('Ladder mobile Chrome median ms',len(snapshot['legs']),'lines',timings)
            assert timings['tabs']>0 and timings['sizes']>0, 'Missing mobile timing data'
            assert bench.evaluate('document.documentElement.scrollWidth')<=391
            bench.close()
        # Isolate a known Eastern slate, book filter, odds targets and price expiry.
        page = browser.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
        page.set_default_timeout(9000)
        stamp = '2026-12-18T17:00:00Z'
        clock = datetime.fromisoformat(stamp.replace('Z','+00:00'))
        page.clock.install(time=clock)
        ms = int(clock.timestamp()*1000)
        legs=[dict(league='NBA',sport='basketball_nba',game='espn-'+i,team='Home'+i,
                   opponent='Away'+i,id='nba/'+i,player='Player '+i,event='Away @ Home',
                   observed=ms,until=ms+900000,start=ms+3600000,line=19.5,price=-240,
                   side='Over',market='Points',book='fanduel',status='RESEARCH',p=.8,score=.7,
                   n=20,hits=17,last=4,cost=.69,marketP=.68,projection=22,values=[25,18,20,21,24],
                   available='Availability unverified',source='test',provider='test',latest='Dec 17')
              for i in '1234']
        responses=[]
        def serve_ladder(route):
            responses.append(route.request.headers.get('if-none-match'))
            if len(responses)==1:
                route.fulfill(json=dict(schema=1,date='2026-12-18',generated=stamp,coverage=[],legs=legs),
                              headers={'ETag':'"ladder-one"'})
            elif len(responses)==2:
                route.fulfill(status=304)
            else:
                route.fulfill(status=503)
        page.route(base+'feed/ladder_up.json*',serve_ladder)
        page.goto(base+'ladder-up.html')
        page.locator('#ticket .leg').first.wait_for()
        assert page.locator('#ticket .leg').count()==2
        page.locator('[data-goal="200"]').click()
        assert 'Pass' in page.locator('#ticket').inner_text()
        page.locator('[data-goal="300"]').click()
        page.locator('#size').select_option('4')
        assert page.locator('#ticket .leg').count()==4
        page.locator('#ticket .compare summary').click()
        assert 'Minimum combined price' in page.locator('#ticket .compare').inner_text()
        page.locator('#ticket .leg summary').first.click()
        assert page.evaluate('document.documentElement.scrollWidth')<=391
        before=page.locator('#payout').inner_text()
        page.locator('#stake').fill('10')
        assert before!=page.locator('#payout').inner_text()
        assert page.locator('#ticket details[open]').count()==2
        page.locator('#reload').click()
        page.wait_for_function("!document.querySelector('#reload').disabled")
        assert responses[1]=='"ladder-one"'
        assert page.locator('#ticket details[open]').count()==2
        page.locator('#reload').click()
        page.locator('#notice').wait_for()
        assert page.locator('#ticket .leg').count()==4
        page.locator('#book').select_option('draftkings')
        assert 'Pass' in page.locator('#ticket').inner_text()
        page.locator('#book').select_option('fanduel')
        assert page.locator('#ticket .leg').count()==4
        page.clock.fast_forward(901000)
        page.locator('#archive').wait_for()
        assert page.locator('#ticket .leg').count()==0
        print('Verified Ladder Up controls, mobile evidence and expiry')
        browser.close()
    server.shutdown()

if __name__ == '__main__':
    check()
