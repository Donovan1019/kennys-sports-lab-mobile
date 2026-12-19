/* A schedule is useful even when history, prices or projections fail independently. */
(()=>{
'use strict';
const $=id=>document.getElementById(id), C=KSLCombat;
const node=(tag,value,cls)=>{const el=document.createElement(tag);el.textContent=value;if(cls)el.className=cls;return el};
const muted=s=>node('small',s,'ksl-pfl-muted');
const fmt=x=>x>0?'+'+x:String(x);
let feed;
function render(){
 if(!feed)return;
 const now=Date.now(), rows=C.pflBouts(feed.snapshot,now), stale=!C.fresh(feed.snapshot.retrievedAt,now);
 const market=$('market').value, sort=$('sort').value, q=$('fight-search').value.trim().toLowerCase();
 const ready=$('only-ready').value==='ready';
 const history=feed.history?.bouts||[], odds=feed.consensus;
 const errors=(odds?.cards||[]).filter(c=>c.error);
 window.KSLCombatDisplay?.summary(rows);
 const reason=!odds?'Odds feed unavailable':errors.some(c=>c.error==='HTTP 429')?'UFCalendar rate limit · consensus paused':
 errors.length?'UFCalendar unavailable':!C.fresh(odds.retrievedAt,now,120)?'Consensus snapshot expired':'Consensus is separate from sportsbook prices';
 let prices=[],sim=0,verified=0;
 for(const b of rows){
  const h=history.find(x=>x.boutId===b.id && x.eventId===b.eventId);
  b.records=b.fighters.map(f=>h?.fighters?.find(v=>v.slug===f.slug));
  b.coverage=Math.min(...b.records.map(r=>r?.verifiedFights||0));
  if(b.coverage>=3)verified++;
  b.model=b.pre && feed.projections?.bouts?.find(p=>p.boutId===b.id&&p.available);
  if(b.model)sim++;
  b.lines=feed.markets.filter(m=>b.pre && m.fightId===b.id && C.fresh(m.oddsTimestamp,now,15));
  prices.push(...b.lines);
  b.edges=b.lines.filter(m=>m.bettingReady===true && m.modelCalibrated===true && m.simulationVerified===true && Number.isFinite(m.ev)&&m.ev>0);
  b.best=Math.max(-Infinity,...b.edges.map(m=>m.ev));
 }
 $('fight-count').textContent=rows.length;
 $('fight-label').textContent=rows.some(b=>!b.pre)?'Listed bouts · start status unverified for some fights':'Upcoming scheduled bouts';
 $('ml-count').textContent=prices.filter(m=>m.market==='ml').length;
 $('totals-count').textContent=prices.filter(m=>m.market==='total').length;
 $('edge-count').textContent=rows.reduce((n,b)=>n+b.edges.length,0);
 const time=Number.isFinite(C.stamp(feed.snapshot.retrievedAt))?new Date(feed.snapshot.retrievedAt).toLocaleString('en-US',{dateStyle:'medium',timeStyle:'short',timeZone:'America/New_York'})+' ET':'unverified time';
 $('feed-status').textContent=(stale?'STALE · ':'')+'Cito · '+time;
 $('pfl-note').textContent=reason+' · '+verified+' of '+rows.length+' matchups have at least three verified fights per fighter.'+(rows.some(b=>!b.pre)?' Listed matchups with unconfirmed starts may already be underway. Prematch outputs are locked for those fights.':'');
 $('card-state').textContent=stale?'STALE':rows.length+' LISTED';
 $('history-state').textContent=feed.history?verified+' SUFFICIENT':'UNAVAILABLE';
 $('odds-state').textContent=prices.length+' VERIFIED';
 $('sim-state').textContent=sim+' EXPLORATORY';
 $('coverage-label').textContent=reason+' · '+sim+' of '+rows.length+' matchups with exploratory simulations';
 $('coverage-bar').style.width=(rows.length?100*sim/rows.length:0)+'%';
 const visible=rows.filter(b=>(!ready||b.edges.length)&&[b.eventName,...b.fighters.map(f=>f.name)].join(' ').toLowerCase().includes(q));
 visible.sort((a,b)=>(sort==='confidence'?b.coverage-a.coverage:sort==='ev'?b.best-a.best:0)||a.date.localeCompare(b.date));
 const board=$('fight-board');board.replaceChildren();
 if(!visible.length)board.append(muted(ready?'No verified betting-ready fights. Choose All fights for the schedule.':q?'No match for this search.':'No scheduled bouts in the latest card. Completed fights are excluded.'));
 for(const b of visible){
  const card=node('article','','ksl-pfl-fight'), main=node('div',''), lines=node('div','','ksl-pfl-fightmarket');
  card.dataset.fightId=b.id;
  card.dataset.market=market;
  card.dataset.prematch=String(b.pre);
  main.append(node('small',b.eventName,'ksl-pfl-eyebrow'),node('h3',b.fighters.map(x=>x.name).join(' vs ')),
    muted([b.date,b.weightClass,b.scheduledRounds?b.scheduledRounds+' rounds':'Rounds unverified'].filter(Boolean).join(' · ')));
  const details=node('div','','ksl-pfl-predictions');
  const ref=window.KSLCombatDisplay?.view(b,market,now);
  if(ref)main.append(ref);
  if(!b.pre)details.append(node('strong',stale?'STALE SCHEDULE':'PREMATCH MODEL LOCKED','ksl-pfl-prediction-pending'));
  for(const [i,f] of b.fighters.entries()){
   const r=b.records[i];
   details.append(node('div',f.name+' · '+(r?r.wins+'W – '+r.losses+'L in '+r.verifiedFights+' verified fights':'History unavailable'),'ksl-pfl-muted'));
  }
  if(market!=='total'&&!b.model)details.append(muted('Winner unavailable · '+(!b.pre?'prematch lock':b.coverage<3?'at least three verified fights needed per fighter':'projection inputs unverified')));
  if(market!=='ml')details.append(muted('Round prediction unavailable · no validated finish-time distribution'));
  main.append(details);
  const shown=b.lines.filter(m=>market==='all'||m.market===market);
  if(!shown.length&&!ref?.querySelector('.fight-price'))lines.append(muted('No verified '+(market==='ml'?'moneyline':market==='total'?'total rounds':'sportsbook')+' prices'));
  for(const m of shown)lines.append(node('p',m.book+' · '+m.selection+' '+(m.line??'')+' '+fmt(m.odds)+' · '+m.oddsTimestamp));
  card.append(main);if(lines.childElementCount)card.append(lines);board.append(card);
 }
}
for(const id of ['fight-search','market','sort','only-ready'])$(id).addEventListener('input',render);
KSLPFLFeed.load().then(data=>{
 if(!Array.isArray(data.snapshot?.events))throw Error('Missing PFL schedule');
 feed=data;render();setInterval(render,60000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)render()});
}).catch(()=>{
 $('feed-status').textContent='SCHEDULE UNAVAILABLE';
 if($('fight-sources'))$('fight-sources').textContent='Alternate comparisons locked until the primary schedule is verified.';
 $('fight-board').replaceChildren(muted('Could not verify the current PFL card. Check the official PFL schedule below.'));
});
})();
