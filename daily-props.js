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
async function dailyProps(previous,league=null){
  const eligible=r=>!league||r.league===league;
  const today=Ladder.day(Date.now());
  let best;
  for(const remote of [false,true]){
    try{
      const d=await publishedJSON('ladder_up',remote,previous),stamp=Date.parse(d.generated);
      if(d.schema!==1||!Array.isArray(d.legs)||!Array.isArray(d.coverage)||!(stamp<=Date.now())||
        Ladder.day(stamp)!==d.date||d.legs.some(r=>!r||!Number.isFinite(r.start)||!Number.isFinite(r.until)))continue;
      if(!best||stamp>Date.parse(best.generated))best=d;
      if(best.date===today&&best.legs.some(r=>eligible(r)&&r.start>Date.now()&&r.until>Date.now()))break;
    }catch(error){
      if(!remote&&previous?.date===today&&previous.legs.some(r=>eligible(r)&&r.until>Date.now()))throw error;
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
if(typeof module!=='undefined')module.exports={dailyProps,auditSummary,quoteState,priceFloor};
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

// Snapshot research never enters the current quote pool or paper results.
function quoteState(r,now=Date.now()){
  const age=now-r.observed;
  const tier=age>=21600000?3:age>=3600000?2:age>=900000||now>=r.until?1:0;
  return {label:['Fresh odds','Recheck odds','Updated prices needed','Research only'][tier],
    color:['#baff55','#ffe16a','#ffac58','#ff7979'][tier],
    next:Math.min(r.start,[r.until,r.observed+3600000,r.observed+21600000,Infinity][tier])};
}
function priceFloor(rows,target=0,roi=0){
  const p=rows.reduce((v,r)=>v*(r.p-.03),1)/(1+roi);
  return Math.max(target||-Infinity,Math.ceil(p>.5?-100*p/(1-p):100*(1/p-1)));
}
let injuryReport;
async function checkReport(){
  try{
    const report=await publishedJSON('nba_injury_reports',false);
    const time=Date.parse(report.published_at);
    if(time<=Date.now()&&(!injuryReport||time>Date.parse(injuryReport.published_at))&&Array.isArray(report.games))injuryReport=report;
  }catch{}
}
function reportNote(r){
  if(r.league!=='NBA')return '';
  const current=injuryReport,at=Date.parse(current?.published_at);
  const game=current?.games.find(g=>g.date_et===Ladder.day(r.start)&&[g.home,g.away].includes(r.team)&&[g.home,g.away].includes(r.opponent));
  const team=game?.teams?.[r.team];
  if(!team?.submitted||!Array.isArray(team.players)||!(at>Date.parse(r.officialAt)))return 'Newer injury status unverified';
  const player=team.players.find(x=>x.player===r.player);
  return 'Newer NBA report · '+(player?'Recheck '+player.status:'No exact player listing')+' · '+new Date(at).toLocaleTimeString('en-US',{timeZone:'America/New_York'})+' ET';
}

// Recover prior publications only for the read-only pane. No provider calls.
const earlierBatches=new WeakMap();
function earlierResearch(current){
  if(!earlierBatches.has(current))earlierBatches.set(current,(async()=>{
    const repo='Donovan1019/kennys-sports-lab-mobile',file='feed/ladder_up.json';
    const before=Date.parse(current.generated),out=[];
    const read=async url=>{
      const res=await fetch(url,{signal:AbortSignal.timeout(4000)});
      if(!res.ok)throw Error('History unavailable');
      return res.json();
    };
    try{
      const commits=await read('https://api.github.com/repos/'+repo+'/commits?path='+file+'&per_page=5&until='+encodeURIComponent(current.generated));
      for(const c of commits.slice(0,5)){
        if(!/^[a-f0-9]{40}$/.test(c.sha)||Ladder.day(Date.parse(c.commit.committer.date))!==current.date)continue;
        try{
          const d=await read('https://raw.githubusercontent.com/'+repo+'/'+c.sha+'/'+file);
          const stamp=Date.parse(d.generated);
          if(d.schema===1&&d.modelVersion===Ladder.version&&d.date===current.date&&stamp<before&&
             Ladder.day(stamp)===current.date&&Array.isArray(d.legs)&&d.legs.some(r=>r.start>Date.now())){
            out.push(d);
            if(out.length===3)break;
          }
        }catch{}
      }
    }catch{}
    return out;
  })());
  return earlierBatches.get(current);
}
