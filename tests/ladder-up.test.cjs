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
    d=>d.injuries={schema:1,source:'https://ak-static.cms.nba.com/referee/injury/Injury-Report_2026-12-18_01_00PM.pdf',
      published_at:iso(now),games:[{clock_et:'08:00',home:'Hosts',away:'Visitors',date_et:day(now),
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
test('exact ticket comparison never mixes books, changes lines or reuses expired offers',()=>{
  const first=[leg(1,-240),leg(2,-240)],second=first.map(r=>({...r,book:'draftkings',price:-230}));
  const check=more=>rank(data(first.concat(more)),now)[0];
  const best=check(second);
  assert.equal(best.book,'draftkings');
  assert.deepEqual(best.comparison.map(r=>r.odds),[106,101]);
  assert.equal(best.minimum,100);
  assert.ok(best.lowerEV<best.ev);
  const locked=rank(data(first.concat(second)),now,'fanduel')[0];
  assert.equal(locked.book,'fanduel');assert.equal(locked.comparison.length,2);
  for(const edit of [{market:'Assists'},{side:'Under'},{line:18.5},{id:'nba/10'},{start:start+1},
    {game:'g10'},{team:'Hosts'},{until:now},{price:0},{status:'UNAVAILABLE'}]){
    const t=rank(data(first.concat([second[0],{...second[1],...edit}])),now,'fanduel')[0];
    assert.equal(t.comparison.length,1);
  }
  assert.equal(check(second.concat(second[0])).comparison.length,1);
  const thin=rank(data(first.map(r=>({...r,p:.71}))),now)[0];
  assert.ok(thin.minimum>thin.odds&&thin.lowerEV<0);
});
test('only a dated NBA document can support reported availability, and ESPN flags veto',()=>{
  const d=fixture(),run=()=>analyze('nba',d,now);
  const row={player:'Test Player',player_id:'1',status:'Available'};
  const game={home:'Hosts',away:'Visitors',clock_et:'08:00',date_et:day(now),teams:{Hosts:{submitted:true,players:[row]}}};
  d.injuries={schema:1,source:'https://ak-static.cms.nba.com/referee/injury/Injury-Report_2026-12-18_01_00PM.pdf',
    published_at:iso(now),games:[game]};
  assert.equal(run().legs[0].available,'Reported available');
  game.clock_et='09:00';assert.equal(run().legs[0].available,'Availability unverified');
  game.clock_et='08:00';row.status='Questionable';assert.equal(run().summary.excluded,1);
  row.status='Available';
  d.listings={source:'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/injuries',
    league:'nba',checked:iso(now),teams:{Hosts:[{name:'Test Player Jr.',status:'Day-To-Day'}]}};
  assert.equal(run().legs.length,0);
  d.listings.checked=iso(now-1800001);assert.equal(run().legs.length,1);
  d.listings.checked=iso(now);d.listings.teams={Visitors:[{name:'Test Player',status:'Out'}]};
  assert.equal(run().legs.length,1);
  d.injuries.source='https://example.org/report.pdf';
  assert.equal(run().legs[0].available,'Availability unverified');
});

const {createView,screenClub}=require('../ladder-engine.js');
const {updateClubRecord}=require('../scripts/build_ladder.cjs');
const clubLeg=(i,price=-120)=>({...leg(i,price),n:20,hits:15,p:17/24,last:4,
  marketP:.52,values:[22,18,22,24,21,20,23,20,22,18],projection:21,
  role:{unit:'Minutes',last:29,prior:30},available:'Not listed on submitted report',
  official:'https://ak-static.cms.nba.com/referee/injury/Injury-Report_2026-12-18_01_00PM.pdf',
  rotation:[],officialAt:iso(now),historyAt:iso(now),screenAt:iso(now)});
const four=()=>[1,2,3,4].map(i=>clubLeg(i));
const clubRank=(legs,count=0)=>rank(data(legs),now,'',count,true)[0];
test('Club ranks stressed returns, never pads to six or reuses expired lines',()=>{
  const legs=four(),t=clubRank(legs);
  assert.equal(t.legs.length,4);assert.equal(t.trials,100000);
  assert.ok(t.lowerEV>=.05&&t.odds>=t.minimum&&t.odds<=1100);
  assert.ok(t.legs.every(l=>l.p<l.historyP&&l.p-.03>l.cost));
  assert.equal(legs[0].p,17/24);
  const other=legs.map(l=>({...l,book:'draftkings',price:-121,marketP:.521}));
  assert.ok(clubRank(other).p>t.p);
  assert.equal(clubRank([...legs,...other]).book,'fanduel');
  for(const n of [2,6,7,8,20])assert.ok(!clubRank(legs,n).legs);
  assert.ok(!clubRank(legs.map(l=>({...l,price:-110}))).legs);
  for(const patch of [{book:'onyx'},{game:'g2'},{id:'nba/2'},{team:'Away2'},{role:null},
    {role:{last:19,prior:30}},{official:null},{last:3},{historyAt:iso(now-49*3600000)},
    {market:'Threes'},{n:10},{marketP:.42},{until:now}]){
    assert.ok(!clubRank([{...legs[0],...patch},...legs.slice(1)]).legs,JSON.stringify(patch));
  }
  const view=createView(data(legs),true);
  assert.ok(view.get(now)[0].legs);
  assert.ok(!view.get(now+900001,'',0,true)[0].legs);
  assert.ok(!view.get(now,'onyx')[0].legs);
  const thin=legs.map(l=>({...l,p:16/24,hits:14,marketP:.49}));
  assert.ok(!clubRank(thin).legs);
});
test('Club requires current injury evidence and sport-specific opportunity',()=>{
  const a={...clubLeg(1),market:'Threes'};
  assert.equal(screenClub(a,now),'Three-point attempts');
  a.attempts={last:7,prior:7.2};assert.ok(screenClub(a,now).p);
  const b={...clubLeg(2),league:'NHL',role:null,market:'Shots on goal'};
  assert.equal(screenClub(b,now),'Ice time');
  b.ice={last:18,prior:16};assert.ok(screenClub(b,now).p);
  b.screenAt=iso(now-1800001);assert.equal(screenClub(b,now),'Injury screen');
  const d=fixture();
  d.feed.odds.forEach(q=>q.market='player_threes');
  d.stats.players[0].games.forEach(g=>{g.values.Threes=g.values.Points;g.values['Three-point attempts']=30});
  const result=()=>analyze('nba',d,now).legs[0].attempts;
  assert.deepEqual(result(),{last:30,prior:30});
  delete d.stats.players[0].games[0].values['Three-point attempts'];
  assert.equal(result(),null);
});
test('Club paper history locks one card a day, requires complete matched results and does not regrade',()=>{
  const legs=four(),t=clubRank(legs),d=data(legs),next=data([]);
  next.date='2026-12-19';next.generated=iso(now+86400000);
  const records=updateClubRecord([],d,t,()=>null);
  updateClubRecord(records,d,{...t,odds:1099},()=>null);
  assert.equal(records.length,1);assert.equal(records[0].odds,t.odds);
  const stats={source:'espn-public-boxscore',fetched_at:next.generated,players:legs.map((l,i)=>({
    id:i+1,games:[{date:d.date,game_id:l.game,values:{Points:i?20:18,Minutes:30}}]}))};
  const missing=stats.players.pop();
  updateClubRecord(records,next,{},()=>stats);assert.equal(records[0].result,'PENDING');
  stats.players.push(missing);
  updateClubRecord(records,next,{},()=>stats);assert.equal(records[0].result,'L');
  stats.players[0].games[0].values.Points=22;
  updateClubRecord(records,next,{},()=>stats);assert.equal(records[0].result,'L');
  const wins=updateClubRecord([],d,t,()=>null);
  updateClubRecord(wins,next,{},()=>stats);assert.equal(wins[0].result,'W');
});
test('Club rejects short hot streaks, stale reports and disrupted rotations',()=>{
  const a=clubLeg(1);
  assert.equal(screenClub({...a,hits:15,last:5,values:Array(10).fill(22)},now),'Earlier games');
  assert.equal(screenClub({...a,hits:13,last:5,values:Array(10).fill(22)},now),'Form');
  assert.equal(screenClub({...a,rotation:undefined},now),'Missing teammate check');
  assert.equal(screenClub({...a,officialAt:iso(now-3600001)},now),'NBA report');
  const d=fixture(),row={player:'Creator',player_id:'2',status:'Out'};
  const team={submitted:true,players:[row]};
  d.injuries={schema:1,source:a.official,published_at:iso(now),games:[
    {home:'Hosts',away:'Visitors',clock_et:'08:00',date_et:day(now),teams:{Hosts:team}}]};
  const check=()=>analyze('nba',d,now).legs[0].rotation;
  assert.match(check()[0],/unverified/);
  d.stats.players.push({...d.stats.players[0],id:'2',name:'Creator'});
  assert.match(check()[0],/key role/);
  assert.equal(screenClub({...a,rotation:check()},now),'Rotation risk');
  row.status='Questionable';
  assert.ok(!clubRank([{...a,rotation:check()},...four().slice(1)]).legs);
  row.status='Available';
  assert.deepEqual(check(),[]);
});
test('Club locks the whole card five minutes before tip even with unexpired prices',()=>{
  const legs=four();
  legs[0].start=now+360000;
  const view=createView(data(legs),true);
  assert.ok(view.get(now)[0].legs);
  assert.equal(view.next(),now+60000);
  assert.ok(view.get(now+59999)[0].legs);
  for(const elapsed of [60000,360000,360001]){
    assert.ok(!view.get(now+elapsed)[0].legs);
    assert.ok(!view.get(now+elapsed,'fanduel',4,true)[0].legs);
  }
  const replacement=clubRank([...legs.slice(1),{...legs[0],start:now-1},clubLeg(5)]);
  assert.equal(replacement.legs.length,4);
  assert.ok(replacement.legs.every(r=>r.game!=='g1'));
});
const gameBuilder=require('../scripts/ladder_games.cjs');
function gameFixture(){
  const d=fixture();
  const feed={...d.feed,source:'sportsgameodds-v2',odds:[]};
  for(const [market,selections,points] of [
    ['h2h',['Hosts','Visitors'],[null,null]],['spreads',['Hosts','Visitors'],[-2.5,2.5]],
    ['spreads',['Hosts','Visitors'],[-3.5,3.5]],['totals',['Over','Under'],[195.5,195.5]]]){
    for(let i=0;i<2;i++)feed.odds.push({event:'Visitors @ Hosts',event_id:'book',market,bookmaker:'draftkings',
      updated_at:iso(now),commence_time:iso(start),selection:selections[i],point:points[i],price:i?100:-120});
  }
  const games=Array.from({length:20},(_,i)=>{
    const win=![1,6,11,14,17].includes(i);
    return {event_id:String(i+1),date:iso(now-(i+1)*86400000),home:i%2?'Else':'Hosts',
      away:i%2?'Visitors':'Other',home_score:win?110:91,away_score:100};
  });
  const results={source:'espn-public-completed-league-games',league:'nba',fetched_at:iso(now),games};
  const build=()=>gameBuilder.build('nba',feed.sport,d.calendar,feed,results,now,()=>({
    available:'Both team reports checked',rotation:[],official:clubLeg(1).official,officialAt:iso(now)}));
  return {feed,results,build};
}
test('Game pairs preserve alternate spreads, require opposite sides and support mixed cards',()=>{
  const {build,feed,results}=gameFixture();
  const {legs}=build();
  assert.deepEqual(legs.map(x=>x.market),['Moneyline','Spread','Spread','Total']);
  assert.ok(legs.every(x=>screenClub(x,now).p));
  const mix=four().slice(1).map(x=>({...x,book:'draftkings',league:'NCAAB'}));
  assert.ok(clubRank([...legs,...mix]).legs);
  assert.ok(!clubRank([...legs,...mix.slice(1)]).legs);
  feed.odds[3].point=-2.5;
  assert.equal(build().legs.length,3);
  feed.odds[0].updated_at=iso(now-900001);
  assert.equal(build().legs.length,2);
  results.games.push(results.games[0]);
  assert.equal(build().legs.length,0);
});
test('Settlement requires the same event and time, respects signed spreads and totals',()=>{
  const {build,results}=gameFixture(),legs=build().legs;
  const game={event_id:'espn',home:'Hosts',away:'Visitors',date:iso(start),home_score:100,away_score:97};
  const finals={...results,games:[game],fetched_at:iso(start+4*3600000)};
  const grade=x=>gameBuilder.settle(x,finals,finals.fetched_at);
  legs.forEach(grade);assert.deepEqual(legs.map(x=>x.result),['W','W','L','W']);
  const wrong={...legs[0],result:'PENDING',start:start+1};grade(wrong);assert.equal(wrong.result,'PENDING');
});
test('Alternate player points use the actual quoted threshold',()=>{
  const d=fixture();
  d.feed.odds.forEach(r=>r.market='player_points_alternate');
  assert.equal(analyze('nba',d,now).legs[0].line,19.5);
});
