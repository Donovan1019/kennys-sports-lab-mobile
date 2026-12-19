(function(){'use strict';
const el=id=>document.getElementById(id);
const defaults={strategy:'silver',legs:'3','parlay-market':'ml',stake:'25','target-odds':'200-300'};
let schedule;
function valid(p,now=Date.now()){
 const active=KSLCombat.pflBouts(schedule,now).filter(b=>b.pre);
 return p.markets?.length===p.legs && p.legs>=2 && new Set(p.markets.map(m=>m.fightId)).size===p.legs &&
  p.markets.every(m=>KSLCombat.fresh(m.recordedAt,now,120) &&
   active.some(b=>b.id===m.fightId && b.eventId===m.eventId &&
    (p.market==='totals'||b.fighters.some(f=>f.name===m.selection))));
}
let templates=[],intake=[],published=0,expired=0;
const ids=Object.keys(defaults);
function update(){const s=Number(el('stake').value);el('parlay-summary').textContent=el('legs').value+' legs · '+el('strategy').value.toUpperCase()+' · '+(Number.isFinite(s)&&s>0?'$'+s.toFixed(2):'Invalid stake')+' · target '+el('target-odds').value+' · '+templates.length+' fresh previews / '+published+' published · '+intake.length+' sportsbook intake markets';}
function render(){
 const stake=Number(el('stake').value),legs=Number(el('legs').value),strategy=el('strategy').value,market=el('parlay-market').value;
 if(!Number.isFinite(stake)||stake<=0){el('parlay-result').textContent='Enter a positive stake.';return;}
 const target=el('target-odds').value;
 const [min,max]=target==='any'?[0,Infinity]:target.split('-').map(Number);
 const p=templates.find(x=>valid(x)&&x.legs===legs&&x.strategy===strategy&&(x.market||'ml')===market&&x.targetOdds===target&&
 Number.isFinite(x.referenceDecimalOdds)&&100*(x.referenceDecimalOdds-1)>=min&&100*(x.referenceDecimalOdds-1)<=max);
 if(!p&&!templates.length){
   el('parlay-result').textContent='No eligible preview. Each leg needs a confirmed upcoming fight and a current consensus price. No verified betting combination is available.';
   return;
 }
 if(!p){el('parlay-result').textContent=expired&&templates.length===0?'Reference prices expired or a fight is no longer confirmed upcoming. Previews are disabled until the next scheduled refresh.':'No fresh '+(market==='totals'?'Total Rounds':'Moneyline')+' combination matches '+legs+' legs, '+strategy.toUpperCase()+' and '+(target==='any'?'any odds':('+'+target.replace('-', ' to +')))+'. Try Any available or another leg count. No out-of-range ticket will be substituted.';return;}
 const box=el('parlay-result');box.replaceChildren();
 const title=document.createElement('strong');title.textContent='MARKET REFERENCE ONLY — NOT A BETTING RECOMMENDATION';box.append(title);
 const warning=document.createElement('p');warning.textContent=p.negativeEVWarning?'Negative reference EV. These prices do not establish a betting advantage.':'Reference prices are not sportsbook verified; no calibrated model or validated cross-fight correlation.';box.append(warning);
 const list=document.createElement('ol');for(const leg of p.markets){const li=document.createElement('li');li.textContent=leg.selection+' ('+(leg.american>0?'+':'')+leg.american+')';list.append(li);}box.append(list);
 const info=document.createElement('p');info.textContent=p.iterations.toLocaleString()+' market-implied draws · Combined reference decimal '+p.referenceDecimalOdds.toFixed(2)+' · $'+stake.toFixed(2)+' stake → $'+(stake*(p.referenceDecimalOdds-1)).toFixed(2)+' reference profit · Reference EV '+(p.referenceEV*100).toFixed(1)+'%';box.append(info);
 const metrics=document.createElement('p');metrics.textContent='Independent model probability: UNAVAILABLE · Model fair odds: UNAVAILABLE · Model EV: UNAVAILABLE · Calibration: UNVERIFIED · Betting status: PASS';box.append(metrics);
}
ids.forEach(id=>el(id).addEventListener('input',update));
el('generate-parlay').addEventListener('click',render);
el('reset-parlay').addEventListener('click',()=>{for(const id of ids)el(id).value=defaults[id];update();el('parlay-result').textContent='Choose settings and generate a market-reference combination.';});
Promise.all([window.KSLPFLFeed.load(),fetch('./data/pfl/parlay-candidates.json',{cache:'no-store'}).then(r=>r.ok?r.json():null).catch(()=>null)]).then(([feed,data])=>{intake=feed.markets||[];const now=Date.now();published=(data?.parlays||[]).length;schedule=feed.snapshot;templates=(data?.parlays||[]).filter(p=>valid(p,now));expired=published-templates.length;el('parlay-result').textContent=templates.length?'Ready: '+templates.length+' fresh reference combinations. Select settings and generate.':'No fresh parlay combinations available ('+expired+' expired). Await the next scheduled odds refresh.';update();setInterval(()=>{
 const active=templates.filter(p=>valid(p));
 if(active.length!==templates.length){templates=active;expired=published-active.length;update();el('parlay-result').textContent='Coverage changed. Generate again to check remaining fights.'}
},60000);}).catch(e=>{el('parlay-result').textContent='Parlay feed unavailable: '+e.message;});update();
})();
