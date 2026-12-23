const assert=require('node:assert/strict');
const watch=require('../ncaab_watchlist');
const date='2026-12-23',now=Date.parse(date+'T15:00Z');
const rows=Array.from({length:8},(_,i)=>({team_id:'1',player_name:'Alex',canonical_player_id:'p',
  event_id:String(i),date:'2026-12-'+String(10+i),statistics:{MIN:'22',PTS:'12'}}));
const directory=[{id:'1',location:'A'},{id:'2',location:'B'}];
const q={event_id:'ab',event:'A @ B',team:'A',player_id:'alex',player:'Alex',market:'player_points',
  point:10.5,bookmaker:'fanduel',selection:'Over',price:-110,updated_at:new Date(now).toISOString(),commence_time:date+'T21:00Z'};
const feed={status:'ok',sport:'basketball_ncaab',fetched_at:q.updated_at,odds:[q]};
const scan=(odds=[q],logs=rows,time=now)=>watch.scan({...feed,odds},watch.index(logs,directory,date),date,time).cards;
assert.equal(scan()[0].projection,12);
assert.equal(scan([q,q]).length,1);
assert.equal(scan([{...q,selection:'Under'}]).length,0);
assert.equal(scan([{...q,commence_time:q.updated_at}]).length,0);
assert.equal(scan([q],rows,now+7200001).length,0);
assert.equal(scan([q],rows.slice(1)).length,0);
assert.equal(scan([q],[...rows,{...rows[0],canonical_player_id:'p2'}]).length,0);
assert.equal(scan([{...q,team:'B'}]).length,0);
