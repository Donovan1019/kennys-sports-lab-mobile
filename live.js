'use strict';
const el=id=>document.getElementById(id);
const paths={NBA:'basketball/nba',NFL:'football/nfl',NHL:'hockey/nhl',MLB:'baseball/mlb',WNBA:'basketball/wnba',NCAAB:'basketball/mens-college-basketball',NCAAW:'basketball/womens-college-basketball',NCAAF:'football/college-football',UFC:'mma/ufc',PFL:'mma/pfl'};
for(const league of Object.keys(paths))el('league').add(new Option(league,league));
const time=t=>new Date(t).toLocaleTimeString('en-US',{timeZone:'America/New_York'})+' ET';
function add(parent,tag,label){
  const item=document.createElement(tag);item.textContent=label;parent.append(item);return item;
}
let feed,timer,scoreTimer,checked,problem,request=0;
const dateTime=t=>new Date(t).toLocaleDateString('en-US',{timeZone:'America/New_York',month:'short',day:'numeric'})+' · '+time(t);
function periods(){
  const values=new Set(['game','1q','2q','3q','4q','1h','2h']);
  for(const game of feed?.games||[])for(const row of game.lines)values.add(row.period);
  el('period').replaceChildren(new Option('All periods',''));
  for(const p of values)el('period').add(new Option(p.toUpperCase(),p));
}
function render(){
  clearTimeout(timer);
  const box=el('markets'),now=Date.now(),period=el('period').value,kind=el('kind').value,query=el('search').value.toLowerCase().trim();
  box.replaceChildren();
  if(!feed){if(checked)add(box,'p',problem);return}
  add(box,'p','Last provider check · '+dateTime(feed.generated));
  let next=Infinity,count=0,quoted=0,fresh=0;
  for(const game of feed.games){
    let card;
    for(const row of game.lines){
      quoted++;const expiry=row.at+120000;
      if(!(game.start<row.at&&row.at<=feed.generated&&expiry>now)||!Number.isInteger(row.price)||Math.abs(row.price)<100)continue;
      fresh++;next=Math.min(next,expiry);
      if(period&&period!==row.period||kind&&kind!==row.kind||!(game.title+' '+row.book+' '+row.label).toLowerCase().includes(query))continue;
      if(!card){card=add(box,'article','');add(card,'h2',game.title)}
      add(card,'p',row.period.toUpperCase()+' · '+row.label);
      add(card,'b',(row.price>0?'+':'')+row.price+' · '+row.book);
      add(card,'small',' · Expires '+time(expiry));
      count++;
    }
  }
  if(!count)add(box,'p',!feed.games.length?'No active events returned in this batch.':
    !quoted?'UNAVAILABLE · The provider returned games without eligible in-play prices.':
    !fresh?'EXPIRED · All published quotes passed their two-minute cutoff. Request new odds to recheck.':
    'No matches · Clear your filters to see '+fresh+' current lines.');
  if(count)add(box,'small',count+' lines shown · Onyx primary when available · Other books for reference.');
  if(Number.isFinite(next))timer=setTimeout(render,Math.max(1,next-Date.now()));
}
async function read(url){
  const res=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(9000)});
  if(!res.ok)throw Error(String(res.status));
  return res.json();
}
async function scores(league,id){
  try{
    const d=await read('https://site.api.espn.com/apis/site/v2/sports/'+paths[league]+'/scoreboard?limit=300'+(league.startsWith('NCAA')?'&groups='+(league==='NCAAF'?'80':'50'):''));
    if(id!==request)return;
    const games=d.events.filter(e=>e?.status?.type?.state==='in');
    const stamp=time(Date.now());
    if(typeof Finder!=='undefined')Finder.slate(league,id,d.events,paths[league],read);
    el('message').textContent='ESPN · Checked '+stamp+' · '+games.length+' in progress';
    for(const g of games){
      const card=add(el('scores'),'article','');
      add(card,'b',g.status.type.shortDetail||'In progress');
      add(card,'h2',g.name);
      for(const t of g.competitions?.[0]?.competitors||[])if(t.team){
        add(card,'p',t.team.displayName+' · '+(t.score??'—'));
        const splits=t.linescores?.map((v,i)=>'P'+(v.period??i+1)+' '+(v.displayValue??v.value??'—'));
        if(splits?.length)add(card,'small',splits.join('  /  '));
      }
    }
    if(!games.length){
      const upcoming=d.events.filter(e=>e?.status?.type?.state==='pre'&&Date.parse(e.date)>Date.now())
        .sort((a,b)=>Date.parse(a.date)-Date.parse(b.date))[0];
      if(upcoming)add(el('scores'),'p','Next scheduled · '+upcoming.name+' · '+dateTime(Date.parse(upcoming.date)));
    }
    scoreTimer=setTimeout(()=>{
      if(id===request)el('message').textContent='Earlier ESPN snapshot · '+stamp+' · Tap Check snapshot for updated scores.';
    },120000);
  }catch{
    if(id===request&&typeof Finder!=='undefined')Finder.failure();
    if(id===request)el('message').textContent='ESPN scores unavailable · Odds checked separately.';
  }
}
el('check').onclick=async()=>{
  const id=++request,league=el('league').value;
  clearTimeout(scoreTimer);
  el('check').disabled=true;
  el('scores').replaceChildren();el('message').textContent='Checking scores…';
  feed=null;checked=false;render();
  add(el('markets'),'p','Checking published prices…');
  if(typeof Finder!=='undefined')Finder.reset(league,id);
  scores(league,id);
  try{
    const d=await read('https://raw.githubusercontent.com/Donovan1019/kennys-sports-lab-mobile/main/feed/live/'+league+'.json?t='+Date.now());
    if(id!==request)return;
    if(d?.league!==league||!Number.isFinite(d.generated)||d.generated>Date.now()||!Array.isArray(d.games)||
       !d.games.every(g=>Number.isFinite(g?.start)&&Array.isArray(g.lines)&&g.lines.every(r=>
         typeof r?.period==='string'&&typeof r.label==='string'&&Number.isFinite(r.at)&&Number.isInteger(r.price)&&
         Math.abs(r.price)>=100&&Math.abs(r.price)<100000&&g.start<r.at&&r.at<=d.generated)))throw Error('invalid');
    feed=d;
    if(typeof Finder!=='undefined')Finder.odds(d);
  }catch(error){
    if(id!==request)return;
    problem=error.message==='404'?'No published '+league+' snapshot found. Use Request new odds for a manual batch.':
      'UNAVAILABLE · Could not verify the published snapshot. Retry Check snapshot before requesting more odds.';
  }finally{
    if(id===request){
      checked=true;el('check').disabled=false;
      const prev=el('period').value;periods();el('period').value=prev;if(el('period').selectedIndex<0)el('period').selectedIndex=0;
      render();
    }
  }
};
el('league').onchange=()=>{
  request++;if(typeof Finder!=='undefined')Finder.reset(el('league').value,request,true);
  clearTimeout(scoreTimer);el('check').disabled=false;
  el('search').value='';el('kind').value='';
  checked=false;feed=null;periods();render();el('scores').replaceChildren();
  el('message').textContent='Tap Check snapshot for this sport.';
};
el('kind').onchange=el('period').onchange=el('search').oninput=render;
document.addEventListener('visibilitychange',render);
periods();
