import { chromium } from 'playwright';
import fs from 'node:fs/promises';
const base = 'https://donovan1019.github.io/kennys-sports-lab-mobile/';
const out = 'artifacts/mobile-smoke';
await fs.mkdir(out, { recursive: true });
const browser = await chromium.launch({ headless: true });
const failures = [];
const results = [];
try {
  // Check the candidate homepage before Pages has deployed the PR.
  const home = await browser.newPage({ isMobile: true, hasTouch: true });
  try {
    await home.route(/^https?:/, route => route.abort());
    await home.goto(new URL('../index.html', import.meta.url).href);
    const header = home.locator('.lab-app-header');
    const players = header.getByRole('link', { name: 'Players', exact: true });
    const menu = header.getByRole('link', { name: 'All tools' });
    const start = home.getByRole('link', { name: /Master Refresh.*All modules.*Start/i });
    const direct = home.getByRole('link', { name: /Already signed in.*Open workflow/i });
    const workflowUrl = 'https://github.com/Donovan1019/kennys-sports-lab-mobile/actions/workflows/master-sports-refresh.yml';
    const login = new URL(await start.getAttribute('href'));
    if (login.origin !== 'https://github.com' || login.pathname !== '/login' ||
        login.searchParams.get('return_to') !== workflowUrl ||
        await direct.getAttribute('href') !== workflowUrl)
      failures.push('Both GitHub sign-in and direct access must lead to Master Sports Refresh');
    for (const width of [320, 360, 375, 390, 414, 430, 768, 1280]) {
      await home.setViewportSize({ width, height: 900 });
      // The center grid cell is wider than its text.
      const title = await header.locator('strong').evaluate(node => {
        const range = document.createRange();
        range.selectNodeContents(node);
        return range.getBoundingClientRect().toJSON();
      });
      const left = await menu.boundingBox();
      const right = await players.boundingBox();
      if (!left || !right || left.x < 0 || left.x + left.width >= title.left ||
          Math.abs(title.left + title.width / 2 - width / 2) > 1 ||
          title.right >= right.x || right.x + right.width > width || right.height < 44)
        failures.push('Home header alignment at ' + width + 'px');
      const bar = await start.boundingBox();
      const alt = await direct.boundingBox();
      const top = await header.boundingBox();
      const board = await home.locator('#command2036').boundingBox();
      if (!bar || !alt || bar.y < top.y + top.height || bar.y + bar.height > alt.y ||
          alt.y + alt.height > board.y || alt.height < 44 || alt.x < 0 || alt.x + alt.width > width ||
          bar.x < 0 || bar.x + bar.width > width || bar.height < 44 ||
          await start.evaluate(node => node.scrollWidth > node.clientWidth))
        failures.push('Master refresh position at ' + width + 'px');
      if (width === 430 || width === 320)
        await home.screenshot({ path: out + '/home-header-' + width + '.png',
          clip: { x: 0, y: 0, width, height: Math.ceil(alt.y + alt.height + 8) } });
    }
    await home.setViewportSize({ width: 430, height: 932 });
    // Exercise the handoff without signing in or launching a real refresh.
    for (const link of [start, direct]) {
      await link.evaluate(node => node.addEventListener('click', e => e.preventDefault(), {once:true}));
      await link.tap();
      if (!/Run workflow/.test(await home.locator('#master-progress').innerText()))
        failures.push('Missing GitHub confirmation instructions after tapping a refresh link');
      await home.locator('#master-progress').evaluate(node => node.replaceChildren());
    }
    await menu.tap();
    if (!await home.locator('#lab-tools').evaluate(node => node.open))
      failures.push('Home menu did not open');
    await players.tap();
    await home.waitForURL('**/players.html');
    await home.getByRole('heading', { name: 'Players', exact: true }).waitFor();
  } catch (error) {
    failures.push('Home header: ' + error.message);
  } finally {
    await home.close();
  }
  for (const sport of ['nba', 'nfl', 'nhl', 'ncaab']) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const errors = [];
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Runtime.enable');
    cdp.on('Runtime.exceptionThrown', ({ exceptionDetails: d }) => {
      const frame = d.stackTrace?.callFrames?.[0];
      errors.push('exception at ' + (d.url || frame?.url || 'unknown-script') + ':' + (d.lineNumber ?? frame?.lineNumber ?? '?') + ':' + (d.columnNumber ?? frame?.columnNumber ?? '?') + ' ' + d.text + ' ' + (d.exception?.description || ''));
    });
    page.on('response', response => { if (response.status() >= 400) errors.push('HTTP ' + response.status() + ' ' + response.url()); });
    page.on('console', message => { if (message.type() === 'error') errors.push('console: ' + message.text()); });
    page.on('pageerror', error => errors.push((error.stack || error.message)));
    const url = base + sport + '.html?v=mobile-smoke-'+Date.now();
    try {
      const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
      if (!response || response.status() >= 400) throw Error('HTTP ' + (response?.status() ?? 'no response'));
      // Long stat tables can exceed Chromium's compositor limit at 2x pixel density.
      // Capture the phone viewport at entry and again at each in-page destination.
      const capture = name => page.screenshot({path: out+'/'+sport+name+'.png',fullPage:false,animations:'disabled'});
      await capture('');
      if (sport==='ncaab') {
        const collegeTabs=page.locator('#tabs button[data-tab]');
        await collegeTabs.first().waitFor();
        const names=await collegeTabs.allTextContents();
        for (const tab of ['Games','Moneyline','Player Props','Parlays','Simulator'])
          if(!names.includes(tab))failures.push('ncaab: missing tab '+tab);
        for (const [i,name] of names.entries()) {
          await page.locator('#tabs button[data-tab]').nth(i).click({timeout:10000});
          if ((await page.locator('#tabs button.active').textContent())!==name)
            failures.push('ncaab: wrong tab '+name);
          if (['Moneyline','Player Props','Parlays'].includes(name))await capture('-'+i);
        }
        if(errors.length)failures.push('ncaab: browser errors '+errors.slice(0,3).join(' | '));
        results.push({sport,url,status:response.status(),tabs:names,errors});
        continue;
      }
      const tabs = page.locator('nav.ksl-unified-sections a');
      const count = await tabs.count();
      if (!count) failures.push(sport + ': missing unified section navigation');
      const requiredLabels = ['Player Stats', 'Game Research', 'Player Breakdown', 'Simulator'];
      const foundLabels = await tabs.allInnerTexts();
      for (const label of requiredLabels) {
        if (!foundLabels.some(text => text.trim() === label)) failures.push(sport + ': missing required section ' + label);
      }
      if (new Set(foundLabels.map(text => text.trim())).size !== foundLabels.length) failures.push(sport + ': duplicate section labels');
      const seenDestinations = new Map();
      const tabResults = [];
      for (let i = 0; i < count; i++) {
        const tab = tabs.nth(i);
        const href = await tab.getAttribute('href');
        const label = (await tab.innerText()).trim();
        if (!href) { failures.push(sport + ': blank tab link ' + label); continue; }
        const canonicalDestination = new URL(href, url).href;
        if (seenDestinations.has(canonicalDestination)) failures.push(sport + ': duplicate destination ' + label + ' and ' + seenDestinations.get(canonicalDestination));
        seenDestinations.set(canonicalDestination, label);
        if (href.startsWith('#')) {
          await tab.click({ timeout: 10000 });
          await page.waitForTimeout(250);
          const current = new URL(page.url());
          const hash = decodeURIComponent(current.hash.slice(1));
          const panels={projections:'ksl-projection-root',stats:'ksl-stat-root',pra:'ksl-pra-finder',
            club:'ksl-20-club',sgp:'ksl-nba-sgp-root',ml:'ksl-nba-ml-root',mlball:'ksl-mlball-root',
            research:'ksl-research-root'};
          const target=sport==='nba' ? panels[href.slice(1)] : href.slice(1);
          if(hash!==href.slice(1))failures.push(sport+': wrong tab '+label);
          const section=target && page.locator('#'+target);
          if(!section || !(await section.count())) failures.push(sport+': dead tab '+label+' ('+href+')');
          else {
            if(sport==='nba' && await section.first().evaluate(e=>e.classList.contains('nba-tab-hidden')))
              failures.push('nba: hidden active panel '+label);
            await section.first().evaluate(e=>e.scrollIntoView({block:'start'}));
            await capture('-'+i);
          }
        } else {
          const destination = new URL(href, url);
          const linkResponse = await page.request.get(destination.href, { timeout: 20000 });
          if (linkResponse.status() >= 400) failures.push(sport + ': tab ' + label + ' returned HTTP ' + linkResponse.status());
        }
        tabResults.push({ label, href });
      }
      if (errors.length) failures.push(sport + ': browser errors: ' + errors.slice(0, 3).join(' | '));
      results.push({ sport, url, status: response.status(), tabs: tabResults, errors });
    } catch (e) {
      failures.push(sport + ': ' + e.message);
      results.push({ sport, url, error: e.message });
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}
await fs.writeFile(out + '/results.json', JSON.stringify({ results, failures }, null, 2));
console.log(JSON.stringify({ results, failures }, null, 2));
if (failures.length) process.exitCode = 1;
