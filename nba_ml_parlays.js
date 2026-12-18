(()=>{'use strict';
const status=document.getElementById('nba-ml-status'),out=document.getElementById('nba-ml-cards');if(!out)return;
const odds=p=>p<0?(-p)/(-p+100):100/(p+100);
const decimalPrice=price=>price<0?1+100/-price:1+price/100;
const estimatedEV=(prob,price)=>prob*decimalPrice(price)-1;
const american=p=>p>=.5?'-'+Math.round(100*p/(1-p)):'+'+Math.round(100*(1-p)/p);
const dateET=d=>(()=>{const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(d));const get=k=>parts.find(x=>x.type===k).value;return get('year')+'-'+get('month')+'-'+get('day')})();

const node=(tag,value)=>{const n=document.createElement(tag);n.textContent=value;return n};
async function showPaperSandbox(){
 try{
  const response=await fetch('./feed/nba_ml_simulation_audit.json?paper='+Date.now(),{cache:'no-store'});
  if(!response.ok)return;
  const audit=await response.json();
  if(!Array.isArray(audit.games)||!audit.games.length)return;
  const published=Date.parse(audit.generated_at);
  out.append(node('h3','Archived NBA ML parlay sandbox · PAPER TEST ONLY'));
  out.append(node('p','Historical snapshot: '+(Number.isFinite(published)?new Date(published).toLocaleString('en-US',{timeZone:'America/New_York',dateStyle:'medium',timeStyle:'short'}):'unknown')+'. These are NOT current odds, active games, executable bets, or recommended picks.'));
  const byBook=new Map();
  for(const g of audit.games){
   if(!g.event_id||!g.bookmaker||!g.team||!Number.isFinite(g.model_probability)||g.model_probability<.60||!Number.isFinite(g.price)||g.price>=0||g.market_divergence_flag===true)continue;
   const k=g.bookmaker;const group=byBook.get(k)||new Map();
   const previous=group.get(String(g.event_id));
   if(!previous||g.model_probability>previous.model_probability)group.set(String(g.event_id),g);
   byBook.set(k,group);
  }
  let rendered=0;
  for(const n of [2,3,4,5]){
   const options=[...byBook].map(([book,group])=>({book,legs:[...group.values()].sort((a,b)=>b.model_probability-a.model_probability).slice(0,n)})).filter(x=>x.legs.length===n&&new Set(x.legs.map(g=>g.team)).size===n);
   options.sort((a,b)=>b.legs.reduce((v,g)=>v*g.model_probability,1)-a.legs.reduce((v,g)=>v*g.model_probability,1));
   if(!options.length)continue;
   const {book,legs}=options[0];const card=node('section','');card.style.cssText='border:1px solid #415641;border-radius:12px;padding:14px;margin:12px 0;background:#131d16';
   card.append(node('h4',n+'-leg · '+book+' · ARCHIVED PAPER SCENARIO'));
   const ul=node('ul','');for(const g of legs)ul.append(node('li',g.team+' ML · historical '+(g.price>0?'+':'')+g.price+' · model '+(100*g.model_probability).toFixed(1)+'%'));
   card.append(ul);const joint=legs.reduce((v,g)=>v*g.model_probability,1);
   card.append(node('p','Independent-model joint probability: '+(joint*100).toFixed(1)+'% · illustrative only; correlation unverified.'));
   card.append(node('p','NOT BET ELIGIBLE · archived prices · injury/lineup verification unavailable · executable combined odds unavailable.'));
   out.append(card);rendered++;
  }
  if(!rendered)out.append(node('p','No archived favorite-only paper parlay meets the model probability and market-divergence safeguards. No combination is fabricated.'));
 }catch(_){out.append(node('p','Archived paper scenarios unavailable.'))}
}
const windowMs=15*60000;
const timestamp=value=>typeof value==='string'&&/(?:Z|[+-]\d\d:\d\d)$/.test(value)?Date.parse(value):NaN;
const recent=t=>t<=Date.now()&&Date.now()-t<=windowMs;
let expiry, pending=false;
async function refresh(){
 if(pending)return;
 pending=true;
 clearTimeout(expiry);
 out.replaceChildren();status.textContent='Loading NBA moneyline research…';const today=dateET(Date.now());
 try{
 const resp=await fetch('./feed/basketball_nba.json?ml='+Date.now(),{cache:'no-store'});if(!resp.ok)throw Error('NBA odds feed HTTP '+resp.status);
 const data=await resp.json();if(data.sport!=='basketball_nba'||!Array.isArray(data.odds))throw Error('NBA odds feed schema mismatch: sport='+String(data.sport)+'; odds array='+String(Array.isArray(data.odds)));if(data.status!=='ok'||!['sportsgameodds-v2','the-odds-api-v4'].includes(data.source))throw Error('Unverified NBA prices');
 const rows=data.odds.filter(r=>r&&r.market==='h2h'&&!r.player&&r.point==null&&
   (!r.sport||r.sport===data.sport)&&['draftkings','fanduel','betmgm'].includes(r.bookmaker)&&
   Number.isInteger(r.price)&&Math.abs(r.price)>=100&&Math.abs(r.price)<100000&&
   typeof r.event==='string'&&Number.isFinite(timestamp(r.commence_time)));
 const feedAge=timestamp(data.fetched_at);
 if(!recent(feedAge)){const age=Number.isFinite(feedAge)?Math.round((Date.now()-feedAge)/60000):null;status.textContent='NBA ML PARLAYS · ODDS FEED STALE · NOT BET ELIGIBLE';out.append(node('p','Last published sportsbook snapshot: '+(Number.isFinite(feedAge)?new Date(feedAge).toLocaleString('en-US',{timeZone:'America/New_York',year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'}):'timestamp missing')+(age===null?'':' · '+age+' minutes old')+'.'));const scheduled=new Map();for(const r of rows){if(r.market!=='h2h'||!r.event_id||!r.commence_time||Date.parse(r.commence_time)<=Date.now())continue;const key=String(r.event_id);if(!scheduled.has(key))scheduled.set(key,r)}if(scheduled.size){out.append(node('p','Previously captured upcoming games (schedule reference only; prices are stale):'));const ul=node('ul','');for(const r of [...scheduled.values()].sort((a,b)=>Date.parse(a.commence_time)-Date.parse(b.commence_time)).slice(0,20))ul.append(node('li',String(r.event||r.event_id)+' · '+new Date(r.commence_time).toLocaleString('en-US',{timeZone:'America/New_York',weekday:'short',hour:'numeric',minute:'2-digit',timeZoneName:'short'})));out.append(ul)}else out.append(node('p','No upcoming games in the last published snapshot.'));out.append(node('p','No live picks or parlays are issued from stale odds. Reloading this page cannot refresh the upstream sportsbook feed.'));await showPaperSandbox();return;}
 // Always show verified current pregame prices independently of parlay certification.
 // A refreshed odds feed does not certify the model, simulations or a parlay quote.
 const current=new Map();
 for(const r of rows){
  if(r.market!=='h2h'||!r.event_id||!r.bookmaker||!r.selection||!Number.isFinite(Number(r.price))||Number(r.price)===0)continue;
  const tip=Date.parse(r.commence_time),updated=Date.parse(r.updated_at);
  if(!Number.isFinite(tip)||tip<=Date.now()||tip-Date.now()>48*3600000||!Number.isFinite(updated)||updated>feedAge||!recent(timestamp(r.updated_at)))continue;
  const key=String(r.event_id)+'|'+String(r.bookmaker),group=current.get(key)||[];
  group.push(r);current.set(key,group);
 }
 const paired=[...current.values()].filter(group=>{
   if(group.length!==2||group[0].event!==group[1].event||
      timestamp(group[0].commence_time)!==timestamp(group[1].commence_time))return false;
   const names=group[0].event.split(' @ ');
   return names.length===2&&names[0]!==names[1]&&names.every(t=>t.trim()&&group.some(r=>r.selection===t));
 }).sort((a,b)=>Date.parse(a[0].commence_time)-Date.parse(b[0].commence_time));
 const prices=paired.flat();
 let until=Math.min(feedAge+windowMs,...prices.flatMap(r=>[timestamp(r.updated_at)+windowMs,timestamp(r.commence_time)]));
 function scheduleExpiry(){
   clearTimeout(expiry);
   expiry=setTimeout(()=>{out.replaceChildren();status.textContent='Checking updated prices…';refresh()},Math.max(10,until-Date.now()+1));
 }
 if(prices.length)scheduleExpiry();
 out.append(node('h3','Current NBA moneylines · verified sportsbook snapshot'));
 out.append(node('p','Published '+new Date(feedAge).toLocaleString('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'})+' · '+paired.length+' two-sided same-book game quotes. Prices are informational; not certified picks or executable parlay quotes.'));
 if(!paired.length)out.append(node('p','No current pregame two-sided sportsbook moneylines remain in this snapshot.'));
 for(const group of paired.slice(0,24)){
  const card=node('section','');card.style.cssText='border:1px solid #415641;border-radius:10px;padding:12px;margin:9px 0;background:#131d16';
  card.append(node('h4',String(group[0].event)+' · '+group[0].bookmaker));
  card.append(node('p',new Date(group[0].commence_time).toLocaleString('en-US',{timeZone:'America/New_York',weekday:'short',hour:'numeric',minute:'2-digit',timeZoneName:'short'})));
  const ul=node('ul','');for(const r of group)ul.append(node('li',String(r.selection)+' ML · '+(Number(r.price)>0?'+':'')+Number(r.price)));card.append(ul);
  card.append(node('p','CURRENT ODDS ONLY · model edge and parlay certification not verified'));out.append(card);
 }
 const readinessResponse=await fetch('./feed/nba_ml_betting_readiness.json?ml='+Date.now(),{cache:'no-store'});
 if(!readinessResponse.ok)throw Error('NBA moneyline readiness report unavailable; fail closed');
 const readiness=await readinessResponse.json();
 const required=['odds_fresh','model_fresh_and_calibrated','schedule_evidence_fresh','pregame_odds_archiving_active','historical_pregame_odds_backtest','closing_line_value_verified','injury_lineup_rest_confirmed','executable_same_book_parlay_quote','correlation_stress_test_verified'];
 const ready=recent(timestamp(readiness.checked_at))&&readiness.status==='bet_eligible'&&required.every(k=>readiness.checks?.[k]===true);
 if(!ready){
 status.textContent='NBA ML PARLAYS · NO BET-CERTIFIED PARLAY';
 out.append(node('p','Research mode · no bet-certified parlays. Simulation data below is unverified and is not a betting recommendation.'));
 const outstanding=required.filter(k=>readiness.checks?.[k]!==true);
 const details=document.createElement('details');details.className='nba-ml-certification-details';
 const summary=node('summary','Certification details · '+outstanding.length+' outstanding checks · tap to expand');
 details.append(summary);
 const labels={historical_pregame_odds_backtest:'Historical odds backtest',closing_line_value_verified:'Closing-line value',injury_lineup_rest_confirmed:'Injuries, lineups and rest',executable_same_book_parlay_quote:'Same-book parlay quote',correlation_stress_test_verified:'Correlation stress validation'};
 const list=node('ul','');
 for(const key of outstanding){const info=readiness.check_details?.[key];list.append(node('li',(labels[key]||key)+' — '+(info?.reason||'Not independently verified')));}
 details.append(list);
 if(readiness.checked_at){const checked=Date.parse(readiness.checked_at);if(Number.isFinite(checked))details.append(node('p','Audit: '+new Date(checked).toLocaleString('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'})));}
 if(readiness.reason)details.append(node('p','Readiness: '+String(readiness.reason)));
 out.append(details);
 if(readiness.research_warning?.status==='RESEARCH_ONLY'){
  const w=readiness.research_warning;
  if(Number.isFinite(w.paper_roi)&&Number.isInteger(w.paper_selected_events)&&w.paper_selected_events>0)
   out.append(node('p','HISTORICAL RISK · '+w.paper_selected_events+' retrospective paper events · '+(w.paper_roi*100).toFixed(1)+'% hypothetical ROI. Not executed bets or a forward test.'));
 }
 try{
  const auditResponse=await fetch('./feed/nba_ml_simulation_audit.json?ml='+Date.now(),{cache:'no-store'});
  if(auditResponse.ok){
   const audit=await auditResponse.json(),age=Date.now()-Date.parse(audit.generated_at);
   if(Number.isFinite(age)&&age>=0&&age<=windowMs&&audit.status==='simulated_not_bet_eligible'&&
      timestamp(audit.odds_fetched_at)===feedAge&&recent(timestamp(audit.model_generated_at))&&
      Array.isArray(audit.games)&&Array.isArray(audit.parlays)){
    until=Math.min(until,timestamp(audit.model_generated_at)+windowMs);
    scheduleExpiry();
    const matched=audit.games.filter(g=>g&&prices.some(r=>r.event_id===g.event_id&&r.selection===g.team&&
      r.bookmaker===g.bookmaker&&r.price===g.price&&r.event===g.event&&
      timestamp(r.commence_time)===timestamp(g.commence_time)&&timestamp(r.updated_at)===timestamp(g.updated_at)));
    audit.games=matched;
    audit.parlays=audit.parlays.filter(p=>Array.isArray(p?.legs)&&p.legs.every(l=>matched.some(g=>
      g.event_id===l?.event_id&&g.team===l.team&&g.bookmaker===p.bookmaker)));
    out.append(node('p','MODEL SIMULATION DIAGNOSTICS · '+audit.draws+' draws · '+audit.games.length+' game-side evaluations · '+audit.parlays.length+' independent-game parlay scenarios · NOT BET ELIGIBLE.'));
    out.append(node('p','Monte Carlo samples independent model win probabilities; injury, lineup, correlation and executable quote checks remain separate. This is not a possession-level NBA simulator.'));
    // Surface the already-published parlay simulations before single-game diagnostics.
    // This is research-only; never promote an unverified scenario to a bet.
    const scenarios=Array.isArray(audit.parlays)?audit.parlays:[];
    out.append(node('h3','Conservative NBA ML scenarios · research only'));out.append(node('p','Only model-favored sides (at least 60% projected win probability), negative American odds, and a positive 3pp-stressed single-leg EV may appear here. Unverified selections are never betting recommendations.'));
    if(!scenarios.length)out.append(node('p','No simulated parlays published. No bet-certified parlays available.'));
    else{
      const shown=new Set();
      for(const p of scenarios){
        if(!Array.isArray(p.legs)||p.legs.length<2||p.legs.length>5||!p.bookmaker)continue;
        if(p.betting_eligible===true||p.executable_parlay_quote_verified===true)continue;
        const key=p.bookmaker+'|'+p.legs.length;
        if(shown.has(key))continue;
        const valid=p.legs.every(l=>l&&l.event_id&&l.team)&&new Set(p.legs.map(l=>String(l.event_id))).size===p.legs.length&&new Set(p.legs.map(l=>String(l.team).trim().toLowerCase())).size===p.legs.length;
        if(!valid)continue;
        // A high-EV longshot is not a conservative parlay. Match every leg to
        // its own same-book game-side diagnostic before showing a scenario.
        const matches=p.legs.map(l=>(audit.games||[]).find(g=>String(g.event_id)===String(l.event_id)&&g.team===l.team&&g.bookmaker===p.bookmaker));
        if(matches.some(g=>!g||!Number.isFinite(g.model_probability)||g.model_probability<0.60||!Number.isFinite(g.price)||g.price>=0||!Number.isFinite(g.stress_ev_minus_3pp)||g.stress_ev_minus_3pp<=0))continue;
        shown.add(key);
        const card=node('section','');
        card.style.cssText='border:1px solid #415641;border-radius:12px;padding:14px;margin:12px 0;background:#131d16';
        card.append(node('h4',p.legs.length+'-leg · '+p.bookmaker+' · UNVERIFIED'));
        const legList=node('ul','');
        for(const leg of p.legs){
          const match=(audit.games||[]).find(g=>String(g.event_id)===String(leg.event_id)&&g.team===leg.team&&g.bookmaker===p.bookmaker);
          legList.append(node('li',leg.team+' ML'+(match&&Number.isFinite(match.price)?' · '+(match.price>0?'+':'')+match.price:' · price unavailable')));
        }
        card.append(legList);
        if(Number.isFinite(p.independent_mc_probability))card.append(node('p','10,000-draw independent-game Monte Carlo: '+(100*p.independent_mc_probability).toFixed(1)+'%'));
        if(Number.isFinite(p.stress_probability_minus_3pp))card.append(node('p','3pp per-leg stress probability: '+(100*p.stress_probability_minus_3pp).toFixed(1)+'%'));
        card.append(node('p','Combined executable sportsbook odds: UNAVAILABLE · correlation: UNVERIFIED · NOT BET ELIGIBLE'));
        out.append(card);
      }
      if(!shown.size){out.append(node('p','No conservative parlay scenarios passed all probability, favorite-price, and stressed-EV screens. Showing separate paper-testing examples, if available; these are not recommended bets.'));await showPaperSandbox();}
    }
    const researchGames=new Map();
    for(const g of audit.games||[]){
      if(!g.event_id||!g.team||!Number.isFinite(g.model_probability)||!Number.isFinite(g.mc_probability))continue;
      const key=String(g.event_id),arr=researchGames.get(key)||[];
      arr.push(g);researchGames.set(key,arr);
    }
    const winners=[];
    for(const group of researchGames.values()){
      const distinct=new Map();
      for(const g of group){
        const prior=distinct.get(g.team);
        if(!prior||decimalPrice(g.price)>decimalPrice(prior.price))distinct.set(g.team,g);
      }
      const sorted=[...distinct.values()].sort((a,b)=>b.model_probability-a.model_probability);
      if(sorted.length<2||sorted[0].team===sorted[1].team)continue;
      const best=sorted[0];
      if(best.model_probability<=0.5)continue;
      winners.push(best);
    }
    winners.sort((a,b)=>b.model_probability-a.model_probability);
    if(winners.length){
      out.append(node('h3','Projected game winners · research only'));
      const winnerList=node('ul','');
      for(const g of winners.slice(0,12))
        winnerList.append(node('li',g.team+' · model '+(g.model_probability*100).toFixed(1)+'% · Monte Carlo '+(g.mc_probability*100).toFixed(1)+'% · '+g.bookmaker+' '+(g.price>0?'+':'')+g.price+' · UNVERIFIED'));
      out.append(winnerList);
    }else out.append(node('p','Projected game winners unavailable: no valid paired model game sides.'));
    const ul=node('ul','');
    for(const g of audit.games.filter(x=>x.single_leg_ev>0).sort((a,b)=>b.single_leg_ev-a.single_leg_ev).slice(0,10))
     ul.append(node('li',g.team+' · '+g.bookmaker+' '+(g.price>0?'+':'')+g.price+' · model '+(100*g.model_probability).toFixed(1)+'% · MC '+(100*g.mc_probability).toFixed(1)+'% · indicative single-leg EV '+(100*g.single_leg_ev).toFixed(1)+'% · 3pp stress EV '+(100*g.stress_ev_minus_3pp).toFixed(1)+'% · UNVERIFIED'));
    if(ul.children.length){out.append(node('h3','NBA ML research · model simulations (not picks)'));out.append(ul)}
    else out.append(node('p','No positive-EV simulation research rows available.'));
   }else{out.append(node('p','Current simulation audit missing or stale. Showing archived paper-test data only.'));await showPaperSandbox();}
  }
 }catch(_){out.append(node('p','Current simulation audit unavailable. Showing archived paper-test data if present.'));await showPaperSandbox()}
 return;
}
 const now=Date.now();const games=new Map();
 let model=new Map(),modelState='UNAVAILABLE';
 try{
  const mr=await fetch('./feed/nba_ml_predictions.json?ml='+Date.now(),{cache:'no-store'});
  if(mr.ok){const m=await mr.json();const age=Date.parse(m.generated_at);
   if(m.status==='validated'&&m.sport==='basketball_nba'&&m.calibration_passed===true&&Number.isFinite(age)&&age<=now&&now-age<=windowMs&&Array.isArray(m.predictions)){
    for(const p of m.predictions){if(!p.event_id||!p.team||!Number.isFinite(p.win_probability)||p.win_probability<=0||p.win_probability>=1||p.date_et!==today||
     !prices.some(r=>r.event_id===p.event_id&&r.event===p.event&&r.selection===p.team&&timestamp(r.commence_time)===timestamp(p.commence_time)))continue;model.set(String(p.event_id)+'|'+String(p.team),p.win_probability)}
    modelState=model.size?'VALIDATED':'UNAVAILABLE';
   }
  }
 }catch(_){modelState='UNAVAILABLE'}

 for(const r of prices){if(r.market!=='h2h'||!r.event_id||!r.bookmaker||!r.selection||!Number.isFinite(Number(r.price))||Number(r.price)===0)continue;
 const tip=Date.parse(r.commence_time);const updated=Date.parse(r.updated_at);if(!Number.isFinite(tip)||tip<=now||(tip-now)>48*60*60000||!Number.isFinite(updated)||updated>now||now-updated>windowMs)continue;
 const key=String(r.event_id),group=games.get(key)||[];group.push(r);games.set(key,group);
 }
 const choices=[];const simulations=10000;const seeded=(seed)=>()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
 for(const [id,group] of games){const books=new Map();for(const r of group){const k=String(r.bookmaker);const a=books.get(k)||[];a.push(r);books.set(k,a)}
 for(const [book,rs] of books){const sides=new Map();for(const r of rs)sides.set(String(r.selection),r);if(sides.size!==2)continue;const pair=[...sides.values()];if(pair.some(r=>r.event!==group[0].event))continue;const expected=String(group[0].event||'').split(' @ ');if(expected.length!==2||!pair.every(r=>expected.includes(String(r.selection))))continue;const duplicateSelection=rs.some(r=>rs.filter(x=>x.selection===r.selection).length>1);if(duplicateSelection)continue;const a=odds(Number(pair[0].price)),b=odds(Number(pair[1].price)),sum=a+b;if(sum<1||sum>1.2)continue;
 for(const r of pair){const p=odds(Number(r.price))/sum;const mp=model.get(id+'|'+String(r.selection));const candidate={id,team:r.selection,book,price:Number(r.price),p,mp,ev:Number.isFinite(mp)?estimatedEV(mp,Number(r.price)):null,tip:r.commence_time};choices.push(candidate)}}
 }
 choices.sort((a,b)=>b.p-a.p);
 status.textContent='NBA ML Parlays · '+today+' ET · '+games.size+' games with fresh two-sided quotes · Independent model: '+modelState+' · BETTING READINESS: NOT VERIFIED.';
 for(const [label,n] of [['Safer two-leg',2],['Balanced three-leg',3],['Four-leg',4],['Five-leg',5]]){
 const card=node('section','');card.style.cssText='border:1px solid #415641;border-radius:12px;padding:14px;margin:12px 0;background:#131d16';card.append(node('h3',label));
 const byBook=new Map();for(const choice of choices){const group=byBook.get(choice.book)||[];group.push(choice);byBook.set(choice.book,group)}for(const group of byBook.values()){group.sort((a,b)=>{return (b.ev??-Infinity)-(a.ev??-Infinity)||b.p-a.p});const seen=new Set();for(let i=0;i<group.length;){if(seen.has(group[i].id)||seen.has(group[i].team))group.splice(i,1);else{seen.add(group[i].id);seen.add(group[i].team);i++}}}const eligibleBooks=[...byBook.entries()].filter(([,group])=>group.filter(l=>Number.isFinite(l.ev)&&l.ev>0).length>=n).map(([book,group])=>[book,group.filter(l=>Number.isFinite(l.ev)&&l.ev>0)]).sort((a,b)=>{const score=g=>g.slice(0,n).reduce((v,l)=>v*decimalPrice(l.price)*l.mp,1);return score(b[1])-score(a[1])});const legs=eligibleBooks.length?eligibleBooks[0][1].slice(0,n):[];if(legs.length<n){card.append(node('p','UNAVAILABLE — insufficient positive-model-EV games quoted by the SAME sportsbook; no fallback to market-only picks'));out.append(card);continue}
 const ul=document.createElement('ul');let joint=1,decimal=1;const books=new Set(legs.map(x=>x.book));for(const l of legs){joint*=l.p;decimal*=l.price<0?1+100/-l.price:1+l.price/100;ul.append(node('li',l.team+' ML · '+l.book+' '+(l.price>0?'+':'')+l.price+' · model '+(100*l.mp).toFixed(1)+'% · no-vig '+(100*l.p).toFixed(1)+'% · single-leg EV '+(100*l.ev).toFixed(1)+'%'))}card.append(ul);
 const modelPs=legs.map(l=>model.get(l.id+'|'+l.team));const hasModel=modelPs.every(p=>Number.isFinite(p)&&p>0&&p<1);const rand=seeded(2166136261+n);let successes=0;for(let i=0;i<simulations;i++){if(legs.every((l,k)=>rand()<(hasModel?modelPs[k]:l.p)))successes++}const mc=successes/simulations;const se=Math.sqrt(mc*(1-mc)/simulations);
 card.append(node('p',hasModel?'10,000-draw independently calibrated model Monte Carlo: '+(mc*100).toFixed(2)+'% (95% simulation interval ±'+(196*se).toFixed(2)+' percentage points; assumes independent games, correlation unverified).':'10,000-draw independent-market Monte Carlo: '+(mc*100).toFixed(2)+'% (market-implied probabilities only; NOT an independently calibrated forecast).'));
 card.append(node('p',hasModel?'Illustrative model EV (UNVERIFIED parlay quote): '+((modelPs.reduce((a,b)=>a*b,1)*decimal-1)*100).toFixed(1)+'% · NOT BET ELIGIBLE until executable parlay odds and correlation are verified.':'Model EV: UNAVAILABLE · requires independently validated probabilities and executable same-book parlay prices.'));
 card.append(node('p','Diamond grade: UNVERIFIED · injury, lineup, rest, historical price backtest, correlation and executable pricing checks not complete.'));
 card.append(node('p',books.size===1?'All legs quoted at '+[...books][0]+'; combined odds are mathematical only, not a verified parlay offer.':'MIXED BOOKMAKERS — combined quoted odds are NOT a purchasable parlay.'));card.append(node('p','Illustrative independent-market product: '+(joint*100).toFixed(1)+'% · fair '+american(joint)+' · combined quoted '+american(1/decimal)+'. NOT a calibrated model probability, EV or verified sportsbook parlay quote.'));
 card.append(node('p','RESEARCH ONLY · positive estimated single-leg EV is not verified profit; no confirmed injury/lineup feed, closing-line backtest, correlated outcomes or executable sportsbook parlay quote.'));out.append(card);
 }
 if(!choices.length)out.append(node('p','No eligible same-day moneylines. Fresh paired bookmaker odds are required; no fabricated picks.'));
 }catch(err){status.textContent='LIVE NBA PARLAYS UNAVAILABLE — '+err.message;out.append(node('p','No live parlay recommendations without a valid odds feed. Archived paper-test scenarios follow, if available.'));await showPaperSandbox()}
 finally{pending=false}
}
document.getElementById('nba-ml-refresh')?.addEventListener('click',refresh);refresh();
})();