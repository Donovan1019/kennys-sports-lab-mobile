const assert=require('node:assert/strict');
const test=require('node:test');
require('../combat-card.js');
const C=globalThis.KSLCombat;
const now=Date.parse('2026-12-19T16:00:00Z');
const date=min=>new Date(now+min*60000).toISOString();
const f={red:'Ada',blue:'Béa',id:'2',start_time:date(300)};
const q={event:'Bea @ Ada',event_id:'9',selection:'Ada',market:'h2h',commence_time:f.start_time};
test('UFC event time is allowed in the future. Price and snapshot times are not.',()=>{
 assert.ok(C.matches(f,q,now));
 for(const delta of [-16,1])assert.equal(C.fresh(date(delta),now,15),false);
 assert.ok(C.fresh(date(-15),now,15));
 for(const source of ['the-odds-api-v4','sportsgameodds-v2'])assert.ok(C.provider({source,status:'ok',sport:'mma_mixed_martial_arts',odds:[]}));
 assert.ok(!C.provider({source:'other',status:'ok',sport:'mma_mixed_martial_arts',odds:[]}));
});
test('Start, cancellation, substitution, corner and rematch guards',()=>{
 for(const change of [{status:'POSTPONED'},{state:'in'},{status:'STATUS_FINAL'},{status:'CANCELLED'},{start_time:date(0)},{start_time:'bad'}])
   assert.ok(!C.upcoming({...f,...change},now));
 assert.ok(!C.same(f,{fight_id:f.id,red:'Bea',blue:'Ada'}));
 assert.ok(!C.matches(f,{...q,event:'Cia @ Ada'},now));
 assert.ok(!C.matches(f,{...q,commence_time:date(580)},now));
});
const b={id:'b',status:'scheduled',fighters:[{name:'A',slug:'a'},{name:'B',slug:'b'}]};
const e={id:'e',date:'2026-12-19',status:'scheduled',bouts:[b]};
const rows=(event=e)=>C.pflBouts({events:[event],retrievedAt:date(-5)},now);
test('Date-only PFL card today locks prematch outputs and excludes results and duplicates',()=>{
 assert.equal(rows()[0].pre,false);
 assert.equal(rows({...e,date:'2026-12-20'})[0].pre,true);
 assert.equal(rows({...e,date:'2026-12-18'}).length,0);
 for(const bouts of [[b,b],[{...b,resultTime:'2:15'}],[{...b,winnerFighterSlug:'a'}],[{...b,status:'live'}]])
   assert.deepEqual(rows({...e,bouts}),[]);
});
test('PFL projections require both verified fighter identities in order and genuine simulation metadata',()=>{
 const bout=rows({...e,date:'2026-12-20'})[0];
 const base={boutId:b.id,eventId:e.id};
 const p={...base,available:true,fighters:['a','b'],probabilityA:.6,probabilityB:.4,monteCarlo:{iterations:50000,simulationVerified:true}};
 const h={...base,featureReady:true,fighters:b.fighters.map(x=>({...x,verifiedFights:3}))};
 assert.ok(C.pflProjection(bout,p,h));
 for(const change of [{fighters:['b','a']},{eventId:'other'},{probabilityA:1.1,probabilityB:-.1},{monteCarlo:{iterations:100}}])
   assert.ok(!C.pflProjection(bout,{...p,...change},h));
});
test('UFCalendar 429 halts additional odds calls and cannot count as a success',async()=>{
 const {collectOdds}=require('../scripts/pfl_ufcalendar_acquire');
 const events=['first','second'].map(slug=>({id:slug,slug,date:new Date(Date.now()+86400000).toISOString()}));
 let calls=0;
 const result=await collectOdds({events},'fixture',async()=>{calls++;return {ok:false,status:429}});
 assert.equal(calls,1);
 assert.equal(result.cards.filter(c=>c.data!=null).length,0);
 assert.equal(result.cards.filter(c=>c.error==='HTTP 429').length,2);
});
test('PFL consensus cannot revive a started event with a new price',()=>{
 const {build}=require('../scripts/pfl_consensus_market');
 const fight={fighter_a:{name:'A'},fighter_b:{name:'B'},consensus:{a:{american:-115},b:{american:105},recorded_at:date(-1)}};
 const match=min=>build({events:[e]},{cards:[{data:{event:{starts_at:date(min)},fights:[fight]}}]},now).matched;
 assert.equal(match(10),1);assert.equal(match(0),0);
});
