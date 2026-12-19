/* Render FighterAPI comparisons inside the app. Never export provider responses or raw price feeds. */
'use strict';
const fs=require('node:fs');
const {request}=require('./pfl_fighterapi_acquire');
const {norm}=require('./pfl_source_reconciliation');
require('../combat-card.js');
const C=globalThis.KSLCombat;
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const integer=x=>Number.isInteger(x)&&Math.abs(x)>=100&&Math.abs(x)<=100000;
const price=x=>x>0?'+'+x:String(x);
const implied=x=>x<0?-x/(100-x):100/(100+x);
const books=['Onyx','DraftKings','FanDuel','BetMGM','BetOnline'];
// On UFC schedules method may be a pre-fight model object. A result string
// or any positive completion signal still takes precedence over a scheduled label.
const projectedMethod=m=>m?.model==='ufc-method'&&typeof m==='object'&&!Array.isArray(m);
const active=b=>['scheduled','upcoming'].includes(b?.status)&&!b.winner&&!b.method_display&&
  (!b.method||projectedMethod(b.method))&&!b.end_round&&!b.end_clock&&!b.duration_seconds&&!b.completed;
const probability=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=1;
const pct=x=>(x*100).toFixed(1)+'%';
function forecast(f,b){
 const win=b.win_prob,m=b.method;
 let content='';
 if(win?.model==='elo-ufc-pregame'&&probability(win.fighter_a)&&probability(win.fighter_b)&&
    Math.abs(win.fighter_a+win.fighter_b-1)<0.001){
   const p=order(f.names,b)===1?[win.fighter_a,win.fighter_b]:[win.fighter_b,win.fighter_a];
   content+='<div class="fight-sides" data-elo="true">'+f.names.map((n,i)=>'<span>'+esc(n)+'<b>'+pct(p[i])+'</b></span>').join('')+'</div>';
 }
 if(projectedMethod(m)&&probability(m.goes_the_distance)){
   content+='<div data-distance="true">Goes the distance '+pct(m.goes_the_distance)+' · Inside distance '+pct(1-m.goes_the_distance)+'</div>';
 }
 if(!content)return '';
 return '<div class="fight-model"><strong>FighterAPI · research estimates</strong>'+content+'<small>External model · calibration unverified</small></div>';
}
const instant=x=>C.stamp(x);
const order=(names,b)=>{
 const left=norm(b?.fighter_a_name),right=norm(b?.fighter_b_name);
 if(!left||!right||left===right)return 0;
 if(left===norm(names[0])&&right===norm(names[1]))return 1;
 return left===norm(names[1])&&right===norm(names[0])?-1:0;
};
function bases(sport,card,now){
 if(sport==='ufc'){
  if(card.sport!=='UFC'||!C.fresh(card.generated_at,now))return [];
  return card.fights.filter(f=>C.upcoming(f,now)).map(f=>({id:String(f.id),names:[f.red,f.blue],
    date:C.day(instant(f.start_time)),start:f.start_time,event:f.event,rounds:f.scheduled_rounds}));
 }
 if(!C.fresh(card.retrievedAt,now))return [];
 return C.pflBouts(card,now).map(b=>({id:b.id,names:b.fighters.map(x=>x.name),event:b.eventName,
   date:b.date,start:b.startTime,rounds:b.scheduledRounds}));
}
function scheduleMatch(f,b){
 return String(b.bout_id)===f.id.replace(/^pfl-/,'')&&b.event_id&&
   Number.isFinite(instant(b.starts_at))&&C.day(instant(b.starts_at))===f.date&&
   (f.start?Math.abs(instant(f.start)-instant(b.starts_at))<=90*60000:norm(b.event_name)===norm(f.event));
}
async function ufcData(card,key,now=Date.now(),call=request,firstLook=true){
 const f=bases('ufc',card,now);
 const api={league:'mma',retrievedAt:new Date(now).toISOString()};
 if(!f.length||!key)return api;
 const result=await call('get_schedule',{league:'mma',days:45},key);
 api.schedule=result.data;
 const bouts=(api.schedule?.bouts||[]).filter(b=>active(b)&&instant(b.starts_at)>now&&
   /^UFC\b/i.test(b.event_name)&&f.some(x=>scheduleMatch(x,b)&&order(x.names,b)));
 console.log('FighterAPI UFC schedule and card IDs',JSON.stringify({
   listed:api.schedule?.bouts?.length||0,
   matchingIds:(api.schedule?.bouts||[]).filter(b=>f.some(x=>x.id===String(b.bout_id))).length,
   exact:bouts.length,
   scheduled:(api.schedule?.bouts||[]).filter(b=>f.some(x=>x.id===String(b.bout_id))&&active(b)).length,
   names:(api.schedule?.bouts||[]).filter(b=>f.some(x=>x.id===String(b.bout_id)&&order(x.names,b))).length,
   methodModels:(api.schedule?.bouts||[]).filter(b=>projectedMethod(b.method)).length
 }));
 const first=bouts.slice().sort((a,b)=>instant(a.starts_at)-instant(b.starts_at))[0];
 if(!first)return api;
 const eventId=String(first.event_id);
 if(!firstLook && instant(first.starts_at)-now>4*86400000 &&
    !bouts.some(b=>b.lines?.length&&String(b.event_id)===eventId))return api;
 // At most one card request, using the existing free allocation.
 if(result.creditsRemaining!=null&&Number(result.creditsRemaining)<10)return api;
 try{
   api.odds=(await call('get_odds',{league:'mma',event_id:eventId},key)).data;
   api.oddsEventId=eventId;
   console.log('FighterAPI UFC book coverage',JSON.stringify({
     bouts:api.odds?.bouts?.length||0,
     entries:(api.odds?.bouts||[]).reduce((n,b)=>n+(b.books?.length||0),0)
   }));
 }catch(e){console.warn('::warning::FighterAPI UFC card odds unavailable',Number(e.status)||'no response')}
 return api;
}
function market(book,f,side,b,now){
 if(!books.includes(book?.provider)||book.is_pregame!==true)return '';
 const at=instant(book.captured_at);
 if(!Number.isFinite(at)||at>now||at>=instant(b.starts_at)||now-at>24*3600000)return '';
 const [a,z]=side===1?[book.a_current,book.b_current]:[book.b_current,book.a_current];
 const [op,oz]=side===1?[book.a_open,book.b_open]:[book.b_open,book.a_open];
 let html='';
 const pair=(label,left,right,x,y,kind,opening='')=>{
   if(!integer(x)||!integer(y))return '';
   const sum=implied(x)+implied(y);
   if(sum<1||sum>1.35)return '';
   const fair=implied(x)/sum;
   const cell=(n,v,p)=>'<span>'+esc(n)+' <b>'+price(v)+'</b><small>'+ (p*100).toFixed(1)+'% no-vig</small></span>';
   return '<div class="fight-price" data-kind="'+kind+'" data-book="'+esc(book.provider)+'" data-at="'+esc(book.captured_at)+'">'+
     '<strong>'+esc(book.provider)+' · '+esc(label)+'</strong><small class="fight-stamp">Saved reference</small>'+
     '<div class="fight-sides">'+cell(left,x,fair)+cell(right,y,1-fair)+'</div>'+opening+'</div>';
 };
 const open=integer(op)&&integer(oz)?'<small>Opened '+price(op)+' / '+price(oz)+'</small>':'';
 html+=pair('Moneyline',f.names[0],f.names[1],a,z,'ml',open);
 const line=book.total_rounds;
 if(Number.isFinite(line)&&line>0&&line<b.scheduled_rounds&&line%1===0.5&&(!f.rounds||f.rounds===b.scheduled_rounds)){
  html+=pair('Round total','Over '+line,'Under '+line,book.over_odds,book.under_odds,'total');
 }
 return html;
}
function panels(sport,card,api,now=Date.now()){
 const counts={schedule:0,matched:0,conflicts:0,upcoming:0,moneylines:0,totals:0,winModels:0,distanceModels:0};
 const html=[];
 if(api?.league!==(sport==='ufc'?'mma':'pfl')||!C.fresh(api.retrievedAt,now))return {counts,html:''};
 const schedule=Array.isArray(api.schedule?.bouts)?api.schedule.bouts:[];
 const odds=Array.isArray(api.odds?.bouts)?api.odds.bouts:[];
 counts.schedule=schedule.length;
 for(const f of bases(sport,card,now)){
   const hits=schedule.filter(b=>scheduleMatch(f,b)&&(sport!=='ufc'||/^UFC\b/i.test(b.event_name)));
   if(!hits.length)continue;
   const b=hits[0];
   const attrs='data-bout="'+esc(f.id)+'" data-day="'+esc(f.date)+'" data-left="'+norm(f.names[0])+'" data-right="'+norm(f.names[1])+'"';
   if(hits.length!==1||!order(f.names,b)||!active(b)||(f.rounds&&b.scheduled_rounds&&f.rounds!==b.scheduled_rounds)){
     counts.conflicts++;
     html.push('<aside class="fight-reference" '+attrs+' data-conflict="true">Sources disagree on this bout. Prices withheld.</aside>');
     continue;
   }
   counts.matched++;
   const future=instant(b.starts_at)>now;
   if(future)counts.upcoming++;
   const rounds=[3,5].includes(b.scheduled_rounds)?b.scheduled_rounds+' rounds':'Rounds unconfirmed';
   const label=[b.card_segment==='main'?'Main card':/^prelim/.test(b.card_segment)?'Prelims':'Card',b.weight_class,rounds,b.title_fight?'Title fight':''].filter(Boolean).join(' · ');
   const candidates=odds.filter(x=>String(x.bout_id)===String(b.bout_id)&&String(x.event_id)===String(b.event_id));
   const row=candidates[0];
   let prices='';
   if(future&&candidates.length===1&&String(api.oddsEventId)===String(b.event_id)&&active(row)&&
      instant(row.starts_at)===instant(b.starts_at)&&order(f.names,row)&&row.scheduled_rounds===b.scheduled_rounds&&Array.isArray(row.books)){
     for(const name of books){
       const list=row.books.filter(x=>x.provider===name);
       if(list.length!==1)continue;
       prices+=market(list[0],f,order(f.names,row),b,now);
     }
   }
   const research=future&&sport==='ufc'?forecast(f,b):'';
   if(research.includes('data-elo'))counts.winModels++;
   if(research.includes('data-distance'))counts.distanceModels++;
   counts.moneylines+=(prices.match(/data-kind="ml"/g)||[]).length;
   counts.totals+=(prices.match(/data-kind="total"/g)||[]).length;
   html.push('<aside class="fight-reference" '+attrs+' data-start="'+esc(b.starts_at)+'"><strong>'+esc(label)+'</strong>'+
     '<small class="fight-segment"></small>'+research+prices+'</aside>');
 }
 return {counts,html:html.join('')};
}
async function main(sport){
 if(!['pfl','ufc'].includes(sport))throw Error('Expected pfl or ufc');
 const target=sport+'.html', page=fs.readFileSync(target,'utf8');
 const card=read(sport==='ufc'?'feed/ufc_research.json':'data/pfl/events.json');
 const now=Date.now();
 let api;
 if(sport==='pfl'){
   if(fs.existsSync('data/pfl/fighterapi-snapshot.json'))api=read('data/pfl/fighterapi-snapshot.json');
 }else{
   const checked=page.match(/id="combat-source" data-checked="([^"]+)"/)?.[1];
   const fights=bases('ufc',card,now);
   const sameCard=!page.includes('data-conflict="true"')&&fights.length&&fights.every(f=>page.includes('data-bout="'+esc(f.id)+'" data-day="'+esc(f.date)+'" data-left="'+norm(f.names[0])+'" data-right="'+norm(f.names[1])+'"'));
   if(sameCard&&C.fresh(checked,now,6*60)){console.log('Reuse recent UFC card comparison');return}
   try{api=await ufcData(card,process.env.FIGHTERAPI_API_KEY,now,request,!sameCard)}
   catch(e){console.warn('::warning::FighterAPI UFC schedule unavailable',Number(e.status)||'no response');return}
 }
 const result=panels(sport,card,api,now);
 console.log(sport.toUpperCase(),'FighterAPI comparison',JSON.stringify(result.counts));
 if(!result.html){console.warn('::warning::No matching alternate schedule. Original capture timestamps remain in force.');return}
 const marker=/<template id="combat-source"[^>]*>[\s\S]*?<\/template>/;
 if(!marker.test(page))throw Error('Missing app comparison template');
 const template='<template id="combat-source" data-checked="'+esc(api.retrievedAt)+'">'+result.html+'</template>';
 fs.writeFileSync(target,page.replace(marker,()=>template));
}
if(require.main===module)main(process.argv[2]).catch(e=>{console.error('Combat comparison failed:',e.name);process.exitCode=1});
module.exports={panels,ufcData,market};
