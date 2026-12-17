(() => {
  const root = document.getElementById('match-rosters');
  if (!root) return;
  const el = (tag, t) => {
    const x = document.createElement(tag);
    x.textContent = t;
    return x;
  };
  const style = document.createElement('style');
  document.head.append(style);
  style.textContent += `.ksl-roster-toggle{width:100%;padding:12px;margin:5px 0;background:#172c25;color:#d8ffbd;border:1px solid #719d72;border-radius:10px;font-weight:700} .ksl-roster-deck{padding:10px;background:#0a1512;border:1px solid #456c56;border-radius:14px}.ksl-roster-strip{display:flex;gap:12px;overflow-x:auto;scroll-snap-type:x mandatory;padding:12px 5px 20px;perspective:850px}.ksl-player-tile{flex:0 0 210px;scroll-snap-align:start;display:flex;flex-direction:column;align-items:center;gap:8px;padding:10px;color:#eaffdf;background:linear-gradient(145deg,#42675c,#0c1916 70%);border:1px solid #88bda1;border-radius:14px;box-shadow:0 5px 0 #263c32,0 9px 0 #101c17,0 15px 16px #0008;transform:rotateX(var(--rx,0deg)) rotateY(var(--ry,0deg));transform-style:preserve-3d}.ksl-player-portrait{width:100%;height:190px;display:grid;place-items:center;background:radial-gradient(ellipse,#719b88,#12251e 75%);border-radius:9px;overflow:hidden}.ksl-player-portrait img{width:100%;height:100%;object-fit:contain;filter:drop-shadow(0 8px 6px #0009)}.ksl-player-tile strong{font-size:14px;transform:translateZ(12px)}.ksl-player-tile small{color:#baff55}.ksl-player-dialog{width:min(88vw,420px);background:#10241c;color:#eaffdf;border:1px solid #8abf9b;border-radius:18px;padding:18px}.ksl-player-dialog .ksl-player-portrait{height:220px}.ksl-player-dialog::backdrop{background:#000b}@media(prefers-reduced-motion:reduce){.ksl-player-tile{transform:none}}`;
  style.textContent += `.ksl-player-focus{scroll-margin-top:90px;margin:12px 0;padding:14px;border:1px solid #79c9b7;background:radial-gradient(ellipse at 50% 20%,#284e48,#081410 75%);border-radius:18px;box-shadow:0 12px 24px #0009}.ksl-holo-hero{position:relative;text-align:center;perspective:800px}.ksl-holo-hero .ksl-player-portrait{height:300px;background:radial-gradient(ellipse,#65998c55,transparent 75%)}.ksl-holo-hero h2{color:#d9ffed}.ksl-holo-stats{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;position:relative;margin-top:-12px;padding:12px;border:1px solid #75d9cb;background:#123c36b8;box-shadow:inset 0 0 20px #67dfcb22,0 0 18px #67dfcb33;backdrop-filter:blur(8px);border-radius:12px}.ksl-holo-stats h3,.ksl-holo-stats p{grid-column:1/-1}.ksl-holo-stats div{padding:10px;border:1px solid #65b7a577;background:#0b2928aa}.ksl-holo-stats strong{display:block;font-size:26px;color:#baff55}.ksl-holo-stats small{color:#b6e9df}`;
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
    root.replaceChildren(el('h2', 'Team rosters'));
    const search = el('input', '');
    search.placeholder = 'Find a player on either team';
    search.type = 'search';
    search.setAttribute('aria-label', search.placeholder);
    search.className = 'roster-search';
    const count = el('p', '');
    count.setAttribute('role', 'status');
    root.append(search, count);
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
      panel.append(el('h3', team + ' · ' + players.length + ' players'));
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
          img.alt = p.displayName;
          img.loading = 'lazy';
          img.onerror = () => {
            img.remove();
            portrait.textContent = 'Portrait unavailable';
          };
          portrait.append(img);
        } else portrait.textContent = 'Portrait unavailable';
        tile.append(
          portrait,
          el('strong', p.displayName),
          el('small', p.position?.abbreviation || 'Position unavailable'),
        );
        tile.dataset.key = clean(p.displayName);
        if (report) {
          const update = () => {
            tile.querySelector('.availability-badge')?.remove();
            const row = state && report.player(state, team, p);
            if (row) tile.append(report.badge(row));
          };
          updates.push(update);
          update();
        }
        tile.onclick = async () => {
          let view = root.querySelector('.ksl-player-focus');
          if (!view) {
            view = el('section', '');
            view.className = 'ksl-player-focus';
            root.prepend(view);
          }
          const previous = view.querySelector('.exhibit-stage');
          if (previous) window.KSLStage?.unmount(previous);
          view.replaceChildren();
          const close = el('button', 'Back to rosters');
          close.onclick = () => {
            window.KSLStage?.unmount(exhibit);
            refreshFocus = null;
            view.remove();
            tile.focus();
          };
          const hero = el('div', '');
          hero.className = 'ksl-holo-hero';
          const photo = portrait.cloneNode(true);
          const img = photo.querySelector('img');
          if (img) {
            img.loading = 'eager';
            img.onerror = () => (photo.textContent = 'Portrait unavailable');
          }
          const exhibit = el('div', '');
          exhibit.className = 'exhibit-stage';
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
          const modes = el('div', '');
          modes.className = 'exhibit-modes';
          const face = el('button', 'Portrait'),
            jersey = el('button', '360° jersey');
          modes.append(face, jersey);
          modes.hidden = !window.KSLJersey || !window.KSLStage || !window.BABYLON;
          face.disabled = !img;
          hero.append(
            el('h2', p.displayName),
            el('p', team + ' · ' + (p.position?.abbreviation || 'Position unavailable')),
            listing,
            modes,
            exhibit,
            photo,
          );
          const hud = el('div', 'Loading verified statistics…');
          hud.className = 'ksl-holo-stats';
          view.append(close, hero, hud);
          const warning = el('small', 'Interactive view unavailable on this device.');
          warning.hidden = true;
          hero.append(warning);
          const pressed = (uniform) => {
            face.setAttribute('aria-pressed', String(!uniform));
            jersey.setAttribute('aria-pressed', String(uniform));
          };
          const original = () => {
            pressed(false);
            photo.hidden = false;
            exhibit.hidden = true;
            warning.hidden = false;
          };
          const show = (uniform) => {
            window.KSLStage?.unmount(exhibit);
            pressed(uniform);
            exhibit.hidden = false;
            photo.hidden = true;
            warning.hidden = true;
            exhibit.dataset.view = uniform ? 'jersey' : 'portrait';
            const success = uniform
              ? window.KSLJersey?.(exhibit, league, teamRecord, p)
              : img && window.KSLPlayerExhibit?.(exhibit, p);
            if (!success) original();
          };
          face.onclick = () => show(false);
          jersey.onclick = () => show(true);
          exhibit.addEventListener('portraiterror', original);
          show(!img);
          close.focus({ preventScroll: true });
          view.scrollIntoView({
            block: 'start',
            behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
          });
          const stats = await statsPromise;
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
            const v = games
              .map((x) => x.values[k])
              .filter((x) => typeof x === 'number' && Number.isFinite(x));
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
        };
        strip.append(tile);
      }
      root.append(panel);
      if (search.value) filter();
    }
  }
  load().catch(() => {
    root.textContent = 'Roster unavailable for this matchup';
  });
})();
