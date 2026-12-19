// Regression tests for analytical UFC Poisson count model.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('ufc_fighter_projections.js','utf8');
const start=source.indexOf('function poissonTail(lambda,threshold){');
const end=source.indexOf('\nfunction modeledProp(',start);
assert.ok(start>=0&&end>start,'Poisson implementation must exist');
const poissonTail=vm.runInNewContext('('+source.slice(start,end).trim()+')');
function near(actual,expected,tol=1e-8){assert.ok(Math.abs(actual-expected)<tol,`expected ${actual} ~ ${expected}`)}
near(poissonTail(1,0.5),1-Math.exp(-1));
near(poissonTail(2,1.5),1-3*Math.exp(-2));
near(poissonTail(0,0.5),0);
near(poissonTail(1000,999.5),0.5,0.03);
assert.equal(poissonTail(-1,0.5),null);
assert.equal(poissonTail(Number.NaN,0.5),null);
const guard=source.match(/const validQuote=(.*);/)[1];
const at=Date.parse('2026-12-19T12:00:00Z');
const stamp=minutes=>new Date(at+minutes*60000).toISOString();
function valid(age,snapshot){
 const context={oddsFetched:stamp(-snapshot),Date:{parse:Date.parse,now:()=>at}};
 const quote=vm.runInNewContext('('+guard+')',context);
 return quote({bookmaker:'draftkings',price:-110,event_id:'fixture',commence_time:stamp(200),updated_at:stamp(-age)});
}
assert.ok(valid(15,15));
assert.ok(!valid(16,1),'reject stale individual quotes');
assert.ok(!valid(16,16),'reject stale snapshots');
assert.ok(!valid(-1,0),'reject future quotes');
assert.ok(!valid(1,5),'reject quotes later than their snapshot');
assert.ok(source.includes('Date.now()-Date.parse(book.fetched_at)<=15*60*1000'),'reject stale odds snapshots');
console.log('UFC probability math and quote-freshness tests passed');

assert.ok(source.includes('f.scheduled_rounds===5?5:f.scheduled_rounds===3?3:null'),'research counts must respect scheduled rounds');
assert.ok(source.includes('schedule unverified'),'missing bout duration must be labeled');

assert.ok(source.includes('expectedRounds+=Math.pow(1-perRoundFinishHazard,i)'), 'finish survival must adjust expected rounds');
assert.ok(source.includes('UNTRAINED 18% PER-ROUND FINISH HAZARD'), 'untrained duration assumption must be disclosed');

assert.ok(source.includes('a.event===other.event'), 'paired moneyline quotes must belong to same event');
assert.ok(source.includes('total>=1&&total<=1.35'), 'reject invalid two-way sportsbook overround');
