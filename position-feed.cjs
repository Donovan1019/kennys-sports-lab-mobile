const fs=require('node:fs');
const file='data/position-history.json';
const prior=fs.existsSync(file)?JSON.parse(fs.readFileSync(file)):{};
const result={generated:new Date().toISOString()};
async function get(path){
 for(let i=0;i<2;i++)try{
  const r=await fetch('https://site.api.espn.com/apis/site/v2/sports/'+path,{signal:AbortSignal.timeout(12000)});
  if(r.ok)return await r.json();
 }catch{}
}
const roster=new Map();
async function positions(team){
 if(!roster.has(team))roster.set(team,get('football/nfl/teams/'+team+'/roster').then(d=>{
   const byId=new Map();
   for(const group of d?.athletes||[])for(const p of group.items||[])byId.set(p.id,p.position?.abbreviation);
   return byId;
 }));
 return roster.get(team);
}
async function parse(league,game,d){
 const c=d?.header?.competitions?.[0],sides=d?.boxscore?.players;
 if(c?.id!==game.event_id||!c.status?.type?.completed||sides?.length!==2)return;
 const teams=[];
 for(const side of sides){
  const name=side.team.displayName;
  if(![game.home,game.away].includes(name))return;
  const nfl=league==='nfl',map=nfl?await positions(side.team.id):null;
  const groups={};
  for(const category of (nfl?['passing','receiving','rushing']:['forwards','defenses'])){
   const block=side.statistics.find(b=>b.name===category);
   if(!block)return;
   const seen=new Set();
   let unknown=false;
   for(const row of block.athletes){
    if(row.didNotPlay||!row.stats?.length)continue;
    const id=row.athlete?.id;
    if(!id||seen.has(id))return;
    seen.add(id);
    const pos=row.athlete.position?.abbreviation||map?.get(id);
    const group=nfl?pos:category==='defenses'?'D':'F';
    const keys=nfl?category==='receiving'?['YDS','REC','TGTS']:['YDS']:['G','A','SOG'];
    const vals=keys.map(k=>row.stats[block.labels.indexOf(k)]);
    if(!vals.every(x=>/^-?\d+$/.test(String(x))))return;
    if(!group){if(vals.some(Number))unknown=true;continue}
    const label=nfl?group+' '+category:group;
    const sums=groups[label]??=keys.map(()=>0);
    vals.forEach((v,i)=>sums[i]+=Number(v));
   }
   if(unknown)for(const label of Object.keys(groups))if(label.endsWith(' '+category))delete groups[label];
  }
  if(nfl?!Object.keys(groups).length:!groups.F||!groups.D)return;
  teams.push({name,groups});
 }
 if(teams[0].name===teams[1].name)return;
 return {id:game.event_id,date:game.date,teams};
}
async function collect(league){
 const archive=require('./feed/'+league+'_completed_games.json');
 const cutoff=Date.now()-(league==='nfl'?85:32)*86400000;
 const source=archive.games.filter(g=>Date.parse(g.date)>cutoff&&Date.parse(g.date)<Date.now());
 const cache=new Map((prior[league]?.games||[]).map(g=>[g.id,g]));
 const queue=source.filter(g=>!cache.has(g.event_id));
 async function worker(){
  while(queue.length){
   const game=queue.pop();
   const d=await get((league==='nfl'?'football/nfl':'hockey/nhl')+'/summary?event='+game.event_id);
   const box=await parse(league,game,d);
   if(box)cache.set(game.event_id,box);
   await new Promise(r=>setTimeout(r,250));
  }
 }
 await Promise.all(Array.from({length:4},worker));
 const games=source.map(g=>cache.get(g.event_id)).filter(Boolean).sort((a,b)=>Date.parse(b.date)-Date.parse(a.date));
 console.log(league,games.length,'of',source.length,'finals',new Set(games.flatMap(g=>g.teams.map(t=>t.name))).size,'teams');
 if(games.length<30||games.length<source.length*.6)throw Error('Insufficient coverage for '+league);
 result[league]={total:source.length,games};
}
(async()=>{
 await Promise.all(['nhl','nfl'].map(collect));
 fs.writeFileSync(file,JSON.stringify(result)+'\n');
})().catch(e=>{console.error(e);process.exitCode=1});
