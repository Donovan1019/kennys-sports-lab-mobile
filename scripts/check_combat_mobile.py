"""Run against a local checkout or the deployed site. No credentialed API calls."""
import sys
import time
from playwright.sync_api import sync_playwright

base = sys.argv[1].rstrip('/')
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome', args=['--no-sandbox'])
    page = browser.new_page(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.set_default_timeout(20000)
    for sport in ['ufc','pfl']:
        url = base+'/'+sport+'.html?check='+str(time.time_ns())
        assert page.goto(url).ok
        assert page.evaluate('''()=>{const ids=[...document.querySelectorAll('[id]')].map(x=>x.id);return ids.length===new Set(ids).size}''')
        if sport == 'ufc':
            page.wait_for_function("""() => window.KSLCombat &&
                !/Loading/i.test(document.querySelector('#ufc-current-card-status').innerText) &&
                !/Checking/i.test(document.querySelector('#ufc-comparison-status').innerText) &&
                document.querySelector('#ksl-ufc-projection [role=status]')?.textContent.length>0""")
            page.wait_for_function("""()=>!/(Loading|Checking)/i.test(document.querySelector('#ksl-shared-odds [role=status]')?.textContent||'Loading')""")
            status = page.inner_text('#ufc-current-card-status')
            print('UFC',status, page.inner_text('#ufc-comparison-status'),page.inner_text('#ksl-shared-odds [role=status]'))
            assert 'UNAVAILABLE' not in status, status
            n=page.locator('#ufc-current-card-list article').count()
            assert n==page.locator('#ufc-comparison-list article').count()==page.locator('.ksl-ufc-projection-card').count(), [n,page.inner_text('#ksl-ufc-projection [role=status]')]
            if n:
                page.locator('#ksl-ufc-projection select').nth(1).select_option(index=1)
                assert page.locator('.ksl-ufc-projection-card').count()==1
            page.click('#ufc-top-reload-odds')
            page.wait_for_function("()=>!document.querySelector('#ufc-top-reload-status').textContent.includes('Refreshing')")
        else:
            page.wait_for_function("()=>!document.querySelector('#feed-status').textContent.includes('CHECKING')")
            print('PFL',page.inner_text('#feed-status'),page.inner_text('#pfl-note'),page.inner_text('#fight-count'))
            assert 'UNAVAILABLE' not in page.inner_text('#feed-status')
            cards=page.locator('#fight-board article')
            n=cards.count()
            assert n==int(page.inner_text('#fight-count'))
            page.fill('#fight-search','nonexistent fighter xyz')
            assert cards.count()==0
            page.fill('#fight-search','')
            page.select_option('#market','total')
            assert page.locator('#fight-board [data-market=total]').count()==n
            page.select_option('#sort','confidence')
            page.select_option('#only-ready','ready')
            if page.inner_text('#edge-count')=='0':
                assert cards.count()==0
            page.click('#generate-parlay')
            print('PFL parlay',page.inner_text('#parlay-result')[:170])
            assert page.inner_text('#parlay-result').strip()
        page.wait_for_function("()=>document.querySelector('#fight-sources').innerText.includes('matched')")
        print('Alternate coverage',sport,page.inner_text('#fight-sources').replace('\n',' '))
        if sport=='pfl':
            page.select_option('#only-ready','all')
            page.select_option('#market','all')
        target='#fight-board' if sport=='pfl' else '#ufc-current-card-list'
        print('Rendered reference rows',sport,page.locator(target+' .fight-price').count())
        if sport=='ufc':
            print('Alternate UFC estimates',page.locator(target+' [data-elo]').count(),'distance',page.locator(target+' [data-distance]').count())
            assert page.locator(target+' .fight-model').count()==page.locator('#ufc-comparison-list .fight-model').count()
        assert page.locator(target+' [data-conflict] .fight-price').count()==0
        assert page.locator(target+' .fight-price').count()==page.locator(target+' .fight-price .fight-stamp').count()
        width=page.evaluate('document.documentElement.scrollWidth')
        print(sport,'mobile width',width,'cards',n,'errors',errors)
        assert width<=392 and not errors
    if base.startswith('http://127.0.0.1'):
        # Exercise an actual future DK pair, a stale price and an unrelated MMA fight.
        import datetime as dt
        origin=dt.datetime.now(dt.timezone.utc)
        def stamp(minutes):
            return (origin+dt.timedelta(minutes=minutes)).isoformat()
        matchup=dict(id='fixture',red='A One',blue='B Two',start_time=stamp(300),event='Test')
        card=dict(sport='UFC',generated_at=stamp(-2),fights=[matchup])
        quote=dict(event_id='x',market='h2h',event='A One @ B Two',commence_time=stamp(300),price=-110,bookmaker='draftkings',updated_at=stamp(-3))
        quotes=[dict(quote,selection=name) for name in ['A One','B Two']]
        quotes.append(dict(quote,event_id='y',event='A One @ C Three',selection='C Three'))
        quotes.append(dict(quote,event_id='z',selection='A One',updated_at=stamp(-21)))
        odds=dict(source='sportsgameodds-v2',sport='mma_mixed_martial_arts',status='ok',odds=quotes,fetched_at=stamp(-1))
        page.route('**/feed/ufc_research.json*',lambda route:route.fulfill(json=card))
        page.route('**/feed/mma_mixed_martial_arts.json*',lambda route:route.fulfill(json=odds))
        page.goto(base+'/ufc.html')
        page.wait_for_function("()=>document.querySelector('#ksl-shared-odds [role=status]').textContent.includes('2 fresh saved selections · 1 stale saved selections')")
        assert 'C Three' not in page.inner_text('#ksl-shared-odds')
        assert not errors, errors
        page.goto(base+'/pfl.html')
        page.route('**/data/pfl/events.json*' ,lambda route:route.abort())
        page.reload()
        page.wait_for_function("()=>document.querySelector('#feed-status').textContent.includes('UNAVAILABLE')")
        assert page.locator('#fight-board article').count()==0
    browser.close()
