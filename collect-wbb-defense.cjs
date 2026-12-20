const {womensFinal,collegeDefense}=require('./college-defense');
const {day}=require('./ladder-engine');
const fs=require('node:fs');
const now=Date.now(),today=Date.parse(day(now));
const date=n=>new Date(today-n*86400000).toISOString().slice(0,10).replaceAll('-','');
const events=new Map();
async function collect(a,b){
  const dates=a===b?date(a):date(a)+'-'+date(b);
  for(let i=0;i<3;i++){
    try{
      const r=await fetch('https://site.api.espn.com/apis/site/v2/sports/basketball/womens-college-basketball/scoreboard?groups=50&limit=500&dates='+dates,{signal:AbortSignal.timeout(20000)});
      if(!r.ok)throw Error('HTTP '+r.status);
      const data=await r.json();
      if(!Array.isArray(data.events)||!data.leagues?.some(l=>l.slug==='womens-college-basketball'))throw Error('Invalid league or events');
      if(data.events.length>=500)throw Error('Truncated');
      for(const e of data.events){
        const g=womensFinal(e);
        if(g?.event_id&&Date.parse(g.date)<=now)events.set(g.event_id,g);
      }
      return;
    }catch(error){
      console.log(dates,error.message);
      if(a!==b)break;
      if(i===2)throw error;
      await new Promise(resolve=>setTimeout(resolve,1500));
    }
  }
  const m=Math.floor((a+b)/2);
  await collect(a,m+1);await collect(m,b);
}
(async()=>{
  for(let i=0;i<49;i+=7)await collect(i+6,i);
  const data={provider:'espn-wbb-finals',fetched_at:new Date(now).toISOString(),games:[...events.values()]};
  const rows=collegeDefense(data,'NCAAW',now);
  console.log(data.games.length,'finals',rows.length,'ranked teams');
  if(!rows.length)throw Error('No qualifying teams, preserving prior snapshot');
  fs.writeFileSync('data/wbb-defense.json',JSON.stringify(data)+'\n');
})().catch(e=>{console.error(e);process.exitCode=1});
