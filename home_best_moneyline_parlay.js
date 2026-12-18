/* Kenny's verified cross-sport moneyline parlay — no sportsbook-derived predictions. */
(()=>{'use strict';
const root=document.getElementById('ksl-best-ml-parlay');if(!root)return;
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const decimal=o=>o>0?1+o/100:1+100/(-o);
const american=d=>d>=2?'+'+Math.round((d-1)*100):'-'+Math.round(100/(d-1));
const age=t=>Date.now()-Date.parse(t);
const etDate=t=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(t));
const todayET=()=>etDate(Date.now());
const todayGame=r=>Number.isFinite(Date.parse(r.start_time))&&Date.parse(r.start_time)>Date.now()&&etDate(r.start_time)===todayET();
const validAmerican=n=>Number.isInteger(n)&&(n>=100||n<=-100);
const leagueName=s=>({'americanfootball_nfl':'NFL','basketball_nba':'NBA','basketball_ncaab':'NCAAB','icehockey_nhl':'NHL'}[s]||s);

const verified=r=>r&&r.market==='ML'&&r.data_status==='VERIFIED'&&r.simulation_status==='COMPLETE'&&r.price_verified===true&&Number.isInteger(r.simulations)&&r.simulations>=10000&&Number.isFinite(r.model_probability)&&r.model_probability>0&&r.model_probability<1&&validAmerican(r.odds)&&r.model_source&& !['sportsbook','implied_odds'].includes(String(r.model_source).toLowerCase())&&r.selection&&r.event&&r.sport&&r.source&&['CONFIRMED','VERIFIED'].includes(r.lineup_status)&&age(r.odds_timestamp)>=0&&age(r.odds_timestamp)<=15*60000&&age(r.model_generated_at)>=0&&age(r.model_generated_at)<=60*60000&&r.model_probability*decimal(r.odds)>1&&todayGame(r);
root.innerHTML='<div class="kml-head"><div><h2>🏆 Best Moneyline Parlay · All Sports</h2><p>Verified picks prioritized · research clearly labeled · +100 minimum · Monte Carlo</p></div><button id="kml-refresh" type="button">↻ Refresh</button></div><p id="kml-status" role="status">Checking Kenny’s model…</p><div id="kml-ticket"></div><p class="kml-note">One selection per game. Independent cross-game simulation; correlation calibration pending. Never substitute market-implied probabilities for model projections.</p>';
const status=document.getElementById('kml-status'),ticket=document.getElementById('kml-ticket'),button=document.getElementById('kml-refresh');
function best(rows){
 const unique=new Map();
 for(const r of rows.filter(verified)){const key=String(r.sport)+'|'+String(r.event).trim().toLowerCase();const old=unique.get(key)||[];old.push(r);unique.set(key,old)}
 const groups=[...unique.values()].map(a=>a.sort((x,y)=>y.model_probability*decimal(y.odds)-x.model_probability*decimal(x.odds)).slice(0,3));
 let winner=null;
 function visit(i,legs,d,p){if(legs.length>=2&&d>=2&&legs.every(r=>r.source===legs[0].source)){const ev=p*d-1;if(ev>0&&(!winner||p>winner.p+1e-9||(Math.abs(p-winner.p)<1e-9&&ev>winner.ev)))winner={legs:[...legs],d,p,ev};}
 if(i>=groups.length||legs.length>=5)return;
 visit(i+1,legs,d,p);
 for(const r of groups[i])if((!legs.length||r.source===legs[0].source)&&!legs.some(x=>x.sport===r.sport&&((x.event_id&&x.event_id===r.event_id)||x.event.split(' @ ').some(t=>r.event.split(' @ ').includes(t)))))visit(i+1,[...legs,r],d*decimal(r.odds),p*r.model_probability);
 }
 // Limit search to highest-value 9 distinct events to keep mobile responsive.
 const limited=groups.sort((a,b)=>Math.max(...b.map(r=>r.model_probability))-Math.max(...a.map(r=>r.model_probability))).slice(0,9);
 groups.length=0;groups.push(...limited);visit(0,[],1,1);return winner;
}
function simulate(legs,n=50000){let wins=0;for(let i=0;i<n;i++){let hit=true;for(const r of legs){if(Math.random()>=r.model_probability){hit=false;break}}if(hit)wins++}return {wins,n,p:wins/n}}
async function pipelineDiagnostics(){
 try{
  const response=await fetch('./feed/model_market_decisions.json?ts='+Date.now(),{cache:'no-store'});
  if(!response.ok)return 'Independent projection feed unavailable';
  const feed=await response.json();
  const stamp=Date.parse(feed.generated_at);
  if(!Number.isFinite(stamp)||Date.now()-stamp>6*3600000||stamp>Date.now())return 'Independent projection feed stale; no current certification';
  const all=(Array.isArray(feed.decisions)?feed.decisions:[]).filter(r=>todayGame(r)&&r.model_probability>0&&r.model_probability<1);
  const games=new Set(all.map(r=>r.sport+'|'+(r.event_id||r.event)));
  const leagues=[...new Set(all.map(r=>leagueName(r.sport)))].join(', ');
  const reasons=new Map();
  for(const r of all){
   const reason=r.reason||r.bet_status||'Not certified';
   reasons.set(reason,(reasons.get(reason)||0)+1);
  }
  const top=[...reasons.entries()].sort((a,b)=>b[1]-a[1]).slice(0,3).map(([reason,count])=>count+' '+reason).join('; ');
  return games.size+' games / '+all.length+' quotes on today’s slate ('+(leagues||'none')+'). '+(top||'No independent model projections for today')+'. Research comparisons are not betting-certified.';
 }catch{return 'Independent projection diagnostics unavailable'}
}
async function refresh(){
 button.disabled=true;status.textContent='Today · '+todayET()+' ET · loading verified Kenny’s model feed…';ticket.replaceChildren();
 try{const response=await fetch('./data/market_edges.json?ts='+Date.now(),{cache:'no-store'});if(!response.ok)throw Error('Verified feed unavailable');const payload=await response.json(),rows=Array.isArray(payload)?payload:payload.edges;
 if(!Array.isArray(rows))throw Error('Invalid verified market feed');
 const elapsed=age(payload.generated_at);
 if(!(elapsed>=0&&elapsed<=900000)){
   status.textContent='UNAVAILABLE · The verified parlay feed is missing a current timestamp.';
   ticket.textContent=await pipelineDiagnostics();return;
 }
 const eligible=payload.status==='VERIFIED'?rows.filter(verified):[],pick=best(eligible);
 if(!pick){status.textContent='TODAY '+todayET()+' ET · NO VERIFIED PARLAY — '+(payload.reason||'No qualifying +100 moneyline combination with verified lineups and prices')+'. '+(Number.isInteger(payload.quote_contracts)?payload.quote_contracts+' book prices · '+payload.model_contracts+' certified model entries.':'');ticket.innerHTML='<p class="kml-note">'+esc(await pipelineDiagnostics())+'</p>';return}
 ticket.dataset.until=Math.min(Date.parse(payload.generated_at)+900000,...pick.legs.flatMap(r=>[Date.parse(r.odds_timestamp)+900000,Date.parse(r.model_generated_at)+3600000,Date.parse(r.start_time)]));
 const mc=simulate(pick.legs),simEV=mc.p*pick.d-1;
 status.textContent='TODAY '+todayET()+' ET · COMPLETE · '+mc.n.toLocaleString()+' Monte Carlo trials · '+pick.legs.length+' verified legs';
 ticket.innerHTML='<div class="kml-summary"><strong>'+american(pick.d)+'</strong><span>Simulated win '+(mc.p*100).toFixed(1)+'%</span><span>Model fair '+american(1/pick.p)+'</span><span>Simulated EV '+(simEV*100).toFixed(1)+'%</span></div>'+
 pick.legs.map(r=>'<div class="kml-leg"><b>'+esc(r.selection)+'</b><span>'+esc(leagueName(r.sport))+' · '+esc(r.event)+' · '+esc(new Date(r.start_time).toLocaleTimeString('en-US',{timeZone:'America/New_York',hour:'numeric',minute:'2-digit'}))+' ET'+'</span><span>'+esc(r.source)+' · '+esc(r.odds>0?'+'+r.odds:r.odds)+' · Kenny’s '+(r.model_probability*100).toFixed(1)+'% · '+r.simulations.toLocaleString()+' source simulations</span></div>').join('')+
 '<div class="kml-stake"><label>Stake $ <input id="kml-stake" type="number" min="1" value="25"></label><span id="kml-return"></span></div><small>Monte Carlo 95% sampling margin ±'+(196*Math.sqrt(mc.p*(1-mc.p)/mc.n)).toFixed(2)+' percentage points · independently sampled games · updated '+new Date().toLocaleTimeString()+'</small>';
 const stake=document.getElementById('kml-stake'),out=document.getElementById('kml-return');const calc=()=>{const x=Math.max(0,Number(stake.value)||0);out.textContent='Return $'+(x*pick.d).toFixed(2)+' · Profit $'+(x*(pick.d-1)).toFixed(2)};stake.addEventListener('input',calc);calc();
 }catch(e){status.textContent='UNAVAILABLE — '+String(e.message||'Verified feed could not be loaded');}
 finally{button.disabled=false}
}
button.addEventListener('click',refresh);
function expire(){
 if(ticket.querySelector('.kml-leg') && Date.now()>=Number(ticket.dataset.until)){
   ticket.replaceChildren();status.textContent='UNAVAILABLE · This ticket expired. Refresh to check current prices.';
 }
}
setInterval(expire,10000);document.addEventListener('visibilitychange',expire);refresh();
})();