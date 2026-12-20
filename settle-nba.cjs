'use strict';
const fs=require('node:fs'),{parseBox}=require('./nba-splits.cjs'),{day}=require('./ladder-engine');
function grade(leg,box,date){
  if(!box||leg.game!=='espn-'+box.id||day(Date.parse(box.date))!==date||Math.abs(Date.parse(box.date)-leg.start)>3600000||
    !Number.isFinite(leg.start)||!(leg.observed<leg.start)||!['Under','Over'].includes(leg.side)||leg.line%1!==.5)return;
  const teams=box.teams.filter(t=>t.name===leg.team);
  if(teams.length!==1||!box.teams.every(t=>leg.event.split(' @ ').includes(t.name)))return;
  const players=teams[0].players.filter(p=>'nba/'+p.id===leg.id&&p.name===leg.player);
  if(players.length!==1||players[0].out)return;
  const values=leg.market.split(' + ').map(k=>players[0].stats?.[['Points','Rebounds','Assists'].indexOf(k)]);
  if(!values.every(v=>Number.isInteger(v)&&v>=0))return;
  leg.actual=values.reduce((n,v)=>n+v,0);
  leg.result=(leg.side==='Over'?leg.actual>leg.line:leg.actual<leg.line)?'W':'L';
  leg.gradeSource='ESPN final box score';
}
async function settle(){
 const path='feed/club1000_history.json',records=JSON.parse(fs.readFileSync(path)),cache=new Map(),now=Date.now();
 for(const record of records){
   if(record.result!=='PENDING'||record.date>=day(now))continue;
   for(const leg of record.legs){
     if(leg.league!=='NBA'||leg.result!=='PENDING'||!/^espn-\d+$/.test(leg.game)||!(Date.parse(record.generated)<leg.start&&leg.start<now))continue;
     const id=leg.game.slice(5);
     if(!cache.has(id)){
       try{
         const response=await fetch('https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event='+id,{signal:AbortSignal.timeout(12000)});
         cache.set(id,response.ok?parseBox(await response.json(),id):null);
       }catch{cache.set(id,null)}
     }
     grade(leg,cache.get(id),record.date);
     console.log(record.date,id,leg.player,leg.actual,leg.result);
   }
   if(record.legs.length&&record.legs.every(l=>['W','L'].includes(l.result))){
     record.result=record.legs.every(l=>l.result==='W')?'W':'L';
     record.graded=new Date().toISOString();
   }
 }
 fs.writeFileSync(path,JSON.stringify(records)+'\n');
}
module.exports=grade;
if(require.main===module)settle().catch(e=>{console.error(e);process.exitCode=1});
