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
tabs.forEach((b,i)=>b.onclick=()=>choose(i))
function card(e){
 const c=e.competitions[0],teams=['home','away'].map(side=>c.competitors.find(x=>x.homeAway===side).team)
 const names=teams.map(t=>t.abbreviation||t.displayName)
 const box=node(main,'article')
 node(box,'small',clock(e.date)+' ET · '+(c.neutralSite?'Neutral court':c.neutralSite===false?'Home court':'Venue unverified'))
 node(box,'h2',teams[1].displayName+(c.neutralSite?' vs ':' at ')+teams[0].displayName)
 const panel=node(box,'div'),detail=node(box,'details')
 node(detail,'summary','Matchup analytics & 3D rosters')
 let model,started=false
 function draw(){
  panel.replaceChildren()
  const k=selected
  if(Date.now()>=Date.parse(e.date))return node(panel,'p','PASS · Tip time reached')
  const offers=(c.odds||[]).filter(o=>o.provider?.name&&teams.every((t,i)=>{
   const id=o[i?'awayTeamOdds':'homeTeamOdds']?.team?.id
   return !id||id===t.id
  }))
  if(!offers.length)node(panel,'p','UNAVAILABLE · No sportsbook quote')
  for(const o of offers){
   const row=markets(o)[k],line=row[0],result=evaluate(model,k,row)
   node(panel,'small',o.provider.name+' · UNVERIFIED · Reference only')
   if(row.includes(null)){node(panel,'p','UNAVAILABLE · Two-sided quote missing');continue}
   for(let i=0;i<2;i++){
    const label=k===2?(i?'Under ':'Over ')+line:names[i]+(k?' '+signed(i?-line:line):'')
    const s=node(panel,'section')
    node(s,'strong',label+'　'+signed(row[i+1]))
    if(!result)continue
    const r=result[i]
    node(s,'div',(k===1?'Cover ':'Win ')+pct(r.win)+' · Push '+pct(r.push)+' · Fair '+signed(r.fair))
    const meter=node(s,'meter');meter.value=r.win;meter.setAttribute('aria-label','Model probability')
    node(s,'div','No-vig '+pct(r.novig)+' · EV '+pct(r.ev)+'\nStress EV '+pct(r.low)+' to '+pct(r.high))
   }
   if(!started)node(panel,'p','Open matchup to simulate')
  }
 }
 updates.push(draw);draw()
 detail.ontoggle=async()=>{
  if(!detail.open||started)return
  started=true
  const info=node(detail,'p','Checking recent finals…')
  const paths=teams.map(t=>'teams/'+encodeURIComponent(t.id))
  const roster=node(detail,'button','Load 3D players')
  roster.onclick=async()=>{
   roster.disabled=true
   const results=await Promise.allSettled(paths.map(p=>api(p+'/roster')))
   const select=node(detail,'select');select.setAttribute('aria-label','Player')
   const players=[]
   results.forEach((r,i)=>{
    const list=r.value?.athletes?.flatMap(x=>x.items||[x])||[]
    if(!list.length)node(detail,'p',names[i]+' roster unavailable')
    for(const p of list)if(p.displayName){
     players.push([p,teams[i]])
     node(select,'option',names[i]+' · '+p.displayName+' #'+(p.jersey??'—'))
    }
   })
   if(!players.length){select.remove();roster.disabled=false;return}
   roster.remove()
   const bio=node(detail,'p'),stage=node(detail,'div')
   select.onchange=()=>{
    const [p,t]=players[select.selectedIndex]
    bio.textContent=[p.position?.displayName,p.displayHeight,p.experience?.displayValue,'Team avatar · approximate appearance'].filter(Boolean).join(' · ')
    window.KSLStage?.unmount(stage);stage.replaceChildren()
    if(!window.wbbAvatar?.(stage,p,t))stage.textContent='3D unavailable · WebGL or engine missing'
   }
   select.onchange()
  }
  try{
   const games=await Promise.all(paths.map(async(p,i)=>historyFor(await api(p+'/schedule'),teams[i].id,Date.now())))
   model=simulate(...games,c.neutralSite,Number(e.id))
   if(!model)throw Error()
   const range=data=>{
    const a=[...data].sort((x,y)=>x-y)
    return a[1000]+' to '+a[9000]
   }
   info.textContent='Projected '+names[0]+' '+f(model.h)+' · '+names[1]+' '+f(model.a)
   node(info,'div','Fair home spread '+f(model.a-model.h)+' · Total '+f(model.h+model.a))
   node(info,'div','Middle 80% · Home margin '+range(model.margins)+' · Total '+range(model.totals))
   games.forEach((g,i)=>node(info,'div',names[i]+' · '+g.length+' finals · weighted PF '+f(i?model.af:model.hf)+' / PA '+f(i?model.aa:model.ha)+' · Last 5 '+g.slice(0,5).filter(x=>x.a>x.b).length+' wins'))
   node(info,'small','10,000 draws · Lineups unverified')
  }catch{info.textContent='UNAVAILABLE · Need both schedules, six recent finals each and venue status'}
  draw()
 }
}
async function load(){
 const token=++version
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
  games.forEach(card)
 }catch{if(token===version)note.textContent='UNAVAILABLE · Could not verify ESPN women’s schedule'}
}
day.value=et(Date.now());day.onchange=load;choose(0);load()
setInterval(()=>updates.forEach(fn=>fn()),30000)
