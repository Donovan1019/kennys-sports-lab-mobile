"""Smoke-test module chrome and real gallery files in mobile Chrome."""
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from playwright.sync_api import sync_playwright

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

def check():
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
            width = page.evaluate('document.documentElement.scrollWidth')
            print(path, width, 'px')
        for sport, ids in {
            'NBA': [3059318,3908809,3202,5041939], 'NFL':[4429615,3916655,4379399,3045282],
            'NHL':[3988803,4294163,3151187,3114722], 'NCAAB':[5103630,5054083,5101849,4897438]
        }.items():
            for pid in ids:
                src = f'{sport.lower()}-{pid}.webp'
                page.goto(f'{base}players.html?league={sport}&player={pid}',wait_until='domcontentloaded')
                page.locator(f'#spotlight [data-media="render"] img[src$="{src}"]').wait_for()
                print('Loaded',src)
        browser.close()
    server.shutdown()

if __name__ == '__main__':
    check()
