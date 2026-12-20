'use strict';
const el=id=>document.getElementById(id);
const paths={NBA:'basketball/nba',NFL:'football/nfl',NHL:'hockey/nhl',MLB:'baseball/mlb',WNBA:'basketball/wnba',NCAAB:'basketball/mens-college-basketball',NCAAW:'basketball/womens-college-basketball',NCAAF:'football/college-football',UFC:'mma/ufc',PFL:'mma/pfl'};
for(const league of Object.keys(paths))el('league').add(new Option(league,league));
const time=t=>new Date(t).toLocaleTimeString('en-US',{timeZone:'America/New_York'})+' ET';
function add(parent,tag,label){
  const item=document.createElement(tag);item.textContent=label;parent.append(item);return item;
}
let feed,timer,checked;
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
  if(!feed){if(checked)add(box,'p','UNAVAILABLE · No readable Live publication for this league.');return}
  add(box,'p','Last provider check · '+time(feed.generated));
  let next=Infinity,count=0;
  for(const game of feed.games){
    let card;
    for(const row of game.lines){
      const expiry=row.at+120000;
      if(!(game.start<row.at&&row.at<=feed.generated&&expiry>now)||!Number.isInteger(row.price)||Math.abs(row.price)<100)continue;
      if(period&&period!==row.period||kind&&kind!==row.kind||!(game.title+' '+row.book+' '+row.label).toLowerCase().includes(query))continue;
      if(!card){card=add(box,'article','');add(card,'h2',game.title)}
      add(card,'p',row.period.toUpperCase()+' · '+row.label);
      add(card,'b',(row.price>0?'+':'')+row.price+' · '+row.book);
      add(card,'small',' · '+time(row.at));
      count++;next=Math.min(next,expiry);
    }
  }
  if(!count)add(box,'p',now-feed.generated>=120000?'EXPIRED · Request a new snapshot to verify prices.':'UNAVAILABLE · No recent quotes matching these filters.');
  if(Number.isFinite(next))timer=setTimeout(render,Math.max(1,next-Date.now()));
}
async function read(url){
  const res=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(9000)});
  if(!res.ok)throw Error('Unavailable');
  return res.json();
}
el('check').onclick=async()=>{
  const league=el('league').value;
  el('check').disabled=el('league').disabled=true;
  el('scores').replaceChildren();el('message').textContent='Checking published data…';
  feed=null;checked=false;render();
  const [score,odds]=await Promise.allSettled([
    read('https://site.api.espn.com/apis/site/v2/sports/'+paths[league]+'/scoreboard?limit=300'+(league.startsWith('NCAA')?'&groups='+(league==='NCAAF'?'80':'50'):'')),
    read('https://raw.githubusercontent.com/Donovan1019/kennys-sports-lab-mobile/main/feed/live/'+league+'.json?t='+Date.now())
  ]);
  try{
    const games=score.value?.events?.filter(e=>e.status?.type?.state==='in');
    el('message').textContent='ESPN · Checked '+time(Date.now())+' · '+(games?games.length+' in progress':'Scores unavailable');
    for(const g of games||[]){
      const card=add(el('scores'),'article','');
      add(card,'b',g.status.type.shortDetail||'In progress');
      add(card,'h2',g.name);
      for(const t of g.competitions?.[0]?.competitors||[])if(t.team)add(card,'p',t.team.displayName+' · '+(t.score??'—'));
    }
    const d=odds.value;
    if(d?.league===league&&Number.isFinite(d.generated)&&d.generated<=Date.now()&&Array.isArray(d.games)&&d.games.every(g=>Array.isArray(g.lines)&&g.lines.every(r=>typeof r?.period==='string'&&Number.isFinite(r.at))))feed=d;
  }finally{
    checked=true;el('league').disabled=el('check').disabled=false;
    const prev=el('period').value;periods();el('period').value=prev;if(el('period').selectedIndex<0)el('period').selectedIndex=0;
    render();
  }
};
el('league').onchange=()=>{
  checked=false;feed=null;periods();render();el('scores').replaceChildren();
  el('message').textContent='Tap Check snapshot for this sport.';
};
el('kind').onchange=el('period').onchange=el('search').oninput=render;
document.addEventListener('visibilitychange',render);
periods();
