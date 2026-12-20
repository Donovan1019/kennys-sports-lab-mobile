const assert=require('node:assert/strict'),rank=require('./position-view');
const games=Array.from({length:6},(_,id)=>({id,date:'2026-12-10',teams:[{name:'A',groups:{F:[1,2,10]}},{name:'B',groups:id?{F:[2,4,22]}:{}}]}));
const data={generated:'2026-12-12',nhl:{games}};
const run=()=>rank(data,'nhl','F',2,Date.parse('2026-12-13'));
assert.deepEqual(run().map(r=>[r.team,r.avg,r.values.length]),[['B',10,6],['A',22,5]]);
assert.equal(rank(data,'nhl','F',2,Date.parse('2026-12-11')).length,0);
games.push(games[0]);assert.equal(run().length,0);
