// Run with node --test scripts/test_big_ben.cjs. Uses no network or real prices.
const test = require('node:test');
const assert = require('node:assert/strict');
const B = require('../big-ben.js');
const now = Date.parse('2026-12-10T19:00:00Z'),
  day = 86400000,
  iso = (offset = 0) => new Date(now + offset).toISOString();
const upcoming = {
  event_id: 'fixture',
  home: 'Home',
  away: 'Away',
  event_start: iso(day),
  schedule_source: 'ESPN scoreboard',
};
const slate = { schedule_status: 'OK', current_slate: [upcoming] };
const game = { ...upcoming, t: now + day };
const history = {
  source: 'espn-public-completed-league-games',
  league: 'nba',
  fetched_at: iso(),
  games: Array.from({ length: 50 }, (_, i) => ({
    event_id: String(i + 1),
    date: iso(-(i + 1) * day),
    home: i % 2 ? 'Home' : 'Away',
    away: i % 2 ? 'Away' : 'Home',
    home_score: 102 + (i % 8),
    away_score: 101 + (i % 7),
  })),
};
test('season, schedule and data quality gate scores independently of prices', () => {
  const board = (overrides = {}, data = history) =>
    B.comparison('NBA', { ...slate, ...overrides }, data, now);
  const [row] = board();
  assert.equal(row.kenny, null);
  assert.equal(row.ben.trials, 10000);
  assert.deepEqual(row.ben, board()[0].ben);
  assert.ok(Math.abs(row.ben.home + row.ben.away + row.ben.tie - 1) < 1e-9);
  assert.equal(row.ben.total, row.ben.awayScore + row.ben.homeScore);
  assert.equal(row.ben.spread, row.ben.awayScore - row.ben.homeScore);
  assert.equal(board({}, { ...history, fetched_at: iso(-2 * day) })[0].ben, null);
  assert.equal(board({}, { ...history, league: 'nfl' })[0].ben, null);
  assert.equal(board({}, { ...history, games: history.games.slice(0, 39) })[0].ben, null);
  assert.deepEqual(board({ sport: 'americanfootball_nfl' }), []);
  assert.deepEqual(board({ schedule_status: 'UNAVAILABLE' }), []);
  assert.deepEqual(board({ current_slate: [upcoming, { ...upcoming, event_id: 'other' }] }), []);
  for (const offset of [0, -day, 9 * day])
    assert.deepEqual(board({ current_slate: [{ ...upcoming, event_start: iso(offset) }] }), []);
  const duplicate = { ...history, games: history.games.concat(history.games[0]) };
  assert.equal(B.cleanGames('NBA', duplicate, now).length, 49);
});
test('replay uses only earlier results and a full training window', () => {
  const a = B.gameAudit('NBA', history, now);
  assert.equal(a.games, 10);
  assert.deepEqual(
    B.gameAudit(
      'NBA',
      {
        ...history,
        games: [
          { ...history.games[0], date: iso(day), event_id: 'future' },
          ...history.games,
        ].reverse(),
      },
      now,
    ),
    a,
  );
  assert.ok(a.brier >= 0 && a.brier <= 1);
});
const nba = B.markets.NBA[0],
  nfl = B.markets.NFL[0];
const log = Array.from({ length: 10 }, (_, i) => ({
  id: String(i),
  team: 'A',
  values: {
    Points: i < 5 ? 24 : 16,
    Minutes: i < 5 ? 30 : 20,
    Targets: i < 5 ? 6 : 4,
    'Receiving yards': i < 5 ? 60 : 40,
  },
}));
test('consistent workload, rates, same-team stints and strictly prior player replay', () => {
  const p = B.project('NBA', log, nba);
  assert.equal(p.volume, 27);
  assert.equal(p.rate, 0.8);
  assert.equal(p.ben, 21.6);
  assert.equal(p.kenny, 22.6);
  assert.equal(B.project('NBA', log.slice(0, 7), nba), null);
  assert.equal(B.project('NBA', [{ values: {} }, ...log], nba), null);
  assert.equal(B.stint([log[0], { team: 'B' }, log[1]], 'A').length, 1);
  const r = B.project('NFL', log, nfl);
  assert.equal(r.rate, 10);
  assert.ok(Math.abs(r.ben - 54) < 1e-9);
  assert.equal(r.kenny, 52.5);
  assert.ok(B.project('NFL', [{ values: { Targets: 2, 'Receiving yards': -3 } }, ...log], nfl));
  const replay = (outcome) =>
    B.playerAudit(
      'NBA',
      [{ id: 'player', log: [{ team: 'A', values: { Points: outcome } }, ...log.slice(0, 8)] }],
      nba,
    );
  assert.equal(replay(100).n, 1);
  assert.equal(replay(100).ben - replay(50).ben, 50);
});
test('integer pushes, no-opportunity scenarios and manual rate overrides', () => {
  const p = B.project('NBA', Array(10).fill(log[0]), nba);
  assert.deepEqual(B.simulatePlayer(p, 24), { under: 0, over: 0, push: 1 });
  assert.deepEqual(B.simulatePlayer(p, 23.5), { under: 0, over: 1, push: 0 });
  assert.deepEqual(B.simulatePlayer(p, 23.5, 0), { under: 1, over: 0, push: 0 });
  assert.equal(B.simulatePlayer(p, 10, 1, null), null);
  assert.equal(B.simulatePlayer(p, 10.25), null);
  assert.equal(B.simulatePlayer(p, 68.5, 7, 9.25).under, 1);
  assert.equal(B.simulatePlayer(p, 68.5, 8, 9.25).over, 1);
});
test('reject repeated identities and weeks, future logs, ambiguous rosters and trades', () => {
  const games = Array.from({ length: 10 }, (_, i) => ({
    season: 2026,
    season_type: 'REG',
    week: i + 1,
    game_id: '2026_' + String(i + 1).padStart(2, '0') + '_A_B',
    opponent_abbr: 'B',
    values: log[i].values,
  }));
  const person = { name: 'Example', team: 'A', id: '1', position: 'WR', games };
  const index = (players) => B.logIndex('NFL', { players }, now);
  assert.equal(index([person, person]).length, 0);
  assert.equal(index([{ ...person, games: [...games, games[0]] }]).length, 0);
  assert.equal(
    index([{ ...person, games: [...games, { ...games[0], week: 18, game_id: '2026_18_A_B' }] }])[0]
      .log.length,
    10,
  );
  const club = {
    name: 'Home',
    ab: 'A',
    players: [{ displayName: person.name, position: { abbreviation: 'WR' }, id: 'roster' }],
  };
  const rows = (a, people = index([person])) =>
    B.playerRows('NFL', people, [a, { name: 'Away', ab: 'B', players: [] }], game, nfl);
  assert.equal(rows(club).length, 1);
  assert.equal(rows({ ...club, players: [...club.players, ...club.players] }).length, 0);
  assert.equal(
    rows(
      club,
      index([
        { ...person, games: [...games.slice(0, -1), { ...games.at(-1), game_id: '2026_10_C_B' }] },
      ]),
    ).length,
    0,
  );
});
const who = { name: 'Example', team: 'A', club: 'Home' };
const quote = {
  event_id: 'fixture',
  event: 'Away @ Home',
  commence_time: game.event_start,
  bookmaker: 'draftkings',
  player: 'Example',
  market: nba[2],
  point: 20.5,
  selection: 'Over',
  price: -110,
  updated_at: iso(-1000),
};
const prices = (odds, o = {}, p = who, m = nba, g = game) =>
  B.prices('NBA', { odds, sport: 'basketball_nba', fetched_at: iso(), ...o }, g, now, p, m);
test('only unambiguous, current, correctly matched event and player quotes', () => {
  assert.equal(prices([quote]).length, 1);
  for (const patch of [
    { event: 'Home @ Away' },
    { commence_time: iso(day + 1000) },
    { player: 'Different' },
    { team: 'B' },
    { market: 'player_assists' },
    { price: -10 },
    { point: 20.25 },
    { updated_at: iso(1000) },
    { updated_at: iso(-B.maxAge - 1) },
    { bookmaker: 'Unknown' },
  ]) {
    assert.deepEqual(prices([{ ...quote, ...patch }]), []);
  }
  assert.deepEqual(prices([quote], { fetched_at: iso(-B.maxAge - 1) }), []);
  assert.deepEqual(prices([quote], { sport: 'americanfootball_nfl' }), []);
  assert.deepEqual(prices([quote], {}, { ...who, ambiguous: true }), []);
  assert.deepEqual(prices([quote], {}, who, nba, { ...game, t: now }), []);
  assert.deepEqual(prices([quote, { ...quote, price: 110 }]), []);
});
test('no-vig requires both sides at one line and book, within 15 minutes', () => {
  const under = { ...quote, selection: 'Under' };
  const ref = (patch) => B.pair(prices([quote, { ...under, ...patch }]), 20.5)[0].nv;
  assert.equal(ref({}), 0.5);
  for (const patch of [
    { point: 21.5 },
    { bookmaker: 'fanduel' },
    { event_id: 'another' },
    { updated_at: iso(-950000) },
  ])
    assert.equal(ref(patch), null);
  assert.equal(B.pair(prices([quote, { ...under, bookmaker: 'onyx' }]), 20.5)[0].book, 'Onyx');
  const money = (team) => ({ ...quote, market: 'h2h', player: null, point: null, selection: team });
  assert.equal(
    B.pair(prices([money('Home'), money('Away')], {}, null, null), null, 'away', 'home')[0].nv,
    0.5,
  );
});
