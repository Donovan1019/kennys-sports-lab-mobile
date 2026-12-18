(() => {
  const root = document.getElementById('intel-hud');
  if (!root) return;
  const q = new URLSearchParams(location.search),
    sport = q.get('sport'),
    tip = Date.parse(q.get('start')),
    id = q.get('event');
  const E = (t, s, c) => {
      let n = document.createElement(t);
      if (s != null) n.textContent = s;
      if (c) n.className = c;
      return n;
    },
    get = (p) =>
      fetch('./feed/' + p + '.json', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    num = (v) => typeof v === 'number' && Number.isFinite(v),
    avg = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null),
    fmt = (v) => (num(v) ? v.toFixed(1) : '—');
  root.append(E('h2', 'PLAYER INTELLIGENCE'));
  let status = E('p', 'Loading matchup intelligence…');
  root.append(status);
  const league = {
    basketball_nba: 'nba',
    americanfootball_nfl: 'nfl',
    icehockey_nhl: 'nhl',
    basketball_ncaab: 'ncaab',
  }[sport];
  if (!league) {
    status.textContent = 'Player feed unavailable for this sport.';
    return;
  }
  let focus = null,
    refresh = null;
  window.KSLPlayerFocus = (player) => {
    focus = player;
    refresh?.();
  };
  Promise.all([get(sport + '_line_movement'), window.KSLMatch.prices(true), get(league + '_player_stats')])
    .then(([schedule, props, stats]) => {
      let game = (schedule?.current_slate || []).find(
        (x) => String(x.event_id) === id && Date.parse(x.event_start ?? x.commence_time) === tip,
      );
      if (!game) {
        status.textContent = 'Exact game unavailable.';
        return;
      }
      let quotes = props,
        names = [...new Set(quotes.map((x) => x.player).filter(Boolean))],
        players = names.map((name) => ({
          name,
          record: (stats?.players || []).find((x) => x.name === name),
          quotes: quotes.filter((x) => x.player === name),
        }));
      if (!players.length && league === 'nba') {
        const codes = Object.fromEntries(
          'ATL:Atlanta Hawks|BOS:Boston Celtics|BKN:Brooklyn Nets|CHA:Charlotte Hornets|CHI:Chicago Bulls|CLE:Cleveland Cavaliers|DAL:Dallas Mavericks|DEN:Denver Nuggets|DET:Detroit Pistons|GS:Golden State Warriors|HOU:Houston Rockets|IND:Indiana Pacers|LAC:Los Angeles Clippers|LAL:Los Angeles Lakers|MEM:Memphis Grizzlies|MIA:Miami Heat|MIL:Milwaukee Bucks|MIN:Minnesota Timberwolves|NO:New Orleans Pelicans|NY:New York Knicks|OKC:Oklahoma City Thunder|ORL:Orlando Magic|PHI:Philadelphia 76ers|PHX:Phoenix Suns|POR:Portland Trail Blazers|SAC:Sacramento Kings|SA:San Antonio Spurs|TOR:Toronto Raptors|UTA:Utah Jazz|WSH:Washington Wizards'
            .split('|')
            .map((x) => x.split(':')),
        );
        for (const team of [game.away, game.home]) {
          let candidates = (stats?.players || [])
            .filter((p) => codes[p.team] === team || p.team === team)
            .map((p) => ({
              p,
              score:
                avg(
                  (p.games || [])
                    .filter((x) => Date.parse(x.date) < Math.min(tip, Date.now()))
                    .slice(-10)
                    .map((x) => x.values?.Minutes)
                    .filter(num),
                ) || 0,
            }))
            .sort((a, b) => b.score - a.score)
            .slice(0, 5);
          for (const { p } of candidates)
            players.push({ name: p.name, record: p, quotes: [], historical: true });
        }
      }
      const menu = E('select', null, 'ih-choice');
      menu.setAttribute('aria-label', 'Compare historical profiles');
      players.forEach((p, i) => {
        const op = E('option', p.name);
        op.value = String(i);
        menu.append(op);
      });
      let tabs = E('div', null, 'ih-tabs'),
        grid = E('div', null, 'ih-grid');
      root.append(menu, tabs, grid);
      let mode = 'Profile';
      function selectedPlayer() {
        if (!focus) return players[menu.selectedIndex];
        const { p, teamRecord, uniqueName } = focus;
        const records = (stats?.players || []).filter(
          (r) =>
            r.name === p.displayName &&
            String(r.id) === String(p.id) &&
            (league !== 'ncaab' || String(r.team_id) === String(teamRecord.id)),
        );
        const matching = quotes.filter(
          (x) =>
            x.player === p.displayName &&
            (String(x.player_id) === String(p.id) ||
              (uniqueName && x.team && ['away','home'].some(side =>
                game[side] === teamRecord.displayName &&
                window.KSLMatch.names(game, side, sport).has(window.KSLMatch.norm(x.team))) &&
                new Set(quotes.filter(q=>q.player===x.player).map(q=>q.player_id)).size === 1 &&
                (!x.player_id || /_(NBA|NHL|NFL|NCAAB)$/.test(x.player_id)))),
        );
        return { name: p.displayName, record: records.length === 1 ? records[0] : null, quotes: matching };
      }
      const keys = ['Points', 'Rebounds', 'Assists', 'Threes', 'PRA'];
      function draw() {
        grid.replaceChildren();
        menu.hidden = !!focus || !players.length;
        const p = selectedPlayer();
        tabs.hidden = !p;
        if (!p) {
          status.textContent = 'No verified player markets or historical profiles for this game.';
          return;
        }
        status.textContent =
          p.name +
          ' · ' +
          (p.quotes.length
            ? 'Published markets · starting status unverified'
            : 'Historical profile · starting status unverified');
        const games = (p.record?.games || [])
          .filter(
            (x) =>
              Date.parse(x.date) < Math.min(tip, Date.now()) &&
              x.values &&
              ((league !== 'nba' && league !== 'ncaab') || x.values.Minutes > 0),
          )
          .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
          .slice(0, 10);
        let panel = (title, wide = false) => {
          let n = E('div', null, 'ih-panel' + (wide ? ' ih-wide' : ''));
          n.append(E('h3', title));
          grid.append(n);
          return n;
        };
        if (mode === 'Markets') {
          let a = panel('Published player markets', true);
          if (!p.quotes.length) a.append(E('p', 'No verified market quotes for this player.'));
          for (let x of p.quotes) {
            let age = Date.now() - Date.parse(x.updated_at);
            a.append(
              E(
                'p',
                [
                  x.market,
                  x.selection,
                  x.point,
                  x.price,
                  x.bookmaker,
                  Date.now() < tip && age >= 0 && age <= 900000 ? 'Current quote' : 'Stale / unverified quote',
                ].join(' · '),
              ),
            );
          }
          return;
        }
        if (!['nba', 'ncaab'].includes(league)) {
          const fields = [...new Set(games.flatMap((g) => Object.keys(g.values)))].filter((k) =>
            games.some((g) => num(g.values[k])),
          );
          const stats = panel('Recent performance', true);
          if (!fields.length) stats.append(E('p', 'Player statistics unavailable.'));
          for (const k of fields)
            stats.append(E('p', k + ' · ' + fmt(avg(games.map((g) => g.values[k]).filter(num)))));
          return;
        }
        let a = panel('Recent performance'),
          b = panel('Stat profile');
        a.append(
          E('strong', p.name),
          E('p', games.length + ' historical games'),
          E('p', 'Minutes · ' + fmt(avg(games.map((x) => x.values.Minutes).filter(num)))),
        );
        for (let [i, k] of keys.entries()) {
          let v = avg(games.map((x) => x.values[k]).filter(num)),
            row = E('div', null, 'ih-statbar'),
            bar = E('meter');
          bar.min = 0;
          bar.max = [40, 15, 12, 6, 60][i];
          bar.value = num(v) ? Math.min(bar.max, Math.max(0, v)) : 0;
          row.append(E('span', k), bar, E('strong', fmt(v)));
          a.append(row);
        }
        let ns = 'http://www.w3.org/2000/svg',
          svg = document.createElementNS(ns, 'svg');
        svg.setAttribute('viewBox', '0 0 180 180');
        let limits = [40, 15, 12, 6, 60],
          values = keys.map((k) => avg(games.map((x) => x.values[k]).filter(num)));
        function polygon(r, vals) {
          let n = document.createElementNS(ns, 'polygon');
          n.setAttribute(
            'points',
            keys
              .map((k, i) => {
                let t = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
                return [
                  90 + Math.cos(t) * r * (vals ? vals[i] : 1),
                  90 + Math.sin(t) * r * (vals ? vals[i] : 1),
                ].join(',');
              })
              .join(' '),
          );
          n.setAttribute('fill', vals ? '#527d2477' : 'none');
          n.setAttribute('stroke', vals ? '#a4e83d' : '#3a492d');
          svg.append(n);
        }
        for (let r of [20, 40, 60]) polygon(r);
        if (values.every(num))
          polygon(
            60,
            values.map((v, i) => Math.min(1, v / limits[i])),
          );
        keys.forEach((k, i) => {
          let t = -Math.PI / 2 + (i * 2 * Math.PI) / 5,
            n = document.createElementNS(ns, 'text');
          n.setAttribute('x', 90 + Math.cos(t) * 76);
          n.setAttribute('y', 93 + Math.sin(t) * 76);
          n.setAttribute('text-anchor', 'middle');
          n.setAttribute('fill', '#b6c6a4');
          n.setAttribute('font-size', '8');
          n.textContent = k;
          svg.append(n);
        });
        b.append(svg, E('small', 'Recent averages scaled to fixed reference values.'));
        let c = panel('Performance terrain', true),
          mount = E('div');
        c.append(mount);
        if (window.KSLTerrain) window.KSLTerrain(mount, games, keys);
        else c.append(E('p', 'Interactive chart unavailable.'));
        let log = E('details');
        log.append(E('summary', 'Full historical game log'));
        for (let x of games) {
          let v = x.values;
          log.append(E('p', x.date + ' · ' + keys.map((k) => k + ' ' + (v[k] ?? '—')).join(' / ')));
        }
        c.append(log);
        if (!games.length) c.append(E('p', 'Historical player statistics unavailable.'));
      }
      menu.onchange = draw;
      refresh = draw;
      for (let m of ['Profile', 'Markets']) {
        let btn = E('button', m);
        btn.setAttribute('aria-pressed', String(m === mode));
        btn.onclick = () => {
          mode = m;
          [...tabs.children].forEach((x) => x.setAttribute('aria-pressed', String(x === btn)));
          draw();
        };
        tabs.append(btn);
      }
      draw();
    })
    .catch(() => (status.textContent = 'Player intelligence feed unavailable.'));
})();
