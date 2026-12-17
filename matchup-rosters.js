(() => {
  const root = document.getElementById('match-rosters');
  if (!root) return;
  const el = (tag, t) => {
    const x = document.createElement(tag);
    x.textContent = t;
    return x;
  };
  const directories = new Map();
  async function roster(league, team) {
    if (!directories.has(league))
      directories.set(
        league,
        fetch('./feed/team_directory_' + league.toLowerCase() + '.json')
          .then((r) => {
            if (!r.ok) throw Error('Roster snapshot unavailable');
            return r.json();
          })
          .catch(() => null),
      );
    const d = await directories.get(league);
    const norm = (v) =>
      String(v || '')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');
    const matches = (d?.teams || []).filter((x) =>
      [x.displayName, x.shortDisplayName, x.location].some((v) => v && norm(v) === norm(team)),
    );
    const t = matches.length === 1 ? matches[0] : null;
    const players = t ? d.rosters?.[t.id]?.players || [] : [];
    return {
      teamRecord: t,
      players: [
        ...new Map(players.filter((p) => p.id && p.displayName).map((p) => [String(p.id), p])).values(),
      ],
    };
  }
  const q = new URLSearchParams(location.search),
    sport = q.get('sport'),
    event = q.get('event');
  const leagues = {
    basketball_nba: 'NBA',
    americanfootball_nfl: 'NFL',
    icehockey_nhl: 'NHL',
    basketball_ncaab: 'NCAAB',
  };
  const league = leagues[sport];
  if (!league || !event) {
    root.textContent = 'Roster unavailable for this matchup';
    return;
  }
  const statsPromise = fetch('./feed/' + league.toLowerCase() + '_player_stats.json')
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);
  async function load() {
    const f = await fetch('./feed/' + sport + '_line_movement.json').then((r) => {
      if (!r.ok) throw Error();
      return r.json();
    });
    const matches = (f.current_slate || []).filter(
      (x) =>
        String(x.event_id) === event &&
        Date.parse(x.event_start) === Date.parse(q.get('start')) &&
        x.schedule_source === 'ESPN scoreboard',
    );
    if (matches.length !== 1) throw Error('Ambiguous game');
    const g = matches[0];
    const list = el('div', '');
    list.className = 'roster-list';
    const title = el('h2', 'Team rosters');
    const note = el('p', '');
    note.hidden = true;
    list.append(title, note);
    root.replaceChildren(list);
    const lineup = [];
    const search = el('input', '');
    search.placeholder = 'Find a player on either team';
    search.type = 'search';
    search.setAttribute('aria-label', search.placeholder);
    search.className = 'roster-search';
    const count = el('p', '');
    count.setAttribute('role', 'status');
    list.append(search, count);
    const clean = (s) =>
      s
        .normalize('NFD')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');
    const decks = [];
    const filter = () => {
      const q = clean(search.value);
      let found = 0;
      for (const { panel, strip } of decks) {
        let visible = 0;
        for (const tile of strip.querySelectorAll('button')) {
          tile.hidden = !tile.dataset.key.includes(q);
          if (!tile.hidden) visible++;
        }
        panel.hidden = !!q && !visible;
        strip.scrollLeft = 0;
        found += visible;
      }
      count.hidden = !q;
      count.textContent = found === 1 ? '1 player found' : found + ' players found';
    };
    count.hidden = true;
    search.oninput = filter;
    const report = window.KSLNBAReport;
    const updates = [];
    let state = null,
      refreshFocus = null;
    if (report) {
      const overview = document.querySelector('[data-mode="Overview"]');
      if (overview) report.panel(overview, g, true);
      report.watch(g, (result) => {
        state = result;
        for (const update of updates) update();
        refreshFocus?.();
      });
    }
    for (const team of [g.away, g.home]) {
      const { teamRecord, players } = await roster(league, team);
      const panel = el('section', '');
      panel.className = 'ksl-roster-deck';
      const heading = el('h3', team + ' · ' + players.length + ' players');
      const crest = teamRecord?.logos?.[0]?.href;
      if (crest) {
        const mark = el('img', '');
        mark.alt = '';
        mark.src = crest;
        mark.loading = 'lazy';
        mark.onerror = () => mark.remove();
        heading.prepend(mark);
      }
      panel.append(heading);
      const strip = el('div', '');
      strip.className = 'ksl-roster-strip';
      panel.append(strip);
      decks.push({ panel, strip });
      if (!players.length) strip.append(el('p', 'Roster unavailable'));
      for (const p of players) {
        const tile = el('button', '');
        tile.type = 'button';
        tile.className = 'ksl-player-tile';
        const portrait = el('div', '');
        portrait.className = 'ksl-player-portrait';
        if (p.headshot?.href) {
          const img = el('img', '');
          img.src = p.headshot.href;
          img.alt = '';
          img.loading = 'lazy';
          img.onerror = () => {
            img.remove();
            portrait.textContent = teamRecord.abbreviation || '—';
          };
          portrait.append(img);
        } else portrait.textContent = teamRecord.abbreviation || '—';
        tile.append(
          portrait,
          el('strong', p.displayName),
          el('small', p.position?.abbreviation || 'Position unavailable'),
        );
        tile.dataset.key = clean(p.displayName);
        const featured = !!window.KSLPlayerExhibit?.featured(league, teamRecord, p);
        if (featured) {
          const label = el('small', 'Court');
          label.className = 'court-tag';
          tile.append(label);
        }
        if (report) {
          const update = () => {
            tile.querySelector('.availability-badge')?.remove();
            const row = state && report.player(state, team, p);
            if (row) tile.append(report.badge(row));
          };
          updates.push(update);
          update();
        }

        const item = { team, teamRecord, p, tile, featured };
        lineup.push(item);
        tile.onclick = () => select(item);
        strip.append(tile);
      }
      list.append(panel);
      if (search.value) filter();
    }
    // Keep the team list in roster order. Put both teams' court scenes together for browsing.
    lineup.sort((a, b) => Number(b.featured) - Number(a.featured));
    const mode = root.closest('[data-mode="Player"]');
    const tab = Array.from(document.querySelectorAll('#cockpit-nav button')).find(
      (b) => b.textContent === 'Player',
    );
    const scroll = () => root.scrollIntoView({ behavior: 'instant', block: 'start' });
    const button = (text, name) => {
      const b = el('button', text);
      b.type = 'button';
      if (name) b.setAttribute('aria-label', name);
      return b;
    };
    let current = null,
      release = null,
      started = false;
    const view = el('section', '');
    view.className = 'ksl-player-focus';
    view.hidden = true;
    root.prepend(view);
    function teardown() {
      release?.();
      release = null;
      refreshFocus = null;
      view.replaceChildren();
      view.hidden = true;
    }
    function bookmark(id) {
      const url = new URL(location.href);
      if (id) url.searchParams.set('player', id);
      else url.searchParams.delete('player');
      history.replaceState(history.state, '', url);
    }
    function select(item, focus = 'roster') {
      teardown();
      const { team, teamRecord, p, tile } = item;
      const index = lineup.indexOf(item);
      current?.tile.removeAttribute('aria-current');
      current = item;
      window.KSLPlayerFocus?.({
        p,
        teamRecord,
        uniqueName: lineup.filter((x) => x.p.displayName === p.displayName).length === 1,
      });
      tile.setAttribute('aria-current', 'true');
      note.hidden = true;
      list.hidden = true;
      view.hidden = false;
      const hero = el('div', '');
      hero.className = 'ksl-holo-hero';
      const court = el('div', '');
      const exhibit = el('div', '');
      exhibit.className = 'exhibit-stage';
      exhibit.hidden = true;
      const switcher = el('div', '');
      switcher.className = 'player-toolbar';
      const prev = button('‹', 'Previous player'),
        next = button('›', 'Next player');
      const rosterButton = button('Roster', 'Back to rosters');
      const uniform = button('360° jersey');
      uniform.hidden = !window.KSLJersey || !window.BABYLON || !window.KSLStage;
      prev.disabled = next.disabled = lineup.length < 2;
      switcher.append(prev, rosterButton, uniform, next);
      const warning = el('small', '3D jersey unavailable on this device.');
      warning.hidden = true;
      const hud = el('div', 'Loading verified statistics…');
      hud.className = 'ksl-holo-stats';
      const details = el('div', '');
      details.className = 'player-details';
      hero.append(court, exhibit, switcher, warning);
      view.append(hero, details);
      const listing = el('div', '');
      listing.className = 'player-listing';
      listing.hidden = !report;
      if (report) {
        refreshFocus = () => {
          listing.replaceChildren();
          if (!state) {
            listing.textContent = 'Checking NBA report…';
            return;
          }
          if (state.message) {
            listing.textContent = state.message;
            return;
          }
          const row = report.player(state, team, p);
          if (row) listing.append(report.badge(row), el('span', row.reason));
          else
            listing.append(
              el(
                'span',
                report.groupFor(state, team)?.submitted
                  ? 'No matching listing · status unverified'
                  : 'Team report pending',
              ),
            );
          listing.append(report.source(state));
        };
        refreshFocus();
      }

      details.append(listing, hud);
      const meta = window.KSLUniformDetails?.(league, teamRecord, p);
      const dispose = window.KSLPlayerExhibit?.(court, league, teamRecord, p, meta);
      if (!dispose) court.append(el('h2', p.displayName), el('p', team));
      release = () => {
        dispose?.();
        window.KSLStage?.unmount(exhibit);
      };
      const restore = () => {
        window.KSLStage?.unmount(exhibit);
        exhibit.replaceChildren();
        court.hidden = false;
        exhibit.hidden = true;
        uniform.textContent = '360° jersey';
      };
      const fallback = () => {
        restore();
        warning.hidden = false;
      };
      exhibit.addEventListener('portraiterror', fallback);
      uniform.onclick = () => {
        warning.hidden = true;
        if (exhibit.hidden) {
          court.hidden = true;
          exhibit.hidden = false;
          exhibit.append(el('h2', p.displayName));
          uniform.textContent = 'Player view';
          if (!window.KSLJersey(exhibit, league, teamRecord, p)) fallback();
        } else restore();
        scroll();
      };
      rosterButton.onclick = () => {
        teardown();
        list.hidden = false;
        bookmark(null);
        window.KSLPlayerFocus?.(null);
        if (tile.hidden) {
          search.value = '';
          filter();
        }
        scroll();
        title.tabIndex = -1;
        title.focus({ preventScroll: true });
      };
      prev.onclick = () => select(lineup[(index + lineup.length - 1) % lineup.length], 'prev');
      next.onclick = () => select(lineup[(index + 1) % lineup.length], 'next');
      if (focus) {
        bookmark(p.id);
        ({ roster: rosterButton, prev, next })[focus].focus({ preventScroll: true });
      }
      scroll();
      populateStats(hud, p, teamRecord);
    }
    function open() {
      if (!started) {
        started = true;
        const requested = q.get('player');
        const valid = lineup.filter((x) => String(x.p.id) === requested);
        if (q.has('player') && valid.length !== 1) {
          note.textContent = 'Requested player unavailable in these rosters.';
          note.hidden = false;
        } else {
          const first =
            valid[0] || lineup.find((x) => x.featured) || lineup.find((x) => x.p.headshot?.href) || lineup[0];
          if (first) select(first, null);
        }
      }
      scroll();
    }
    tab?.addEventListener('click', open);
    if (q.has('player') && tab) tab.click();
    else if (!mode?.hidden) open();
    async function populateStats(hud, p, teamRecord) {
      const stats = await statsPromise;
      if (!hud.isConnected) return;
      const records = (Array.isArray(stats?.players) ? stats.players : []).filter(
        (x) =>
          String(x.id) === String(p.id) &&
          x.name === p.displayName &&
          (league !== 'NCAAB' || String(x.team_id) === String(teamRecord.id)),
      );
      const record = records.length === 1 ? records[0] : null;
      const cutoff = Math.min(Date.now(), Date.parse(g.event_start));
      const games = (record?.games || [])
        .filter((x) => Date.parse(x.date) < cutoff && x.values)
        .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
        .slice(0, 10);
      hud.replaceChildren(
        el(
          'h3',
          games.length === 1
            ? 'Last available game'
            : games.length
              ? 'Last ' + games.length + ' available games'
              : 'Player statistics',
        ),
      );
      const keys =
        league === 'NBA' || league === 'NCAAB'
          ? ['Points', 'Rebounds', 'Assists', 'Threes', 'PRA', 'Minutes']
          : [...new Set(games.flatMap((x) => Object.keys(x.values)))].slice(0, 12);
      for (const k of games.length ? keys : []) {
        const v = games.map((x) => x.values[k]).filter((x) => typeof x === 'number' && Number.isFinite(x));
        const cell = el('div', '');
        cell.append(
          el('small', k),
          el('strong', v.length ? (v.reduce((a, b) => a + b, 0) / v.length).toFixed(1) : '—'),
        );
        hud.append(cell);
      }
      if (!games.length) hud.append(el('p', 'Verified player statistics unavailable.'));
      else {
        const latest = new Date(games[0].date).toLocaleDateString('en-US', {
          timeZone: 'UTC',
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        });
        hud.append(el('p', 'Through ' + latest + ' · Starting status unverified.'));
        const metrics = keys.filter((k) => games.some((game) => Number.isFinite(game.values[k])));
        if (!metrics.length) return;
        const log = el('details', '');
        log.className = 'player-history';
        const chart = el('div', '');
        const spatial = metrics.filter((k) =>
          games.every((game) => Number.isFinite(game.values[k]) && game.values[k] >= 0),
        );
        const interactive = spatial.length && window.KSLTerrain;
        log.append(el('summary', interactive ? '3D game log' : 'Game log'), chart);
        const scroller = el('div', '');
        scroller.className = 'game-log-table';
        const table = el('table', '');
        table.setAttribute('aria-label', p.displayName + ' recent games');
        const head = table.createTHead().insertRow();
        for (const title of ['Date', ...metrics]) head.append(el('th', title));
        const body = table.createTBody();
        for (const game of games) {
          const row = body.insertRow();
          row.append(el('th', String(game.date).slice(0, 10)));
          for (const k of metrics)
            row.append(el('td', Number.isFinite(game.values[k]) ? game.values[k] : '—'));
        }
        scroller.append(table);
        log.append(scroller);
        if (interactive)
          log.ontoggle = () => {
            if (!log.open || chart.hasChildNodes()) return;
            window.KSLTerrain(chart, games, spatial);
            const reset = chart.querySelector(':scope > button');
            if (reset) reset.textContent = 'Reset chart';
          };
        hud.append(log);
      }
    }
  }
  load().catch(() => {
    root.textContent = 'Roster unavailable for this matchup';
  });
})();
