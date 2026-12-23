const assert=require('node:assert/strict');
const {gameLegs}=require('../scripts/ncaab_ladder_games.cjs');
const now=Date.parse('2026-12-23T17:00Z'),ts=new Date(now).toISOString(),tip='2026-12-23T19:00Z';
const row={sport:'basketball_ncaab',event:'A @ H',event_id:'provider',commence_time:tip,updated_at:ts,bookmaker:'draftkings',price:-110};
const feed={status:'ok',source:'sportsgameodds-v2',sport:row.sport,fetched_at:ts,odds:[]};
for(const [market,names,lines,description] of [['h2h',['H','A'],[null,null]],['spreads',['H','A'],[-3.5,3.5]],['totals',['Over','Under'],[140.5,140.5]],['team_totals',['Over','Under'],[62.5,62.5],'H']]){
 names.forEach((selection,i)=>feed.odds.push({...row,market,selection,point:lines[i],description}));
}
const home={games:12,last_game:'2026-12-21',pace:70,off:120,def:95};
const ratings={provider:'espn-public',research_only:true,source_fetched_at:ts,coverage:{season:2027,teams:{1:home,2:{...home,off:100,def:115}}}};
const replay={source:'espn-public',source_fetched_at:ts,evaluations:Array.from({length:210},()=>({date:'2026-12-21',season:2027,a_location:'home',a_actual:75,b_actual:70,a_pred:75,b_pred:70}))};
const calendar={current_slate:[{schedule_source:'ESPN scoreboard',event_start:tip,event_id:'espn1',home:'H',away:'A',espn_team_ids:{home:1,away:2}}]};
const run=()=>gameLegs(feed,calendar,ratings,replay,now);
assert.deepEqual(new Set(run().map(r=>r.market)),new Set(['Moneyline','Spread','Team total','Game total']));
feed.odds.pop();assert(!run().some(r=>r.market==='Team total'));
feed.fetched_at='2026-12-22T17:00Z';assert.equal(run().length,0);
