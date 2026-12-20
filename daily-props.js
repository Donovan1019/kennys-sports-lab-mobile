'use strict';
async function publishedJSON(file,remote){
  const base=remote?'https://raw.githubusercontent.com/Donovan1019/kennys-sports-lab-mobile/main/feed/':'./feed/';
  const response=await fetch(base+file+'.json',{cache:'no-store',signal:AbortSignal.timeout(remote?5000:12000)});
  if(!response.ok)throw Error('Snapshot unavailable');
  return response.json();
}
async function dailyProps(previous){
  const today=Ladder.day(Date.now());
  let best=previous;
  for(const remote of [false,true]){
    try{
      const d=await publishedJSON('ladder_up',remote),stamp=Date.parse(d.generated);
      if(d.schema!==1||!Array.isArray(d.legs)||!Array.isArray(d.coverage)||!(stamp<=Date.now())||
        Ladder.day(stamp)!==d.date||d.legs.some(r=>!r||!Number.isFinite(r.start)||!Number.isFinite(r.until)))continue;
      if(!best||stamp>Date.parse(best.generated))best=d;
      if(best.date===today&&best.legs.some(r=>r.start>Date.now()&&r.until>Date.now()))break;
    }catch{}
  }
  if(!best)throw Error('No verified publication');
  return best;
}
function auditSummary(rows,flagged){
  const samples=rows.filter(r=>Boolean(r.splitFlag)===flagged);
  const count=result=>samples.filter(r=>r.result===result).length;
  const hits=count('hit'),n=hits+count('miss');
  return (flagged?'Flagged':'No flag')+' · '+(n?hits+'/'+n+' hits ('+(100*hits/n).toFixed(1)+'%)':'No settled lines')+
    ' · '+count('pending')+' pending · '+(count('DNP')+count('push'))+' DNP or push'+(n>0&&n<30?' · Small sample':'');
}
if(typeof module!=='undefined')module.exports={dailyProps,auditSummary};
else {
  const box=document.getElementById('auditPanel');
  if(box)box.addEventListener('toggle',async()=>{
    if(!box.open)return;
    const list=document.getElementById('auditList');
    list.textContent='Checking recorded results…';
    for(const remote of [true,false]){
      try{
        const rows=await publishedJSON('matchup-audit',remote);
        if(!Array.isArray(rows)||rows.some(r=>!['hit','miss','pending','DNP','push'].includes(r.result)||!(r.saved<r.start)))continue;
        list.replaceChildren();
        const line=value=>{const p=document.createElement('p');p.textContent=value;list.append(p)};
        if(!rows.length)line('Waiting for the first eligible NBA ticket. No results yet.');
        else{
          line(auditSummary(rows,true));line(auditSummary(rows,false));
          for(const r of rows.slice(-12).reverse())line(Ladder.day(r.start)+' · '+r.player+' · '+r.side+' '+r.line+' '+r.market+' · '+(r.splitFlag?'Flagged':'No flag')+' · '+r.result+(Number.isFinite(r.actual)?' ('+r.actual+')':''));
        }
        if(!remote)line('Showing the site copy. Newer results may be pending.');
        return;
      }catch{}
    }
    list.textContent='Paper results unavailable. No grades inferred.';
  });
}
