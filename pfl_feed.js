/* Shared PFL browser data loader. Only verified prices and calibrated simulations qualify for betting-ready picks. */
(function(root){'use strict';
async function json(path){const r=await fetch(path,{cache:'no-store',signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error(path+': HTTP '+r.status);return r.json()}
async function read(){
 const [events,readiness,intake,features,projections,consensus,matchedConsensus]=await Promise.allSettled([
 json('./data/pfl/events.json'),json('./data/pfl/bout-readiness.json'),
 json('./data/pfl/model-market-intake.json'),json('./data/pfl/historical-features.json'),json('./data/pfl/projections.json'),json('./data/pfl/ufcalendar-odds.json'),json('./data/pfl/consensus-markets.json')
 ]);
 const get=r=>r.status==='fulfilled'?r.value:null;
 const snapshot=get(events),boutReadiness=get(readiness),marketIntake=get(intake),history=get(features),projectionData=get(projections);
 const verified=new Map((boutReadiness?.bouts||[]).map(b=>[String(b.boutId),b]));
 const C=root.KSLCombat,now=Date.now();
 const scheduled=new Map(C.pflBouts(snapshot,now).filter(b=>b.pre).map(b=>[String(b.id),b]));
 const inputs=[projectionData,history,boutReadiness].every(d=>C.fresh(d?.generatedAt,now) && Date.parse(d.generatedAt)>=Date.parse(snapshot?.retrievedAt));
 const valid=inputs?(projectionData.bouts||[]).filter(p=>{
   const b=scheduled.get(String(p.boutId)),v=verified.get(String(p.boutId));
   return b && v?.identityAndHistoryVerified && v.eventId===b.eventId &&
     C.pflProjection(b,p,history.bouts?.find(h=>h.boutId===b.id));
 }):[];
 const checkedProjections={...projectionData,bouts:valid,available:valid.length};
 const markets=(marketIntake?.markets||[]).filter(m=>{
   const b=scheduled.get(String(m.fightId)),v=verified.get(String(m.fightId));
   return b && v?.identityAndHistoryVerified===true && v.eventId===b.eventId &&
     b.fighters.every((f,i)=>v.fighters?.[i]===f.slug) &&
     m.bookVerified===true && m.boutVerified===true && ((m.market==='ml' && b.fighters.some(f=>[f.name,f.slug].includes(m.selection))) ||
       (m.market==='total' && m.settlementVerified===true && m.line>0 && m.line<b.scheduledRounds)) &&
     Number.isInteger(m.odds) && Math.abs(m.odds)>=100 && C.fresh(m.oddsTimestamp,now,15);
 });
 return {snapshot,boutReadiness,marketIntake,history,projections:checkedProjections,consensus:get(consensus),matchedConsensus:get(matchedConsensus),markets,errors:{events:events.status==='rejected'?String(events.reason):null,readiness:readiness.status==='rejected'?String(readiness.reason):null,intake:intake.status==='rejected'?String(intake.reason):null,history:features.status==='rejected'?String(features.reason):null,projections:projections.status==='rejected'?String(projections.reason):null,consensus:consensus.status==='rejected'?String(consensus.reason):null,matchedConsensus:matchedConsensus.status==='rejected'?String(matchedConsensus.reason):null},bettingReady:false};
}
let pending;
function load(){return pending ||= read().finally(()=>{pending=null})}
root.KSLPFLFeed=Object.freeze({load});
})(typeof window!=='undefined'?window:globalThis);
