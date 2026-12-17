/* Big Ben | local research benchmark. All kernels are shared by the live view
 * and strictly prior-game replays. Never consume sportsbook prices as features. */
(function (root) {
  'use strict';
  const trialCount = 10000,
    day = 86400000,
    hour = 3600000;
  const finite = Number.isFinite,
    norm = (x) =>
      String(x ?? '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');
  const unique = (xs) => (xs.length === 1 ? xs[0] : null);
  const sum = (a) => a.reduce((a, b) => a + b, 0),
    avg = (a) => (a.length ? sum(a) / a.length : null);
  const recent = (iso, now, ms) => {
    const age = now - Date.parse(iso);
    return age >= 0 && age <= ms;
  };
  const etDate = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  function date(t) {
    const p = Object.fromEntries(etDate.formatToParts(new Date(t)).map((x) => [x.type, x.value]));
    return p.year + '-' + p.month + '-' + p.day;
  }
  function season(s, t) {
    const d = date(t);
    return Number(d.slice(0, 4)) - (Number(d.slice(5, 7)) < (s === 'NBA' ? 10 : 9) ? 1 : 0);
  }
  function code(s, t) {
    return (
      (s === 'NFL'
        ? { WAS: 'WSH', LA: 'LAR', JAC: 'JAX' }
        : { NYK: 'NY', SAS: 'SA', WAS: 'WSH', GSW: 'GS', NOP: 'NO', UTA: 'UTAH' })[t] || t
    );
  }
  const sportKey = (s) => (s === 'NBA' ? 'basketball_nba' : 'americanfootball_nfl');
  function rng(key) {
    let n = 2166136261;
    for (const c of key) n = Math.imul(n ^ c.charCodeAt(0), 16777619);
    return () => (n = (Math.imul(1664525, n) + 1013904223) >>> 0) / 4294967296;
  }
  function cleanGames(s, source, now) {
    if (
      source?.league !== s.toLowerCase() ||
      source.source !== 'espn-public-completed-league-games' ||
      !Array.isArray(source.games)
    )
      return [];
    const rows = [],
      seen = new Map(),
      start = season(s, now) + '-' + (s === 'NBA' ? '10' : '09') + '-01';
    for (const g of source.games) {
      const t = Date.parse(g?.date);
      if (
        typeof g?.date !== 'string' ||
        !finite(t) ||
        t >= now ||
        g.date.slice(0, 10) < start ||
        !g.event_id ||
        !g.home ||
        !g.away ||
        g.home === g.away ||
        ['AFC', 'NFC'].some((x) => g.home === x || g.away === x)
      )
        continue;
      if (
        ![g.home_score, g.away_score].every(
          (x) => Number.isInteger(x) && x >= 0 && x <= (s === 'NBA' ? 250 : 120),
        ) ||
        g.home_score + g.away_score <= 0
      )
        continue;
      const id = String(g.event_id),
        dt = date(t);
      for (const k of [id, g.home + dt, g.away + dt]) seen.set(k, (seen.get(k) || 0) + 1);
      rows.push({ id, t, dt, h: g.home, a: g.away, x: g.home_score, y: g.away_score });
    }
    return rows
      .filter((r) => [r.id, r.h + r.dt, r.a + r.dt].every((k) => seen.get(k) === 1))
      .sort((a, b) => a.t - b.t || a.id.localeCompare(b.id));
  }
  // Estimate team offense and opponent defense relative to the league. Recent
  // games count more. Regress both deviations toward zero with neutral games.
  function gameModel(s, rows, home, away) {
    if (rows.length < 40 || !home || !away || home === away) return null;
    const muH = avg(rows.map((g) => g.x)),
      muA = avg(rows.map((g) => g.y)),
      mu = (muH + muA) / 2;
    const court = (((muH - muA) / 2) * rows.length) / (rows.length + 80);
    function team(name) {
      const history = rows
        .filter((g) => g.h === name || g.a === name)
        .slice(s === 'NBA' ? -24 : -16)
        .reverse();
      if (history.length < 5) return null;
      let attack = 0,
        allowed = 0,
        weight = s === 'NBA' ? 5 : 4;
      history.forEach((g, i) => {
        const atHome = g.h === name,
          loc = atHome ? court : -court;
        const w = Math.pow(0.5, i / (s === 'NBA' ? 12 : 8));
        attack += w * ((atHome ? g.x : g.y) - mu - loc);
        allowed += w * ((atHome ? g.y : g.x) - mu + loc);
        weight += w;
      });
      return { attack: attack / weight, allowed: allowed / weight, n: history.length };
    }
    const h = team(home),
      a = team(away);
    if (!h || !a) return null;
    const x = Math.max(0, mu + court + h.attack + a.allowed),
      y = Math.max(0, mu - court + a.attack + h.allowed);
    // Resample whole paired deviations. Both teams share the observed game pace.
    const random = rng([s, home, away, rows.at(-1).id].join('|'));
    let wins = 0,
      ties = 0;
    for (let i = 0; i < trialCount; i++) {
      const g = rows[Math.floor(random() * rows.length)];
      const margin =
        Math.max(0, Math.round(x + g.x - muH)) - Math.max(0, Math.round(y + g.y - muA));
      wins += Number(margin > 0);
      ties += Number(margin === 0);
    }
    return {
      homeScore: x,
      awayScore: y,
      spread: y - x,
      total: x + y,
      home: wins / trialCount,
      away: (trialCount - wins - ties) / trialCount,
      tie: ties / trialCount,
      n: [a.n, h.n],
      trials: trialCount,
    };
  }
  function fixtures(s, slate, history, now = Date.now()) {
    if (
      (slate?.sport && slate.sport !== sportKey(s)) ||
      slate?.schedule_status !== 'OK' ||
      !Array.isArray(slate.current_slate)
    )
      return [];
    const seen = new Map(),
      games = [],
      done = new Set(history.map((r) => r.dt + '|' + r.a + '|' + r.h));
    for (const g of slate.current_slate) {
      const t = Date.parse(g?.event_start);
      if (
        !(t > now && t <= now + 8 * day) ||
        g.schedule_source !== 'ESPN scoreboard' ||
        !g.event_id ||
        !g.home ||
        !g.away ||
        g.home === g.away ||
        season(s, t) !== season(s, now)
      )
        continue;
      const dt = date(t);
      if (done.has(dt + '|' + g.away + '|' + g.home)) continue;
      const keys = [String(g.event_id), dt + g.home, dt + g.away];
      for (const k of keys) seen.set(k, (seen.get(k) || 0) + 1);
      games.push({ ...g, t, dt, keys });
    }
    return games.filter((r) => r.keys.every((k) => seen.get(k) === 1)).sort((a, b) => a.t - b.t);
  }
  function comparison(s, slate, source, now = Date.now()) {
    const rows = cleanGames(s, source, now),
      valid =
        recent(source?.fetched_at, now, 36 * hour) &&
        rows.length &&
        rows.at(-1).t <= Date.parse(source.fetched_at) &&
        now - rows.at(-1).t < (s === 'NBA' ? 6 : 14) * day;
    return fixtures(s, slate, rows, now).map((g) => {
      const sim = g.score_simulation;
      const k =
        sim?.status === 'INDEPENDENT_SCORE_RESEARCH_ONLY' &&
        sim.trials === 10000 &&
        recent(sim.cutoff, now, 36 * hour) &&
        [sim.projected_home_score, sim.projected_away_score, sim.projected_total].every(
          (x) => finite(x) && x >= 0,
        ) &&
        [sim.home_win_probability, sim.away_win_probability, sim.tie_probability].every(
          (x) => finite(x) && x >= 0 && x <= 1,
        ) &&
        Math.abs(sim.home_win_probability + sim.away_win_probability + sim.tie_probability - 1) <
          0.001
          ? {
              home: sim.home_win_probability,
              away: sim.away_win_probability,
              tie: sim.tie_probability,
              spread: sim.projected_away_score - sim.projected_home_score,
              total: sim.projected_total,
              homeScore: sim.projected_home_score,
              awayScore: sim.projected_away_score,
            }
          : null;
      return { ...g, kenny: k, ben: valid ? gameModel(s, rows, g.home, g.away) : null };
    });
  }
  function gameAudit(s, source, now) {
    const rows = cleanGames(s, source, now);
    let games = 0,
      decided = 0,
      won = 0,
      margin = 0,
      total = 0,
      brier = 0,
      neutral = 0;
    for (let i = 0; i < rows.length; i++) {
      const g = rows[i],
        past = rows.slice(0, i).filter((x) => x.dt < g.dt);
      const m = gameModel(s, past, g.h, g.a);
      if (!m) continue;
      games++;
      margin += Math.abs(g.y - g.x - m.spread);
      total += Math.abs(g.x + g.y - m.total);
      if (g.x !== g.y && m.home + m.away > 0) {
        const actual = Number(g.x > g.y),
          p = m.home / (m.home + m.away);
        const priorDecisions = past.filter((x) => x.x !== x.y);
        const rate = priorDecisions.length
          ? priorDecisions.filter((x) => x.x > x.y).length / priorDecisions.length
          : 0.5;
        neutral += (rate - actual) ** 2;
        brier += (p - actual) ** 2;
        won += p === 0.5 ? 0.5 : Number(p > 0.5 === !!actual);
        decided++;
      }
    }
    return games && decided
      ? {
          games,
          decided,
          accuracy: won / decided,
          margin: margin / games,
          total: total / games,
          brier: brier / decided,
          neutral: neutral / decided,
        }
      : null;
  }
  const markets = {
    NBA: [
      ['Points', 'Minutes', 'player_points'],
      ['Rebounds', 'Minutes', 'player_rebounds'],
      ['Assists', 'Minutes', 'player_assists'],
      ['Threes', 'Minutes', 'player_threes'],
      ['PRA', 'Minutes', 'player_points_rebounds_assists'],
      ['Pts+Ast', 'Minutes', 'player_points_assists'],
      ['Pts+Reb', 'Minutes', 'player_points_rebounds'],
      ['Reb+Ast', 'Minutes', 'player_rebounds_assists'],
    ],
    NFL: [
      ['Receiving yards', 'Targets', 'player_reception_yds', ['WR', 'TE', 'RB']],
      ['Receptions', 'Targets', 'player_receptions', ['WR', 'TE', 'RB']],
      ['Rushing yards', 'Rush Attempts', 'player_rush_yds', ['RB', 'QB']],
      ['Passing yards', 'Pass Attempts', 'player_pass_yds', ['QB']],
    ],
  };
  function logIndex(s, feed, now) {
    const yr = season(s, now),
      nba = s === 'NBA',
      teams = new Map(),
      result = [],
      seen = new Set(),
      bad = new Set();
    const inSeason = (g) =>
      nba
        ? g?.season === yr + '-' + String(yr + 1).slice(-2) &&
          g.season_type === 'regular' &&
          /^\d{4}-\d{2}-\d{2}$/.test(g.date) &&
          finite(Date.parse(g.date)) &&
          g.date < today
        : g?.season === yr &&
          g.season_type === 'REG' &&
          Number.isInteger(g.week) &&
          g.week >= 1 &&
          g.week <= 18 &&
          Date.UTC(yr, 8, 1 + 7 * (g.week - 1)) < now &&
          (!g.date || (Number.isFinite(Date.parse(g.date)) && g.date.slice(0, 10) < today));
    const today = date(now);
    const rows = Array.isArray(feed?.players) ? feed.players : [];
    // ESPN box scores identify each player's opponent. Recover his team
    // from the unique other side of that game, never from his latest club.
    if (nba)
      for (const p of rows)
        for (const g of Array.isArray(p?.games) ? p.games : []) {
          if (!inSeason(g) || !g.game_id || !g.opponent_abbr) continue;
          const k = g.game_id + '|' + g.date;
          if (!teams.has(k)) teams.set(k, new Set());
          teams.get(k).add(g.opponent_abbr);
        }
    for (const p of rows) {
      if (!p?.id || !p.name || !Array.isArray(p.games)) continue;
      if (seen.has(p.id)) bad.add(p.id);
      seen.add(p.id);
      const log = [],
        ids = new Set(),
        dates = new Set();
      let duplicate = false;
      for (const g of p.games) {
        if (!inSeason(g)) continue;
        const slot = nba ? g.date : g.week;
        if (!g.game_id || ids.has(g.game_id) || dates.has(slot)) {
          duplicate = true;
          break;
        }
        ids.add(g.game_id);
        dates.add(slot);
        const sides = nba
          ? [...(teams.get(g.game_id + '|' + g.date) || [])]
          : String(g.game_id).split('_').slice(2);
        const opp = g.opponent_abbr;
        const team =
          sides.length === 2 && sides.includes(opp) ? unique(sides.filter((a) => a !== opp)) : null;
        const validID =
          nba || String(g.game_id).startsWith(yr + '_' + String(g.week).padStart(2, '0') + '_');
        log.push({
          team: validID ? code(s, team) : null,
          slot,
          opp,
          values: g.values || {},
          id: g.game_id,
        });
      }
      if (!duplicate && log.length)
        result.push({
          id: p.id,
          name: p.name,
          position: p.position,
          team: code(s, p.team),
          log: log.sort((a, b) => (a.slot < b.slot ? 1 : -1)),
        });
    }
    return result.filter((p) => !bad.has(p.id));
  }
  function stint(log, team) {
    const out = [];
    for (const x of log) {
      if (!team || x.team !== team) break;
      out.push(x);
    }
    return out;
  }
  function project(s, log, market) {
    const [stat, unit] = market,
      nba = s === 'NBA';
    const sample = log.slice(0, nba ? 10 : 17);
    if (sample.length < 8) return null;
    const v = sample.map((g) => g.values[stat]),
      u = sample.map((g) => g.values[unit]);
    if (
      v.some((x) => !finite(x) || (x < 0 && !stat.endsWith('yards'))) ||
      u.some((x) => !finite(x) || x < 0 || (nba && x === 0)) ||
      sum(u) <= 0 ||
      sum(v) <= 0
    )
      return null;
    const five = avg(v.slice(0, 5)),
      ten = avg(v.slice(0, 10));
    const kenny = nba ? 0.65 * five + 0.35 * ten : 0.25 * five + 0.5 * ten + 0.25 * avg(v);
    const rate = sum(v) / sum(u),
      volume = 0.4 * avg(u.slice(0, 5)) + 0.6 * avg(u);
    const ben = rate * volume;
    const change = u.length >= 10 ? avg(u.slice(0, 5)) - avg(u.slice(5, 10)) : null;
    return { stat, unit, n: v.length, v, u, kenny, ben, change, volume, rate, log: sample };
  }
  function directory(s, teams) {
    return (teams?.teams || []).map((t) => ({
      name: t.displayName,
      id: t.id,
      ab: code(s, t.abbreviation),
      players: teams.rosters?.[t.id]?.players || [],
    }));
  }
  function playerRows(s, people, clubs, game, market) {
    const teams = clubs.filter((t) => [game.home, game.away].includes(t.name));
    if (teams.length !== 2) return [];
    const rows = [];
    for (const p of people) {
      if (market[3] && !market[3].includes(p.position)) continue;
      const club = unique(teams.filter((t) => t.ab === p.team));
      if (!club) continue;
      const roster = unique(
        club.players.filter(
          (a) =>
            norm(a.displayName) === norm(p.name) &&
            (s === 'NBA' ? String(a.id) === String(p.id) : a.position?.abbreviation === p.position),
        ),
      );
      if (!roster) continue;
      const forecast = project(s, stint(p.log, p.team), market);
      if (!forecast) continue;
      rows.push({
        ...forecast,
        name: p.name,
        team: p.team,
        club: club.name,
        espn: roster.id,
        id: p.id,
        pos: roster.position?.abbreviation,
        ambiguous:
          teams.flatMap((t) => t.players).filter((x) => norm(x.displayName) === norm(p.name))
            .length !== 1,
      });
    }
    return rows.sort((a, b) => b.ben - a.ben);
  }
  function playerAudit(s, people, m) {
    let n = 0,
      kenny = 0,
      ben = 0;
    const players = new Set();
    for (const p of people) {
      if (m[3] && !m[3].includes(p.position)) continue;
      for (let i = 0; i + 8 < p.log.length; i++) {
        const target = p.log[i],
          actual = target.values[m[0]];
        if (!finite(actual) || (actual < 0 && !m[0].endsWith('yards')) || !target.team) continue;
        const r = project(s, stint(p.log.slice(i + 1), target.team), m);
        if (!r) continue;
        n++;
        players.add(p.id);
        kenny += Math.abs(r.kenny - actual);
        ben += Math.abs(r.ben - actual);
      }
    }
    return n ? { n, players: players.size, kenny: kenny / n, ben: ben / n } : null;
  }
  function simulatePlayer(p, line, volume = p.volume, rate = p.rate) {
    if (
      !finite(volume) ||
      volume < 0 ||
      !finite(rate) ||
      !finite(line) ||
      line < 0 ||
      !Number.isInteger(2 * line)
    )
      return null;
    const expected = volume * rate;
    const min = p.stat.endsWith('yards') ? -Infinity : 0;
    const random = rng(p.stat + '|' + p.id + '|' + p.log[0].id);
    const center = avg(p.v);
    let over = 0,
      push = 0;
    for (let i = 0; i < trialCount; i++) {
      const ix = Math.floor(random() * p.n);
      const result = volume === 0 ? 0 : Math.max(min, Math.round(expected + p.v[ix] - center));
      over += Number(result > line);
      push += Number(result === line);
    }
    return {
      over: over / trialCount,
      push: push / trialCount,
      under: (trialCount - over - push) / trialCount,
    };
  }

  const maxAge = 2 * hour;
  const books = {
    onyx: 'Onyx',
    onyxsportsbook: 'Onyx',
    draftkings: 'DraftKings',
    fanduel: 'FanDuel',
  };
  const implied = (price) => (price < 0 ? -price / (100 - price) : 100 / (price + 100));
  const decimal = (price) => (price < 0 ? 1 - 100 / price : 1 + price / 100);
  const validPrice = (p) => Number.isInteger(p) && Math.abs(p) >= 100;
  function matchEvent(q, g) {
    if (!q?.event_id || Date.parse(q.commence_time) !== g.t) return false;
    const event = String(q.event || '').split(/\s+@\s+/);
    if (event.length === 2)
      return norm(event[0]) === norm(g.away) && norm(event[1]) === norm(g.home);
    return q.event_id === g.event_id;
  }
  // Retain exact sides & settlement. Only line-compatible quotes can be paired.
  // A one-sided quote can show break-even but cannot yield a no-vig reference.
  function prices(s, f, g, now, p = null, market = null) {
    if (
      !f ||
      f.sport !== sportKey(s) ||
      (f.status && f.status.toLowerCase() !== 'ok') ||
      (p && !market) ||
      !Array.isArray(f.odds) ||
      !recent(f.fetched_at, now, maxAge) ||
      !(g.t > now) ||
      p?.ambiguous
    )
      return [];
    const selected = new Map();
    for (const q of f.odds) {
      if (
        !q ||
        Date.parse(q.updated_at) > Date.parse(f.fetched_at) + 60000 ||
        !Object.hasOwn(books, norm(q.bookmaker)) ||
        !matchEvent(q, g) ||
        !recent(q.updated_at, now, maxAge) ||
        !validPrice(q.price) ||
        (q.sport && q.sport !== f.sport)
      )
        continue;
      let side, line;
      if (p) {
        const key = market[2];
        if (
          ![key, key + '_alternate'].includes(q.market) ||
          norm(q.player || q.description) !== norm(p.name) ||
          !finite(q.point) ||
          q.point < 0 ||
          !Number.isInteger(q.point * 2)
        )
          continue;
        if (q.team && ![norm(p.club), norm(p.team)].includes(norm(q.team))) continue;
        side = norm(q.selection);
        line = q.point;
        if (!['over', 'under'].includes(side)) continue;
      } else {
        if (q.market !== 'h2h' || q.point != null || q.player) continue;
        side = q.selection === g.away ? 'away' : q.selection === g.home ? 'home' : null;
        line = null;
        if (!side) continue;
      }
      const book = books[norm(q.bookmaker)],
        id = [book, side, line].join('/'),
        last = selected.get(id);
      const time = Date.parse(q.updated_at),
        old = last?.time ?? -Infinity;
      if (time > old)
        selected.set(id, { line, side, book, price: q.price, time, event: q.event_id });
      else if (time === old && (last.price !== q.price || q.event_id !== last.event))
        last.conflict = true;
    }
    return Array.from(selected.values())
      .filter((x) => !x.conflict)
      .sort((a, b) => a.line - b.line || decimal(b.price) - decimal(a.price));
  }
  function pair(quotes, line, one = 'over', two = 'under') {
    const rows = [];
    for (const book of ['Onyx', 'DraftKings', 'FanDuel']) {
      const at = quotes.filter((x) => x.line === line && x.book === book);
      const a = at.find((x) => x.side === one),
        b = at.find((x) => x.side === two);
      if (!a && !b) continue;
      const pa = a ? implied(a.price) : null,
        pb = b ? implied(b.price) : null;
      const nv =
        a &&
        b &&
        a.event === b.event &&
        Math.abs(a.time - b.time) <= 900000 &&
        pa + pb >= 0.98 &&
        pa + pb <= 1.3
          ? pa / (pa + pb)
          : null;
      rows.push({ book, a, b, nv });
    }
    return rows;
  }
  function load(path) {
    return fetch('./feed/' + path + '.json', { cache: 'no-cache' })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
  }
  function board(s) {
    return Promise.all([
      load(sportKey(s) + '_line_movement'),
      load(s.toLowerCase() + '_completed_games'),
      load('team_directory_' + s.toLowerCase()),
    ]).then(([slate, history, teams]) => ({
      history,
      teams,
      clubs: directory(s, teams),
      games: comparison(s, slate, history),
    }));
  }
  function findGame(s, data, game) {
    const names = (side) => [
      game[side],
      ...data.clubs.filter((t) => t.ab === code(s, game[side])).map((t) => t.name),
    ];
    return unique(
      data.games.filter(
        (g) =>
          g.t > Date.now() &&
          g.t === Date.parse(game.kickoff || game.event_start) &&
          names('home').includes(g.home) &&
          names('away').includes(g.away),
      ),
    );
  }
  const api = {
    comparison,
    cleanGames,
    gameModel,
    gameAudit,
    project,
    simulatePlayer,
    logIndex,
    playerAudit,
    playerRows,
    stint,
    directory,
    code,
    markets,
    season,
    prices,
    pair,
    decimal,
    implied,
    findGame,
    load,
    board,
    sportKey,
    norm,
    unique,
    avg,
    sum,
    recent,
    date,
    trialCount,
    maxAge,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BigBen = api;
})(globalThis);
