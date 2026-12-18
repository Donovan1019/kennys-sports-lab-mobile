const test=require('node:test');
const assert=require('node:assert/strict');
const {quotes,select,consensus}=require('../matchup-markets.js');
const now=Date.parse('2026-12-17T23:26:00Z'),tip=now+3600000;
const iso=t=>new Date(t).toISOString();
const sport='americanfootball_nfl',id='espn-40';
const game={away:'Visitors',home:'Hosts',event_id:id,event_start:iso(tip),schedule_source:'ESPN scoreboard'};
const row={event_id:'provider',commence_time:iso(tip),event:'Visitors @ Hosts',updated_at:iso(now-1000),
  price:-110,bookmaker:'draftkings',market:'h2h',selection:'Visitors'};
const match=(rows,slate=[game])=>select(slate,sport,id,tip,rows,now);
test('requires a unique ordered pair with the exact start and sport',()=>{
  assert.deepEqual(match([row]),[row]);
  for (const change of [{event:'Hosts @ Visitors'},{event:'Other @ Hosts'},{sport:'icehockey_nhl'},
    {commence_time:iso(tip+1000)},{commence_time:iso(tip).slice(0,-1)},{event_id:''}])
    assert.deepEqual(match([{...row,...change}]),[]);
  assert.deepEqual(match([row,{...row,event_id:'other'}]),[]);
  assert.deepEqual(match([row,{...row,event:'Other @ Teams'}]),[]);
  assert.deepEqual(match([row],[game,{...game,event_id:'also'}]),[]);
  assert.deepEqual(select([game],sport,id,tip,[row],tip),[]);
});
test('college aliases stay bound to the correct side and team ID',()=>{
  const ncaa={...game,away:'Grambling Tigers',espn_team_ids:{away:'2755'}};
  const r={...row,event:'Grambling St Tigers @ Hosts'};
  const join=g=>select([g],'basketball_ncaab',id,tip,[r],now);
  assert.deepEqual(join(ncaa),[r]);
  assert.deepEqual(join({...ncaa,espn_team_ids:{away:'99'}}),[]);
});
test('player and book integrity',()=>{
  const prop={...row,player:'A',team:'Hosts',market:'player_points',selection:'Over',point:10.5};
  const valid=r=>quotes([game],sport,id,tip,{sport,status:'ok',fetched_at:iso(now),
    source:'sportsgameodds-v2-player-props',odds:[r]},true,now);
  assert.deepEqual(valid(prop),[prop]);
  for(const patch of [{price:0},{market:'h2h'},{team:'Other'},{team:null},{bookmaker:'other'},
    {updated_at:iso(now+1)},{updated_at:iso(now-86400001)},{point:null},{selection:'Hosts'}])
    assert.deepEqual(valid({...prop,...patch}),[]);
});
test('no-vig consensus expires and needs two complete books',()=>{
  const pair=[row,{...row,selection:'Hosts'}];
  const both=pair.concat(pair.map(r=>({...r,bookmaker:'fanduel'})));
  assert.equal(consensus(both,now).home,.5);
  assert.equal(consensus(both.slice(1),now).home,null);
  assert.equal(consensus(both,now+900000).home,null);
  assert.equal(consensus(both.concat(row),now).home,null);
});
test('Clippers use their full name only in NBA and cannot alias the Lakers',()=>{
  const la={...game,away:'LA Clippers'};
  const odds=[{...row,event:'Los Angeles Clippers @ Hosts'}];
  const join=(g,sport)=>select([g],sport,id,tip,odds,now);
  assert.deepEqual(join(la,'basketball_nba'),odds);
  assert.deepEqual(join({...la,away:'LA Lakers'},'basketball_nba'),[]);
  assert.deepEqual(join(la,'basketball_ncaab'),[]);
});
test('Montreal accent differences do not relax start time or venue checks',()=>{
  const nhl='icehockey_nhl',slate=[{...game,away:'Montreal Canadiens'}];
  const join=r=>select(slate,nhl,id,tip,[r],now);
  const r={...row,event:'Montréal Canadiens @ Hosts'};
  assert.deepEqual(join(r),[r]);
  assert.deepEqual(join({...r,commence_time:iso(tip+60000)}),[]);
  assert.deepEqual(join({...r,event:'Hosts @ Montréal Canadiens'}),[]);
});
