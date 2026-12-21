import fs from 'node:fs/promises';
const games=[];
for (const year of [2025,2026]) {
  for (let month=3;month<=11;month++) {
    const start=new Date(Date.UTC(year,month-1,1)).toISOString().slice(0,10);
    const end=new Date(Date.UTC(year,month,0)).toISOString().slice(0,10);
    const url=new URL('https://statsapi.mlb.com/api/v1/schedule');
    url.search=new URLSearchParams({sportId:'1',gameTypes:'R',startDate:start,endDate:end,hydrate:'linescore',fields:'dates,date,games,gamePk,status,abstractGameState,teams,team,id,home,away,score,linescore,innings,num,runs,resumeDate,resumedFromDate'});
    let data;
    for(let attempt=1;attempt<=4;attempt++){
      try {
        const response=await fetch(url,{signal:AbortSignal.timeout(60000)});
        if(!response.ok) throw Error('MLB HTTP '+response.status);
        data=await response.json();
        if(!Array.isArray(data.dates)) throw Error('Missing dates');
        break;
      } catch(error){ if(attempt===4) throw error; await new Promise(r=>setTimeout(r,attempt*1500)); }
    }
    for(const d of data.dates) for(const g of d.games) {
      if(g.status.abstractGameState!=='Final'||g.resumeDate||g.resumedFromDate) continue;
      const h=g.teams.home,a=g.teams.away;
      if(!Number.isInteger(h.score)||!Number.isInteger(a.score)||h.score===a.score) continue;
      const innings=g.linescore?.innings||[];
      function through(n){
        const selected=innings.filter(i=>i.num>=1&&i.num<=n);
        if(new Set(selected.map(i=>i.num)).size!==n || selected.some(i=>![i.home?.runs,i.away?.runs].every(Number.isInteger)))return null;
        return selected.reduce((s,i)=>s+i.home.runs+i.away.runs,0);
      }
      const first=through(1),five=through(5);
      games.push({id:g.gamePk,date:d.date,home:h.team.id,away:a.team.id, outcomes:[Number(h.score>a.score),Number(h.score-a.score>=2),Number(h.score+a.score>=9),five===null?null:Number(five>=5),first===null?null:Number(first===0)]});
    }
  }
}
const labels=['Home moneyline','Home −1.5 runs','Full game over 8.5','First five over 4.5','No run in first inning'];
const history=new Map();
function entry(key){if(!history.has(key))history.set(key,{n:0,hits:0});return history.get(key);}
const report={};
const unique=[...new Map(games.map(g=>[g.id,g])).values()].sort((a,b)=>a.date.localeCompare(b.date));
for(let begin=0;begin<unique.length;){
  let end=begin+1;
  while(end<unique.length&&unique[end].date===unique[begin].date)end++;
  const day=unique.slice(begin,end);
  const year=day[0].date.slice(0,4);
  if(!report[year])report[year]=labels.map(label=>({label,n:0,hits:0,league:0,team:0}));
  for(const update of [false,true])for(const game of day)game.outcomes.forEach((y,i)=>{
    if(y===null)return;
    const league=entry(i+'/league'),home=entry(i+'/home/'+game.home),away=entry(i+'/away/'+game.away);
    if(update){for(const rec of [league,home,away]){rec.n++;rec.hits+=y;}return;}
    if(league.n<100)return;
    const base=league.hits/league.n;
    const p=((home.hits+30*base)/(home.n+30)+(away.hits+30*base)/(away.n+30))/2;
    const record=report[year][i];record.n++;record.hits+=y;record.league+=(base-y)**2;record.team+=(p-y)**2;
  });
  begin=end;
}
for(const markets of Object.values(report))for(const m of markets){if(!m.n)throw Error('No valid outcomes: '+m.label);m.team/=m.n;m.league/=m.n;}
await fs.mkdir('data/mlb',{recursive:true});
await fs.writeFile('data/mlb/game-market-replay.json',JSON.stringify(report,null,2)+'\n');
