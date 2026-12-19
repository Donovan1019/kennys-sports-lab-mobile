const test=require('node:test');
const assert=require('node:assert/strict');
const {panels,ufcData}=require('../scripts/combat_sources.cjs');
const now=Date.parse('2026-12-19T16:32:00Z');
const stamp=m=>new Date(now+m*60000).toISOString();
const event={id:'e',name:'PFL Example',date:'2026-12-19',status:'scheduled',bouts:[
 {id:'pfl-42',status:'scheduled',scheduledRounds:3,fighters:[{name:'A One',slug:'a'},{name:'B Two',slug:'b'}]}]};
const card={events:[event],retrievedAt:stamp(-2)};
const b={bout_id:'42',event_id:'1',event_name:event.name,starts_at:stamp(110),fighter_a_name:'B Two',fighter_b_name:'A One',status:'scheduled',scheduled_rounds:3};
const book={provider:'FanDuel',a_current:140,b_current:-160,total_rounds:1.5,over_odds:-110,under_odds:-110,is_pregame:true,captured_at:stamp(-45)};
function build(s=b,odds={...s,books:[book]},base=card){
 return panels('pfl',base,{league:'pfl',retrievedAt:stamp(-1),schedule:{bouts:[s]},oddsEventId:'1',odds:{bouts:[odds]}},now);
}
test('Reorder both corners and preserve the provider clock, price and no-vig context',()=>{
 const r=build();
 assert.equal(r.counts.moneylines,1);assert.equal(r.counts.totals,1);
 assert.ok(r.html.includes('A One <b>-160')&&r.html.includes('B Two <b>+140'));
 assert.ok(r.html.includes(stamp(-45))&&r.html.includes('no-vig'));
 assert.ok(!r.html.includes('a_current'));
});
test('Reject event, date, name, identity, known outcome and started segment mismatches',()=>{
 for(const x of [{bout_id:'3'},{event_name:'Other'},{starts_at:stamp(1500)},{starts_at:stamp(-5)},{status:'completed'},
    {fighter_a_name:'Other'},{winner:'1'},{scheduled_rounds:5}]){
  assert.equal(build({...b,...x}).counts.moneylines,0);
 }
 assert.equal(build({...b,fighter_a_name:'Someone'}).counts.conflicts,1);
 for(const change of [{fighter_b_name:'C Three'},{event_id:'other'},{status:'live'},{starts_at:stamp(112)}]){
   assert.equal(build(b,{...b,books:[book],...change}).counts.moneylines,0);
 }
});
test('No future, invalid, duplicate or post-start price is displayed',()=>{
 for(const changes of [{captured_at:stamp(1)},{captured_at:stamp(-1600)},{is_pregame:false},{a_current:null},{provider:'unknown'}]){
   assert.equal(build(b,{...b,books:[{...book,...changes}]}).counts.moneylines,0);
 }
 assert.equal(build(b,{...b,books:[book,book]}).counts.moneylines,0);
 assert.equal(build(b,{...b,books:[{...book,total_rounds:3.5}]}).counts.totals,0);
});
test('UFC uses mma, checks the active event and caps at a single card',async()=>{
 const u={sport:'UFC',generated_at:stamp(-4),fights:[{id:'42',event:'UFC Test',red:'A One',blue:'B Two',start_time:stamp(110)}]};
 const row={...b,event_name:'UFC Test',books:[book]};
 const calls=[];
 const result=await ufcData(u,'fixture',now,async(tool,params)=>{
   assert.equal(params.league,'mma');calls.push(tool);
   if(tool==='get_odds')assert.equal(params.event_id,'1');
   return {data:{bouts:[row]},creditsRemaining:'100'};
 });
 assert.deepEqual(calls,['get_schedule','get_odds']);
 assert.equal(panels('ufc',u,result,now).counts.moneylines,1);
 const locked=await ufcData(u,'fixture',now,async()=>({data:{bouts:[row]},creditsRemaining:'4'}));
 assert.equal(locked.odds,undefined);
});

test('FighterAPI pregame method is a forecast, never a result or a price',async()=>{
 const u={sport:'UFC',generated_at:stamp(-4),fights:[{id:'42',event:'UFC Test',red:'A One',blue:'B Two',start_time:stamp(110)}]};
 const row={...b,event_name:'UFC Test',books:[book],
  method:{model:'ufc-method',goes_the_distance:.45},
  win_prob:{model:'elo-ufc-pregame',fighter_a:.63,fighter_b:.37}};
 const api=await ufcData(u,'fixture',now,async()=>({data:{bouts:[row]},creditsRemaining:'40'}));
 const r=panels('ufc',u,api,now);
 assert.equal(r.counts.winModels,1);assert.equal(r.counts.distanceModels,1);
 assert.equal(r.counts.moneylines,1);
 assert.ok(r.html.includes('A One<b>37.0%')&&r.html.includes('Goes the distance 45.0%'));
 for(const change of [{method:'kotko'},{status:'final'},{method_display:'Decision'},{winner:'1'},{end_round:1},{duration_seconds:300},{method:{model:'other'}}]){
  const blocked=panels('ufc',u,{...api,schedule:{bouts:[{...row,...change}]}},now);
  assert.equal(blocked.counts.winModels,0);
  assert.equal(blocked.counts.moneylines,0);
 }
});
