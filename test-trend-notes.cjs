const assert=require('node:assert/strict');
const {trendNote}=require('./ladder-engine.js');
const now=Date.UTC(2026,11,19);
const r={historyAt:new Date(now).toISOString(),side:'Under',line:2.5,values:[1,2,1,1,4,5,6,7,9,3],n:15,last:4,hits:6};
assert.match(trendNote(r,now),/4 in a row hit.*4\/5.*2\/10.*up 60 pts/);
assert.match(trendNote({...r,side:'Over',last:1,hits:9},now),/4 in a row missed.*down 60 pts/);
for(const patch of [{last:3},{hits:12},{historyAt:null},{values:[]},{line:2}])
  assert.equal(trendNote({...r,...patch},now),'');
assert.equal(trendNote(r,now+49*3600000),'');
