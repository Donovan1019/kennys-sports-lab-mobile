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
    return [...new Map(players.filter((p) => p.id && p.displayName).map((p) => [String(p.id), p])).values()];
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
    for (const team of [g.away, g.home]) {
      const players = await roster(league, team);
      const panel = el('section', '');
      panel.className = 'ksl-roster-deck';
      panel.append(el('h3', team + ' · ' + players.length + ' players'));
      const strip = el('div', '');
      strip.className = 'ksl-roster-strip';
      panel.append(strip);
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
          hero.append(
            el('h2', p.displayName),
            el('p', team + ' · ' + (p.position?.abbreviation || 'Position unavailable')),
            exhibit,
            photo,
          );
          const hud = el('div', 'Loading verified statistics…');
          hud.className = 'ksl-holo-stats';
          view.append(close, hero, hud);
          const original = () => {
            photo.hidden = false;
            exhibit.hidden = true;
          };
          exhibit.addEventListener('portraiterror', original, { once: true });
          if (img && window.KSLPlayerExhibit?.(exhibit, p)) photo.hidden = true;
          else original();
          close.focus({ preventScroll: true });
          view.scrollIntoView({
            block: 'start',
            behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
          });
          const stats = await statsPromise;
          const record = (Array.isArray(stats?.players) ? stats.players : []).find(
            (x) => String(x.id) === String(p.id) && x.name === p.displayName,
          );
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
          else hud.append(el('p', 'Historical averages only. Starting status unverified.'));
        };
        strip.append(tile);
      }
      root.append(panel);
    }
  }
  load().catch(() => {
    root.textContent = 'Roster unavailable for this matchup';
  });
})();
