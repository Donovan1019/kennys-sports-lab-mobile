#!/usr/bin/env node
/* Free-tier UFCalendar PFL acquisition. No secrets logged, no automatic paid upgrades. */
'use strict';
const fs=require('node:fs'),path=require('node:path');
const BASE='https://api.ufcalendar.com/v1';
async function request(endpoint,key,fetcher=fetch){
if(!key)throw Error('ufccal_key missing');
if(!/^\/events\?org=pfl(?:&[a-z_]+=[a-z0-9_-]+)*$/.test(endpoint))throw Error('Unsupported PFL endpoint');
const response=await fetcher(BASE+endpoint,{headers:{Authorization:'Bearer '+key,Accept:'application/json'},signal:AbortSignal.timeout(15000)});
if(!response.ok)throw Error('UFCalendar HTTP '+response.status);
const payload=await response.json();if(!Array.isArray(payload.data))throw Error('UFCalendar response missing event list');
return payload.data;
}
function normalizeEvent(e){if(!e||typeof e!=='object')return null;const slug=String(e.slug||'');const date=e.starts_at||null;
if(!slug||!e.title||!date||!Number.isFinite(Date.parse(date)))return null;
return {id:'ufcalendar:'+slug,slug,name:String(e.title),date,status:e.status||'unverified',source:'ufcalendar-pfl',bouts:[]};}
async function collect(key,fetcher=fetch){const data=await request('/events?org=pfl',key,fetcher);
return {schemaVersion:1,source:'ufcalendar-pfl',retrievedAt:new Date().toISOString(),dataScope:'event list only; bout odds and statistics not yet ingested',events:data.map(normalizeEvent).filter(Boolean)};}
async function collectOdds(events,key,fetcher=fetch){
 const cards=[];
 let limited=false;
 for(const event of events.events||[]){
  if(['completed','cancelled','canceled'].includes(String(event.status).toLowerCase())||Date.parse(event.date)<Date.now()-86400000)continue;
  if(!/^[a-z0-9-]+$/.test(event.slug))continue;
  if(limited){cards.push({eventId:event.id,slug:event.slug,error:'HTTP 429'});continue}
  try{
   const response=await fetcher(BASE+'/events/'+encodeURIComponent(event.slug)+'/odds',{headers:{Authorization:'Bearer '+key,Accept:'application/json'},signal:AbortSignal.timeout(15000)});
   if(!response.ok){limited=response.status===429;cards.push({eventId:event.id,slug:event.slug,error:'HTTP '+response.status});continue}
   const payload=await response.json();
   const data=payload.data??null;
   const entries=Array.isArray(data)?data:Array.isArray(data?.fights)?data.fights:Array.isArray(data?.bouts)?data.bouts:Array.isArray(data?.items)?data.items:[];
   cards.push({eventId:event.id,slug:event.slug,data,entries:entries.length,checkedAt:payload.meta?.checked_at||new Date().toISOString()});
  }catch(error){cards.push({eventId:event.id,slug:event.slug,error:"Request unavailable"})}
 }
 return {schemaVersion:1,source:'ufcalendar-consensus',retrievedAt:new Date().toISOString(),bookSpecific:false,cards};
}
async function main(){let data;
try{data=await collect(process.env.ufccal_key)}
catch(err){
 const reason=String(err.message).match(/HTTP [0-9]{3}/)?.[0]||'Event list unavailable';
 console.warn('::warning::UFCalendar '+reason+'; continuing with Cito schedule only');
 data={schemaVersion:1,source:'ufcalendar-pfl',retrievedAt:new Date().toISOString(),events:[],error:reason};
}
const dest=process.env.PFL_UFCAL_OUTPUT_PATH||'data/pfl/ufcalendar-events.json';fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,JSON.stringify(data,null,2)+'\n');const odds=await collectOdds(data,process.env.ufccal_key);if(data.error)odds.cards.push({error:data.error});
if(odds.cards.some(c=>c.error))console.warn('::warning::PFL consensus odds incomplete. See per-card diagnostics.');
fs.writeFileSync('data/pfl/ufcalendar-odds.json',JSON.stringify(odds,null,2)+'\n');console.log('UFCalendar PFL odds audit:',JSON.stringify({events:data.events.length,queried:odds.cards.length,successful:odds.cards.filter(c=>!c.error&&c.data!=null).length,failed:odds.cards.filter(c=>c.error).length,entries:odds.cards.reduce((n,c)=>n+(c.entries||0),0),errors:odds.cards.filter(c=>c.error).map(c=>({slug:c.slug,error:c.error}))}));}
if(require.main===module)main().catch(e=>{console.error('UFCalendar PFL acquisition failed: '+e.message);process.exitCode=1});
module.exports={request,normalizeEvent,collect,collectOdds};
