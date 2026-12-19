'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {usage,active}=require('../scripts/oddspapi_capability_probe');
const {allowed,match,summarize,check}=require('../scripts/oddspapi_mma_probe');
const now=Date.parse('2026-12-19T16:00:00Z');
const sub={subscription_id:'a',is_active:true,price:null,request_limit:250,request_count:25,
 sport_ids:[20],bookmakers:{draftkings:{},fanduel:{}}};
test('only current active entitlement and known usage',()=>{
 const account={current_subscription_id:'a',subscriptions:[{...sub,subscription_id:'b',request_limit:900},sub]};
 assert.equal(active(account),sub);
 assert.equal(usage(account).remaining,225);
 assert.equal(active({...account,current_subscription_id:'other'}),null);
 assert.equal(active({subscriptions:[sub,sub]}),null);
 assert.equal(usage({...sub,request_count:null}),null);
 assert.ok(allowed(sub,usage(account)));
});
test('no calls for unknown, paid, inactive, excluded or exhausted accounts',async()=>{
 let calls=0;
 for(const v of [null,{price:9},{price:undefined},{request_limit:1000},{request_count:249},{is_active:false},{sport_ids:[1]}]){
  const s=v?{...sub,...v}:null;
  await check(s,usage(s),async()=>{calls++},[{}],async()=>{});
 }
 assert.equal(calls,0);
});
const f={sportId:20,fixtureId:'id123',tournamentId:22,participant1Id:1,participant2Id:2,statusId:0,
 startTime:'2026-12-19T20:00:00Z',categoryName:'PFL',participant1Name:'Two, Ann',participant2Name:'Sam First',hasOdds:true};
const t={date:'2026-12-19',names:['anntwo|samfirst'],league:'PFL'};
test('match both fighters, date and promotion, block started fights',()=>{
 assert.ok(match(f,t,now));
 for(const x of [{categoryName:'UFC'},{statusId:1},{participant1Name:'Other'},{startTime:'2026-12-19T15:00:00Z'}])
  assert.ok(!match({...f,...x},t,now));
});
test('count pairs only with correct catalog, both sides active and fresh',()=>{
 const catalog=new Map([['201',{sportId:20,marketName:'Winner',outcomes:[{outcomeId:201},{outcomeId:202}]}]]);
 const side={active:true,price:1.9,changedAt:new Date(now-1000).toISOString()};
 const market={marketActive:true,outcomes:{201:{players:{0:side}},202:{players:{0:{...side}}}}};
 const data=[{...f,bookmakerOdds:{fanduel:{bookmakerIsActive:true,markets:{201:market}}}}];
 const run=()=>summarize(data,[f],catalog,'fanduel',now);
 assert.equal(run().fresh.winner,1);
 side.changedAt=new Date(now-16*60000).toISOString();
 assert.equal(run().fresh.winner,undefined);assert.equal(run().markets.winner,1);
 side.active=false;assert.equal(run().markets.winner,undefined);
});
test('stop on quota errors without retries',async()=>{
 let calls=0;
 await check(sub,usage(sub),async()=>{calls++;return {status:429}},[t,t],async()=>{});
 assert.equal(calls,1);
});
