const fs=require('node:fs');
const path='data/nba-splits.json';
function parseBox(data,id){
  const c=data.header?.competitions?.[0],sides=data.boxscore?.players;
  if(String(c?.id)!==id||c.status?.type?.name!=='STATUS_FINAL'||!c.status.type.completed||
     !Number.isFinite(Date.parse(c.date))||sides?.length!==2)return;
  const teams=[];
  for(const side of sides){
    const tid=side.team.id,score=c.competitors.find(x=>x.team.id===tid)?.score;
    const group=side.statistics.find(x=>x.labels?.includes('PTS'));
    if(!tid||!group||!side.team.displayName)return;
    const players=[],seen=new Set();
    for(const row of group.athletes){
      const a=row.athlete;
      if(!a?.id||!a.displayName||seen.has(a.id))return;
      seen.add(a.id);
      const p={id:a.id,name:a.displayName,pos:a.position?.abbreviation||''};
      if(row.didNotPlay===true||row.active===false){
        if(row.stats?.length&&Number(row.stats[0])>0)return;
        players.push({...p,out:true});continue;
      }
      const values=['PTS','REB','AST'].map(k=>row.stats?.[group.labels.indexOf(k)]);
      if(!values.every(v=>/^\d+$/.test(String(v))))return;
      players.push({...p,stats:values.map(Number)});
    }
    if(players.filter(p=>p.stats).length<5||!(Number(score)>0)||players.reduce((n,p)=>n+(p.stats?.[0]||0),0)!==Number(score))return;
    teams.push({id:tid,name:side.team.displayName,players});
  }
  if(teams[0].id!==teams[1].id)return {id,date:c.date,teams};
}
module.exports={parseBox};
async function get(route){
  for(let i=0;i<3;i++){
    try{
      const res=await fetch('https://site.api.espn.com/apis/site/v2/sports/basketball/nba/'+route,{signal:AbortSignal.timeout(12000)});
      if(res.ok)return await res.json();
      if(res.status===404)return;
    }catch{}
    await new Promise(r=>setTimeout(r,1000*(i+1)));
  }
}
async function collect(){
  const now=Date.now(),cut=now-32*86400000;
  const day=t=>new Date(t).toISOString().slice(0,10).replaceAll('-','');
  const prior=fs.existsSync(path)?JSON.parse(fs.readFileSync(path)).games.filter(g=>Date.parse(g.date)>cut):[];
  const boxes=new Map(prior.map(g=>[g.id,g]));
  const slate=await get('scoreboard?limit=500&dates='+day(cut)+'-'+day(now));
  const saved=require('./feed/nba_completed_games.json').games.filter(g=>Date.parse(g.date)>cut&&Date.parse(g.date)<now).map(g=>String(g.event_id));
  const ids=[...new Set(saved.concat((slate?.events||[]).filter(e=>e.status?.type?.completed&&Date.parse(e.date)>cut&&Date.parse(e.date)<now).map(e=>e.id)))];
  const queue=ids.filter(id=>!boxes.has(id));
  console.log('Finals',ids.length,'cached',prior.length);
  let reported=false;
  async function worker(){
    while(queue.length){
      const id=queue.shift();
      const data=await get('summary?event='+id);
      const game=data&&parseBox(data,id);
      if(!reported&&data){
        reported=true;
        const sample=data.boxscore?.players?.[0]?.statistics?.[0];
        console.log('box format',id,data.header?.competitions?.[0]?.status?.type, sample?.labels,JSON.stringify(sample?.athletes?.[0])?.slice(0,800));
      }
      if(game&&Date.parse(game.date)>cut&&Date.parse(game.date)<now)boxes.set(id,game);
      await new Promise(r=>setTimeout(r,300));
    }
  }
  await Promise.all(Array.from({length:3},worker));
  const games=[...boxes.values()].sort((a,b)=>Date.parse(b.date)-Date.parse(a.date));
  console.log('Valid boxes',games.length);
  if(ids.length<30||games.length<30||ids.filter(id=>boxes.has(id)).length<ids.length*.85)throw Error('Insufficient verified box scores');
  fs.writeFileSync(path,JSON.stringify({generated:new Date(now).toISOString(),total:ids.length,games:games.filter(g=>ids.includes(g.id))})+'\n');
}
if(require.main===module)collect().catch(e=>{console.error(e);process.exitCode=1});
