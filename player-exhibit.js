/* Full-screen player photography and original, still court renders.
   A team change or a new uniform number invalidates a previously matched render. */
(() => {
  const court = new Map([
    ['4396993', ['11', 'Tyrese Haliburton', '0', '#ffc537']],
    ['6450', ['28', 'Kawhi Leonard', '2', '#ff3457']],
    ['3975', ['9', 'Stephen Curry', '30', '#ffc94b']],
    ['3112335', ['7', 'Nikola Jokic', '15', '#ffc643']],
    ['6606', ['22', 'Damian Lillard', '0', '#ff4153']],
    ['4431678', ['20', 'Tyrese Maxey', '0', '#ff4153']],
    ['4701230', ['1', 'Jalen Johnson', '1', '#ff4848']],
    ['3945274', ['13', 'Luka Doncic', '77', '#ffc040']],
  ]);
  const sports = {
    NBA: 'basketball/nba',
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
  function renderFor(league, t, p, number = p.jersey) {
    const entry = court.get(String(p.id));
    return league === 'NBA' &&
      entry &&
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
    const name = p.displayName;
    const scene = el('div', 'court-scene');
    scene.dataset.media = 'team';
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
    const credit = el('small', 'court-source', 'Team profile');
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
      show(p.headshot?.href, 'portrait', 'Roster photo', 1);
      requestPhoto();
    }
    if (identity) show('./assets/court/' + p.id + '.webp', 'render', 'AI render', 3);
    else fallback();
    meta
      ?.then((m) => {
        if (!m || !scene.isConnected) return;
        setMeta(m);
        if (identity && (m.rosterMismatch || !renderFor(league, t, p, m.number))) {
          renderAllowed = false;
          if (scene.dataset.media === 'render') {
            if (dialog.open) dialog.close();
            media.replaceChildren();
            activeImage = null;
            expand.hidden = true;
            scene.dataset.media = 'team';
            media.dataset.priority = '0';
            credit.textContent = 'Team profile';
          }
          fallback();
        }
      })
      .catch(() => {});
    return dispose;
  }
  window.KSLPlayerExhibit = exhibit;
  window.KSLPlayerExhibit.featured = (league, t, p) => !!renderFor(league, t, p);
  window.KSLPlayerExhibit.editorial = editorial;
})();
