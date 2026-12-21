import fs from 'node:fs/promises';
import vm from 'node:vm';

const html = await fs.readFile('mlb.html', 'utf8');
const formula = html.match(/function strikeoutBaseline[\s\S]*?(?=function addStrikeoutResearch)/)?.[0];
if (!formula) throw Error('Cannot locate deployed strikeout formula');
const project = vm.runInNewContext('(' + formula.trim() + ')', {Math});
const root = 'https://statsapi.mlb.com/api/v1/';
async function get(path) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(root + path, {signal:AbortSignal.timeout(45000)});
      if (!response.ok) throw Error('HTTP ' + response.status);
      return await response.json();
    } catch (error) {
      if (attempt === 4) throw error;
      await new Promise(resolve => setTimeout(resolve, attempt * 1500));
    }
  }
}
async function replay(season) {
const cutoff = season + '-08-01';
const ids = new Set();
for (let offset = 0; ; offset += 100) {
  const data = await get('stats?stats=season&group=pitching&season=' + season + '&sportIds=1&gameType=R&playerPool=ALL&limit=100&offset=' + offset);
  const group = data.stats[0];
  if (!group || !Number.isInteger(group.totalSplits)) throw Error('Invalid pitcher index');
  for (const row of group.splits) if (row.stat.gamesStarted > 0) ids.add(row.player.id);
  if (offset + 100 >= group.totalSplits) break;
}
const schedule = await get('schedule?sportId=1&season=' + season + '&gameTypes=R&fields=dates,games,gamePk,status,abstractGameState');
const finals = new Set(schedule.dates.flatMap(d => d.games).filter(g => g.status.abstractGameState === 'Final').map(g => g.gamePk));
if (!ids.size || !finals.size) throw Error('Empty season');
const hands = new Map();
const pitchers = [...ids];
for (let i=0; i<pitchers.length; i+=75) {
  const data = await get('people?personIds=' + pitchers.slice(i,i+75).join(','));
  for (const person of data.people) hands.set(person.id,person.pitchHand?.code);
}
const pending = [...ids];
const rows = [];
const levels = [4,6,8];
// Compare the same binomial mixture with and without recency weights.
function recencyForecast(starts, recentWorkload, recentRate, adjustment = 0, workloadScale = 1) {
  const weights = starts.map((_, index) => 2 ** (-index / 5));
  let strikeouts = 0, batters = 0, workloadMass = 0;
  starts.forEach(({stat}, i) => {
    const weight = recentRate ? weights[i] : 1;
    strikeouts += weight * stat.strikeOuts;
    batters += weight * stat.battersFaced;
    workloadMass += recentWorkload ? weights[i] : 1;
  });
  const rate = Math.min(1,Math.max(0,strikeouts / batters + adjustment));
  const probabilities = levels.map(() => 0);
  let mean = 0;
  starts.forEach(({stat}, i) => {
    const mass = (recentWorkload ? weights[i] : 1) / workloadMass;
    const n = Math.round(stat.battersFaced * workloadScale);
    mean += mass * n * rate;
    // State 8 collects all outcomes of eight or more strikeouts.
    const dist = [1,0,0,0,0,0,0,0,0];
    for (let b = 0; b < n; b++) {
      dist[8] += dist[7] * rate;
      for (let k = 7; k > 0; k--) dist[k] = dist[k]*(1-rate) + dist[k-1]*rate;
      dist[0] *= 1-rate;
    }
    levels.forEach((k,j) => { probabilities[j] += mass * dist.slice(k).reduce((a,b) => a+b,0); });
  });
  return {mean,p:probabilities};
}
const variants = {equal:[false,false],workload:[true,false],rate:[false,true],both:[true,true]};
async function worker() {
  while (pending.length) {
    const id = pending.pop();
    const history = [];
    for (const year of [season-2,season-1,season]) {
      const data = await get('people/' + id + '/stats?stats=gameLog&group=pitching&sportIds=1&gameType=R&season=' + year);
      if (!Array.isArray(data.stats)) throw Error('Invalid game logs');
      history.push(...data.stats.flatMap(g => g.splits));
    }
    const unique = [...new Map(history.map(s => [s.game.gamePk,s])).values()].sort((a,b) => b.date.localeCompare(a.date));
    for (const target of unique.filter(s => s.stat.gamesStarted === 1 && finals.has(s.game.gamePk))) {
      const starts = unique.filter(s => s.stat.gamesStarted === 1 && s.date < target.date && Number.isInteger(s.stat.battersFaced) && s.stat.battersFaced > 0 && Number.isInteger(s.stat.strikeOuts) && s.stat.strikeOuts >= 0 && s.stat.strikeOuts <= s.stat.battersFaced).slice(0,30);
      const forecast = project(starts,id ^ target.game.gamePk);
      const actual = target.stat.strikeOuts;
      if (!Number.isInteger(actual)) throw Error('Missing strikeout result');
      const experiments = forecast ? Object.fromEntries(Object.entries(variants).map(([name, flags]) => [name,recencyForecast(starts,...flags)])) : null;
      const last = unique.find(s => s.date < target.date);
      const daysAgo = last ? (Date.parse(target.date)-Date.parse(last.date))/86400000 : Infinity;
      const role = daysAgo <= 14 && last.stat.gamesStarted === 0 ? 'relief' :
        daysAgo <= 14 && last.stat.gamesStarted === 1 && Number.isInteger(last.stat.battersFaced) && last.stat.battersFaced <= 15 ? 'short' : null;
      const limited = role && forecast ? recencyForecast(starts,false,false,0,0.85) : null;
      rows.push({role,limited,history:forecast ? starts : null,opponent:target.opponent?.id,hand:hands.get(id),bf:target.stat.battersFaced,experiments,date:target.date,game:target.game.gamePk,pitcher:id,actual,starts:starts.length,mean:forecast?.mean ?? null,p:forecast?.counts.map(n => n/10000) ?? null,benchmark:forecast ? levels.map(k => starts.filter(s => s.stat.strikeOuts >= k).length/starts.length) : null});
    }
  }
}
await Promise.all(Array.from({length:4},worker));
rows.sort((a,b) => a.date.localeCompare(b.date) || a.game-b.game || a.pitcher-b.pitcher);
// Only commit a date's observed outcomes after pricing every start on that date.
const totals = new Map();
function tally(key,row) {
  const entry = totals.get(key) || {k:0,bf:0};
  entry.k += row.actual;
  entry.bf += row.bf;
  totals.set(key,entry);
}
for (let begin=0; begin<rows.length;) {
  let end=begin+1;
  while (end<rows.length && rows[end].date===rows[begin].date) end++;
  const day=rows.slice(begin,end);
  for (const row of day) {
    const starts=row.history;
    delete row.history;
    if (!starts) continue;
    row.expectedBF=starts.reduce((sum,s)=>sum+s.stat.battersFaced,0)/starts.length;
    row.kRate=row.mean/row.expectedBF;
    const league=totals.get(row.hand);
    const opponent=totals.get(row.hand+'/'+row.opponent);
    if (!league || !opponent || opponent.bf<50) continue;
    const leagueRate=league.k/league.bf;
    const adjustment=(opponent.k-opponent.bf*leagueRate)/(opponent.bf+200);
    row.matchup=recencyForecast(starts,false,false,adjustment);
  }
  for (const row of day) {
    if (!['R','L'].includes(row.hand) || !row.opponent || !Number.isInteger(row.bf) || row.bf<=0) continue;
    tally(row.hand,row);
    tally(row.hand+'/'+row.opponent,row);
  }
  begin=end;
}
function diagnose(sample) {
  const usable=sample.filter(r=>r.expectedBF && Number.isInteger(r.bf));
  const paired=usable.filter(r=>r.matchup);
  const average=(group,fn)=>group.length ? group.reduce((sum,r)=>sum+fn(r),0)/group.length : null;
  function difference(fn) {
    if (!paired.length) return null;
    const delta=average(paired,fn);
    const clusters=new Map();
    for (const r of paired) clusters.set(r.pitcher,(clusters.get(r.pitcher)||0)+fn(r)-delta);
    const g=clusters.size;
    const se=g>1 ? Math.sqrt(g/(g-1)*[...clusters.values()].reduce((sum,v)=>sum+v*v,0))/paired.length : null;
    return {delta,interval:se===null?null:[delta-1.96*se,delta+1.96*se]};
  }
  return {n:usable.length,workloadMAE:average(usable,r=>Math.abs(r.expectedBF-r.bf)),
    baseMAE:average(usable,r=>Math.abs(r.mean-r.actual)),
    knownWorkloadMAE:average(usable,r=>Math.abs(r.kRate*r.bf-r.actual)),
    paired:paired.length,maeChange:difference(r=>Math.abs(r.matchup.mean-r.actual)-Math.abs(r.mean-r.actual)),
    brierChange:levels.map((k,i)=>difference(r=>(r.matchup.p[i]-Number(r.actual>=k))**2-(r.experiments.equal.p[i]-Number(r.actual>=k))**2))};
}
function grade(sample) {
  const scored = sample.filter(r => r.p);
  const avg = fn => scored.length ? scored.reduce((s,r) => s+fn(r),0)/scored.length : null;
  return {starts:sample.length,scored:scored.length,mae:avg(r => Math.abs(r.mean-r.actual)),thresholds:levels.map((k,i) => ({
    k, model:avg(r => (r.p[i]-Number(r.actual>=k))**2), benchmark:avg(r => (r.benchmark[i]-Number(r.actual>=k))**2),
    bins:Array.from({length:10},(_,b) => {
      const pool=scored.filter(r => Math.min(9,Math.floor(r.p[i]*10))===b);
      return {n:pool.length,p:pool.length?pool.reduce((s,r)=>s+r.p[i],0)/pool.length:null,observed:pool.length?pool.filter(r=>r.actual>=k).length/pool.length:null};
    })
  }))};
}
const report = {generated:new Date().toISOString(),expected:2*finals.size,found:rows.length,all:grade(rows),early:grade(rows.filter(r=>r.date<cutoff)),late:grade(rows.filter(r=>r.date>=cutoff))};
function compare(sample) {
  const eligible = sample.filter(r => r.experiments);
  return Object.fromEntries(Object.keys(variants).map(name => {
    const score = grade(eligible.map(r => ({...r,...r.experiments[name]})));
    return [name,{n:score.scored,mae:score.mae,brier:score.thresholds.map(t => t.model)}];
  }));
}
report.recency = {
  halfLifeStarts:5,
  early:compare(rows.filter(r => r.date < cutoff)),
  late:compare(rows.filter(r => r.date >= cutoff)),
  all:compare(rows)
};
report.diagnostics={all:diagnose(rows),early:diagnose(rows.filter(r=>r.date<cutoff)),late:diagnose(rows.filter(r=>r.date>=cutoff))};
if (!report.diagnostics.late.paired) throw Error('No eligible opponent splits');
if (!report.late.scored) throw Error('Missing late-season forecasts');
report.roleTests={};
for (const role of ['short','relief']) {
  const group=rows.filter(r=>r.role===role && r.limited && Number.isInteger(r.bf));
  const avg=fn=>group.length ? group.reduce((s,r)=>s+fn(r),0)/group.length : null;
  report.roleTests[role]={n:group.length,expectedBF:avg(r=>r.expectedBF),actualBF:avg(r=>r.bf),
    base6:avg(r=>(r.experiments.equal.p[1]-Number(r.actual>=6))**2),
    limited6:avg(r=>(r.limited.p[1]-Number(r.actual>=6))**2)};
}
return {report,rows};
}
const validation=await replay(2025);
const {report,rows}=await replay(2026);
report.validation2025={found:validation.report.found,expected:validation.report.expected,diagnostics:validation.report.diagnostics,roleTests:validation.report.roleTests};
await fs.mkdir('data/mlb',{recursive:true});
await fs.writeFile('data/mlb/replay-2026.json',JSON.stringify(report,null,2)+'\n');
await fs.writeFile('replay-starts.json',JSON.stringify(rows));
console.log(JSON.stringify(report));
