// The same one-player view is also mounted inside each matchup.
(() => {
  const $ = (s) => document.querySelector(s);
  const make = (tag, text, cls) => {
    const node = document.createElement(tag);
    node.textContent = text;
    if (cls) node.className = cls;
    return node;
  };
  const sportCodes = {
    NBA: 'basketball_nba',
    NFL: 'americanfootball_nfl',
    NHL: 'icehockey_nhl',
    WNBA: 'basketball_wnba',
    NCAAB: 'basketball_ncaab',
    UFC: null,
    PFL: null,
  };
  const exhibit = window.KSLPlayerExhibit;
  const q = new URLSearchParams(location.search);
  const normalize = (v) =>
    String(v || '')
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '');
  const slug = (v) =>
    normalize(v)
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
  const clean = (v) => slug(v).replace(/-/g, '');
  const card = $('.ksl-player-focus'),
    message = $('#player-message'),
    search = $('.roster-search'),
    menu = $('#team'),
    picker = $('#matches'),
    browse = $('#browse');
  const toggle = $('#art-filter');
  let rendersOnly = q.get('view') === 'renders';
  function pool() {
    return rendersOnly ? entries.filter((row) => row.rendered) : entries;
  }
  function updateToggle() {
    const total = entries.filter((row) => row.rendered).length;
    if (!total) rendersOnly = false;
    toggle.hidden = total === 0;
    toggle.setAttribute('aria-pressed', String(rendersOnly));
    toggle.textContent = 'Renders ' + total.toLocaleString('en-US');
    toggle.setAttribute('aria-label', 'Show only AI renders, ' + total + ' available');
  }
  let active,
    league,
    entries = [],
    filtered = [],
    size = 0,
    cycle = 0,
    release,
    selected = null,
    combat,
    fixtures;
  const status = (text) => {
    message.textContent = text;
    message.hidden = !text;
  };
  function url(id) {
    const link = new URL(location.href);
    link.searchParams.delete('team');
    link.searchParams.delete('name');
    link.searchParams.set('league', league);
    if (rendersOnly) link.searchParams.set('view', 'renders');
    else link.searchParams.delete('view');
    if (id) link.searchParams.set('player', id);
    else link.searchParams.delete('player');
    history.replaceState(null, '', link);
  }
  const get = async (path) => {
    const r = await fetch(path, { signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw Error(path);
    return r.json();
  };
  async function fighters(key) {
    const [data, photos] = await Promise.all([
      get(key === 'PFL' ? './data/pfl/events.json' : './feed/ufc_research.json'),
      get('./feed/fighter_photos.json').catch(() => ({})),
    ]);
    const records = new Map();
    function register(id, name, event) {
      if (!id || !name || !event || records.has(id)) return;
      const source = photos[key]?.[id];
      const verified =
        source?.name === name &&
        source.profile ===
          (key === 'UFC' ? 'https://www.ufc.com/athlete/' : 'https://pflmma.com/wt-fighter/') + id;
      records.set(id, {
        team: { displayName: key, id: key, color: 'ce3145' },
        p: {
          id,
          displayName: name,
          body: verified ? source.url : null,
          profile: verified ? source.profile : null,
        },
        event,
      });
    }
    if (key === 'UFC') {
      for (const bout of data.fights || [])
        for (const name of [bout.red, bout.blue]) register(slug(name), name, bout.event);
    } else
      for (const event of data.events || [])
        for (const bout of event.bouts || [])
          for (const person of bout.fighters || []) register(person.slug, person.name, event.name);
    return Array.from(records.values());
  }
  async function teamPlayers(key) {
    const data = await get('./feed/team_directory_' + key.toLowerCase() + '.json');
    const result = [];
    for (const team of data.teams || []) {
      if (!team?.id || !team.displayName) continue;
      const ids = new Set();
      for (const p of data.rosters?.[team.id]?.players || []) {
        if (!p?.id || !p.displayName || ids.has(String(p.id))) continue;
        ids.add(String(p.id));
        result.push({ team, p });
      }
    }
    return result;
  }
  function more() {
    const frag = document.createDocumentFragment();
    for (const row of filtered.slice(size, size + 36)) {
      const { p, team } = row;
      const btn = make('button', '', 'ksl-player-tile');
      btn.type = 'button';
      if (selected === row) btn.setAttribute('aria-current', 'true');
      const col = make('strong', p.displayName);
      col.append(make('small', row.event || team.displayName));
      btn.append(col);
      if (row.featured)
        btn.append(make('small', row.rendered ? 'AI render' : 'Photo', 'court-tag'));
      else if (p.position?.abbreviation) btn.append(make('small', p.position.abbreviation));
      btn.onclick = () => {
        select(row);
        $('#pick').focus({ preventScroll: true });
      };
      frag.append(btn);
    }
    $('#results').append(frag);
    size += 36;
    $('#more').hidden = size >= filtered.length;
  }
  function filter() {
    const term = clean(search.value);
    filtered = pool().filter(
      (x) => (!menu.value || x.group === menu.value) && x.key.includes(term),
    );
    const count = filtered.length;
    $('#result-count').textContent = count
      ? count.toLocaleString('en-US') +
        ' ' +
        (combat ? 'fighter' : 'player') +
        (count === 1 ? '' : 's')
      : 'No matches. Try a different name or team.';
    $('#results').replaceChildren();
    size = 0;
    more();
  }
  function list(show) {
    picker.hidden = !show;
    card.hidden = show || !selected;
    browse.setAttribute('aria-expanded', String(show));
    browse.textContent = show ? (selected ? 'Close' : 'Clear') : 'Browse';
    if (show) filter();
  }
  function resetFilter() {
    search.value = '';
    menu.value = '';
    filtered = pool();
  }
  function showRoster() {
    resetFilter();
    list(true);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
  function clear() {
    release?.();
    release = null;
    selected = null;
    card.hidden = true;
    $('#spotlight').replaceChildren();
    $('#related').replaceChildren();
  }
  function gameLink(row, slate) {
    if (selected !== row || !slate) return;
    const groups = new Map();
    for (const game of slate.current_slate || []) {
      const when = Date.parse(game.event_start);
      if (!game.event_id || !(when > Date.now()) || game.schedule_source !== 'ESPN scoreboard')
        continue;
      const match = ['home', 'away'].some(
        (side) =>
          game[side] === row.team.displayName &&
          (!game.espn_team_ids?.[side] || String(game.espn_team_ids[side]) === String(row.team.id)),
      );
      if (match) {
        const key = game.event_id + '|' + when;
        groups.set(key, groups.has(key) ? null : game);
      }
    }
    const g = Array.from(groups.values())
      .filter(Boolean)
      .sort((a, b) => Date.parse(a.event_start) - Date.parse(b.event_start))[0];
    if (!g) return;
    const a = make('a', g.away + ' at ' + g.home + ' ›', 'next-game');
    a.href =
      './matchup.html?' +
      new URLSearchParams({
        sport: sportCodes[league],
        event: g.event_id,
        start: g.event_start,
        player: row.p.id,
      });
    const date = new Date(g.event_start).toLocaleString('en-US', {
      timeZone: 'America/New_York',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
    $('#related').replaceChildren(make('small', 'Next matchup · ' + date + ' ET'), a);
  }
  function select(row) {
    clear();
    selected = row;
    status('');
    const { team, p } = row;
    if (rendersOnly && !row.rendered) {
      rendersOnly = false;
      updateToggle();
    }
    if (!filtered.includes(row)) resetFilter();
    list(false);
    const index = filtered.indexOf(row);
    const info = make(
      'span',
      (index + 1).toLocaleString('en-US') + ' / ' + filtered.length.toLocaleString('en-US'),
    );
    $('#pick').replaceChildren(
      make('b', rendersOnly ? 'Renders' : combat ? 'Fighters' : 'Roster'),
      info,
    );
    $('#prev').disabled = $('#next').disabled = filtered.length < 2;
    const draw = (photo = false) => {
      release?.();
      $('#spotlight').replaceChildren();
      release = exhibit($('#spotlight'), league, team, p, exhibit.metadata(league, team, p), photo);
    };
    draw();
    if (row.rendered && combat && p.body) {
      const switchImage = make('button', 'See official photo', 'switch-photo');
      switchImage.type = 'button';
      let original = false;
      switchImage.onclick = () => {
        original = !original;
        draw(original);
        switchImage.textContent = original ? 'See AI render' : 'See official photo';
      };
      $('#related').append(switchImage);
    }
    $('#identity').textContent = combat
      ? row.event
      : [p.displayName, p.position?.displayName, team.displayName].filter(Boolean).join(' · ');
    if (combat && p.profile) {
      const link = make('a', 'Official ' + league + ' profile ›', 'next-game');
      link.href = p.profile;
      $('#related').append(link);
    }
    fixtures?.then((data) => gameLink(row, data));
    url(p.id);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
  function step(dir) {
    if (!selected || !filtered.length) return;
    const at = filtered.indexOf(selected);
    select(filtered[(at + dir + filtered.length) % filtered.length]);
  }
  async function load(sport, requested, name, team) {
    const token = ++cycle;
    clear();
    league = sport;
    combat = !sportCodes[league];
    entries = [];
    toggle.hidden = true;
    menu.replaceChildren();
    menu.setAttribute('aria-label', combat ? 'Choose event' : 'Choose team');
    resetFilter();
    list(false);
    search.disabled = browse.disabled = true;
    search.placeholder = combat ? 'Find a fighter' : 'Find a player';
    search.setAttribute(
      'aria-label',
      combat ? 'Search fighters or events' : 'Search players or teams',
    );
    active?.removeAttribute('aria-current');
    active = $('.sports [data-league="' + league + '"]');
    active.setAttribute('aria-current', 'true');
    active.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    $('#sport-page').href = './' + league.toLowerCase() + '.html';
    $('#sport-page').textContent = league + ' ›';
    status('Loading ' + league + '…');
    fixtures =
      !combat && league !== 'WNBA'
        ? get('./feed/' + sportCodes[league] + '_line_movement.json').catch(() => null)
        : null;
    try {
      const rows = await (combat ? fighters(league) : teamPlayers(league));
      if (token !== cycle) return;
      if (!rows.length) throw Error('Empty roster');
      const groups = new Map();
      for (const row of rows) {
        row.group = row.event || String(row.team.id);
        row.rendered = exhibit.featured(league, row.team, row.p);
        row.featured = row.rendered || !!row.p.body;
        row.key = clean(
          [row.p.displayName, row.team.displayName, row.team.abbreviation, row.event].join(' '),
        );
        groups.set(row.group, row.event || row.team.displayName);
      }
      entries = rows.sort(
        (a, b) =>
          Number(b.rendered) - Number(a.rendered) || Number(b.featured) - Number(a.featured),
      );
      updateToggle();
      resetFilter();
      const option = (value, label) => {
        const op = make('option', label);
        op.value = value;
        menu.append(op);
      };
      option('', combat ? 'All events' : 'All teams');
      for (const [id, label] of Array.from(groups).sort((a, b) => a[1].localeCompare(b[1])))
        option(id, label);
      search.disabled = browse.disabled = false;
      const matches = requested ? entries.filter((x) => String(x.p.id) === requested) : [];
      if (requested && matches.length !== 1) {
        status('That player is unavailable in this roster. Choose a name below.');
        list(true);
        return;
      }
      // NFL game logs and ESPN rosters use different identifiers. Require an
      // unambiguous name and team before linking a chart to a current player.
      if (!requested && name && !combat) {
        const exact = entries.filter(
          (x) =>
            clean(x.p.displayName) === clean(name) &&
            clean(team) &&
            [x.team.abbreviation, x.team.displayName].some((t) => clean(t) === clean(team)),
        );
        if (exact.length === 1) return select(exact[0]);
        search.value = name;
        status('No unique roster match for that team. Select a player to confirm.');
        list(true);
        return;
      }
      const opening =
        matches[0] ||
        entries.find((x) => x.featured) ||
        entries.find((x) => x.p.headshot?.href) ||
        entries[0];
      select(opening);
    } catch (e) {
      if (token === cycle)
        status('The ' + sport + ' roster is unavailable. Select the sport to retry.');
    }
  }
  for (const key of Object.keys(sportCodes)) {
    const b = make('button', key);
    b.type = 'button';
    b.dataset.league = key;
    b.onclick = () => {
      if (key !== league || !entries.length) {
        load(key);
        url(null);
      }
    };
    $('.sports').append(b);
  }
  search.oninput = () => {
    list(true);
  };
  search.onfocus = () => {
    if (picker.hidden) list(true);
  };
  menu.onchange = filter;
  browse.onclick = () => {
    if (picker.hidden || !selected) {
      status('');
      showRoster();
    } else {
      resetFilter();
      select(selected);
    }
  };
  toggle.onclick = () => {
    const choosing = !picker.hidden;
    rendersOnly = !rendersOnly;
    updateToggle();
    status('');
    if (choosing) {
      // Keep the selected profile intact while filtering search results.
      if (rendersOnly && !selected?.rendered) {
        const term = search.value,
          group = menu.value;
        select(pool()[0]);
        search.value = term;
        menu.value = group;
        list(true);
      }
      filter();
      url(selected?.p.id);
    } else {
      resetFilter();
      select(filtered.includes(selected) ? selected : filtered[0]);
    }
  };
  // Accept deliberate one-finger swipes. Leave vertical scrolling, pinch zoom
  // and the native full-screen dialog alone.
  const stage = $('#spotlight');
  let gesture = null;
  stage.addEventListener(
    'touchstart',
    (event) => {
      const t = event.touches[0];
      gesture =
        event.touches.length === 1 && !event.target.closest('dialog,button')
          ? { x: t.clientX, y: t.clientY, id: t.identifier, row: selected }
          : null;
    },
    { passive: true },
  );
  stage.addEventListener(
    'touchcancel',
    () => {
      gesture = null;
    },
    { passive: true },
  );
  stage.addEventListener(
    'touchend',
    (event) => {
      const start = gesture;
      gesture = null;
      const t = event.changedTouches[0];
      if (
        !start ||
        !t ||
        start.row !== selected ||
        start.id !== t.identifier ||
        filtered.length < 2 ||
        event.touches.length
      )
        return;
      const dx = t.clientX - start.x,
        dy = t.clientY - start.y;
      if (Math.abs(dx) > 52 && Math.abs(dx) > Math.abs(dy) * 1.8) step(dx < 0 ? 1 : -1);
    },
    { passive: true },
  );
  $('#pick').onclick = showRoster;
  $('#more').onclick = more;
  $('#prev').onclick = () => step(-1);
  $('#next').onclick = () => step(1);
  const initial = (q.get('league') || '').toUpperCase();
  load(
    Object.hasOwn(sportCodes, initial) ? initial : 'NBA',
    q.get('player'),
    q.get('name'),
    q.get('team'),
  );
})();
