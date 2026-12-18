/* Only use the exact scheduled event. An arena may be shown without any odds. */
(() => {
  const root = document.getElementById('fusion-intelligence');
  if (!root) return;
  const q = new URLSearchParams(location.search),
    sport = q.get('sport'),
    id = q.get('event'),
    tip = Date.parse(q.get('start'));
  const el = (tag, t, cls) => {
    const node = document.createElement(tag);
    if (t != null) node.textContent = t;
    if (cls) node.className = cls;
    return node;
  };
  const prob = (v) => Number.isFinite(v) && v >= 0 && v <= 1;
  const percent = (v) => (Number.isFinite(v) ? (100 * v).toFixed(v > 0 && v < 0.001 ? 2 : 1) + '%' : '—');
  const fmt = (v) => (Number.isFinite(v) ? v.toFixed(1) : '—');
  const integer = (v) => (Number.isInteger(v) && v >= 0 ? v.toLocaleString('en-US') : '—');
  const status = el('p', 'Loading matchup…', 'fusion-caption');
  root.append(status);
  if (
    !['basketball_nba', 'americanfootball_nfl', 'icehockey_nhl', 'basketball_ncaab'].includes(sport) ||
    !id ||
    !Number.isFinite(tip)
  ) {
    status.textContent = 'UNAVAILABLE — Invalid matchup.';
    return;
  }
  fetch('./feed/' + sport + '_line_movement.json', { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : null))
    .then(async (data) => {
      const rows = (data?.current_slate || []).filter(
        (x) =>
          String(x.event_id) === id &&
          Date.parse(x.event_start) === tip &&
          x.schedule_source === 'ESPN scoreboard',
      );
      const g = rows[0];
      if (rows.length !== 1 || !g.home || !g.away || g.home === g.away) {
        status.textContent = 'UNAVAILABLE — No unique schedule match.';
        return;
      }
      const prices = await window.KSLMatch.prices();
      const s = g.score_simulation,
        cut = Date.parse(s?.cutoff);
      const controls = el('div', null, 'fusion-controls'),
        orbit = el('div', null, 'fusion-orbit'),
        metrics = el('div', null, 'fusion-metrics'),
        caption = el('p', null, 'fusion-caption'),
        summary = el('div', null, 'fusion-sides');
      const info = el('p', null, 'fusion-caption');
      const modes = ['Model', 'Market', 'Coverage'];
      let mode = 'Model',
        expiry;
      root.replaceChildren(controls, summary, info, orbit, caption, metrics);
      function fallback() {
        orbit.classList.remove('spatial-active');
        orbit.replaceChildren(el('p', '3D view unavailable on this device.', 'fusion-caption'));
      }
      orbit.addEventListener('arenaerror', fallback);
      function draw() {
        clearTimeout(expiry);
        window.KSLStage?.unmount(orbit);
        for (const node of [orbit, metrics, summary]) node.replaceChildren();
        const now = Date.now(),
          upcoming = now < tip;
        const ok =
          upcoming &&
          s?.trials === 10000 &&
          s.status === 'INDEPENDENT_SCORE_RESEARCH_ONLY' &&
          cut <= now &&
          now - cut < 86400000;
        const tie = s?.tie_probability;
        const coherent =
          ok &&
          [s.home_win_probability, s.away_win_probability, tie].every(prob) &&
          Math.abs(s.home_win_probability + s.away_win_probability + tie - 1) < 0.00001;
        const reference = window.KSLMatch.consensus(prices);
        const fresh = reference.books;
        let home = null,
          away = null,
          items = [];
        info.hidden = false;
        if (mode === 'Model') {
          if (coherent) {
            home = s.home_win_probability;
            away = s.away_win_probability;
          }
          info.textContent = !upcoming
            ? 'UNAVAILABLE — Pregame window closed.'
            : !coherent
              ? 'UNAVAILABLE — No current, verified score simulation.'
              : 'Simulated win probability' + (tie > 0 ? ' · Tie ' + percent(tie) : '');
          caption.textContent = ok
            ? 'Score research · ' +
              new Date(cut).toLocaleString('en-US', {
                timeZone: 'America/New_York',
                month: 'short',
                day: 'numeric',
                hour: 'numeric',
                minute: '2-digit',
              }) +
              ' ET · Research only'
            : 'Scheduled matchup · No current projection';
          items = [
            ['Away score', fmt(ok ? s.projected_away_score : null)],
            ['Home score', fmt(ok ? s.projected_home_score : null)],
            ['Total', fmt(ok ? s.projected_total : null)],
            ['Trials', integer(ok ? s.trials : null)],
          ];
        } else if (mode === 'Market') {
          const last = reference.home ?? g.latest_home_probability ?? g.latest_home_market_probability;
          if (upcoming && prob(last)) {
            home = last;
            away = 1 - last;
          }
          info.textContent =
            home === null
              ? 'UNAVAILABLE — No pregame market snapshot.'
              : reference.home !== null ? 'Two-way no-vig consensus' : 'Last observed two-way market · ' +
                (g.quote_freshness_status || 'UNVERIFIED').replaceAll('_', ' ');
          caption.textContent = reference.home !== null ? 'Reference prices · See Markets for individual books.' : 'Historical market snapshot only. Check current prices separately.';
          items = [
            ['Fresh bookmakers', integer(fresh)],
            [
              'Median change',
              Number.isFinite(g.median_change_pp) ? g.median_change_pp.toFixed(2) + ' pp' : '—',
            ],
          ];
        } else {
          info.textContent = 'Source coverage';
          caption.textContent = 'Coverage counts describe the published inputs.';
          items = [
            ['Fresh bookmakers', integer(fresh)],
            ['Simulation trials', integer(ok ? s.trials : null)],
            ['Away games', integer(s?.away_games)],
            ['Home games', integer(s?.home_games)],
          ];
        }
        summary.hidden = home === null;
        if (home !== null)
          for (const [team, p] of [
            [g.away, away],
            [g.home, home],
          ]) {
            const side = el('div', team);
            side.append(el('strong', percent(p)));
            summary.append(side);
          }
        for (const [title, value] of items) {
          const cell = el('div');
          cell.append(el('small', title), el('strong', value));
          metrics.append(cell);
        }
        orbit.classList.add('spatial-active');
        if (
          !window.KSLSpatial?.(orbit, home, {
            sport,
            home: g.home,
            away: g.away,
            awayProbability: away,
            preview: home === null,
          })
        )
          fallback();
        const expiryTimes=prices.map(r=>Date.parse(r.updated_at)+900000).filter(t=>t>now);
        const until = Math.min(ok ? Math.min(tip, cut + 86400000) : tip,...expiryTimes);
        if (until > now) expiry = setTimeout(draw, Math.min(until - now + 100, 2147483647));
      }
      for (const name of modes) {
        const b = el('button', name);
        b.type = 'button';
        b.setAttribute('aria-pressed', String(name === mode));
        b.onclick = () => {
          if (mode === name) return;
          mode = name;
          for (const btn of controls.children) btn.setAttribute('aria-pressed', String(btn === b));
          draw();
        };
        controls.append(b);
      }
      draw();
    })
    .catch(() => {
      root.replaceChildren(el('p', 'UNAVAILABLE — Matchup feed could not be loaded.'));
    });
})();
