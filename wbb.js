const base='https://site.api.espn.com/apis/site/v2/sports/basketball/womens-college-basketball/'
const et=d=>new Date(d).toLocaleDateString('sv-SE',{timeZone:'America/New_York'})
const clock=d=>new Date(d).toLocaleTimeString('en-US',{timeZone:'America/New_York',hour:'numeric',minute:'2-digit'})
const day=document.querySelector('#day'),main=document.querySelector('main'),note=document.querySelector('#status')
const tabs=[...document.querySelectorAll('nav button')]
const pct=x=>(100*x).toFixed(1)+'%',signed=x=>x>0?'+'+x:String(x),f=x=>x.toFixed(1)
let selected=0,version=0,updates=[]
function node(parent,tag,value){
 const el=document.createElement(tag)
 if(value!=null)el.textContent=value
 parent.append(el)
 return el
}
async function api(path){
 const r=await fetch(base+path,{cache:'no-store',signal:AbortSignal.timeout(15000)})
 if(!r.ok)throw Error()
 return r.json()
}
function choose(i){
 selected=i
 tabs.forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)))
 updates.forEach(fn=>fn())
}
const scan=document.querySelector('#scan'),board=document.querySelector('#board')
let jobs=[],picks=[],captured=0,progress=''
function rank(){
 board.replaceChildren()
 daily([])
 if(!progress)return
 node(board,'p',progress)
 const rows=picks.filter(x=>x.tip>Date.now()).sort((a,b)=>b.r.low-a.r.low)
 if(Date.now()-captured>600000)return node(board,'p','PASS · Reload for a newer scoreboard')
 daily(rows)
 node(board,'strong',rows.length?'Research leans · Confirm odds and lineups':'No qualifying leans so far')
 for(const x of rows){
  const b=node(board,'button',x.label+' at '+signed(x.r.odds)+' · '+tabs[x.k].textContent+'\n'+x.game+' · '+clock(x.tip)+' ET · '+x.book+'\n'+(x.k===1?'Cover ':'Win ')+pct(x.r.win)+' · EV '+pct(x.r.ev)+' · Stress EV '+pct(x.r.low)+'\nMinimum '+signed(x.minimum)+' for 2% baseline EV')
  b.onclick=()=>{choose(x.k);x.box.scrollIntoView();x.detail.open=true}
 }
}
async function compare(){
 const token=version,queue=jobs.slice()
 scan.disabled=true
 let done=0,failed=0
 function report(){
  progress=done+' / '+jobs.length+' priced games reviewed · '+failed+' unavailable · '+(updates.length-jobs.length)+' without paired prices'
  rank()
 }
 report()
 async function worker(){
  while(queue.length&&token===version){
   const success=await queue.shift()().catch(()=>false)
   if(token!==version)return
   done++;if(!success)failed++
   report()
  }
 }
 await Promise.all([worker(),worker(),worker()])
 if(token===version){
  complete=true;historyView();rank()
  scan.textContent='Refresh odds and compare again'
  scan.disabled=false
  scan.onclick=async()=>{await load();if(version===token+1&&jobs.length)compare()}
 }
}
tabs.forEach((b,i)=>b.onclick=()=>choose(i))
function card(e){
 const c=e.competitions[0],teams=['home','away'].map(side=>c.competitors.find(x=>x.homeAway===side).team)
 const names=teams.map(t=>t.abbreviation||t.displayName)
 const box=node(main,'article')
 node(box,'small',clock(e.date)+' ET · '+(c.neutralSite?'Neutral court':c.neutralSite===false?'Home court':'Venue unverified'))
 node(box,'h2',teams[1].displayName+(c.neutralSite?' vs ':' at ')+teams[0].displayName)
 const panel=node(box,'div'),detail=node(box,'details')
 node(detail,'summary','Score projection & recent form')
  const offers=(c.odds||[]).filter(o=>o.provider?.name&&teams.every((t,i)=>{
   const id=o[i?'awayTeamOdds':'homeTeamOdds']?.team?.id
   return !id||id===t.id
  }))
 const opening=new Map(offers.map(o=>[o,markets(o).map((row,k)=>rememberOpening(e.id,o,k,row))]))
 let model,started=false,pending
 const labelFor=(k,i,line)=>k===2?(i?'Under ':'Over ')+line:teams[i].displayName+(k?' '+signed(i?-line:line):'')
 function assess(){
  const choices=[]
  for(const o of offers)markets(o).forEach((row,k)=>{
   evaluate(model,k,row)?.forEach((r,i)=>{
    const {minimum}=screen(r)
    if(minimum==null||choices[k]?.r.low>=r.low)return
    choices[k]={id:String(e.id),teams:teams.map(t=>String(t.id)),line:row[0],i,full:model.pace!=null&&model.sos!=null,k,r,minimum,label:labelFor(k,i,row[0]),game:names[1]+' vs '+names[0],book:o.provider.name,tip:Date.parse(e.date),box,detail}
   })
  })
  choices.forEach(lock)
  const best=choices.filter(Boolean).sort((a,b)=>b.r.low-a.r.low)[0]
  if(best)picks.push(best)
  if(!scan.disabled)historyView()
 }
 function draw(){
  panel.replaceChildren()
  const k=selected
  if(Date.now()-captured>600000)return node(panel,'p','PASS · Reload for new prices')
  if(Date.now()>=Date.parse(e.date))return node(panel,'p','PASS · Tip time reached')
  if(!offers.length)node(panel,'p','UNAVAILABLE · No sportsbook quote')
  for(const o of offers){
   const row=markets(o)[k],line=row[0],result=evaluate(model,k,row)
   node(panel,'small',o.provider.name+' · UNVERIFIED · Reference only')
   if(row.includes(null)){node(panel,'p','UNAVAILABLE · Two-sided quote missing');continue}
   for(let i=0;i<2;i++){
    const label=k===2?(i?'Under ':'Over ')+line:names[i]+(k?' '+signed(i?-line:line):'')
    const s=node(panel,'section')
    node(s,'strong',label+'　'+signed(row[i+1]))
    node(s,'div',movement(o,k,i,row,opening.get(o)[k]))
    if(!result)continue
    const r=result[i],check=screen(r)
    node(s,'div',check.reason?'PASS · '+check.reason:'Research lean · Minimum '+signed(check.minimum)+' for 2% baseline EV')
    if(k)node(s,'div',k===2?'Projected total '+f(model.h+model.a):'Model spread '+f(i?model.h-model.a:model.a-model.h))
    node(s,'div',(k===1?'Cover ':'Win ')+pct(r.win)+' · Push '+pct(r.push)+' · Fair '+signed(r.fair))
    const meter=node(s,'meter');meter.value=r.win;meter.setAttribute('aria-label','Model probability')
    node(s,'div','No-vig '+pct(r.novig)+' · EV '+pct(r.ev)+'\nStress EV '+pct(r.low)+' to '+pct(r.high))
   }
   if(!started)node(panel,'p','Open matchup to simulate')
  }
 }
 updates.push(draw);draw()
 const run=()=>pending??=analyze()
 if(offers.some(o=>markets(o).some(row=>!row.includes(null))))jobs.push(run)
 detail.ontoggle=()=>{if(detail.open)run()}
 async function analyze(){
  const token=version
  started=true
  const info=node(detail,'p','Checking recent finals…')
  const paths=teams.map(t=>'teams/'+encodeURIComponent(t.id))
  try{
   const games=await Promise.all(paths.map(async(p,i)=>historyFor(await api(p+'/schedule'),teams[i].id,Date.now())))
   if(token!==version||games.some(g=>g.length<6))throw Error()
   info.textContent='Checking pace and opponent schedules…'
   const profiles=await Promise.all(games.map((g,i)=>research(g,String(teams[i].id),token)))
   model=simulate(...games,c.neutralSite,Number(e.id),profiles)
   if(!model)throw Error()
   const range=data=>{
    const a=[...data].sort((x,y)=>x-y)
    return a[1000]+' to '+a[9000]
   }
   info.textContent='Projected '+names[0]+' '+f(model.h)+' · '+names[1]+' '+f(model.a)
   node(info,'div','Fair home spread '+f(model.a-model.h)+' · Total '+f(model.h+model.a))
   node(info,'div','Middle 80% · Home margin '+range(model.margins)+' · Total '+range(model.totals))
   games.forEach((g,i)=>node(info,'div',names[i]+' · '+g.length+' finals · weighted PF '+f(i?model.af:model.hf)+' / PA '+f(i?model.aa:model.ha)+' · Last 5 '+g.slice(0,5).filter(x=>x.a>x.b).length+' wins'))
   showAnalysis(info,profiles,names,model)
   node(info,'small','10,000 draws · Lineups unverified')
  }catch{info.textContent='UNAVAILABLE · Need both schedules, six recent finals each and venue status'}
  if(token!==version)return false
  if(model)assess()
  draw()
  return !!model
 }
}
async function load(){
 const token=++version
 scan.onclick=compare;scan.disabled=true;scan.textContent='Compare all three markets'
 complete=false;cache.clear();jobs=[];picks=[];progress='';rank()
 main.replaceChildren();updates=[];note.textContent='Checking ESPN…'
 try{
  const data=await api('scoreboard?groups=50&limit=500&dates='+day.value.replaceAll('-',''))
  if(token!==version)return
  if(data.leagues?.[0]?.slug!=='womens-college-basketball')throw Error()
  const games=data.events.filter(e=>{
   const c=e.competitions?.[0]
   return c?.status?.type?.state==='pre'&&c.status.type.name==='STATUS_SCHEDULED'&&Date.parse(e.date)>Date.now()&&et(e.date)===day.value&&['home','away'].every(s=>c.competitors.some(x=>x.homeAway===s&&x.team?.id))
  }).sort((a,b)=>Date.parse(a.date)-Date.parse(b.date))
  note.textContent=games.length?games.length+' upcoming · ESPN retrieved '+clock(Date.now())+' ET · Quote age unknown':'PASS · No upcoming games returned for this date'
  captured=Date.now()
  games.forEach(card)
  scan.disabled=!jobs.length;rank()
  if(!jobs.length)scan.textContent='No paired prices available' 
 }catch{if(token===version)note.textContent='UNAVAILABLE · Could not verify ESPN women’s schedule'}
}
document.querySelector("#grade").onclick=grade;historyView();day.value=et(Date.now());day.onchange=load;choose(0);load();grade()
setInterval(()=>{updates.forEach(fn=>fn());rank()},30000)
