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
const nba = fixtures.basketball_nba[0];
const et = { timeZone: 'America/New_York' };
const tip = new Date(nba.event_start);
const report = {
  schema: 1,
  published_at: new Date(now - 600000).toISOString(),
  source: 'https://ak-static.cms.nba.com/referee/injury/Injury-Report_2026-12-16_09_00PM.pdf',
  games: [
    {
      date_et: tip.toLocaleDateString('sv-SE', et),
      clock_et: tip
        .toLocaleTimeString('en-US', { ...et, hour: '2-digit', minute: '2-digit', hour12: true })
        .slice(0, 5),
      away: nba.away,
      home: nba.home,
      teams: {
        [nba.away]: {
          submitted: true,
          players: [
            {
              player_id: '111',
              player: 'Test Player',
              status: 'Questionable',
              reason: 'Test listing',
            },
          ],
        },
        [nba.home]: { submitted: false, players: [] },
      },
    },
  ],
};
function target(sport) {
  const g = fixtures[sport][0];
  return (
    origin +
    '/matchup.html?' +
    new URLSearchParams({ sport, event: g.event_id, start: g.event_start })
  );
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
      jersey: '23',
      lastName: 'Player',
      headshot: { href: picture },
      position: { abbreviation: 'G' },
    };
    await page.route('**/*', (route) => {
      const { origin: site, pathname } = new URL(route.request().url());
      if (pathname.endsWith('/babylon.js') && webgl)
        return route.fulfill({ path: require.resolve('babylonjs') });
      if (site !== origin) return route.abort();
      if (/^\/assets\/court\/[a-z0-9-]+\.webp$/.test(pathname) && fs.existsSync('.' + pathname))
        return route.fulfill({ path: path.resolve('.' + pathname) });
      const league = pathname.match(/^\/feed\/(.+)_line_movement\.json$/)?.[1];
      if (league) return route.fulfill({ json: { current_slate: fixtures[league] || [] } });
      if (pathname === '/feed/nba_player_stats.json')
        return route.fulfill({
          json: {
            players: [
              {
                id: player.id,
                name: player.displayName,
                games: [
                  {
                    date: new Date(now - 86400000).toISOString(),
                    values: { Points: 14, Rebounds: 2 },
                  },
                  {
                    date: new Date(now - 172800000).toISOString(),
                    values: { Points: 20, Rebounds: 8 },
                  },
                  {
                    date: new Date(now + 86400000).toISOString(),
                    values: { Points: 99, Rebounds: 99 },
                  },
                ],
              },
            ],
          },
        });
      if (pathname === '/feed/nba_injury_reports.json') return route.fulfill({ json: report });
      if (pathname === '/feed/team_directory_nba.json')
        return route.fulfill({
          json: {
            teams: [
              { id: '1', displayName: 'Utah Jazz', color: '442280', alternateColor: 'ffbc55' },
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
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
      );
    }
    // Read pixels synchronously after a WebGL frame. A status string alone cannot prove rendering.
    async function rendered(selector) {
      await one(selector).waitFor();
      await page.waitForFunction(
        ({ selector }) => {
          const canvas = document.querySelector(selector);
          const engine = BABYLON.EngineStore.Instances.find(
            (e) => e.getRenderingCanvas() === canvas,
          );
          const scene = engine?.scenes[0];
          if (!scene?.isReady()) return false;
          scene.render();
          const c = document.createElement('canvas');
          c.width = 80;
          c.height = 80;
          const ctx = c.getContext('2d');
          ctx.drawImage(canvas, 0, 0, 80, 80);
          const pixels = ctx.getImageData(0, 0, 80, 80).data;
          let lit = 0;
          for (let i = 0; i < pixels.length; i += 4) {
            const r = pixels[i],
              g = pixels[i + 1];
            if (Math.max(r, g) > 90) lit++;
          }
          return lit > 100;
        },
        { selector },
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
    await page.waitForFunction(() =>
      document.querySelector('#arena-link').href.includes('icehockey_nhl'),
    );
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
    assert.equal(
      await page.evaluate(() => KSLSpatial(document.querySelector('.fusion-orbit'), NaN)),
      false,
    );
    await click('Market');
    assert.match(await one('.fusion-sides').innerText(), /54.0%/);
    assert.match(await one('.fusion-metrics').innerText(), /1.25 pp/);
    assert.match(await one('#fusion-intelligence').innerText(), /STALE RESEARCH ONLY/);
    await click('Coverage');
    assert.equal(await one('.fusion-sides').isHidden(), true);
    await click('Model');
    assert.equal(await one('.fusion-orbit canvas').count(), 1);
    console.log('PASS venues, missing model, ties, market fields and coverage');
    const summary = one('[data-mode="Overview"] .availability-panel summary');
    await summary.filter({ hasText: /1 uncertain/ }).waitFor();
    assert.match(await summary.innerText(), /1 team pending/);
    assert.deepEqual(
      await page.evaluate(
        ({ nba, report }) => {
          const { select, player } = KSLNBAReport;
          const g = report.games[0];
          const result = select(nba, report);
          const wrong = [{ home: 'Utah Jazz' }, { date_et: '2020-01-01' }, { clock_et: '99:99' }];
          const empty = [
            ...wrong.map((change) => ({ ...report, games: [{ ...g, ...change }] })),
            { ...report, games: [g, g] },
            { ...report, published_at: new Date(Date.now() - 5 * 3600000).toISOString() },
            { ...report, published_at: new Date(Date.now() + 3600000).toISOString() },
            { ...report, source: 'https://example.org/file.pdf' },
          ];
          return [
            result.teams.length,
            empty.every((d) => !select(nba, d).teams.length),
            !select(nba, report, Date.parse(nba.event_start)).teams.length,
            player(result, nba.away, { id: '111', displayName: 'Wrong Player' }),
            player(result, nba.away, { id: '999', displayName: 'Test Player' }),
          ];
        },
        { nba, report },
      ),
      [2, true, true, null, null],
    );
    await page.getByRole('tab', { name: 'Deep dive', exact: true }).click();
    await one('#game-deep-dive .availability-row').waitFor();
    assert.match(
      await one('#game-deep-dive .availability-panel').innerText(),
      /Report not yet submitted/,
    );
    await page.getByRole('tab', { name: 'Player', exact: true }).click();
    await one('.court-scene[data-media="portrait"]').waitFor();
    assert.equal(await one('.ksl-player-tile:visible').count(), 0);
    await click('Back to rosters');
    await one('.ksl-player-tile .availability-badge[data-status="Questionable"]').waitFor();
    await one('.roster-search').fill('missing');
    assert.equal(await one('.ksl-player-tile:visible').count(), 0);
    await one('.roster-search').fill('playér');
    assert.equal(await one('.ksl-player-tile:visible').count(), 1);
    console.log('PASS report matching, timing, unsubmitted teams, roster badges and search');

    await one('.ksl-player-tile').first().click();
    await one('.court-scene[data-media="portrait"] img.court-image').waitFor();
    await click('Full screen player view');
    await one('.court-full[open]').waitFor();
    assert.equal(await one('.court-full img').getAttribute('src'), picture);
    await click('Close ×');
    assert.equal(await one('.court-full[open]').count(), 0);
    await fits();
    assert.match(await one('.player-listing').innerText(), /Test listing/);
    assert.equal(await one('.exhibit-stage,script[src*="player-jersey"]').count(), 0);
    assert.equal(await one('.player-toolbar button').count(), 3);
    assert.equal(await page.evaluate(() => typeof window.KSLJersey), 'undefined');
    console.log('PASS full-screen image and roster controls without a separate uniform viewer');
    assert.equal(await one('.ksl-holo-stats strong').first().innerText(), '17.0');
    await one('.player-history summary').click();
    await one('.player-history .terrain-canvas').waitFor();
    await one('.player-history').getByRole('button', { name: 'Rebounds', exact: true }).click();
    assert.match(await one('.player-history p').innerText(), /Rebounds/);
    assert.equal(await one('.player-history tbody tr').count(), 2);
    await fits();
    console.log('PASS rotatable game log, metric controls and exclusion of future data');
    await click('Back to rosters');
    assert.equal(await one('.exhibit-stage canvas').count(), 0);

    webgl = false;
    await page.setViewportSize({ width: 320, height: 720 });
    await page.goto(origin + '/index.html');
    await one('#arena-preview .ksl-arena').waitFor();
    assert.ok(
      await one('.lab-app-header strong').evaluate(
        (title) =>
          title.getBoundingClientRect().bottom <=
          title.parentElement.getBoundingClientRect().bottom,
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
    const club = {
      id: '11',
      displayName: 'Indiana Pacers',
      color: '002D62',
      alternateColor: 'FDBB30',
    };
    const guard = {
      id: '4396993',
      displayName: 'Tyrese Haliburton',
      jersey: '0',
      position: { abbreviation: 'G' },
    };
    fixtures.basketball_nba = [{ ...nba, away: club.displayName }];
    await page.route('**/feed/team_directory_nba.json', (r) =>
      r.fulfill({
        json: {
          teams: [club, { id: '2', displayName: nba.home }],
          rosters: {
            11: { players: [player, guard] },
            2: { players: [{ id: '888', displayName: 'Longer Test Name Jr.' }] },
          },
        },
      }),
    );
    const url = target('basketball_nba') + '&player=4396993';
    await page.goto(url);
    const render = one('.court-scene[data-media="render"] img.court-image');
    await render.waitFor();
    assert.equal(
      await render.evaluate((x) => x.naturalHeight > x.naturalWidth && x.naturalWidth >= 700),
      true,
    );
    const art = fs.readdirSync('assets/court').filter((x) => x.endsWith('.webp'));
    assert.ok(art.filter((f) => /^\d+\.webp$/.test(f)).length >= 27);
    for (const league of ['nba', 'nfl', 'nhl', 'wnba', 'ncaab', 'ufc', 'pfl']) {
      assert.ok(
        art.some((file) => file.startsWith(league + '-')),
        league + ' has full-body renders',
      );
    }
    assert.ok(
      await page.evaluate(async (files) => {
        const loaded = await Promise.all(
          files.map(async (file) => {
            const img = new Image();
            img.src = './assets/court/' + file;
            await img.decode();
            const size = /^\d+\.webp$/.test(file) ? 460 : 285;
            return (
              img.naturalWidth >= size &&
              img.naturalHeight >= 425 &&
              img.naturalHeight > img.naturalWidth
            );
          }),
        );
        return loaded.every(Boolean);
      }, art),
    );
    assert.equal(await one('.court-number span').textContent(), '0');
    assert.match(await one('#intel-hud>p').innerText(), /Tyrese Haliburton/);
    assert.equal(await one('.ih-player, .ih-hero').count(), 0);
    assert.equal(await one('.court-scene').evaluate((s) => s.offsetWidth), 320);
    assert.equal(
      await one('.court-scene').evaluate((s) => s.getBoundingClientRect().top < 70),
      true,
    );
    await fits();
    await click('Next player');
    await one('.court-scene[data-media="portrait"]').waitFor();
    assert.match(await one('#intel-hud>p').innerText(), /Test Player/);
    await click('Next player');
    assert.equal(await one('.court-scene').getAttribute('data-media'), 'team');
    assert.equal(await one('.court-image').count(), 0);
    await fits();
    await click('Next player');
    await render.waitFor();
    await click('Full screen player view');
    await page.keyboard.press('Escape');
    await one('.court-full[open]').waitFor({ state: 'hidden' });
    const checks = await page.evaluate(
      ({ club, guard }) => {
        const { featured, editorial } = KSLPlayerExhibit;
        const image = {
          url: 'https://a.espncdn.com/photo/abc.jpg',
          name: guard.displayName,
          width: 864,
          height: 1296,
        };
        const story = {
          published: new Date(Date.now() - 60000).toISOString(),
          categories: [
            { type: 'team', team: club },
            { type: 'athlete', description: guard.displayName, athleteId: guard.id },
          ],
          images: [image],
        };
        const select = (custom) => editorial({ news: [{ ...story, ...custom }] }, club, guard);
        return [
          featured('NBA', club, guard),
          featured('NBA', { ...club, id: 77 }, guard),
          featured('NBA', club, { ...guard, jersey: '2' }),
          featured('NFL', club, guard),
          featured('NBA', club, { ...guard, displayName: 'Someone Else' }),
          select({}) === image.url,
          select({ images: [{ ...image, name: 'Wrong photo' }] }),
          select({ categories: story.categories.slice(1) }),
          select({ published: '2020-01-01' }),
        ];
      },
      { club, guard },
    );
    assert.deepEqual(checks, [true, false, false, false, false, true, null, null, null]);
    await page.goto(url.replace('player=4396993', 'player=123'));
    await page.getByText('Requested player unavailable in these rosters.').waitFor();
    assert.equal(await one('.court-scene').count(), 0);
    await page.goto(target('basketball_nba'));
    await page.getByRole('tab', { name: 'Player', exact: true }).click();
    await render.waitFor();
    await page.route('**/assets/court/*.webp', (r) => r.abort());
    await page.goto(url);
    await one('.court-scene[data-media="team"]').waitFor();
    await page.waitForLoadState('networkidle');
    assert.equal(await one('.court-image').count(), 0);
    assert.equal(await one('.court-name').getAttribute('aria-label'), guard.displayName);
    console.log(
      'PASS court scenes, correct athlete bindings, full-screen exit, roster cycling, deep links, missing assets, no WebGL',
    );
    await page.unroute('**/assets/court/*.webp');
    await page.route('**/feed/team_directory_nfl.json', (r) =>
      r.fulfill({
        json: {
          teams: [{ id: '17', displayName: 'New England Patriots', abbreviation: 'NE' }],
          rosters: {
            17: { players: [{ id: '4431452', displayName: 'Drake Maye', jersey: '10' }, player] },
          },
        },
      }),
    );
    await page.goto(origin + '/players.html?league=NFL&name=Drake+Maye&team=BUF');
    await one('#results button').first().waitFor();
    assert.equal(await one('.court-scene').count(), 0);
    assert.match(await one('#player-message').innerText(), /No unique roster match/);
    await page.goto(origin + '/players.html?league=NFL&name=Drake+Maye&team=NE');
    await render.waitFor();
    assert.equal(new URL(page.url()).searchParams.get('player'), '4431452');
    assert.equal(new URL(page.url()).searchParams.has('name'), false);
    await page.goto(origin + '/players.html?league=NFL&player=4431452');
    await render.waitFor();
    assert.equal(await one('.court-number span').textContent(), '10');
    assert.equal(await one('.court-scene').getAttribute('data-venue'), 'field');
    assert.equal(await one('.sports button').count(), 7);
    await one('#art-filter').click();
    assert.equal(await one('#art-filter').getAttribute('aria-pressed'), 'true');
    assert.equal(new URL(page.url()).searchParams.get('view'), 'renders');
    assert.equal(await one('#next').isDisabled(), true);
    await one('#pick').click();
    assert.equal(await one('#results button').count(), 1);
    await one('#art-filter').click();
    assert.equal(await one('#results button').count(), 2);
    await one('.roster-search').fill('mayé');
    assert.equal(await one('#results button').count(), 1);
    await one('#results button').click();
    await render.waitFor();
    assert.equal(await one('#next').isDisabled(), true);
    await one('#pick').click();
    await one('#team').selectOption('17');
    assert.equal(await one('#results button').count(), 2);
    await one('#results button').last().click();
    await one('.court-scene[data-media="portrait"]').waitFor();
    assert.equal(new URL(page.url()).searchParams.get('player'), player.id);
    await fits();
    const bodyUrl = 'https://www.ufc.com/images/styles/athlete_bio_full_body/s3/photo.png';
    await page.route(bodyUrl, (r) =>
      r.fulfill({ body: Buffer.from(picture.split(',')[1], 'base64'), contentType: 'image/png' }),
    );
    await page.route('**/feed/ufc_research.json', (r) =>
      r.fulfill({
        json: { fights: [{ red: 'Test Fighter', blue: 'Other Fighter', event: 'UFC test' }] },
      }),
    );
    await page.route('**/feed/fighter_photos.json', (r) =>
      r.fulfill({
        json: {
          UFC: {
            'test-fighter': {
              name: 'Test Fighter',
              profile: 'https://www.ufc.com/athlete/test-fighter',
              url: bodyUrl,
            },
            'other-fighter': {
              name: 'Wrong Fighter',
              profile: 'https://www.ufc.com/athlete/other-fighter',
              url: bodyUrl,
            },
          },
        },
      }),
    );
    await click('UFC');
    await one('.court-scene[data-media="fighter"]').waitFor();
    assert.equal(await one('.court-source').textContent(), 'UFC photo');
    await click('Next player');
    assert.equal(await one('.court-source').textContent(), 'Photo unavailable');
    assert.equal(await one('.court-image').count(), 0);
    await fits();
    console.log(
      'PASS player directory, league filters, accent search, deep links and fighter identity checks',
    );
    await page.route('**/feed/ufc_research.json', (r) =>
      r.fulfill({
        json: { fights: [{ red: 'Yair Rodriguez', blue: 'Steve Garcia', event: 'Test' }] },
      }),
    );
    await page.route('**/feed/fighter_photos.json', (r) =>
      r.fulfill({
        json: {
          UFC: {
            'yair-rodriguez': {
              name: 'Yair Rodriguez',
              profile: 'https://www.ufc.com/athlete/yair-rodriguez',
              url: bodyUrl,
            },
          },
        },
      }),
    );
    await page.goto(origin + '/players.html?league=UFC&view=renders&player=yair-rodriguez');
    await render.waitFor();
    assert.equal(await render.getAttribute('src'), './assets/court/ufc-yair-rodriguez.webp');
    await click('See official photo');
    await one('.court-scene[data-media="fighter"]').waitFor();
    await click('See AI render');
    await render.waitFor();
    const swipe = async (dx, dy) => {
      const pos = (x, y) => ({ identifier: 8, clientX: x, clientY: y });
      await one('.court-scene').dispatchEvent('touchstart', { touches: [pos(170, 230)] });
      await one('.court-scene').dispatchEvent('touchend', {
        touches: [],
        changedTouches: [pos(170 + dx, 230 + dy)],
      });
    };
    await swipe(-30, -110);
    assert.equal(new URL(page.url()).searchParams.get('player'), 'yair-rodriguez');
    await swipe(-100, 8);
    assert.equal(new URL(page.url()).searchParams.get('player'), 'steve-garcia');
    await swipe(118, -9);
    assert.equal(new URL(page.url()).searchParams.get('player'), 'yair-rodriguez');
    await fits();
    console.log('PASS renders-only browsing, horizontal gestures and fighter photo switching');
    assert.deepEqual(errors, []);
    console.log('PASS narrow screens, unavailable WebGL and unmatched event');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
