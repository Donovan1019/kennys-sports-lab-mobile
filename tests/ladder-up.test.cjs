const {test}=require('node:test');
const assert=require('node:assert/strict');
const {rank,day}=require('../ladder-engine.js');
const {analyze}=require('../scripts/build_ladder.cjs');
const now=Date.parse('2026-12-18T18:00:00Z'),start=now+7*3600000;
const iso=n=>new Date(n).toISOString();
const leg=(i,price=-200)=>({player:'Name '+i,id:'nba/'+i,league:'NBA',game:'g'+i,
  team:'Home'+i,opponent:'Away'+i,observed:now,until:now+900000,start,price,book:'fanduel',
  market:'Points',side:'Over',line:19.5,n:15,p:.8,score:.72,status:'RESEARCH'});
const data=legs=>({date:day(now),generated:iso(now),legs});
test('two, three and four legs can reach separate rungs, with deterministic research',()=>{
  const cards=[[100,-240,2],[200,-220,3],[300,-240,4]];
  for(const [goal,price,n] of cards){
    const input=data(Array.from({length:n},(_,i)=>leg(i,price)));
    const t=rank(input,now,'fanduel',n).find(x=>x.target===goal);
    assert.equal(t.legs.length,n);assert.ok(t.odds>=goal&&t.odds<goal+25);
    assert.equal(t.trials,20000);assert.ok(t.stress<t.sim);
    assert.ok(Math.abs(t.sim-t.p)<.025);
    assert.deepEqual(rank(input,now),rank(input,now));
    assert.equal(rank(input,now,'draftkings').some(x=>x.legs),false);
  }
});
test('time, identity, odds and same-book gates reject invalid pairs',()=>{
  const a=leg(1,-240),b=leg(2,-240);
  const ok=(patch,clock=now)=>rank(data([a,{...b,...patch}]),clock).some(t=>t.legs);
  assert.ok(ok({league:'NHL'}));
  for(const patch of [{book:'draftkings'},{team:a.opponent},{id:a.id},{player:a.player},
    {game:a.game},{price:-99},{side:'Yes'},{line:21},{observed:now+1},{until:now},
    {start:now},{start:Date.parse('2026-12-19T05:00Z')},{p:.5},{n:7},{status:'UNKNOWN'}])
    assert.ok(!ok(patch),JSON.stringify(patch));
  assert.ok(!ok({},now+900001));
  assert.ok(!ok({},now-100));
  assert.equal(rank(data([a,b]),now,'',3).some(t=>t.legs),false);
});
function fixture(){
  const quote={event_id:'book',event:'Visitors @ Hosts',player_id:'tester',player:'Test Player',
    team:'Hosts',bookmaker:'draftkings',commence_time:iso(start),updated_at:iso(now),
    price:-150,point:19.5,market:'player_points',selection:'Over'};
  const game={event_id:'espn',schedule_source:'ESPN scoreboard',event_start:iso(start),
    away:'Visitors',home:'Hosts',team_aliases:{home:['HST'],away:['VIS']}};
  const games=Array.from({length:12},(_,i)=>({date:iso(now-(i+1)*86400000).slice(0,10),
    game_id:String(i),opponent_abbr:'VIS',values:{Points:i%4===0?18:24,Minutes:30}}));
  return {calendar:{current_slate:[game]},stats:{sport:'nba',source:'espn-public-boxscore',fetched_at:iso(now),
    players:[{name:'Test Player',team:'HST',id:'1',games}]},
    feed:{sport:'basketball_nba',status:'ok',source:'sportsgameodds-v2-player-props',fetched_at:iso(now),
      odds:[quote,{...quote,price:125,selection:'Under'}]}};
}
test('real collector format binds the schedule, log, same line and over/under',()=>{
  const d=fixture(),x=analyze('nba',d,now).legs;
  assert.equal(x.length,1);assert.equal(x[0].hits,9);assert.equal(x[0].n,12);
  assert.equal(x[0].p,11/16);assert.equal(x[0].vs.n,12);
  assert.equal(x[0].role.last,30);
  for(const change of [d=>d.feed.odds.pop(),d=>d.feed.odds[0].point=18.5,
    d=>d.feed.odds[1].updated_at=iso(now-901000),d=>d.feed.odds[1].bookmaker='fanduel',
    d=>d.calendar.current_slate[0].home='Other',d=>d.stats.players[0].team='VIS',
    d=>d.stats.players[0].games[0].game_id='1',d=>d.stats.players.push(d.stats.players[0]),
    d=>d.stats.players[0].games.slice(0,5).forEach(g=>g.values.Minutes=5),
    d=>d.stats.players[0].games.forEach(g=>g.date='2026-12-19'),
    d=>d.injuries={published_at:iso(now),games:[{home:'Hosts',away:'Visitors',date_et:day(now),
      teams:{Hosts:{submitted:true,players:[{player:'Test Player',status:'Out'}]}}}]}]){
    const input=fixture();change(input);assert.equal(analyze('nba',input,now).legs.length,0,String(change));
  }
});
test('NHL abbreviations require unique current roster confirmation',()=>{
  const d=fixture();
  d.feed.sport='icehockey_nhl';d.stats.sport='nhl';d.stats.source='nhl-official-boxscore';
  d.stats.players[0].name='T. Player';
  const legs=()=>analyze('nhl',d,now).legs.length;
  assert.equal(legs(),0);
  d.roster={generated_at:iso(now),teams:[{id:'1',displayName:'Hosts'}],
    rosters:{1:{players:[{id:'2',displayName:'Test Player'}]}}};
  assert.equal(legs(),1);
  d.roster.rosters[1].players.push({id:'3',displayName:'Tim Player'});
  assert.equal(legs(),0);
});
