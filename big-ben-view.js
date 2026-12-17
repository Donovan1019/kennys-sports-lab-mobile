(() => {
  'use strict';
  const B = window.BigBen,
    $ = (id) => document.getElementById(id),
    query = new URLSearchParams(location.search);
  const s = query.get('league') === 'NFL' ? 'NFL' : 'NBA',
    league = s.toLowerCase(),
    nba = s === 'NBA',
    now = () => Date.now();
  const primary = $('detail'),
    status = $('status'),
    menu = $('fixture'),
    tabs = Array.from($('tabs').children);
  const f = (v, n = 1) => (Number.isFinite(v) ? v.toFixed(n) : '—'),
    signed = (v) => (Number.isFinite(v) ? (v > 0 ? '+' : '') + f(v) : '—'),
    pct = (x) => (Number.isFinite(x) ? f(x * 100) + '%' : '—');
  const american = (q) => (q ? (q.price > 0 ? '+' : '') + q.price : '—');
  const stamp = (t) =>
    Number.isFinite(new Date(t).getTime()) && t
      ? new Date(t).toLocaleString('en-US', {
          timeZone: 'America/New_York',
          month: 'short',
          day: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
        }) + ' ET'
      : 'Unavailable';
  const node = (tag, value, cls) => {
    const x = document.createElement(tag);
    if (value != null) x.textContent = value;
    if (cls) x.className = cls;
    return x;
  };
  const text = (value, cls) => node('p', value, cls),
    tag = (x) => node('div', x, 'tag');
  function button(label, fn, cls) {
    const el = node('button', label, cls);
    el.type = 'button';
    el.onclick = fn;
    return el;
  }
  function sheet(title, cls = '') {
    const el = node('section', null, 'sheet ' + cls);
    if (title) el.append(node('h3', title));
    return el;
  }
  function field(parent, label, input, id) {
    const l = node('label', label);
    l.htmlFor = id;
    input.id = id;
    parent.append(l, input);
  }
  function options(el, pairs, selected) {
    el.replaceChildren(
      ...pairs.map(([id, name]) => {
        const op = node('option', name);
        op.value = id;
        op.selected = String(id) === String(selected);
        return op;
      }),
    );
  }
  function line(a, b, cls) {
    const r = node('div', null, 'strip');
    r.append(node('span', a), node('b', b, cls));
    return r;
  }
  function pair(left, a, right, b) {
    const p = node('div', null, 'pair');
    for (const [name, val] of [
      [left, a],
      [right, b],
    ]) {
      const d = node('div');
      d.append(tag(name), node('strong', val));
      p.append(d);
    }
    return p;
  }
  function table(cols, values) {
    const t = node('table'),
      head = t.createTHead().insertRow(),
      body = t.createTBody();
    for (const c of cols) {
      const th = node('th', c);
      th.scope = 'col';
      head.append(th);
    }
    for (const a of values) {
      const tr = body.insertRow();
      for (const v of a) tr.insertCell().textContent = v;
      if (a[0] === 'Big Ben') tr.className = 'green';
    }
    return t;
  }
  let data,
    prices,
    players,
    loading,
    selected,
    activeId = query.get('player'),
    activeMarket = query.get('market'),
    view = query.get('view'),
    generation = 0,
    gameResults;
  const audits = new Map();
  if (!['games', 'players', 'results'].includes(view)) view = 'games';
  $('back').href = nba ? './nba.html#mlball' : './nfl-model-consensus.html';
  $('back').textContent = '‹ ' + s + ' comparison';
  $(s).setAttribute('aria-current', 'page');
  document.title = 'Big Ben · ' + s + ' | Kenny’s Sports Lab';
  const ab = (name) => data.clubs.find((c) => c.name === name)?.ab || name;
  function sync() {
    const q = new URLSearchParams({ league: s, view });
    if (selected) q.set('game', selected.event_id);
    if (view === 'players') {
      if (activeId) q.set('player', activeId);
      if (activeMarket) q.set('market', activeMarket);
    }
    history.replaceState(null, '', '?' + q);
  }
  function choose(g) {
    if (!g) return;
    selected = g;
    menu.value = g.event_id;
    activeId = null;
    menu.querySelector('option[value="" ]')?.remove();
    render();
  }
  function go(tab) {
    view = tab;
    render();
    window.scrollTo(0, 0);
  }
  menu.onchange = () => choose(data.games.find((x) => x.event_id === menu.value));
  for (const t of tabs) t.onclick = () => go(t.dataset.view);
  function team(name) {
    const d = node('div', null, 'team'),
      club = data.clubs.find((c) => c.name === name);
    if (club?.id && /^\d+$/.test(club.id)) {
      const image = node('img');
      image.alt = '';
      image.onerror = () => image.remove();
      image.src =
        data.teams.teams
          .find((t) => t.id === club.id)
          ?.logos?.find((l) => l.href?.startsWith('https://a.espncdn.com/'))?.href || '';
      if (image.getAttribute('src')) d.append(image);
    }
    d.append(node('span', ab(name)));
    d.title = name;
    return d;
  }
  function gameView(g) {
    const b = g.ben,
      k = g.kenny;
    const hero = sheet(null, 'hero');
    hero.id = 'game-study';
    hero.append(tag('Big Ben • projected score'));
    const duel = node('div', null, 'duel'),
      score = node('div', null, 'score');
    score.append(f(b?.awayScore), node('span', ' – '), f(b?.homeScore));
    duel.append(team(g.away), score, team(g.home));
    hero.append(duel);
    if (b) {
      const odds = node('div', null, 'ends'),
        rail = node('div', null, 'rail');
      const high = b.away > b.home;
      odds.append(
        node('span', ab(g.away) + ' ' + pct(b.away), high ? 'green' : ''),
        node('small', 'Tie ' + pct(b.tie)),
        node('span', pct(b.home) + ' ' + ab(g.home), high ? '' : 'green'),
      );
      for (const v of [b.away, b.home]) {
        const i = node('i');
        i.style.width = pct(v);
        i.style.background = v === Math.max(b.away, b.home) ? 'var(--lime)' : '#a4b09e';
        rail.append(i);
      }
      hero.append(
        odds,
        rail,
        text('10,000 score simulations · ' + b.n.join(' / ') + ' team games · Research only'),
      );
    } else
      hero.append(
        text('Big Ben unavailable. Check final-score freshness and minimum games.', 'warn'),
      );
    hero.append(
      table(
        ['Model', 'Home win', 'Home ±', 'Total'],
        [
          ['Kenny’s', pct(k?.home), signed(k?.spread), f(k?.total)],
          ['Big Ben', pct(b?.home), signed(b?.spread), f(b?.total)],
        ],
      ),
    );
    if (b && k) {
      const same = Math.sign(b.home - b.away) === Math.sign(k.home - k.away);
      hero.append(
        text(
          (same ? 'Same lean' : 'Models differ') +
            ' · Big Ben’s home win estimate is ' +
            f(100 * Math.abs(b.home - k.home)) +
            ' percentage points ' +
            (b.home >= k.home ? 'higher' : 'lower') +
            '.',
        ),
      );
    } else if (!k) hero.append(text('Kenny’s current score simulation is unavailable.', 'warn'));
    hero.append(button('Compare player projections  ›', () => go('players'), 'cta'));
    primary.append(hero);
    const price = sheet('Moneyline comparison');
    priceBlock(price, B.prices(s, prices, g, now()), null, prices, ab(g.away), ab(g.home));
    primary.append(price);
    const other = node('a', 'Full matchup and team rosters  ›');
    other.href =
      './matchup.html?' +
      new URLSearchParams({ sport: B.sportKey(s), event: g.event_id, start: g.event_start });
    primary.append(other);
    const list = sheet('Upcoming games'),
      head = node('div', null, 'rowlink hint');
    head.append(node('span', 'Away at home'), node('span', 'Kenny’s'), node('span', 'Big Ben'));
    list.append(text('Home win estimates • Eastern time'), head);
    for (const x of data.games) {
      const r = button(
        '',
        () => {
          choose(x);
          window.scrollTo(0, 0);
        },
        'rowlink' + (x === g ? ' here' : ''),
      );
      const m = node('span', ab(x.away) + ' @ ' + ab(x.home));
      m.append(node('small', stamp(x.t)));
      r.append(m, node('span', pct(x.kenny?.home)), node('span', pct(x.ben?.home)));
      list.append(r);
    }
    primary.append(
      list,
      text(
        'Final scores updated ' +
          stamp(data.history?.fetched_at) +
          '. Kenny’s column uses the Lab’s schedule score simulation.',
      ),
    );
  }
  function priceBlock(box, quotes, point, feed, first = 'Over', second = 'Under') {
    delete box.dataset.expiry;
    const rows = B.pair(quotes, point, ...(point === null ? ['away', 'home'] : ['over', 'under']));
    if (!rows.length) {
      const missing = !B.recent(feed?.fetched_at, now(), B.maxAge)
        ? 'No current price feed'
        : 'No matching price at this line';
      box.append(
        text(
          'Unavailable · ' + missing + '. Last snapshot ' + stamp(feed?.fetched_at) + '.',
          'warn',
        ),
      );
      return;
    }
    box.dataset.expiry = String(
      Math.min(Date.parse(feed.fetched_at), ...quotes.map((x) => x.time)) + B.maxAge,
    );
    box.append(
      table(
        ['Book', first, second, first + ' fair*'],
        rows.map((r) => [r.book, american(r.a), american(r.b), pct(r.nv)]),
      ),
    );
    const bySide = (key) =>
      rows
        .map((r) => r[key])
        .filter(Boolean)
        .sort((a, b) => B.decimal(b.price) - B.decimal(a.price));
    for (const [key, label] of [
      ['a', first],
      ['b', second],
    ]) {
      const a = bySide(key);
      if (!a.length) continue;
      const best = a[0];
      box.append(
        line('Best ' + label, best.book + ' ' + american(best)),
        text(
          'Break-even ' + pct(B.implied(best.price)) + ' excluding pushes · ' + stamp(best.time),
        ),
      );
    }
    box.append(
      text(
        '* Market probability without the book margin. Requires matching sides updated within 15 minutes of each other. No calibrated EV.',
      ),
    );
  }
  async function getPlayers() {
    if (players) return players;
    if (!loading)
      loading = (async () => {
        const [stats, props, report, usage] = await Promise.all([
          B.load(league + '_player_stats'),
          B.load(league + '_props'),
          B.load(nba ? 'nba_injury_reports' : 'nfl_injury_observations'),
          nba ? null : B.load('nfl_wr_opportunity'),
        ]);
        const valid =
          stats?.source === (nba ? 'espn-public-boxscore' : 'nflverse-stats-player-week') &&
          B.recent(stats?.fetched_at, now(), 36 * 3600000);
        return {
          stats: stats?.fetched_at,
          index: valid ? B.logIndex(s, stats, now()) : [],
          props,
          report,
          usage,
        };
      })();
    const pending = loading;
    const loaded = await pending;
    if (loading === pending) players = loaded;
    return loaded;
  }
  function availability(p) {
    const r = players.report;
    if (nba) {
      if (!B.recent(r?.published_at, now(), 86400000))
        return 'Availability unverified · No recent report.';
      const fixture = B.unique(
        (r.games || []).filter(
          (x) => x.date_et === selected.dt && x.home === selected.home && x.away === selected.away,
        ),
      );
      const team = fixture?.teams?.[p.club];
      if (!team?.submitted)
        return 'Availability unverified · No submitted team report for this game.';
      const note = B.unique(
        (team.players || []).filter(
          (x) => String(x.player_id) === String(p.espn) && B.norm(x.player) === B.norm(p.name),
        ),
      );
      return (
        (note ? 'NBA report · ' + note.status : 'No matched listing · Active status unverified') +
        ' · ' +
        stamp(r.published_at)
      );
    }
    const note = B.unique(
      (r?.injuries || []).filter(
        (x) =>
          x.team === p.club &&
          B.norm(x.player) === B.norm(p.name) &&
          B.recent(x.reported_at, now(), 7 * 86400000),
      ),
    );
    return (
      (note && B.recent(r?.checked_at, now(), 86400000)
        ? 'ESPN · ' + note.status + ' · ' + stamp(note.reported_at) + ' · '
        : '') + 'Game-day availability unverified.'
    );
  }
  function roleContext(p, n) {
    if (nba || p.unit !== 'Targets') return null;
    const ctx = players.usage,
      year = B.season(s, now()),
      records = p.log
        .slice(0, n)
        .map((g) =>
          B.unique(
            (ctx?.games || []).filter(
              (r) =>
                r.season === year &&
                r.week === g.slot &&
                r.player_id === p.id &&
                B.code(s, r.team) === p.team &&
                r.targets === g.values.Targets,
            ),
          ),
        );
    const show = (values) =>
      values.length ? f(B.avg(values)) + ' (' + values.length + '/' + records.length + ')' : '—';
    const values = (key) => records.map((r) => r?.[key]).filter(Number.isFinite);
    const target = records
      .filter((r) => r?.team_targets > 0 && r.targets <= r.team_targets)
      .map((r) => r.targets / r.team_targets);
    const box = node('details');
    box.append(node('summary', 'Receiver workload and coverage'));
    if (!B.recent(ctx?.generated_at, now(), 36 * 3600000)) {
      box.append(text('Opportunity feed unavailable or stale.'));
      return box;
    }
    box.append(
      line('Target share', pct(B.avg(target)) + ' · ' + target.length + '/' + records.length),
    );
    for (const [key, title] of [
      ['offensive_snaps', 'Offensive snaps'],
      ['first_read_targets', 'First reads'],
      ['end_zone_targets', 'End-zone targets¹'],
      ['routes_run', 'Routes'],
    ])
      box.append(line(title, show(values(key))));
    box.append(
      text(
        'Per-game means with coverage shown. ¹Estimated from air yards and field position. Snaps and routes are separate. WR/CB assignment, scheme, red-zone and inside-five counts unverified.',
      ),
    );
    return box;
  }
  function chart(host, p, line, n) {
    const vals = p.v.slice(0, n),
      high = Math.max(...vals, line, 1);
    const bars = node('div', null, 'bars'),
      caps = node('div', null, 'captions');
    let over = 0,
      push = 0;
    for (let i = vals.length - 1; i >= 0; i--) {
      const v = vals[i],
        g = p.log[i],
        col = node('div', String(v), 'col ' + (v > line ? 'hit' : v === line ? 'push' : ''));
      over += Number(v > line);
      push += Number(v === line);
      col.style.height = 18 + (Math.max(0, v) * 100) / high + 'px';
      col.title = (nba ? g.slot : 'W' + g.slot) + ' vs ' + g.opp + ' · ' + v;
      col.setAttribute('aria-label', col.title);
      bars.append(col);
      caps.append(node('small', g.opp));
    }
    const rule = node('div', null, 'dash');
    rule.style.bottom = 18 + (100 * line) / high + 'px';
    bars.append(rule);
    host.replaceChildren(bars, caps, lineStats());
    function lineStats() {
      return text(
        'Last ' +
          vals.length +
          ' · ' +
          over +
          ' over / ' +
          (vals.length - over - push) +
          ' under / ' +
          push +
          ' push · Average ' +
          f(B.avg(vals)) +
          ' · Oldest first.',
      );
    }
  }

  function study(area, p, m) {
    area.replaceChildren();
    const box = sheet(null, 'hero'),
      identity = node('div', null, 'id'),
      label = node('div'),
      photo = node('img');
    photo.alt = '';
    photo.src =
      'https://a.espncdn.com/i/headshots/' +
      league +
      '/players/full/' +
      encodeURIComponent(p.espn) +
      '.png';
    photo.onerror = () => photo.remove();
    const profile = node('a', p.team + ' • ' + p.pos + ' • Player view ↗', 'sm');
    profile.href = './players.html?' + new URLSearchParams({ league: s, player: p.espn });
    label.append(profile, node('h2', p.name));
    identity.append(photo, label);
    box.append(identity, pair('Kenny’s base', f(p.kenny), 'Big Ben', f(p.ben)));
    const unit = p.unit.toLowerCase(),
      singular = unit.replace(/s$/, '');
    box.append(
      text(p.stat + ' · ' + p.n + ' games · ' + signed(p.ben - p.kenny) + ' vs Kenny’s base'),
      line('Expected ' + unit, f(p.volume)),
      line('Per ' + singular, f(p.rate, 2)),
    );
    if (p.change !== null)
      box.append(
        line('Last 5 vs prior 5', signed(p.change) + ' ' + unit, p.change < 0 ? 'warn' : 'green'),
      );
    box.append(text(availability(p), 'warn'));
    const quotes = B.prices(s, players.props, selected, now(), p, m);
    const levels = Array.from(new Set(quotes.map((q) => q.line)));
    const mode = node('select'),
      manual = node('input'),
      history = sheet('Results against the line'),
      bars = node('div'),
      controls = node('div', null, 'windows');
    const defaultLine = Math.max(0, Math.floor(B.avg(p.v))) + 0.5;
    if (levels.length) {
      const nearest = levels
        .slice()
        .sort((a, b) => Math.abs(a - defaultLine) - Math.abs(b - defaultLine))[0];
      options(
        mode,
        [...levels.map((x) => [x, 'Published · ' + x]), ['test', 'Test a different line']],
        nearest,
      );
      field(history, 'Published thresholds', mode, 'published');
    } else {
      options(mode, [['test', 'Test']], 'test');
      history.append(
        text(
          'Published lines unavailable · No current matching price. Last feed ' +
            stamp(players.props?.fetched_at) +
            '.',
          'warn',
        ),
      );
    }
    manual.type = 'number';
    manual.min = '0';
    manual.max = '1000';
    manual.step = '0.5';
    manual.inputMode = 'decimal';
    manual.value = String(defaultLine);
    const manualBox = node('div');
    field(manualBox, 'Test line • hypothetical', manual, 'threshold');
    const hint = text('Starts at a half point near the sample average. You can change it.');
    manualBox.append(hint);
    const scenario = sheet('Workload simulator'),
      slider = node('input'),
      output = node('div'),
      price = sheet('Same-line comparison'),
      research = node('div'),
      context = node('div');
    slider.type = 'range';
    slider.min = 0;
    slider.max = Math.max(
      nba ? 60 : p.unit === 'Pass Attempts' ? 70 : p.unit === 'Rush Attempts' ? 45 : 25,
      ...p.u,
    );
    slider.step = '1';
    output.setAttribute('aria-live', 'polite');
    const reset = button('Reset workload', () => {
      adjusted = false;
      draw();
    });
    field(scenario, 'Change ' + unit, slider, 'volume');
    scenario.append(
      text('Move the slider to use the efficiency from your selected L1, L3, L5 or L10 window.'),
      output,
      reset,
    );
    history.append(manualBox, controls, bars);
    let windowSize = 5,
      adjusted = false;
    function draw() {
      if (Date.now() >= selected.t) {
        render();
        return;
      }
      const count = Math.min(windowSize, p.n),
        custom = mode.value === 'test';
      manualBox.hidden = !custom;
      const point = custom ? manual.valueAsNumber : Number(mode.value);
      const v = p.v.slice(0, count),
        u = p.u.slice(0, count),
        rate = B.sum(u) > 0 ? B.sum(v) / B.sum(u) : null;
      const expected = adjusted ? Number(slider.value) : p.volume;
      if (!adjusted) slider.value = Math.round(expected);
      for (const btn of controls.children)
        btn.setAttribute('aria-pressed', String(+btn.dataset.n === windowSize));
      const ctx = roleContext(p, count);
      context.replaceChildren(...(ctx ? [ctx] : []));
      if (!(point >= 0 && point <= 1000 && Number.isInteger(2 * point))) {
        bars.replaceChildren(
          text('Enter a non-negative whole or half point through 1,000.', 'warn'),
        );
        output.replaceChildren();
        price.hidden = true;
        return;
      }
      chart(bars, p, point, count);
      const efficiency = adjusted ? rate : p.rate;
      const dist = B.simulatePlayer(p, point, expected, efficiency);
      price.hidden = custom;
      price.replaceChildren();
      if (!custom) {
        price.append(node('h3', 'Same-line comparison'));
        priceBlock(price, B.prices(s, players.props, selected, now(), p, m), point, players.props);
      }
      if (!dist) {
        output.replaceChildren(
          text(
            'Unavailable · No ' +
              unit +
              ' recorded in this window. Choose a longer window or reset.',
            'warn',
          ),
        );
        return;
      }
      output.replaceChildren(
        pair(unit, f(expected, adjusted ? 0 : 1), p.stat, f(efficiency * expected)),
      );
      const need = efficiency > 0 ? Math.floor(point / efficiency) + 1 : null;
      output.append(
        text(
          (adjusted ? 'Scenario · last ' + count : 'Big Ben · ' + p.n) +
            ' games · ' +
            f(efficiency, 2) +
            ' per ' +
            singular +
            ' · ' +
            (need !== null ? need + ' whole ' + unit + ' to exceed ' + point : 'No positive rate'),
        ),
      );
      if (!adjusted && rate > 0)
        output.append(
          text(
            'At the last ' +
              count +
              ' rate of ' +
              f(rate, 2) +
              ', the same threshold takes ' +
              (Math.floor(point / rate) + 1) +
              ' whole ' +
              unit +
              '.',
          ),
        );
      output.append(
        line('Over ' + point, pct(dist.over), 'green'),
        line('Under ' + point, pct(dist.under)),
        line('Push', pct(dist.push)),
        text(
          '10,000 historical draws around ' +
            (adjusted ? 'your scenario' : 'Big Ben') +
            '. Uncalibrated. ' +
            (custom ? 'The line is hypothetical.' : 'No wager rating.'),
        ),
      );
    }
    for (const n of [1, 3, 5, 10]) {
      const b = button('L' + n, () => {
        windowSize = n;
        draw();
      });
      b.dataset.n = n;
      controls.append(b);
    }
    mode.onchange = draw;
    manual.oninput = draw;
    slider.oninput = () => {
      adjusted = true;
      draw();
    };
    const windowRows = [1, 3, 5, 10].map((n) => {
      const count = Math.min(n, p.n),
        v = p.v.slice(0, n),
        u = p.u.slice(0, n);
      return [
        'L' + n + ' · ' + count,
        f(B.avg(v)),
        f(B.avg(u)),
        B.sum(u) > 0 ? f(B.sum(v) / B.sum(u), 2) : '—',
      ];
    });
    const breakdown = sheet('Role by window');
    breakdown.append(
      table(['Span · N', 'Output', p.unit, 'Rate'], windowRows),
      text('Rate = total output / total ' + unit + '. A partial window shows the available games.'),
    );
    research.append(history, scenario, price, breakdown, context);
    area.append(box, research);
    draw();
  }
  function playersView(g) {
    if (!players?.index.length || !B.recent(data.teams?.generated_at, now(), 48 * 3600000)) {
      primary.append(
        text(
          'Player studies unavailable. Current game logs and recent team rosters are required.',
          'warn',
        ),
      );
      return;
    }
    const market = node('select'),
      person = node('select'),
      filters = node('div'),
      area = node('div'),
      list = sheet('Compare the roster');
    const choices = B.markets[s].map((m) => [m, B.playerRows(s, players.index, data.clubs, g, m)]);
    if (!choices.some((x) => x[1].length)) {
      primary.append(text('Unavailable · No roster matches with at least eight comparable games.'));
      return;
    }
    if (activeMarket && !choices.some(([m]) => m[0] === activeMarket)) {
      options(market, [['', 'Choose a market'], ...choices.map(([m]) => [m[0], m[0]])], '');
      field(filters, 'Market', market, 'market');
      market.onchange = () => {
        activeMarket = market.value;
        activeId = null;
        render();
      };
      primary.append(filters, text('The linked market is unavailable for this league.', 'warn'));
      return;
    }
    let [m, rows] =
      choices.find(([m]) => m[0] === activeMarket) || choices.find((x) => x[1].length);
    activeMarket = m[0];
    options(
      market,
      choices.map(([m, rows]) => [m[0], m[0] + ' · ' + rows.length + ' players']),
      m[0],
    );
    field(filters, 'Market', market, 'market');
    market.onchange = () => {
      activeMarket = market.value;
      activeId = null;
      render();
    };
    primary.append(filters);
    if (!rows.length) {
      primary.append(text('No qualifying players for this market. Choose another stat.'));
      return;
    }
    let p = activeId ? rows.find((x) => String(x.id) === String(activeId)) : rows[0];
    if (!p) {
      options(
        person,
        [['', 'Choose a player'], ...rows.map((x) => [x.id, x.name + ' · ' + x.team])],
        '',
      );
      field(filters, 'Player', person, 'athlete');
      person.onchange = () => {
        activeId = person.value;
        render();
      };
      primary.append(
        text(
          'The linked player is unavailable for this market. Select a player to continue.',
          'warn',
        ),
      );
      return;
    }
    activeId = p.id;
    options(
      person,
      rows.map((x) => [x.id, x.name + ' · ' + x.team]),
      activeId,
    );
    field(filters, 'Player', person, 'athlete');
    const choosePlayer = (id) => {
      activeId = id;
      render();
      window.scrollTo(0, 0);
    };
    person.onchange = () => choosePlayer(person.value);
    study(area, p, m);
    list.id = 'matrix';
    const head = node('div', null, 'rowlink hint');
    head.append(node('span', m[0]), node('span', 'Kenny’s'), node('span', 'Big Ben'));
    list.append(head);
    for (const x of rows) {
      const r = button('', () => choosePlayer(x.id), 'rowlink' + (x === p ? ' here' : ''));
      const name = node('span', x.name);
      name.append(node('small', x.team + ' · ' + x.pos));
      r.append(name, node('span', f(x.kenny)), node('span', f(x.ben)));
      list.append(r);
    }
    primary.append(
      area,
      list,
      text(
        'Same-team samples · usage and current role unverified · Logs updated ' +
          stamp(players.stats),
      ),
    );
  }
  function resultsView() {
    const scores = (gameResults ??= B.gameAudit(s, data.history, now()));
    const box = sheet('Game replay', 'hero');
    if (scores) {
      box.append(
        pair('Games', scores.games, 'Winner accuracy', pct(scores.accuracy)),
        line('Margin error', f(scores.margin, 2) + ' pts'),
        line('Total error', f(scores.total, 2) + ' pts'),
        line('Big Ben Brier', f(scores.brier, 3)),
        line('Home-rate baseline', f(scores.neutral, 3)),
        text(
          'Lower Brier is better. The baseline uses the prior league home win rate. Win tests use ' +
            scores.decided +
            ' decisions, excluding ties. An even forecast receives half credit.',
        ),
      );
    } else box.append(text('Insufficient final scores for a replay.'));
    primary.append(box);
    const a = sheet('Player projection error');
    const items = [];
    for (const m of B.markets[s]) {
      if (!audits.has(m[0])) audits.set(m[0], B.playerAudit(s, players.index, m));
      const v = audits.get(m[0]);
      if (v) items.push([m[0], v.n, f(v.kenny, 2), f(v.ben, 2)]);
    }
    if (items.length)
      a.append(
        text(
          'Average absolute error in the stat’s own units. Smaller is better. N counts player games.',
        ),
        table(['Market', 'N', 'Kenny’s base', 'Big Ben'], items),
      );
    else a.append(text('Insufficient matched player records.'));
    a.append(
      text(
        'Both formulas see only earlier same-team appearances. This replay uses current-season records, including low-volume appearances. It does not reconstruct game-day injuries, closing prices or returns.',
      ),
    );
    primary.append(
      a,
      text(
        'Final scores through ' +
          stamp(data.history?.fetched_at) +
          ' · Player data through ' +
          stamp(players.stats),
      ),
    );
  }
  async function render() {
    const token = ++generation;
    tabs.forEach((t) => t.setAttribute('aria-pressed', String(t.dataset.view === view)));
    primary.replaceChildren();
    status.textContent = '';
    if (!data) {
      status.textContent = 'Checking the latest schedule…';
      return;
    }
    $('selection').hidden = view === 'results' || !data.games.length;
    if (view !== 'results' && (!selected || selected.t <= now())) {
      status.textContent =
        'No verified upcoming game selected. Check the schedule or open Backtest.';
      return;
    }
    sync();
    try {
      if (view === 'games') gameView(selected);
      else {
        status.textContent = 'Matching ' + s + ' game logs…';
        await getPlayers();
        if (token !== generation) return;
        status.textContent = '';
        if (view === 'results') resultsView();
        else playersView(selected);
        sync();
      }
    } catch (e) {
      status.textContent = 'This study is unavailable. Check the source feeds and try again.';
      console.error(e);
    }
  }
  let last = 0;
  async function init() {
    last = now();
    menu.disabled = true;
    const [d, q] = await Promise.all([B.board(s), B.load(B.sportKey(s))]);
    data = d;
    prices = q;
    const id = selected?.event_id || query.get('game');
    selected = id ? d.games.find((x) => x.event_id === id) : d.games[0];
    const available = d.games.map((g) => [
      g.event_id,
      ab(g.away) + ' @ ' + ab(g.home) + ' · ' + stamp(g.t),
    ]);
    if (!selected) available.unshift(['', 'Choose an upcoming game']);
    options(menu, available, selected?.event_id || '');
    menu.disabled = false;
    await render();
  }
  const begin = () =>
    init().catch(() => {
      status.textContent = 'Schedule unavailable. Please reload when the feed returns.';
    });
  begin();
  const expire = () => {
    if (document.hidden) return;
    if (now() - last >= 15 * 60 * 1000 || data?.games.some((g) => g.t <= now())) {
      generation++;
      players = null;
      loading = null;
      data = null;
      audits.clear();
      gameResults = null;
      primary.replaceChildren();
      status.textContent = 'Updating the slate…';
      begin();
    } else if (
      primary.querySelector('[data-expiry]') &&
      [...primary.querySelectorAll('[data-expiry]')].some((x) => Number(x.dataset.expiry) < now())
    )
      render();
  };
  document.addEventListener('visibilitychange', expire);
  setInterval(expire, 15000);
})();
