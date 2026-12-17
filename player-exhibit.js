/* Full-screen player photography and original, still court renders.
   A team change or a new uniform number invalidates a previously matched render. */
(() => {
  // Keep league IDs separate. The same numeric ID can be used in different sports.
  const court = new Map([
    ['NBA/4396993', ['11', 'Tyrese Haliburton', '0', '#ffc537']],
    ['NBA/6450', ['28', 'Kawhi Leonard', '2', '#ff3457']],
    ['NBA/3975', ['9', 'Stephen Curry', '30', '#ffc94b']],
    ['NBA/3112335', ['7', 'Nikola Jokic', '15', '#ffc643']],
    ['NBA/6606', ['22', 'Damian Lillard', '0', '#ff4153']],
    ['NBA/4431678', ['20', 'Tyrese Maxey', '0', '#ff4153']],
    ['NBA/4701230', ['1', 'Jalen Johnson', '1', '#ff4848']],
    ['NBA/3945274', ['13', 'Luka Doncic', '77', '#ffc040']],
    ['NBA/4065648', ['2', 'Jayson Tatum', '0', '#71ec95']],
    ['NBA/4278073', ['25', 'Shai Gilgeous-Alexander', '2', '#ff924e']],
    ['NBA/4594268', ['16', 'Anthony Edwards', '5', '#c1ed63']],
    ['NFL/4431452', ['17', 'Drake Maye', '10', '#ff5366']],
    ['NFL/3139477', ['12', 'Patrick Mahomes', '15', '#ffbf46']],
    ['NFL/3916387', ['33', 'Lamar Jackson', '8', '#cc9afe']],
    ['NFL/3117251', ['25', 'Christian McCaffrey', '23', '#ff6959']],
    ['NFL/3918298', ['2', 'Josh Allen', '17', '#ff6165']],
    ['NFL/4040715', ['21', 'Jalen Hurts', '1', '#6de2c6']],
    ['WNBA/4433403', ['5', 'Caitlin Clark', '22', '#ffc345']],
    ['WNBA/3149391', ['17', "A'ja Wilson", '22', '#ffd490']],
    ['WNBA/4433730', ['3', 'Paige Bueckers', '5', '#c4fe62']],
    ['NHL/3114778', ['1', 'David Pastrnak', '88', '#ffd54c']],
    ['NHL/3114', ['16', 'Sidney Crosby', '87', '#ffcc32']],
    ['NHL/3895074', ['6', 'Connor McDavid', '97', '#fe8c46']],
    ['NHL/3041969', ['17', 'Nathan MacKinnon', '29', '#ff7a9a']],
    ['NCAAB/5142731', ['2305', 'Tyran Stokes', '4', '#ff735d']],
    ['NCAAB/5142729', ['8', 'Jordan Smith Jr.', '23', '#ff586c']],
    ['NCAAB/5142722', ['12', 'Caleb Holt', '3', '#ff5759']],
  ]);
  const sports = {
    NBA: 'basketball/nba',
    WNBA: 'basketball/wnba',
    NFL: 'football/nfl',
    NHL: 'hockey/nhl',
    NCAAB: 'basketball/mens-college-basketball',
  };
  const cache = new Map();
  const norm = (v) =>
    String(v || '')
      .normalize('NFD')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
  const rosters = new Map();
  function lookup(url) {
    if (!rosters.has(url)) {
      rosters.set(
        url,
        fetch(url, { signal: AbortSignal.timeout(8000) })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
      );
    }
    return rosters.get(url);
  }
  const safeColor = (value) => (/^[0-9a-f]{6}$/i.test(value) ? '#' + value : null);
  const number = (value) => (/^\d{1,3}$/.test(String(value ?? '')) ? String(value) : '');
  async function details(league, team, p) {
    const base = {
      color: safeColor(team.color),
      accent: safeColor(team.alternateColor),
      number: number(p.jersey),
      name: p.lastName || p.displayName,
      team: team.shortDisplayName || team.displayName,
      abbr: team.abbreviation || league,
    };
    if (!sports[league] || !/^\d+$/.test(team.id) || !p.id) return base;
    if (base.color && base.accent && base.number) return base;
    const url = 'https://site.api.espn.com/apis/site/v2/sports/' + sports[league] + '/teams/' + team.id;
    const matches = (remote) =>
      String(remote?.id) === String(team.id) && norm(remote.displayName) === norm(team.displayName);
    const [data, style] = await Promise.all([
      base.number ? null : lookup(url + '/roster'),
      base.color && base.accent ? null : lookup(url),
    ]);
    if (matches(style?.team)) {
      base.color = safeColor(style.team.color) || base.color;
      base.accent = safeColor(style.team.alternateColor) || base.accent;
    }
    if (!matches(data?.team)) return base;
    const entries = (data.athletes || [])
      .flatMap((x) => x.items || [x])
      .filter((x) => String(x.id) === String(p.id) && norm(x.displayName) === norm(p.displayName));
    const entry = entries.length === 1 ? entries[0] : null;
    return {
      ...base,
      color: safeColor(data.team.color) || base.color,
      number: number(entry?.jersey),
      name: entry?.lastName || base.name,
      headshot: entry?.headshot?.href,
      rosterMismatch: Array.isArray(data.athletes) && data.athletes.length > 0 && !entry,
    };
  }
  function renderFor(league, t, p, number = p.jersey) {
    const entry = court.get(league + '/' + p.id);
    return entry &&
      String(t?.id) === entry[0] &&
      norm(p.displayName) === norm(entry[1]) &&
      (number == null || number === '' || String(number) === entry[2])
      ? entry
      : null;
  }
  // ESPN's overview includes articles on other people. Require the same player
  // and team IDs, an exact photo label, and a vertical photo from the ESPN CDN.
  function editorial(data, t, p) {
    for (const story of Array.isArray(data?.news) ? data.news : []) {
      const tags = Array.isArray(story.categories) ? story.categories : [];
      if (
        !tags.some(
          (x) =>
            x.type === 'athlete' &&
            String(x.athleteId) === String(p.id) &&
            norm(x.description) === norm(p.displayName),
        )
      )
        continue;
      if (!tags.some((x) => x.type === 'team' && String(x.team?.id) === String(t.id))) continue;
      const stamp = Date.parse(story.published);
      if (!Number.isFinite(stamp) || stamp > Date.now() || Date.now() - stamp > 100 * 86400000) continue;
      for (const image of story.images || []) {
        const same = (x) => norm((x.name || '').replace(/\s*\[\d+x\d+\]\s*$/i, '')) === norm(p.displayName);
        if (!same(image)) continue;
        const shot = [image, ...(image.peers || [])].find(
          (x) =>
            same(x) &&
            x.height > x.width &&
            x.width >= 480 &&
            /^https:\/\/a\.espncdn\.com\/photo\/[\w/.-]+\.jpe?g$/i.test(x.url),
        );
        if (shot) return shot.url;
      }
    }
    return null;
  }
  async function findPhoto(league, t, p) {
    if (!sports[league] || !/^\d+$/.test(p.id)) return null;
    const key = league + '/' + t.id + '/' + p.id;
    if (!cache.has(key)) {
      const url =
        'https://site.web.api.espn.com/apis/common/v3/sports/' +
        sports[league] +
        '/athletes/' +
        p.id +
        '/overview';
      cache.set(
        key,
        fetch(url, { signal: AbortSignal.timeout(7500) })
          .then((r) => (r.ok ? r.json() : null))
          .then((json) => editorial(json, t, p))
          .catch(() => null),
      );
      if (cache.size > 24) cache.delete(cache.keys().next().value);
    }
    return cache.get(key);
  }
  function el(tag, cls, text = '') {
    const node = document.createElement(tag);
    node.className = cls;
    node.textContent = text;
    return node;
  }
  function accent(hex) {
    if (!/^#?[a-f0-9]{6}$/i.test(hex)) return '#baff55';
    const num = parseInt(hex.replace('#', ''), 16);
    const c = [num >> 16, (num >> 8) & 255, num & 255];
    const peak = Math.max(...c);
    if (peak < 48) return '#d2fb90';
    return 'rgb(' + c.map((v) => Math.round(60 + (v * 195) / peak)).join(',') + ')';
  }
  function exhibit(host, league, t, p, meta) {
    const identity = renderFor(league, t, p);
    const team = t.displayName;
    const combat = league === 'UFC' || league === 'PFL';
    const name = p.displayName;
    const scene = el('div', 'court-scene');
    scene.dataset.media = 'team';
    const venue = { NFL: 'field', NHL: 'ice', UFC: 'cage', PFL: 'cage' }[league] || 'court';
    scene.dataset.venue = venue;
    host.dataset.venue = venue;
    const media = el('div', 'court-media');
    const logo = t.logos?.[0]?.href;
    const mark = el('img', 'court-mark');
    mark.alt = '';
    if (logo) {
      mark.src = logo;
      mark.onerror = () => mark.remove();
    } else mark.hidden = true;
    const crest = el('div', 'court-crest');
    crest.append(mark, el('span', 'court-league', league));
    const jersey = el('div', 'court-number');
    const position = el('div', 'court-position', p.position?.abbreviation || '');
    const number = el('span', '');
    jersey.append(number, position);
    const word = el('div', 'court-identity');
    const heading = el('h2', 'court-name');
    heading.setAttribute('aria-label', name);
    const parts = name.split(/\s+/);
    const tail = /^(jr\.?|sr\.?|ii|iii|iv|v)$/i.test(parts.at(-1)) ? 2 : 1;
    const last = parts.splice(Math.max(0, parts.length - tail)).join(' ');
    const first = el('span', 'court-first', parts.join(' '));
    const surname = el('span', 'court-last', last);
    heading.append(first, document.createTextNode(' '), surname);
    word.append(el('div', 'court-team', team), heading);
    const credit = el('small', 'court-source', 'Photo unavailable');
    const expand = el('button', 'court-expand', '⛶');
    expand.type = 'button';
    expand.setAttribute('aria-label', 'Full screen player view');
    const dialog = el('dialog', 'court-full');
    dialog.setAttribute('aria-label', name + ' · ' + team);
    const close = el('button', 'court-close', 'Close ×');
    close.type = 'button';
    close.onclick = () => dialog.close();
    dialog.append(close);
    let activeImage = null;
    expand.hidden = true;
    expand.onclick = () => {
      if (!activeImage) return;
      const photo = activeImage.cloneNode(true);
      const caption = el('div', 'court-caption');
      caption.append(el('b', '', name), el('span', '', team + ' · ' + credit.textContent));
      dialog.replaceChildren(photo, caption, close);
      dialog.showModal();
      close.focus({ preventScroll: true });
    };
    scene.append(media, crest, jersey, word, credit, expand);
    host.append(scene, dialog);
    function setMeta(m) {
      const custom = m?.rosterMismatch ? null : renderFor(league, t, p, m?.number);
      const value = m?.rosterMismatch ? '' : m?.number || String(p.jersey ?? '') || custom?.[2];
      number.textContent = /^\d{1,3}$/.test(String(value ?? '')) ? String(value) : '';
      number.hidden = !number.textContent;
      const color = custom?.[3] || accent(m?.color || t.color);
      host.style.setProperty('--club', color);
      if (m?.color) host.style.setProperty('--club-deep', m.color);
    }
    setMeta();
    function fit() {
      for (const line of [first, surname]) {
        if (!line.offsetWidth) continue;
        const ratio = Math.min(1, word.clientWidth / line.offsetWidth);
        line.style.transform = 'skewX(-7deg) scaleX(' + ratio + ')';
      }
    }
    const sizing = new ResizeObserver(fit);
    sizing.observe(word);
    fit();
    const dispose = () => {
      sizing.disconnect();
      if (dialog.open) dialog.close();
    };
    const show = (url, kind, label, priority) => {
      if (!url) return;
      const img = el('img', 'court-image');
      img.alt = name + ' · ' + label;
      img.decoding = 'async';
      img.onload = () => {
        if (!scene.isConnected || priority < Number(media.dataset.priority || 0)) return;
        if (kind === 'render' && !renderAllowed) return;
        media.dataset.priority = String(priority);
        if (kind === 'render' && img.naturalHeight > img.naturalWidth * 1.8) scene.dataset.narrow = 'true';
        media.replaceChildren(img);
        activeImage = img;
        scene.dataset.media = kind;
        credit.textContent = label;
        expand.hidden = false;
      };
      img.onerror = () => {
        if (kind === 'render' && scene.isConnected && renderAllowed) fallback();
      };
      img.src = url;
    };
    let renderAllowed = !!identity,
      requested = false;
    async function requestPhoto() {
      if (requested) return;
      requested = true;
      const url = await findPhoto(league, t, p);
      if (scene.isConnected) show(url, 'action', 'ESPN photo', 2);
    }
    function fallback() {
      if (logo) show(logo, 'team', 'Team logo', 0);
      if (combat) {
        if (p.body && /^https:\/\/(?:[\w.-]+\.)?(?:ufc\.com|amazonaws\.com)\//.test(p.body))
          show(p.body, 'fighter', league + ' photo', 3);
        return;
      }
      const src = p.headshot?.href;
      if (src && (!p.headshot.alt || norm(p.headshot.alt) === norm(name)))
        show(src, 'portrait', 'Roster photo', 1);
      requestPhoto();
    }
    if (identity) show('./assets/court/' + p.id + '.webp', 'render', 'AI render', 3);
    else fallback();
    meta
      ?.then((m) => {
        if (!m || !scene.isConnected) return;
        setMeta(m);
        if (!m.rosterMismatch && m.headshot && m.headshot !== p.headshot?.href && !identity)
          show(m.headshot, 'portrait', 'Roster photo', 1);
        if (identity && (m.rosterMismatch || !renderFor(league, t, p, m.number))) {
          renderAllowed = false;
          if (scene.dataset.media === 'render') {
            if (dialog.open) dialog.close();
            delete scene.dataset.narrow;
            media.replaceChildren();
            activeImage = null;
            expand.hidden = true;
            scene.dataset.media = 'team';
            media.dataset.priority = '0';
            credit.textContent = 'Photo unavailable';
          }
          fallback();
        }
      })
      .catch(() => {});
    return dispose;
  }
  window.KSLPlayerExhibit = exhibit;
  exhibit.metadata = details;
  window.KSLPlayerExhibit.featured = (league, t, p) => !!renderFor(league, t, p);
  window.KSLPlayerExhibit.editorial = editorial;
})();
