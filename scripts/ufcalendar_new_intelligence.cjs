'use strict';
const fs=require('node:fs');
const key=process.env.ufccal_key;
const base='https://api.ufcalendar.com/v1';
const out={generated_at:new Date().toISOString(),source:'UFCalendar',research_only:true,model_weight:0,requests:[],styles:[],weigh_ins:[]};
let halted=false;const restricted=new Set();
async function get(path){const family=path.split("/").at(-1);if(halted||restricted.has(family))return null;if(!key)throw Error('Missing existing API secret');const r=await fetch(base+path,{headers:{Authorization:'Bearer '+key,Accept:'application/json'},signal:AbortSignal.timeout(15000)});out.requests.push({path,http:r.status});if(r.status===429||r.status===401)halted=true;
if(r.status===403)restricted.add(family);
if(!r.ok)return null;const p=await r.json();return p.data??null}
async function main(){let event=process.env.UFCAL_EVENT_SLUG||'';const ids=[...new Set((process.env.UFCAL_FIGHTER_IDS||'').split(',').map(x=>x.trim()).filter(Boolean))].slice(0,30);if(!event&&!ids.length){const events=await get('/events?org=ufc');if(Array.isArray(events)){const upcoming=events.filter(e=>e.slug&&Date.parse(e.starts_at)>Date.now()).sort((a,b)=>Date.parse(a.starts_at)-Date.parse(b.starts_at));event=upcoming[0]?.slug||'';out.discovery={upcoming:upcoming.length,event};}if(event&&/^[a-z0-9-]+$/i.test(event)){const card=await get('/events/'+encodeURIComponent(event));out.event_schema={keys:Object.keys(card||{}),fight_keys:Object.keys((card?.fights??card?.bouts??[])[0]||{})};const bouts=card?.fights??card?.bouts??card?.event?.fights??[];if(Array.isArray(bouts))for(const b of bouts)for(const f of [b.fighter_a,b.fighter_b])if(f?.id&&ids.length<30&&!ids.includes(String(f.id)))ids.push(String(f.id));}if(!event&&!ids.length)out.discovery={...out.discovery,status:'UNAVAILABLE'};}if(event&&/^[a-z0-9-]+$/i.test(event)){const odds=await get('/events/'+encodeURIComponent(event)+'/odds');
out.consensus={event,starts_at:odds?.event?.starts_at??null,rows:[]};
for(const bout of Array.isArray(odds?.fights)?odds.fights:[]){
  const quote=bout?.consensus;
  const a=quote?.a?.american,b=quote?.b?.american;
  if(![a,b].every(p=>Number.isInteger(p)&&Math.abs(p)>=100))continue;
  if(!bout.fighter_a?.name||!bout.fighter_b?.name||!Number.isFinite(Date.parse(quote.recorded_at)))continue;
  out.consensus.rows.push({a:bout.fighter_a.name,b:bout.fighter_b.name,price_a:a,price_b:b,recorded_at:quote.recorded_at});
}
const data=await get('/events/'+encodeURIComponent(event)+'/weigh-ins');out.weigh_ins.push({event,data,status:data===null?'UNAVAILABLE':'RETRIEVED'})}for(const id of ids){if(!/^[a-z0-9-]+$/i.test(id))continue;const data=await get('/fighters/'+encodeURIComponent(id)+'/style');out.styles.push({id,data,status:data===null?'UNAVAILABLE':'RETRIEVED'})}out.coverage={styles:out.styles.filter(x=>x.data!==null).length,weigh_ins:out.weigh_ins.filter(x=>x.data!==null).length};out.status=out.coverage.styles&&out.coverage.weigh_ins?'COMPLETE':out.coverage.styles||out.coverage.weigh_ins?'PARTIAL':'UNAVAILABLE';if(out.consensus?.rows.length&&out.status==='UNAVAILABLE')out.status='PARTIAL';out.live_webhooks={status:'UNAVAILABLE',reason:'Requires Pro/Business and external HTTPS receiver'};fs.writeFileSync('feed/ufc_new_intelligence.json',JSON.stringify(out,null,2)+'\n');console.log(JSON.stringify({coverage:out.coverage,requests:out.requests,live:out.live_webhooks}));}
main().catch(e=>{console.error(e.message);process.exitCode=1});
