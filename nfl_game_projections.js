/* Game-level NFL projections integrated inside Player Projections. No synthetic bookmaker lines. */
(()=>{'use strict';const clean=x=>String(x||'').toLowerCase().replace(/[^a-z0-9]/g,'');
const isRegular=x=>{const d=new Date(x.date);return Number(x.season_type)===2&&Number.isFinite(d.getTime())&&d.getTime()<Date.now()};
const history=(t,kickoff)=>{const cutoff=Math.min(Date.now(),Date.parse(kickoff));return (t?.score_history||[]).filter(x=>isRegular(x)&&Date.parse(x.date)<cutoff&&Number.isFinite(Number(x.scored))&&Number.isFinite(Number(x.allowed))&&Number(x.scored)>=0&&Number(x.allowed)>=0).sort((a,b)=>Date.parse(b.date)-Date.parse(a.date)).slice(0,12)};
const mean=x=>x.reduce((a,b)=>a+b,0)/x.length;
const seedRand=key=>{let state=Array.from(key).reduce((h,c)=>(Math.imul(h,1664525)+c.charCodeAt(0)+1013904223)>>>0,2166136261)||1;return()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return (state+.5)/4294967296}};
const pct=(x,p)=>x[Math.max(0,Math.min(x.length-1,Math.floor(p*(x.length-1))))];
function simulation(g){const away=g.teams?.find(t=>clean(t.team)===clean(g.away)),home=g.teams?.find(t=>clean(t.team)===clean(g.home));const ah=history(away,g.commence_time),hh=history(home,g.commence_time);if(ah.length<6||hh.length<6)return null;
const af=mean(ah.map(x=>Number(x.scored))),aa=mean(ah.map(x=>Number(x.allowed))),hf=mean(hh.map(x=>Number(x.scored))),ha=mean(hh.map(x=>Number(x.allowed)));
const aMean=(af+ha)/2,hMean=(hf+aa)/2;
const rand=seedRand(g.event_id||g.event),draws=[];let aWins=0,hWins=0,ties=0;
for(let i=0;i<10000;i++){const ar=ah[Math.floor(rand()*ah.length)],hr=hh[Math.floor(rand()*hh.length)];const as=Math.max(0,aMean+.5*(Number(ar.scored)-af)+.5*(Number(hr.allowed)-ha));const hs=Math.max(0,hMean+.5*(Number(hr.scored)-hf)+.5*(Number(ar.allowed)-aa));draws.push({away:as,home:hs,total:as+hs,margin:hs-as});if(hs>as)hWins++;else if(as>hs)aWins++;else ties++}
const range=k=>{const x=draws.map(d=>d[k]).sort((a,b)=>a-b);return {mid:pct(x,.5),low:pct(x,.1),high:pct(x,.9)}};
return {aMean,hMean,away:range('away'),home:range('home'),total:range('total'),margin:range('margin'),aWins,hWins,ties,draws,n:draws.length,ah:ah.length,hh:hh.length}}
const armchairTeams = {
  "Cardinals": "ARI",
  "Falcons": "ATL",
  "Ravens": "BAL",
  "Bills": "BUF",
  "Panthers": "CAR",
  "Bears": "CHI",
  "Bengals": "CIN",
  "Browns": "CLE",
  "Cowboys": "DAL",
  "Broncos": "DEN",
  "Lions": "DET",
  "Packers": "GB",
  "Texans": "HOU",
  "Colts": "IND",
  "Jaguars": "JAX",
  "Chiefs": "KC",
  "Raiders": "LV",
  "Chargers": "LAC",
  "Rams": "LA",
  "Dolphins": "MIA",
  "Vikings": "MIN",
  "Patriots": "NE",
  "Saints": "NO",
  "Giants": "NYG",
  "Jets": "NYJ",
  "Eagles": "PHI",
  "Steelers": "PIT",
  "49ers": "SF",
  "Seahawks": "SEA",
  "Buccaneers": "TB",
  "Titans": "TEN",
  "Commanders": "WAS"
};
const armchairCode = name => armchairTeams[String(name).trim().split(/\s+/).pop()];
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {simulation, armchairCode, mean};
  return;
}
if(window.KSL_ACTIVE_SPORT!=='NFL')return;
const root=document.getElementById('ksl-stat-root');if(!root)return;
const section=document.createElement('section');section.setAttribute('aria-label','NFL game and period projections');section.style.cssText='border:1px solid #415641;border-radius:12px;padding:14px;margin:16px 0';
const title=document.createElement('h2');title.textContent='🏈 Game & Period Projections · Model Estimates';section.append(title);
const note=document.createElement('p');note.textContent='Inside the projection model: team-scoring simulations, not player-stat extrapolations. Full-game estimates are experimental; period markets require verified historical period scoring. No invented sportsbook prices.';section.append(note);
const market=document.createElement('select');market.setAttribute('aria-label','Game projection market');const period=document.createElement('select');period.setAttribute('aria-label','Game projection period');const matchup=document.createElement('select');matchup.setAttribute('aria-label','Game projection matchup');
for(const x of [market,period,matchup])x.style.cssText='padding:10px;margin:5px 6px 5px 0;max-width:100%;background:#131d16;color:white;border:1px solid #415641;border-radius:8px';
for(const x of ['Moneyline','Spread','Game Total','Team Total']){const o=document.createElement('option');o.textContent=x;market.append(o)}
for(const x of ['Full game','1st half','2nd half','1st quarter','2nd quarter','3rd quarter','4th quarter']){const o=document.createElement('option');o.textContent=x;period.append(o)}
section.append(market,period,matchup);const status=document.createElement('p');const output=document.createElement('div');section.append(status,output);
const attachToProjectionPanel=()=>{const playerBox=Array.from(document.querySelectorAll('section')).find(x=>x.querySelector('h2')?.textContent?.includes('Player Projections · Model Estimates'));if(!playerBox)return false;playerBox.id='nfl-player-projections';section.id='nfl-game-projections';const playerMarket=playerBox.querySelector('select[aria-label="Projection market"]');if(playerMarket&&section.parentNode!==playerBox)playerBox.insertBefore(section,playerMarket);else if(!playerMarket&&section.parentNode!==playerBox)playerBox.append(section);return true};if(!attachToProjectionPanel()){const observer=new MutationObserver(()=>{if(attachToProjectionPanel())observer.disconnect()});observer.observe(document.body,{childList:true,subtree:true})}
let games=[],quotes=[],oddsCheckedAt=null,oddsError='',inputFetchedAt=null;const row=(label,value)=>{const d=document.createElement('div');d.style.cssText='display:flex;justify-content:space-between;gap:12px;padding:9px 0;border-bottom:1px solid #1c2c20;flex-wrap:wrap';const l=document.createElement('span');l.textContent=label;const v=document.createElement('strong');v.textContent=value;d.append(l,v);return d};
const fmt=x=>Number(x).toFixed(1);
const american=p=>p>0?'+'+p:String(p);
const decimal=p=>p>0?1+p/100:1+100/Math.abs(p);
const fair=p=>p>0&&p<1?(p>=.5?'-'+Math.round(100*p/(1-p)):'+'+Math.round(100*(1-p)/p)):'unavailable';
const timeET=x=>new Date(x).toLocaleString('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})+' ET';
const sportsbookLine=(g,kind)=>{const rows=matchQuotes(g,kind);const first=rows.find(q=>q.bookmaker==='draftkings'&&Number.isFinite(q.point))||rows.find(q=>q.bookmaker==='fanduel'&&Number.isFinite(q.point));if(!first)return null;if(kind==='spreads'){const home=clean(first.selection)===clean(g.home);const away=clean(first.selection)===clean(g.away);if(!home&&!away)return null;return {line:home?first.point:-first.point,book:first.bookmaker,updated_at:first.updated_at}}if(kind==='totals')return {line:first.point,book:first.bookmaker,updated_at:first.updated_at};return null};
const matchEvent=(q,g)=>clean(q.event)===clean(g.event)&&Math.abs(Date.parse(q.commence_time)-Date.parse(g.commence_time))<=600000;
const isFresh=(q,g)=>matchEvent(q,g)&&['draftkings','fanduel'].includes(String(q.bookmaker).toLowerCase())&&Number.isFinite(q.price)&&Math.abs(q.price)>=100&&Number.isFinite(Date.parse(q.updated_at))&&Date.parse(q.updated_at)<=Date.now()+60000&&Date.now()-Date.parse(q.updated_at)<=21600000&&Date.parse(g.commence_time)>Date.now();
const matchQuotes=(g,m)=>quotes.filter(q=>isFresh(q,g)&&q.market===m);
function oddsRows(card,g,sim){
 const kind=market.value==='Moneyline'?'h2h':market.value==='Spread'?'spreads':market.value==='Game Total'?'totals':null;
 if(!kind){card.append(row('DK/FD','No verified team-total quote integration'));return}
 const matching=matchQuotes(g,kind);let shown=0;
 for(const book of ['draftkings','fanduel']){
 const selection=matching.filter(q=>q.bookmaker===book);
 for(const q of selection){
 let p=null,push=0,point='';
 if(kind==='h2h'){if(![g.away,g.home].some(x=>clean(x)===clean(q.selection)))continue;p=clean(q.selection)===clean(g.home)?sim.hWins/sim.n:sim.aWins/sim.n;push=sim.ties/sim.n}
 if(kind==='spreads'){if(!Number.isFinite(q.point)||![g.away,g.home].some(x=>clean(x)===clean(q.selection)))continue;const home=clean(q.selection)===clean(g.home);p=sim.draws.filter(d=>(home?d.margin:-d.margin)+q.point>0).length/sim.n;push=sim.draws.filter(d=>(home?d.margin:-d.margin)+q.point===0).length/sim.n;point=' '+(q.point>0?'+':'')+q.point}
 if(kind==='totals'){if(!Number.isFinite(q.point)||!['over','under'].includes(String(q.selection).toLowerCase()))continue;const over=String(q.selection).toLowerCase()==='over';p=sim.draws.filter(d=>over?d.total>q.point:d.total<q.point).length/sim.n;push=sim.draws.filter(d=>d.total===q.point).length/sim.n;point=' '+q.point}
 if(p===null)continue;
 const ev=p*(decimal(q.price)-1)-(1-p-push);
 card.append(row(book.toUpperCase()+' · '+q.selection+point,american(q.price)+' · '+timeET(q.updated_at)));
 card.append(row('Model probability / push',fmt(p*100)+'% / '+fmt(push*100)+'%'));
 card.append(row('Model fair odds (push excluded)',fair(p/(1-push))));
 card.append(row('Research EV / unit',fmt(ev*100)+'% · NOT BET ELIGIBLE'));shown++;
 }}
 if(!shown)card.append(row('DraftKings / FanDuel',oddsError?'Feed error: '+oddsError:'No verified current matching '+kind+' quote'+(oddsCheckedAt?' · checked '+timeET(oddsCheckedAt):' · feed not checked')));
}
function verdict(card,g,sim,sourceStale){
 const kind=market.value==='Moneyline'?'h2h':market.value==='Spread'?'spreads':market.value==='Game Total'?'totals':null;
 const panel=document.createElement('section');panel.setAttribute('aria-label','Final verdict model prediction');panel.style.cssText='border:2px solid #2bbf72;background:#103b2b;color:#e7fff0;border-radius:12px;padding:14px;margin:16px 0';
 const heading=document.createElement('h3');heading.textContent='FINAL VERDICT / MODEL PREDICTION';heading.style.color='#83f4b2';panel.append(heading);
 const message=s=>{const p=document.createElement('p');p.textContent=s;panel.append(p)};
 const candidates=[];
 if(kind)for(const q of matchQuotes(g,kind)){
  let probability=null,push=0,selection='';
  if(kind==='h2h'){
   if(![g.home,g.away].some(t=>clean(t)===clean(q.selection)))continue;
   probability=clean(q.selection)===clean(g.home)?sim.hWins/sim.n:sim.aWins/sim.n;
   push=sim.ties/sim.n;selection=q.selection+' ML';
  }else if(kind==='spreads'){
   if(!Number.isFinite(q.point)||![g.home,g.away].some(t=>clean(t)===clean(q.selection)))continue;
   const home=clean(q.selection)===clean(g.home);
   probability=sim.draws.filter(d=>(home?d.margin:-d.margin)+q.point>0).length/sim.n;
   push=sim.draws.filter(d=>(home?d.margin:-d.margin)+q.point===0).length/sim.n;
   selection=q.selection+' '+(q.point>0?'+':'')+q.point;
  }else if(kind==='totals'){
   if(!Number.isFinite(q.point)||!['over','under'].includes(String(q.selection).toLowerCase()))continue;
   const over=String(q.selection).toLowerCase()==='over';
   probability=sim.draws.filter(d=>over?d.total>q.point:d.total<q.point).length/sim.n;
   push=sim.draws.filter(d=>d.total===q.point).length/sim.n;
   selection=q.selection+' '+q.point;
  }
  if(probability===null||probability+push>1.00001)continue;
  const ev=probability*(decimal(q.price)-1)-(1-probability-push);
  candidates.push({selection,book:q.bookmaker,price:q.price,probability,push,ev,updated:q.updated_at});
 }
 candidates.sort((a,b)=>b.ev-a.ev||b.probability-a.probability);
 if(kind==='h2h'){
  const homeP=sim.hWins/sim.n,awayP=sim.aWins/sim.n;
  const winner=homeP>=awayP?g.home:g.away,winP=Math.max(homeP,awayP);
  message('MOST LIKELY WINNER (simulation): '+winner);
  panel.append(row('Win probability',fmt(winP*100)+'%'));
  message(winP>=0.65?'Model confidence tier: HIGH (uncalibrated)':winP>=0.55?'Model confidence tier: MODERATE (uncalibrated)':'Model confidence tier: LOW / CLOSE GAME');
 }else{
  const likely=candidates.slice().sort((a,b)=>b.probability-a.probability)[0];
  if(likely){message('MOST LIKELY OUTCOME (simulation): '+likely.selection);panel.append(row('Simulated probability',fmt(likely.probability*100)+'%'))}
  else message('MOST LIKELY OUTCOME: unavailable without a verified current line.');
 }
 const best=candidates[0];
 if(!best)message('BEST VALUE OPPORTUNITY: PASS - No verified current matching sportsbook quote.');
 else if(best.ev<=0)message('BEST VALUE OPPORTUNITY: PASS - No positive research-model EV.');
 else{
  message('BEST VALUE OPPORTUNITY (research only): '+best.selection+' / '+best.book.toUpperCase()+' '+american(best.price));
  panel.append(row('Value probability / push',fmt(best.probability*100)+'% / '+fmt(best.push*100)+'%'));
  panel.append(row('Model fair odds',fair(best.probability/(1-best.push))));
  panel.append(row('Research EV / unit',fmt(best.ev*100)+'%'));
  panel.append(row('Quote time',timeET(best.updated)));
 }
 message('BETTING STATUS: PASS / NOT BET ELIGIBLE - '+(sourceStale?'Historical inputs are stale; ':'')+'Uncalibrated bootstrap; injuries and starting lineups not verified. Confidence tiers are descriptive, not validated.');
 card.append(panel);
}
async function loadOdds(){
 try{const r=await fetch('./feed/americanfootball_nfl.json?projection_odds='+Date.now(),{cache:'no-store'});if(!r.ok)throw Error('HTTP '+r.status);const d=await r.json();if(!Array.isArray(d.odds))throw Error('invalid feed');quotes=d.odds;oddsError='';oddsCheckedAt=Date.now()}
 catch(e){quotes=[];oddsError=e.message;oddsCheckedAt=Date.now()}draw();window.dispatchEvent(new Event('ksl-nfl-moneyline-odds-updated'))
}
function draw(){output.replaceChildren();const g=games.find(x=>x.event_id===matchup.value);if(!g){status.textContent='No upcoming scheduled matchup with verified team inputs';return}
const card=document.createElement('article');card.style.cssText='border:1px solid #415641;border-radius:12px;padding:14px;background:#131d16;margin-top:12px';
const h=document.createElement('h3');h.textContent=g.away+' @ '+g.home;card.append(h);
const label=period.value+' · '+market.value;card.append(row('Market',label));
if(period.value!=='Full game'){card.append(row('Projection','Awaiting verified period-by-period historical scoring data'),row('Simulation','Not run — full-game scores cannot validate quarter/half forecasts'),row('DK/FD','No verified current period lines in connected feed'));status.textContent='Period market selected · data integrity gate';output.append(card);return}
const inputAgeDays=inputFetchedAt?Math.round((Date.now()-Date.parse(inputFetchedAt))/86400000):Infinity;const sourceStale=!Number.isFinite(inputAgeDays)||inputAgeDays>7||inputAgeDays<0;const sim=simulation(g);if(!sim){card.append(row('Projection','Insufficient verified regular-season team scoring history'),row('Simulation','Unavailable'));status.textContent='Historical data integrity gate';output.append(card);return}
status.textContent='10,000 game-level bootstrap simulations (strict pre-kickoff scoring history) · '+sim.ah+' away-team and '+sim.hh+' home-team historical games · experimental';card.append(row('Historical input freshness',sourceStale?'STALE / UNVERIFIED · '+(Number.isFinite(inputAgeDays)?inputAgeDays+' days old':'missing timestamp'):'Recent snapshot · '+inputAgeDays+' days old'),row('Injury / QB / lineup status','UNVERIFIED · no verified active roster feed'),row('Calibration / backtest','UNAVAILABLE · no point-in-time validation metrics'));
if(market.value==='Moneyline'){card.append(row(g.home+' win simulation',fmt(100*sim.hWins/sim.n)+'%'),row(g.away+' win simulation',fmt(100*sim.aWins/sim.n)+'%'),row('Simulated ties',fmt(100*sim.ties/sim.n)+'%'))}
if(market.value==='Spread'){const bookLine=sportsbookLine(g,'spreads');const line=bookLine?bookLine.line:NaN;if(!Number.isFinite(line))card.append(row('Spread probabilities','No verified current DK/FD spread'));else{card.append(row('Automatic home spread',String(line)+' · '+bookLine.book.toUpperCase()+' · '+timeET(bookLine.updated_at)));const cover=sim.draws.filter(d=>d.margin+line>0).length, push=sim.draws.filter(d=>d.margin+line===0).length;card.append(row('Home projected margin',fmt(sim.hMean-sim.aMean)),row('80% simulated home margin',fmt(sim.margin.low)+' to '+fmt(sim.margin.high)),row(g.home+' '+(line>0?'+':'')+line+' covers',fmt(100*cover/sim.n)+'%'),row(g.away+' '+(line<0?'+':'')+(-line)+' covers',fmt(100*(sim.n-cover-push)/sim.n)+'%'),row('Spread push',fmt(100*push/sim.n)+'%'))}}
if(market.value==='Game Total'){const bookLine=sportsbookLine(g,'totals');const line=bookLine?bookLine.line:NaN;if(!Number.isFinite(line)||line<=0)card.append(row('Total probabilities','No verified current DK/FD total'));else{card.append(row('Automatic game total',String(line)+' · '+bookLine.book.toUpperCase()+' · '+timeET(bookLine.updated_at)));const over=sim.draws.filter(d=>d.total>line).length,push=sim.draws.filter(d=>d.total===line).length;card.append(row('Projected total',fmt(sim.aMean+sim.hMean)),row('80% simulated total',fmt(sim.total.low)+' to '+fmt(sim.total.high)),row('Over '+line,fmt(100*over/sim.n)+'%'),row('Under '+line,fmt(100*(sim.n-over-push)/sim.n)+'%'),row('Total push',fmt(100*push/sim.n)+'%'))}}
if(market.value==='Team Total'){card.append(row(g.away+' projected points',fmt(sim.aMean)),row(g.away+' 80% range',fmt(sim.away.low)+' to '+fmt(sim.away.high)),row(g.home+' projected points',fmt(sim.hMean)),row(g.home+' 80% range',fmt(sim.home.low)+' to '+fmt(sim.home.high)))}
oddsRows(card,g,sim);verdict(card,g,sim,sourceStale);card.append(row('Validation','EXPERIMENTAL · not calibrated · no injury/starting-lineup verification'));output.append(card)}

const totalsPanel = document.createElement('section');
totalsPanel.id = 'nfl-game-totals';
totalsPanel.style.cssText = section.style.cssText;
const totalsTitle = document.createElement('h2');
totalsTitle.textContent = 'Game Totals O/U';
const totalsStatus = document.createElement('p');
totalsStatus.textContent = 'Loading scheduled games…';
const totalsList = document.createElement('div');
totalsPanel.append(totalsTitle, totalsStatus, totalsList);
root.before(totalsPanel);
function rankConsensus(entries) {
  const ranked = [];
  for (const entry of entries) {
    const {Kenny, Armchair, line} = entry;
    if (!Number.isFinite(line) || ![Kenny?.total, Armchair?.total].every(Number.isFinite)) continue;
    if (!['Over','Under'].includes(Kenny.side) || Kenny.side !== Armchair.side) continue;
    const direction = Kenny.side === 'Over' ? 1 : -1;
    const margin = Math.round(10 * Math.min(direction * (Kenny.total-line), direction * (Armchair.total-line))) / 10;
    if (margin > 0) ranked.push({entry, margin});
  }
  return ranked.sort((a,b) => b.margin-a.margin || a.entry.kickoff.localeCompare(b.entry.kickoff) || a.entry.matchup.localeCompare(b.entry.matchup));
}
const consensus = document.createElement('section');
consensus.id = 'nfl-totals-consensus';
const consensusTitle = document.createElement('h3');
consensusTitle.textContent = 'Kenny + Armchair consensus';
const limit = document.createElement('select');
limit.setAttribute('aria-label','Consensus list size');
for (const size of [3,5]) limit.add(new Option('Top ' + size, size));
const board = document.createElement('div');
board.textContent = 'Loading locked totals…';
consensus.append(consensusTitle,limit,board);
totalsPanel.insertBefore(consensus, totalsList);
const results = document.createElement('details');
const resultsTitle = document.createElement('summary');
resultsTitle.textContent = 'Tracked totals results';
results.append(resultsTitle);
totalsPanel.insertBefore(results, totalsList);
fetch('./feed/nfl_totals_results.json', {cache:'no-store'}).then(response => {
  if (!response.ok) throw Error('Results unavailable');
  return response.json();
}).then(ledger => {
  const entries = Object.values(ledger).sort((a,b) => b.kickoff.localeCompare(a.kickoff));
  const day = new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York'});
  function showConsensus() {
    const today = day.format(new Date());
    const slate = entries.filter(e => day.format(new Date(e.kickoff)) === today);
    const ranked = rankConsensus(slate).slice(0,Number(limit.value));
    board.replaceChildren();
    board.append(row('Daily slate · ET', ranked.length + ' of ' + limit.value + ' spots filled'));
    for (const [i, {entry,margin}] of ranked.entries()) {
      const pick = entry.Kenny;
      const status = pick.grade === 'Pending' && Date.parse(entry.kickoff) <= Date.now() ? 'Started · awaiting final' : pick.grade;
      board.append(row((i+1) + '. ' + entry.matchup, pick.side + ' ' + entry.line + ' · ' + entry.book),
        row('Kenny / Armchair', entry.Kenny.total + ' / ' + entry.Armchair.total),
        row('Smaller projected margin', margin.toFixed(1) + ' pts · ' + status));
    }
  }
  limit.addEventListener('change',showConsensus);
  showConsensus();
  for (const model of ['Kenny','Armchair']) {
    const grades = entries.map(entry => entry[model].grade);
    results.append(row(model + ' W–L–P', ['Win','Loss','Push'].map(g => grades.filter(value => value === g).length).join('–')));
  }
  for (const entry of entries) {
    const heading = document.createElement('h3');
    heading.textContent = entry.matchup + ' · ' + timeET(entry.kickoff);
    results.append(heading, row('Locked total', entry.line + ' · ' + entry.book + ' · ' + timeET(entry.locked)),
      row('Final combined score', entry.actual ?? 'Pending'));
    for (const model of ['Kenny','Armchair']) {
      const pick = entry[model];
      results.append(row(model, [pick.total, pick.side, pick.grade].filter(value => value != null).join(' · ')));
    }
  }
  resultsTitle.textContent = 'Tracked totals results (' + entries.length + ' games)';
}).catch(() => { board.textContent = 'Locked consensus totals unavailable'; results.append(row('Results', 'Archive unavailable')); });

let armchairGames = [];
let armchairStatus = 'Loading forecast…';
function armchairRow(game, quote) {
  const forecast = armchairGames.find(entry =>
    entry.home === armchairCode(game.home) && entry.away === armchairCode(game.away) &&
    Date.parse(entry.kickoff) === Date.parse(game.commence_time)
  )?.consensus;
  const label = 'ArmchairLogan projected total';
  if (!Number.isFinite(forecast?.total)) return row(label, armchairStatus);
  const details = [fmt(forecast.total) + ' points'];
  if (quote && quote.line > 0) {
    const side = forecast.total > quote.line ? 'Over' : forecast.total < quote.line ? 'Under' : 'At line';
    details.push(side + ' ' + quote.line, distanceFromLine(forecast.total, quote.line));
  }
  if (forecast.status) details.push(forecast.status);
  if (forecast.stale) details.push('stale inputs');
  return row(label, details.join(' · '));
}
fetch('./feed/armchairlogan_state.json', {cache:'no-store'})
  .then(response => {
    if (!response.ok) throw Error('Forecast feed unavailable');
    return response.json();
  }).then(feed => {
    if (!Array.isArray(feed.games)) throw Error('Invalid forecast feed');
    armchairGames = feed.games;
    armchairStatus = 'No published total for this matchup';
  }).catch(() => { armchairStatus = 'Forecast feed unavailable'; })
  .finally(() => { if (games.length) renderTotals(); });

function distanceFromLine(points, line) {
  const gap = Math.round((points - line) * 10) / 10;
  return gap === 0 ? 'at the line' : fmt(Math.abs(gap)) + ' points ' + (gap > 0 ? 'above' : 'below');
}
const scoreboardTotals = new Map();
async function loadScoreboardTotals() {
  const day = new Intl.DateTimeFormat('en-CA', {timeZone:'America/New_York', year:'numeric', month:'2-digit', day:'2-digit'}).format(new Date()).replaceAll('-', '');
  async function obtain(url) {
    const response = await fetch(url, {cache:'no-store'});
    if (!response.ok) throw Error('Scoreboard unavailable');
    return response.json();
  }
  async function publish(source) {
    if (source === 'saved') {
      const data = await obtain('./feed/nfl_scoreboard_totals.json');
      for (const item of data.games) remember(item, data.observed_at);
    } else {
      const data = await obtain('https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?dates=' + day);
      const checked = new Date().toISOString();
      for (const event of data.events) {
        const contest = event.competitions?.[0];
        if (contest?.status?.type?.state !== 'pre') continue;
        for (const offer of contest.odds || []) {
          const line = offer.overUnder;
          const price = side => {
            const entry = offer.total?.[side]?.close;
            return entry && Number(String(entry.line).replace(/^[ou]/i,'')) === line ? entry.odds : null;
          };
          remember({id:event.id, date:event.date, book:offer.provider?.name, line, over:price('over'), under:price('under')}, checked);
        }
      }
    }
    if (games.length) renderTotals();
  }
  function remember(item, checked) {
    if (!['DraftKings','FanDuel'].includes(item.book) || !Number.isFinite(item.line) || item.line <= 0 || !Number.isFinite(Date.parse(checked))) return;
    const key = String(item.id);
    if (Date.parse(scoreboardTotals.get(key)?.updated_at) >= Date.parse(checked)) return;
    scoreboardTotals.set(key, {...item, kickoff:Date.parse(item.date), updated_at:checked, reference:true});
  }
  await Promise.allSettled([publish('saved'), publish('live')]);
}
loadScoreboardTotals();
function renderTotals() {
  totalsList.replaceChildren();
  const upcoming = games.filter(game => Date.parse(game.commence_time) > Date.now());
  totalsStatus.textContent = upcoming.length
    ? 'Experimental full-game projections from 10,000 simulations per matchup. Quarterback status, injuries and weather are unverified.'
    : 'No upcoming NFL games in the scoring feed.';
  for (const game of upcoming) {
    const card = document.createElement('article');
    const heading = document.createElement('h3');
    heading.textContent = game.away + ' @ ' + game.home + ' · ' + timeET(game.commence_time);
    card.append(heading);
    const ref = scoreboardTotals.get(String(game.event_id));
    const matched = ref && ref.kickoff === Date.parse(game.commence_time) && Math.abs(Date.now() - Date.parse(ref.updated_at)) <= 21600000;
    const quote = sportsbookLine(game, 'totals') || (matched ? ref : null);
    if (quote?.reference) {
      card.append(row('Sportsbook game total', quote.line + ' · ' + quote.book + ' via ESPN'), row('Over / Under prices', (quote.over || 'unavailable') + ' / ' + (quote.under || 'unavailable')));
    } else if (quote && quote.line > 0) {
      const prices = matchQuotes(game, 'totals').filter(q => q.bookmaker === quote.book && q.point === quote.line);
      const priceFor = side => {
        const offer = prices.filter(q => clean(q.selection) === side)
          .sort((a,b) => Date.parse(b.updated_at) - Date.parse(a.updated_at))[0];
        return offer ? american(offer.price) : 'unavailable';
      };
      card.append(row('Sportsbook game total', quote.line + ' · ' + quote.book.toUpperCase()),
        row('Over / Under prices', priceFor('over') + ' / ' + priceFor('under')));
    } else {
      card.append(row('Sportsbook game total', 'Unavailable · no fresh DK/FD quote for this matchup'));
    }
    card.append(armchairRow(game, quote));
    totalsList.append(card);
    const sim = simulation(game);
    if (!sim) {
      card.append(row('Projection unavailable', 'Insufficient regular-season scoring history'));
      continue;
    }
    const projected = mean(sim.draws.map(draw => draw.total));
    card.append(row('Kenny’s projected total', fmt(projected) + ' points' + (quote && quote.line > 0 ? ' · ' + distanceFromLine(projected, quote.line) : '')),
      
      row('Historical input snapshot', inputFetchedAt ? timeET(inputFetchedAt) : 'Unverified'));
    const rangeDetails = document.createElement('details');
    const rangeLabel = document.createElement('summary');
    rangeLabel.textContent = 'Simulation range';
    rangeDetails.append(rangeLabel, row('Middle 80% of simulated scores', fmt(sim.total.low) + '–' + fmt(sim.total.high)));
    card.append(rangeDetails);
    if (!quote || quote.line <= 0) continue;
    const over = sim.draws.filter(draw => draw.total > quote.line).length;
    const under = sim.draws.filter(draw => draw.total < quote.line).length;
    const lean = over === under ? 'Even' : over > under ? 'Over' : 'Under';
    card.append(row('Model lean', lean + ' · line ' + quote.line),
      row('Over / Under / Push', [over, under, sim.n-over-under].map(n => fmt(100*n/sim.n)+'%').join(' / ')),
      row(quote.reference ? 'Observed via ESPN' : 'Market source', quote.book.toUpperCase() + ' · ' + timeET(quote.updated_at)));
  }
}
window.addEventListener('ksl-nfl-moneyline-ready', renderTotals);
window.addEventListener('ksl-nfl-moneyline-odds-updated', () => { if (games.length) renderTotals(); });

window.KSL_NFL_ML_ENGINE={simulation,matchQuotes:()=>quotes,matchEvent,isFresh,getGames:()=>games,getInputTimestamp:()=>inputFetchedAt,refreshOdds:loadOdds};
for(const x of [market,period,matchup])x.addEventListener('change',draw);const refresh=document.createElement('button');refresh.type='button';refresh.textContent='Refresh DK/FD published odds';refresh.addEventListener('click',loadOdds);section.insertBefore(refresh,status);loadOdds();
fetch('./feed/independent_game_inputs.json?game_projection='+Date.now(),{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('inputs unavailable');return r.json()}) .then(d=>{inputFetchedAt=d.source_games_fetched_at||null;games=(d.games||[]).filter(g=>Date.parse(g.commence_time)>Date.now()&&Array.isArray(g.teams)&&g.teams.length===2).sort((a,b)=>Date.parse(a.commence_time)-Date.parse(b.commence_time));for(const g of games){const o=document.createElement('option');o.value=g.event_id;o.textContent=g.event;matchup.append(o)}window.dispatchEvent(new Event('ksl-nfl-moneyline-ready'));draw()}).catch(()=>{totalsStatus.textContent='NFL scoring feed unavailable.';status.textContent='Independent team scoring feed unavailable; projections disabled'});
})();
