const fs = require('node:fs');
const {simulation, armchairCode, mean} = require('../nfl_game_projections.js');
const read = name => JSON.parse(fs.readFileSync('feed/' + name + '.json', 'utf8'));
const path = 'feed/nfl_totals_results.json';
const ledger = fs.existsSync(path) ? JSON.parse(fs.readFileSync(path)) : {};
const market = read('nfl_scoreboard_totals');
const armchair = read('armchairlogan_state');
const odds = read('americanfootball_nfl').odds;
const now = Date.now();
const fresh = stamp => Date.parse(stamp) <= now && now - Date.parse(stamp) <= 6 * 3600000;
function forecast(total, side) {
  return {total, side, grade: side === 'Pass' || side === 'Unavailable' ? side : 'Pending'};
}
for (const game of read('independent_game_inputs').games) {
  const id = String(game.event_id);
  if (ledger[id] || Date.parse(game.commence_time) <= now) continue;
  const options = odds.filter(q => q.market === 'totals' && q.event === game.event &&
    Math.abs(Date.parse(q.commence_time)-Date.parse(game.commence_time)) <= 600000 &&
    ['draftkings','fanduel'].includes(q.bookmaker) && fresh(q.updated_at) &&
    Number.isFinite(q.point) && q.point > 0 && Number.isFinite(q.price) && Math.abs(q.price)>=100);
  const direct = options.find(q => q.bookmaker === 'draftkings') || options[0];
  const saved = fresh(market.observed_at) && market.games.find(item => String(item.id) === id &&
    Date.parse(item.date) === Date.parse(game.commence_time));
  if (!direct && !saved) continue;
  const line = direct ? direct.point : saved.line;
  const sim = simulation(game);
  if (!sim) continue;
  const over = sim.draws.filter(d => d.total > line).length;
  const under = sim.draws.filter(d => d.total < line).length;
  const external = armchair.games.find(a => a.home === armchairCode(game.home) &&
    a.away === armchairCode(game.away) && Date.parse(a.kickoff) === Date.parse(game.commence_time))?.consensus;
  const points = external?.total;
  ledger[id] = {matchup:game.event, kickoff:game.commence_time, locked:new Date(now).toISOString(),
    book:direct?.bookmaker || saved.book, observed:direct?.updated_at || market.observed_at, line, actual:null,
    Kenny:forecast(Number(mean(sim.draws.map(d => d.total)).toFixed(1)), over === under ? 'Pass' : over > under ? 'Over' : 'Under'),
    Armchair:forecast(Number.isFinite(points) ? Number(points.toFixed(1)) : null,
      !Number.isFinite(points) ? 'Unavailable' : Math.abs(points-line)<1e-8 ? 'Pass' : points>line ? 'Over' : 'Under')};
}
function settle(entry, actual) {
  entry.actual = actual;
  for (const model of ['Kenny','Armchair']) {
    const pick = entry[model];
    if (!['Over','Under'].includes(pick.side)) continue;
    pick.grade = actual === entry.line ? 'Push' : (actual > entry.line) === (pick.side === 'Over') ? 'Win' : 'Loss';
  }
}
const pending = Object.entries(ledger).filter(([,e]) => e.actual == null && Date.parse(e.kickoff) < now);
async function main() {
  const etDay = new Intl.DateTimeFormat('en-CA', {timeZone:'America/New_York', year:'numeric',month:'2-digit',day:'2-digit'});
  for (const day of new Set(pending.map(([,e]) => etDay.format(new Date(e.kickoff))))) {
    const url = 'https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?dates=' + day.replaceAll('-','');
    const response = await fetch(url, {signal:AbortSignal.timeout(20000)});
    if (!response.ok) throw Error('ESPN scoreboard HTTP ' + response.status);
    for (const event of (await response.json()).events || []) {
      const entry = ledger[event.id];
      const contest = event.competitions?.[0];
      if (!entry || !contest?.status?.type?.completed || !['STATUS_FINAL','STATUS_FINAL_OVERTIME'].includes(contest.status.type.name)) continue;
      const teams = contest.competitors || [];
      if (teams.length === 2 && teams.every(t => /^\d+$/.test(String(t.score)))) settle(entry, Number(teams[0].score)+Number(teams[1].score));
    }
  }
}
main().catch(error => { console.error(error.message); process.exitCode=1; }).finally(() => {
  fs.writeFileSync(path, JSON.stringify(ledger,null,2)+'\n');
});
