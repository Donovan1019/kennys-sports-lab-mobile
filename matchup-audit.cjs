'use strict';
const fs=require('node:fs'),Ladder=require('./ladder-engine'),screen=require('./trend-screen');
function update(records,feed,boxes,now){
 const stamp=Date.parse(feed.generated),published=Date.parse(boxes.generated);
 const ids=new Set(records.map(r=>r.key));
 if(feed.schema===1&&stamp<=now&&now-stamp<900000&&feed.date===Ladder.day(now)&&Array.isArray(feed.legs)){
   const screened=screen(feed,boxes);
   if(screened){
     for(const club of [false,true]){
       const tickets=Ladder.rank({...feed,legs:screened.legs},now,'',0,club);
       for(const t of tickets)for(const r of t.legs||[]){
         if(!r.splitNote||r.league!=='NBA'||r.until<=now||r.start<=now)continue;
         const key=JSON.stringify([r.game,r.id,r.market,r.side,r.line]);
         if(ids.has(key))continue;
         ids.add(key);
         const {game,id,team,opponent,player,market,side,line,price,book,start,splitNote,splitFlag}=r;
         records.push({modelVersion:Ladder.version,key,game,id,team,opponent,player,market,side,line,price,book,start,splitNote,splitFlag,
           saved:now,source:feed.generated,history:boxes.generated,result:'pending'});
       }
     }
   }
 }
 const finals=new Map();
 for(const game of boxes.games){
   if(finals.has(game.id))finals.set(game.id,null);
   else finals.set(game.id,game);
 }
 for(const r of records){
   if(r.result!=='pending'||!(r.saved<r.start&&r.start<published&&published<=now))continue;
   const game=finals.get(r.game.replace(/^espn-/,''));
   if(!game||!(r.saved<Date.parse(game.date)&&Date.parse(game.date)<published)||game.teams.length!==2||
      !game.teams.some(t=>t.name===r.opponent))continue;
   const players=game.teams.find(t=>t.name===r.team)?.players.filter(p=>'nba/'+p.id===r.id);
   if(players?.length!==1)continue;
   const p=players[0];
   if(p.out===true){r.result='DNP';continue}
   const parts=r.market.split(' + ').map(k=>p.stats?.[['Points','Rebounds','Assists'].indexOf(k)]);
   if(!parts.every(n=>Number.isInteger(n)&&n>=0))continue;
   r.actual=parts.reduce((s,v)=>s+v,0);
   r.result=r.actual===r.line?'push':(r.side==='Over'?r.actual>r.line:r.actual<r.line)?'hit':'miss';
 }
 return records;
}
module.exports=update;
if(require.main===module){
 const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
 const file='feed/matchup-audit.json',path='feed/ladder_up.json';
 if(read(path).date<Ladder.day(Date.now()))require('node:child_process').execFileSync(process.execPath,['scripts/build_ladder.cjs'],{stdio:'inherit'});
 const rows=update(fs.existsSync(file)?read(file):[],read(path),read('data/nba-splits.json'),Date.now());
 fs.writeFileSync(file,JSON.stringify(rows)+'\n');
 console.log('Recorded NBA lines',rows.length);
}
