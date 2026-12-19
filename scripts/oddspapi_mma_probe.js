'use strict';
// Diagnostic only. No odds, account payloads, keys or participant data are exported.
const fs=require('node:fs');
const {setTimeout:sleep}=require('node:timers/promises');
const read=path=>JSON.parse(fs.readFileSync(path,'utf8'));
const day=ms=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(ms));
const norm=n=>String(n||'').replace(/^([^,]+),\s*(.+)$/,'$2 $1').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
function pair(names){
 const sides=names.map(norm);
 return sides.length===2&&sides.every(Boolean)&&sides[0]!==sides[1]?sides.sort().join('|'):null;
}
function targets(now=Date.now()){
 const u=read('feed/ufc_research.json').fights
   .filter(f=>Date.parse(f.start_time)>now).sort((a,b)=>Date.parse(a.start_time)-Date.parse(b.start_time));
 const p=read('data/pfl/events.json').events
   .filter(e=>['scheduled','in_progress','live'].includes(e.status)&&e.date>=day(now)).sort((a,b)=>a.date.localeCompare(b.date));
 const results=[];
 if(u.length){
  const date=day(Date.parse(u[0].start_time));
  results.push({league:'UFC',date,names:u.filter(f=>day(Date.parse(f.start_time))===date).map(f=>pair([f.red,f.blue]))});
 }
 if(p.length){
  const event=p[0];
  results.push({league:'PFL',date:event.date,names:event.bouts.filter(b=>b.status==='scheduled'&&!b.winnerFighterSlug&&!b.method&&!b.resultRound).map(b=>pair(b.fighters.map(f=>f.name)))});
 }
 return results.filter(t=>t.names.length&&/^\d{4}-\d{2}-\d{2}$/.test(t.date));
}
function match(f,t,now){
 const start=Date.parse(f.startTime);
 const names=pair([f.participant1Name,f.participant2Name]);
 return Number(f.sportId)===20&&f.statusId===0&&start>now&&day(start)===t.date&&
   new RegExp('^'+t.league+'\\b','i').test(f.categoryName||f.tournamentName||'')&&
   !!names&&t.names.filter(k=>k===names).length===1&&!!f.fixtureId&&Number.isInteger(f.tournamentId);
}
function classify(m){
 if(Number(m.sportId)!==20||m.playerProp||m.outcomes?.length!==2)return null;
 return ({winner:'winner','over under rounds':'rounds','will the fight go the distance':'distance'})[String(m.marketName).toLowerCase()]||null;
}
function summarize(items,fixtures,catalog,book,now){
 const totals={returned:items.length,matched:0,active:0,markets:{},fresh:{}};
 for(const x of items){
  const f=fixtures.find(f=>f.fixtureId===x.fixtureId&&x.tournamentId===f.tournamentId&&
    Date.parse(f.startTime)===Date.parse(x.startTime)&&x.participant1Id===f.participant1Id&&x.participant2Id===f.participant2Id);
  if(!f||x.statusId!==0||Date.parse(x.startTime)<=now||x.sportId!==20)continue;
  totals.matched++;
  const b=x.bookmakerOdds?.[book];
  if(b?.bookmakerIsActive!==true||b.suspended===true)continue;
  totals.active++;
  for(const [id,market] of Object.entries(b.markets||{})){
   const def=catalog.get(id),kind=def&&classify(def);
   if(!kind||market.marketActive!==true)continue;
   const legs=def.outcomes.map(o=>market.outcomes?.[o.outcomeId]?.players?.['0']);
   if(!legs.every(p=>p?.active===true&&Number(p.price)>1&&Number.isFinite(Number(p.price))))continue;
   totals.markets[kind]=(totals.markets[kind]||0)+1;
   if(legs.every(p=>{
    const age=now-Date.parse(p.bookmakerChangedAt||p.changedAt);
    return age>=0&&age<=900000;
   }))totals.fresh[kind]=(totals.fresh[kind]||0)+1;
  }
 }
 return totals;
}
function allowed(sub,u){
 return !!(sub&&sub.is_active===true&&[null,0,'0','0.00'].includes(sub.price)&&
   u?.limit>0&&u.limit<=250&&u.remaining>=15&&sub.sport_ids?.map(Number).includes(20));
}
async function check(sub,u,request,slates=targets(),pause=sleep){
 const books=['draftkings','fanduel'].filter(k=>Object.hasOwn(sub?.bookmakers||{},k));
 const permitted=allowed(sub,u);
 console.log('MMA_ACCESS',JSON.stringify({freeGuard:permitted,books,mma:sub?.sport_ids?.map(Number).includes(20)??false}));
 if(!permitted||!books.length)return;
 let spent=0;
 async function pull(endpoint,params){
  if(spent>=5)throw Error('BOUND');
  await pause(1100);spent++;
  const r=await request(endpoint,params);
  console.log('MMA_ENDPOINT',endpoint,r.status);
  if(r.status!==200)throw Error('PROVIDER');
  if(Array.isArray(r.data))return r.data;
  if(r.data?.fixtureId)return [r.data];
  if(Array.isArray(r.data?.data))return r.data.data;
  if(r.data&&typeof r.data==='object'&&Object.values(r.data).every(v=>v?.fixtureId))return Object.values(r.data);
  throw Error('FORMAT');
 }
 try{
  const all=[];
  for(const t of slates.slice(0,2)){
   const midnight=Date.parse(t.date+'T00:00:00Z');
   const fixtures=await pull('fixtures',{sportId:20,statusId:0,from:new Date(midnight).toISOString(),to:new Date(midnight+36*3600000).toISOString()});
   const matched=fixtures.filter(f=>match(f,t,Date.now()));
   console.log('MMA_CARD',JSON.stringify({league:t.league,date:t.date,listed:t.names.length,window:fixtures.length,
     exact:matched.length,withOdds:matched.filter(x=>x.hasOdds).length}));
   all.push({t,matched});
  }
  const ids=[...new Set(all.flatMap(m=>m.matched.filter(x=>x.hasOdds).map(x=>x.tournamentId)))].slice(0,5);
  if(!ids.length)return;
  const catalog=new Map((await pull('markets',{language:'en'})).filter(x=>classify(x)).map(x=>[String(x.marketId),x]));
  console.log('MMA_MARKET_DEFINITIONS',catalog.size);
  for(const bookmaker of books){
   const items=await pull('odds-by-tournaments',{bookmaker,tournamentIds:ids.join(','),verbosity:3});
   for(const {t,matched} of all){
    const stats=summarize(items.filter(x=>matched.some(f=>f.tournamentId===x.tournamentId)),matched,catalog,bookmaker,Date.now());
    console.log('MMA_BOOK',JSON.stringify({league:t.league,bookmaker,...stats}));
   }
  }
 }catch(e){console.log('MMA_INCOMPLETE',['FORMAT','PROVIDER','BOUND'].includes(e.message)?e.message:'NETWORK_OR_SCHEMA')}
 finally{console.log('MMA_REQUESTS',spent)}
}
async function espn(){
 for(const t of targets()){
  try{
   const url='https://site.api.espn.com/apis/site/v2/sports/mma/'+t.league.toLowerCase()+'/scoreboard?dates='+t.date.replaceAll('-','');
   const response=await fetch(url,{signal:AbortSignal.timeout(18000)});
   if(!response.ok){console.log('ESPN_CARD',t.league,response.status);continue}
   const events=(await response.json()).events||[];
   const bouts=events.flatMap(e=>e.competitions||[]);
   const matched=bouts.filter(b=>{
    const names=pair((b.competitors||[]).map(c=>c.athlete?.displayName||c.displayName));
    return names&&t.names.includes(names)&&b.status?.type?.state==='pre'&&Date.parse(b.date)>Date.now();
   });
   console.log('ESPN_CARD',JSON.stringify({league:t.league,bouts:bouts.length,exactUpcoming:matched.length,
    recordPairs:matched.filter(b=>b.competitors.every(c=>c.records?.[0]?.summary)).length,
    withOdds:matched.filter(b=>b.odds?.length).length,withPairedMoneylines:matched.filter(b=>b.odds?.some(o=>[o.homeTeamOdds?.moneyLine,o.awayTeamOdds?.moneyLine].every(x=>Number.isFinite(x)&&Math.abs(x)>=100))).length}));
  }catch{console.log('ESPN_CARD',t.league,'UNAVAILABLE')}
 }
}
if(require.main===module)espn().catch(()=>{console.log('ESPN_CARD','MISSING_INPUTS');process.exitCode=1});
module.exports={allowed,match,check,summarize,targets};
