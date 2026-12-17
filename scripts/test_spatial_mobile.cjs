// Exercise the shipped pages with deterministic fixture responses and real WebGL.
const { chromium } = require('playwright');
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const origin = 'https://lab.test';
const now = Date.now();
const game = (id, minutes) => ({
  event_id: id,
  event_start: new Date(now + minutes * 60000).toISOString(),
  schedule_source: 'ESPN scoreboard',
  home: 'Chicago Bulls',
  away: 'Utah Jazz',
  score_simulation: {
    trials: 10000,
    cutoff: new Date(now - 3600000).toISOString(),
    status: 'INDEPENDENT_SCORE_RESEARCH_ONLY',
    home_win_probability: 0.56,
    away_win_probability: 0.42,
    tie_probability: 0.02,
    projected_away_score: 90,
    projected_home_score: 92,
    projected_total: 182,
  },
  latest_home_probability: 0.54,
  median_change_pp: 1.25,
  fresh_bookmakers: 0,
  quote_freshness_status: 'STALE_RESEARCH_ONLY',
});
const fixtures = {
  basketball_nba: [game('a', 20)],
  americanfootball_nfl: [{ ...game('b', 35), away: 'New York Jets', home: 'Buffalo Bills' }],
  icehockey_nhl: [{ ...game('c', 50), away: 'New York Islanders', home: 'Colorado Avalanche' }],
  basketball_ncaab: [{ ...game('d', 60), score_simulation: null }],
};
function target(sport) {
  const g = fixtures[sport][0];
  return origin + '/matchup.html?' + new URLSearchParams({ sport, event: g.event_id, start: g.event_start });
}
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.KSL_CHROMIUM || undefined,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  try {
    const page = await browser.newPage({
      isMobile: true,
      hasTouch: true,
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      reducedMotion: 'reduce',
      timezoneId: 'America/New_York',
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    let webgl = true;
    const picture = await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 160;
      c.height = 120;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#ff0000';
      ctx.fillRect(0, 0, 160, 60);
      ctx.fillStyle = '#00ff00';
      ctx.fillRect(0, 60, 160, 60);
      return c.toDataURL();
    });
    const player = {
      id: '111',
      displayName: 'Test Player',
      headshot: { href: picture },
      position: { abbreviation: 'G' },
    };
    await page.route('**/*', (route) => {
      const { origin: site, pathname } = new URL(route.request().url());
      if (pathname.endsWith('/babylon.js') && webgl)
        return route.fulfill({ path: require.resolve('babylonjs') });
      if (site !== origin) return route.abort();
      const league = pathname.match(/^\/feed\/(.+)_line_movement\.json$/)?.[1];
      if (league) return route.fulfill({ json: { current_slate: fixtures[league] || [] } });
      if (pathname === '/feed/team_directory_nba.json')
        return route.fulfill({
          json: {
            teams: [
              { id: '1', displayName: 'Utah Jazz' },
              { id: '2', displayName: 'Chicago Bulls' },
            ],
            rosters: { 1: { players: [player] }, 2: { players: [] } },
          },
        });
      if (/^\/[\w.-]+\.(js|html|css)$/.test(pathname) && fs.existsSync('.' + pathname))
        return route.fulfill({ path: path.resolve('.' + pathname) });
      return route.fulfill({ status: 404, body: 'no fixture' });
    });
    const one = (s) => page.locator(s);
    const click = (name) => page.getByRole('button', { name, exact: true }).click();
    async function fits() {
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    }
    // Read pixels synchronously after a WebGL frame. A status string alone cannot prove rendering.
    async function rendered(selector, portrait = false) {
      await one(selector).waitFor();
      await page.waitForFunction(
        ({ selector, portrait }) => {
          const canvas = document.querySelector(selector);
          const engine = BABYLON.EngineStore.Instances.find((e) => e.getRenderingCanvas() === canvas);
          const scene = engine?.scenes[0];
          if (!scene?.isReady()) return false;
          scene.render();
          const c = document.createElement('canvas');
          c.width = 80;
          c.height = 80;
          const ctx = c.getContext('2d');
          ctx.drawImage(canvas, 0, 0, 80, 80);
          const pixels = ctx.getImageData(0, 0, 80, 80).data;
          let top = 0,
            bottom = 0,
            lit = 0;
          for (let i = 0; i < pixels.length; i += 4) {
            const r = pixels[i],
              g = pixels[i + 1];
            if (Math.max(r, g) > 90) lit++;
            if (r > 180 && g < 40 && i < pixels.length / 2) top++;
            if (g > 180 && r < 40 && i > pixels.length / 2) bottom++;
          }
          return portrait ? top > 100 && bottom > 100 : lit > 100;
        },
        { selector, portrait },
        { timeout: 30000 },
      );
    }
    await page.goto(origin + '/index.html');
    await rendered('.preview-stage canvas');
    await fits();
    assert.equal(await one('#arena-link').evaluate((a) => a.href), target('basketball_nba'));
    await click('Next matchup');
    assert.match(await one('#arena-teams').innerText(), /Jets/);
    await click('Previous matchup');
    await click('Overhead');
    assert.equal(await one('.stage-actions [aria-pressed=true]').innerText(), 'Overhead');
    const cameraColors = await page
      .locator('.stage-actions button')
      .evaluateAll((buttons) => buttons.map((button) => getComputedStyle(button).borderTopColor));
    assert.notEqual(cameraColors[0], cameraColors[1], 'Selected camera must be visibly distinct');
    await one('#lab-sports').getByText('NHL', { exact: true }).click();
    await page.waitForFunction(() => document.querySelector('#arena-link').href.includes('icehockey_nhl'));
    await rendered('.preview-stage canvas');
    await one('#lab-search').fill('missing team');
    await one('#arena-preview').waitFor({ state: 'hidden' });
    await one('#lab-search').fill('');
    await page.getByRole('link', { name: 'All tools' }).click();
    await rendered('.launch-stage canvas');
    assert.equal(
      await one('.launch-stage canvas').evaluate((canvas) => {
        const engine = BABYLON.EngineStore.Instances.find((e) => e.getRenderingCanvas() === canvas);
        const scene = engine.scenes[0];
        return scene.pick(canvas.clientWidth / 2, canvas.clientHeight / 2).pickedMesh?.metadata?.i;
      }),
      0,
      'The active card must be unobstructed at the center of the screen',
    );
    await click('Next module');
    assert.match(await one('.launch-enter').getAttribute('href'), /wnba.html/);
    await one('.launch-select').selectOption('2');
    assert.match(await one('.launch-enter').getAttribute('href'), /nfl.html/);
    console.log('PASS homepage, filters, camera controls, module launcher');
    for (const sport of ['americanfootball_nfl', 'basketball_ncaab', 'basketball_nba']) {
      await page.goto(target(sport));
      await rendered('.fusion-orbit canvas');
      await fits();
      if (sport === 'americanfootball_nfl') {
        assert.match(await one('.fusion-sides').innerText(), /42.0%/);
        assert.match(await one('#fusion-intelligence').innerText(), /Tie 2.0%/);
      }
      if (sport === 'basketball_ncaab') assert.equal(await one('.fusion-sides').isHidden(), true);
    }
    assert.equal(await page.evaluate(() => KSLSpatial(document.querySelector('.fusion-orbit'), NaN)), false);
    await click('Market');
    assert.match(await one('.fusion-sides').innerText(), /54.0%/);
    assert.match(await one('.fusion-metrics').innerText(), /1.25 pp/);
    assert.match(await one('#fusion-intelligence').innerText(), /STALE RESEARCH ONLY/);
    await click('Coverage');
    assert.equal(await one('.fusion-sides').isHidden(), true);
    await click('Model');
    assert.equal(await one('.fusion-orbit canvas').count(), 1);
    console.log('PASS venues, missing model, ties, market fields and coverage');
    await page.getByRole('tab', { name: 'Player', exact: true }).click();
    await page.evaluate(() => {
      window.KSLPortraitDepth = async () => ({
        data: new Uint8Array([50, 80, 240, 90]),
        width: 2,
        height: 2,
        channels: 1,
      });
    });
    await one('.ksl-player-tile').first().click();
    await page.getByText(/AI-estimated portrait relief/).waitFor();
    await rendered('.exhibit-stage canvas', true);
    for (const action of ['Rotate left', 'Rotate right', 'Reset view']) await click(action);
    await fits();
    await click('Back to rosters');
    assert.equal(await one('.exhibit-stage canvas').count(), 0);
    await page.evaluate(() => {
      window.KSLPortraitDepth = async () => {
        throw Error('offline');
      };
    });
    await one('.ksl-player-tile').first().click();
    await page.getByText(/Depth unavailable/).waitFor();
    await rendered('.exhibit-stage canvas', true);
    await one('.exhibit-stage canvas').evaluate((c) => c.dispatchEvent(new Event('webglcontextlost')));
    await one('.ksl-player-focus .ksl-player-portrait img').waitFor();
    assert.equal(await one('.exhibit-stage canvas').count(), 0);
    console.log('PASS portrait orientation, controls, depth fallback and context loss');
    webgl = false;
    await page.setViewportSize({ width: 320, height: 720 });
    await page.goto(origin + '/index.html');
    await one('#arena-preview .ksl-arena').waitFor();
    assert.ok(
      await one('.lab-app-header strong').evaluate(
        (title) => title.getBoundingClientRect().bottom <= title.parentElement.getBoundingClientRect().bottom,
      ),
      'The home title must fit inside the narrow header',
    );
    await fits();
    await page.getByRole('link', { name: 'All tools' }).click();
    await one('.lab-directory').waitFor();
    await page.goto(target('basketball_nba'));
    await page.getByText(/3D view unavailable/).waitFor();
    await fits();
    assert.match(await one('.fusion-sides').innerText(), /56.0%/);
    await page.goto(target('basketball_nba').replace('event=a', 'event=missing'));
    await page.getByText(/No unique schedule match/).waitFor();
    assert.equal(await one('.fusion-orbit canvas').count(), 0);
    assert.deepEqual(errors, []);
    console.log('PASS narrow screens, unavailable WebGL and unmatched event');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
