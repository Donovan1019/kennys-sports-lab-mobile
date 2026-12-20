const test=require('node:test'),assert=require('node:assert/strict'),{snapshot}=require('../scripts/live-board.cjs');
test('only active, recently quoted in-game lines pass',()=>{
  const now=Date.now(),stamp=n=>new Date(now-n).toISOString();
  const q={available:true,lastUpdatedAt:stamp(5000),odds:'-115',overUnder:7.5};
  const market={periodID:'3q',statID:'rebounds',betTypeID:'ou',sideID:'over',statEntityID:'p',byBookmaker:{fanduel:q}};
  const status={started:true,startsAt:stamp(60000)};
  const e={eventID:'a',status,leagueID:'NBA',teams:{home:{names:{long:'A'}},away:{names:{long:'B'}}},players:{p:{name:'Player'}},odds:{market}};
  const rows=()=>snapshot([e],'NBA',now).games.flatMap(g=>g.lines);
  assert.equal(rows()[0].kind,'Player prop');assert.equal(rows()[0].period,'3q');
  for(const age of [-1,60001,120000]){q.lastUpdatedAt=stamp(age);assert.equal(rows().length,0)}
  q.lastUpdatedAt=stamp(10);q.available=false;assert.equal(rows().length,0);
  q.available=true;status.ended=true;assert.equal(rows().length,0);
  status.ended=false;status.started=false;assert.equal(rows().length,0);
});
