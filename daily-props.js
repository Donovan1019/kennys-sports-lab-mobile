'use strict';
const versions=new WeakMap();
async function publishedJSON(file,remote,previous){
  const headers=remote?{}:versions.get(previous)||{};
  const base=remote?'https://raw.githubusercontent.com/Donovan1019/kennys-sports-lab-mobile/main/feed/':'./feed/';
  const response=await fetch(base+file+'.json',{headers,cache:'no-store',signal:AbortSignal.timeout(remote?5000:12000)});
  if(response.status===304&&previous&&!remote)return previous;
  if(!response.ok)throw Error('Snapshot unavailable');
  const d=await response.json();
  const tag=response.headers?.get('ETag'),modified=response.headers?.get('Last-Modified');
  if(!remote&&d&&typeof d==='object')versions.set(d,tag?{'If-None-Match':tag}:modified?{'If-Modified-Since':modified}:{});
  return d;
}
async function dailyProps(previous){
  const today=Ladder.day(Date.now());
  let best;
  for(const remote of [false,true]){
    try{
      const d=await publishedJSON('ladder_up',remote,previous),stamp=Date.parse(d.generated);
      if(d.schema!==1||!Array.isArray(d.legs)||!Array.isArray(d.coverage)||!(stamp<=Date.now())||
        Ladder.day(stamp)!==d.date||d.legs.some(r=>!r||!Number.isFinite(r.start)||!Number.isFinite(r.until)))continue;
      if(!best||stamp>Date.parse(best.generated))best=d;
      if(best.date===today&&best.legs.some(r=>r.start>Date.now()&&r.until>Date.now()))break;
    }catch(error){
      if(!remote&&previous?.date===today&&previous.legs.some(r=>r.until>Date.now()))throw error;
    }
  }
  if(previous&&best&&Date.parse(previous.generated)>Date.parse(best.generated))return previous;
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
          for(const version of new Set([Ladder.version,...rows.map(Ladder.recordedVersion)])){
            const sample=rows.filter(r=>Ladder.recordedVersion(r)===version);
            line('Model '+version);line(auditSummary(sample,true));line(auditSummary(sample,false));
          }
          for(const r of rows.slice(-12).reverse())line('Model '+Ladder.recordedVersion(r)+' · '+Ladder.day(r.start)+' · '+r.player+' · '+r.side+' '+r.line+' '+r.market+' · '+(r.splitFlag?'Flagged':'No flag')+' · '+r.result+(Number.isFinite(r.actual)?' ('+r.actual+')':''));
        }
        if(!remote)line('Showing the site copy. Newer results may be pending.');
        return;
      }catch{}
    }
    list.textContent='Paper results unavailable. No grades inferred.';
  });
}
