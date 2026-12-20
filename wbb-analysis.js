'use strict'
const mean=xs=>xs.reduce((a,b)=>a+b,0)/xs.length
function possessions(team){
 const stats=Object.fromEntries((team?.statistics||[]).map(s=>[s.name,s.displayValue]))
 const count=k=>/^\d+$/.test(stats[k])?Number(stats[k]):NaN
 const attempts=k=>Number(String(stats[k]).match(/^\d+\s*[-/]\s*(\d+)$/)?.[1])
 const tov=Number.isFinite(count('turnovers'))?count('turnovers'):count('totalTurnovers')
 const n=attempts('fieldGoalsMade-fieldGoalsAttempted')+.475*attempts('freeThrowsMade-freeThrowsAttempted')-count('offensiveRebounds')+tov
 return n>=35&&n<=130?n:null
}
function boxPace(data,g,id){
 const c=data?.header?.competitions?.[0]
 if(String(c?.id)!==g.id||!c.status?.type?.completed||Number(c.status.period)!==4)return null
 const values=[id,g.opp].map(key=>possessions(data.boxscore?.teams?.find(x=>String(x.team.id)===key)))
 return values.every(Boolean)&&Math.abs(values[0]-values[1])<10?mean(values):null
}
function profileFor(samples){
 const boxes=samples.filter(s=>s.pace>0)
 const rivals=samples.filter(s=>Number.isFinite(s.strength))
 return {boxes:boxes.length,rivals:rivals.length,
  strength:rivals.length>=3?mean(rivals.map(x=>x.strength)):null,
  pace:boxes.length>=3?mean(boxes.map(x=>x.pace)):null,
  off:boxes.length>=3?100*mean(boxes.map(x=>x.a))/mean(boxes.map(x=>x.pace)):null,
  def:boxes.length>=3?100*mean(boxes.map(x=>x.b))/mean(boxes.map(x=>x.pace)):null}
}
function adjust(h,a,profiles){
 if(!profiles)return {h,a}
 const [x,y]=profiles
 const pace=x.pace&&y.pace?(x.pace+y.pace)/2:null
 const sos=x.strength!=null&&y.strength!=null?Math.max(-5,Math.min(5,(x.strength-y.strength)*.35)):null
 const blend=(base,off,def)=>pace ? .6*base+.4*pace*(off+def)/200:base
 return {h:blend(h,x.off,y.def)+(sos||0)/2,a:blend(a,y.off,x.def)-(sos||0)/2,pace,sos}
}
function blowout(m){
 const n=m.margins.length
 const rates=[1,-1].map(sign=>m.margins.filter(v=>sign*v>=20).length/n)
 const split=[true,false].map(flag=>m.totals.filter((_,i)=>(Math.abs(m.margins[i])>=20)===flag))
 return {rates,risk:rates[0]+rates[1],points:split.map(x=>x.length>=100?mean(x):null)}
}
function settle(x,e){
 const c=e?.competitions?.[0]
 if(String(e?.id)!==x.id||!c?.status?.type?.completed||c.status.type.name!=='STATUS_FINAL'||!(Date.parse(e.date)>x.saved&&Math.abs(Date.parse(e.date)-x.tip)<3600000)||x.saved>=x.tip)return null
 const score=x.teams.map((id,i)=>{
  const t=c.competitors.find(t=>String(t.team.id)===id&&t.homeAway===(i?'away':'home'))
  return /^\d+$/.test(t?.score)?Number(t.score):NaN
 })
 const [h,a]=score
 if(!score.every(v=>v>0&&v<200)||h===a)return null
 const diff=(x.k===2?h+a-x.line:h-a+x.line)*(x.i?-1:1)
 return {score,result:diff>0?'W':diff<0?'L':'P',units:diff>0?(x.odds>0?x.odds/100:-100/x.odds):diff<0?-1:0}
}
function record(rows){
 const graded=rows.filter(r=>r.result),decided=graded.filter(r=>r.result!=='P')
 const wins=decided.filter(r=>r.result==='W').length
 const loss=key=>mean(decided.map(x=>(x[key]-Number(x.result==='W'))**2))
 return {n:decided.length,wins,losses:decided.length-wins,push:graded.length-decided.length,
  pending:rows.length-graded.length,roi:mean(graded.map(x=>x.units)),brier:loss('prob'),book:loss('novig')}
}
function eligible(stats){
 return stats.n>=30&&stats.roi>0&&stats.brier<stats.book
}
if(typeof module!=='undefined')module.exports={possessions,boxPace,profileFor,adjust,blowout,settle,record,eligible}
