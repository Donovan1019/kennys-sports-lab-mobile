'use strict'
function historyFor(schedule,id,now){
 const games=new Map()
 for(const e of schedule.events||[]){
  const c=e.competitions?.[0], t=Date.parse(e.date)
  if(!e.id||!(t<now&&now-t<120*86400000)||!c?.status?.type?.completed)continue
  const team=c.competitors.find(x=>x.team.id===id), opponent=c.competitors.find(x=>x.team.id!==id)
  const score=x=>Number(x?.score?.value??x?.score?.displayValue??x?.score)
  const a=score(team),b=score(opponent)
  if([a,b].every(x=>Number.isInteger(x)&&x>0&&x<200)&&a!==b)games.set(e.id,{t,a,b,id:String(e.id),period:c.status.period,opp:String(opponent.team.id)})
 }
 return [...games.values()].sort((a,b)=>b.t-a.t).slice(0,15)
}
function simulate(home,away,neutral,seed=31,profiles){
 if(Math.min(home.length,away.length)<6||typeof neutral!=='boolean')return null
 const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
 const sample=games=>games[Math.floor(random()*(random()<.35?5:games.length))]
 const profile=g=>{
  const avg=k=>.65*g.reduce((s,x)=>s+x[k],0)/g.length+.35*g.slice(0,5).reduce((s,x)=>s+x[k],0)/5
  return [avg('a'),avg('b')]
 }
 const [hf,ha]=profile(home),[af,aa]=profile(away)
 const base=profiles?adjust((hf+aa)/2,(af+ha)/2,profiles):{h:(hf+aa)/2,a:(af+ha)/2}
 const h=base.h+(neutral?0:1.5),a=base.a-(neutral?0:1.5)
 const margins=[],totals=[]
 for(let i=0;i<10000;i++){
  const x=sample(home),y=sample(away)
  let u=Math.round(h+(x.a-hf+y.b-aa)/Math.SQRT2+random()-.5)
  let v=Math.round(a+(y.a-af+x.b-ha)/Math.SQRT2+random()-.5)
  if(u===v){u+=5;v+=5;if(random()<.5)u+=2;else v+=2}
  margins.push(u-v);totals.push(u+v)
 }
 return {...base,h,a,hf,ha,af,aa,margins,totals}
}
function price(v){
 const n=Number(String(v).replace('−','-'))
 return Number.isInteger(n)&&Math.abs(n)>=100&&Math.abs(n)<=100000?n:null
}
function markets(o,phase="close"){
 const pair=(x,y)=>[price(x?.[phase]?.odds),price(y?.[phase]?.odds)]
 const line=x=>Number(String(x?.[phase]?.line).replace(/^[ou]/i,'').replace('−','-'))
 const s=o.pointSpread,t=o.total
 const h=line(s?.home),a=line(s?.away),over=line(t?.over),under=line(t?.under)
 return [
 [0,...pair(o.moneyline?.home,o.moneyline?.away)],
 [Number.isFinite(h)&&h===-a?h:null,...pair(s?.home,s?.away)],
 [over===under&&over>0?over:null,...pair(t?.over,t?.under)]
 ]
}
function evaluate(model,k,[line,p,q]){
 if(!model||line==null||!p||!q)return null
 const decimal=n=>n>0?1+n/100:1-100/n
 const fair=x=>x<=0||x>=1?'—':Math.round(x>=.5?-100*x/(1-x):100*(1-x)/x)
 const data=k===2?model.totals:model.margins
 return [p,q].map((odds,i)=>{
  const d=decimal(odds),novig=(1/d)/(1/decimal(p)+1/decimal(q))
  function test(shift){
   let win=0,push=0
   for(const x of data){
    const z=(i?-1:1)*(x+(k===2?-line:line)+shift)
    if(z>0)win++;else if(!z)push++
   }
   win/=data.length;push/=data.length
   return {win,push,ev:win*d+push-1}
  }
  const r=test(0)
  return {...r,odds,novig,fair:fair(r.win/(1-r.push)),low:test(i?4:-4).ev,high:test(i?-4:4).ev}
 })
}
if(typeof module!=='undefined')module.exports={historyFor,simulate,markets,evaluate}

// Require a 2% baseline return and nonnegative EV after an adverse shift.
function screen(r){
 const pass=reason=>({reason})
 if(!r||![r.win,r.push,r.ev,r.low].every(Number.isFinite)||r.win<=0||r.win+r.push>=1)return pass('Unstable probability estimate')
 if(Math.abs(r.win/(1-r.push)-r.novig)>.20)return pass('Model and book differ by over 20 points · Verify inputs')
 const profit=(1-r.push+.02)/r.win-1
 const minimum=profit>=1?Math.ceil(profit*100-1e-9):Math.ceil(-100/profit-1e-9)
 if(r.ev<.02)return pass('Below 2% model EV')
 if(r.low<=0)return pass('Edge disappears under a four-point swing')
 return {minimum}
}
if(typeof module!=='undefined')module.exports.screen=screen
