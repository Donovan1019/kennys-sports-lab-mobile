'use strict'
const key='ksl.wbb.results.v1',archive=document.querySelector('#archive')
let ledger=[],storageOK=true,grading=false,gradeNote='',complete=false
try{
 ledger=JSON.parse(localStorage.getItem(key)||'[]')
 if(!Array.isArray(ledger))throw Error()
}catch{ledger=[];storageOK=false}
function save(){
 try{if(storageOK)localStorage.setItem(key,JSON.stringify(ledger))}
 catch{storageOK=false}
}
function lock(x){
 const saved=Date.now()
 if(saved>=x.tip||saved-captured>600000||ledger.some(y=>y.id===x.id&&y.k===x.k))return
 const {id,k,i,line,teams,tip,label,book,full,game}=x
 ledger.push({id,k,i,line,teams,tip,label,book,full,game,saved,odds:x.r.odds,prob:x.r.win/(1-x.r.push),novig:x.r.novig})
 save()
}
function historyView(){
 archive.replaceChildren()
 node(archive,'p',storageOK?'First qualifying lean per game and market on this browser. One unit each, including overtime. Pushes return the stake.':'Storage unavailable · Session only')
 node(archive,'small',gradeNote)
 tabs.forEach((t,k)=>{
  const rows=ledger.filter(x=>x.k===k),s=record(rows)
  const section=node(archive,'section')
  node(section,'strong',t.textContent+' · '+s.wins+'W '+s.losses+'L '+s.push+'P · '+s.pending+' pending')
  if(s.n)node(section,'div','Hit '+pct(s.wins/s.n)+' · ROI '+pct(s.roi)+' · Brier '+s.brier.toFixed(3)+' vs book '+s.book.toFixed(3))
  const full=record(rows.filter(x=>x.full))
  node(section,'div','Adjusted model · '+full.n+' decisions · '+(eligible(full)?'History check passed':'Best Bet locked'))
 })
 const d=node(archive,'details')
 node(d,'summary','Saved lines & final scores ('+ledger.length+')')
 for(const x of [...ledger].reverse()){
  node(d,'section',et(x.tip)+' · '+x.game+' · '+tabs[x.k].textContent+'\n'+x.label+' at '+signed(x.odds)+' · '+x.book+'\n'+(x.result?x.result+' · '+x.score[1]+'–'+x.score[0]+' · '+x.units.toFixed(2)+' units':'Pending'))
 }
}
async function grade(){
 if(grading)return
 grading=true
 let failed=0
 const dates=[...new Set(ledger.filter(x=>!x.result&&x.tip<Date.now()).map(x=>et(x.tip)))]
 for(const date of dates){
  try{
   const data=await api('scoreboard?groups=50&limit=500&dates='+date.replaceAll('-',''))
   if(data.leagues?.[0]?.slug!=='womens-college-basketball')throw Error()
   for(const x of ledger.filter(x=>!x.result&&et(x.tip)===date)){
    const final=settle(x,data.events.find(e=>String(e.id)===x.id))
    if(final)Object.assign(x,final)
   }
  }catch{failed++}
 }
 grading=false
 gradeNote=failed?failed+' scoreboard dates unavailable · Retry later':'Finals checked '+clock(Date.now())+' ET'
 save();historyView();rank()
}
function daily(rows){
 const host=document.querySelector('#best')
 host.replaceChildren()
 node(host,'small','BEST BET OF THE DAY · '+day.value+' ET')
 if(!complete)return node(host,'div',jobs.length?'Compare the slate to check eligibility.':'PASS · No completed comparison')
 const best=rows.find(x=>x.full&&eligible(record(ledger.filter(y=>y.full&&y.k===x.k&&y.tip<x.tip))))
 if(!best)return node(host,'div','PASS · No qualifying adjusted lean with sufficient winning history.')
 node(host,'strong',best.game+' · '+best.label+' at '+signed(best.r.odds))
 node(host,'div',best.book+' · Stress EV '+pct(best.r.low)+' · Check price and lineups')
}
const cache=new Map()
function once(path){
 if(!cache.has(path))cache.set(path,api(path).catch(()=>null))
 return cache.get(path)
}
async function research(games,id,token){
 const samples=[]
 for(const g of games.slice(0,5)){
  if(token!==version)break
  const [data,schedule]=await Promise.all([once('summary?event='+encodeURIComponent(g.id)),once('teams/'+encodeURIComponent(g.opp)+'/schedule')])
  const opponents=historyFor(schedule||{},g.opp,Date.now()).filter(y=>y.opp!==id)
  const strength=opponents.length<4?null:mean(opponents.map(y=>Math.max(-25,Math.min(25,y.a-y.b))))
  const diag={}
  samples.push({...g,pace:boxPace(data,g,id,diag),strength,...diag})
 }
 return profileFor(samples)
}
function rememberOpening(id,o,k,row){
 if(row.includes(null))return null
 const name='ksl.wbb.first.'+JSON.stringify([id,o.provider.name,k])
 try{
  const previous=JSON.parse(localStorage.getItem(name))
  if(Array.isArray(previous?.row)&&previous.row.length===3&&previous.time<=captured)return previous
  localStorage.setItem(name,JSON.stringify({row,time:captured}))
 }catch{}
 return null
}
function movement(o,k,i,row,first){
 const open=markets(o,'open')[k]
 const format=r=>(k===0?'':(k===1?signed(i?-r[0]:r[0]):r[0])+' at ')+signed(r[i+1])
 if(open[0]!=null&&open[i+1])return 'Open '+format(open)+' → latest '+format(row)
 if(first)return 'First seen '+et(first.time)+' '+clock(first.time)+' ET · '+format(first.row)+' → '+format(row)
 return 'Opener unavailable · Tracking from this price'
}
function showAnalysis(info,profiles,names,model){
 const show=v=>v==null?'—':f(v)
 for(const [i,p] of profiles.entries()){
  node(info,'section',names[i]+' · '+p.boxes+' box scores · '+p.rivals+' opponent samples'+(p.missing.length?'\n'+p.missing.join(' · '):'')+'\nPace '+show(p.pace)+' · Offense '+show(p.off)+' · Defense '+show(p.def)+' per 100\nOpponent margin '+show(p.strength))
 }
 node(info,'div','Matchup pace '+show(model.pace)+' · Home margin adjustment '+show(model.sos))
 if(model.pace==null||model.sos==null)node(info,'small','Partial estimate · Missing adjustments excluded')
 const b=blowout(model)
 node(info,'section','20+ point margin · '+pct(b.risk)+'\n'+names[0]+' by 20+ '+pct(b.rates[0])+' · '+names[1]+' by 20+ '+pct(b.rates[1])+'\nAverage total in blowouts '+show(b.points[0])+' · Other games '+show(b.points[1]))
}
