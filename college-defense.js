'use strict';
function collegeDefense(d,league,now){
  const men=league==='NCAAB', fetched=Date.parse(d?.fetched_at);
  if(!(fetched<=now)||!Array.isArray(d?.games)||(men?d.provider!=='espn-public':league!=='NCAAW'||d.provider!=='espn-wbb-finals'))return [];
  const seen=new Set(),teams=new Map();
  for(const g of d.games){
    const t=Date.parse(g?.date);
    if(!(t<=fetched&&fetched-t<=49*86400000)||!g.event_id||g.teams?.length!==2)continue;
    const [a,b]=g.teams;
    if(![a,b].every(x=>x?.id&&x.name&&Number.isInteger(x.points)&&x.points>0)||a.id===b.id||a.points===b.points)continue;
    if(seen.has(g.event_id))return [];
    seen.add(g.event_id);
    const pace=[a,b].every(x=>Number.isFinite(x.possessions_est)&&x.possessions_est>0)?(a.possessions_est+b.possessions_est)/2:null;
    for(const [x,y] of [[a,b],[b,a]]){
      if(!teams.has(x.id))teams.set(x.id,[]);
      teams.get(x.id).push({team:x.name,allowed:y.points,win:x.points>y.points,t,pace,side:g.neutral?'neutral':x.homeAway,date:g.date});
    }
  }
  const rows=[];
  for(const games of teams.values()){
    games.sort((a,b)=>b.t-a.t);
    const sample=games.slice(0,10);
    if(sample.length<10)continue;
    const sum=sample.reduce((n,g)=>n+g.allowed,0);
    const lines=[];
    if(men&&sample.every(g=>g.pace)){
      const possessions=sample.reduce((n,g)=>n+g.pace,0);
      lines.push((100*sum/possessions).toFixed(1)+' allowed per 100 estimated possessions · '+(possessions/10).toFixed(1)+' possessions per game');
    }
    function split(label,list){
      if(!list.length)return;
      const w=list.filter(g=>g.win).length;
      lines.push(label+' · '+w+'W '+(list.length-w)+'L · '+(list.reduce((n,g)=>n+g.allowed,0)/list.length).toFixed(1)+' allowed'+(list.length<5?' (small sample)':''));
    }
    split('Last five',sample.slice(0,5));
    for(const side of ['home','away','neutral'])split((men?'Listed ':'')+side,sample.filter(g=>g.side===side));
    for(const win of [true,false])split(win?'After win':'After loss',sample.filter((g,i)=>games[i+1]?.win===win&&games[i+1].t<g.t));
    rows.push({team:sample[0].team,start:sample[0].t,dateOnly:men?sample[0].date:null,sum,lines});
  }
  rows.sort((a,b)=>a.sum-b.sum||a.team.localeCompare(b.team));
  return rows.map(r=>({...r,total:rows.length,rank:1+rows.filter(x=>x.sum<r.sum).length}));
}
function womensFinal(e){
  const c=e?.competitions?.[0];
  if(c?.status?.type?.completed!==true||c.status.type.name!=='STATUS_FINAL'||c.competitors?.length!==2)return null;
  return {event_id:e.id,date:e.date,neutral:c.neutralSite===true,teams:c.competitors.map(x=>({
    id:x.team?.id,name:x.team?.displayName,points:Number(x.score),homeAway:c.neutralSite===false?x.homeAway:undefined
  }))};
}
async function womensHistory(current){
  const day=offset=>new Date(Date.parse(Ladder.day(Date.now()))-offset*86400000).toISOString().slice(0,10).replaceAll('-','');
  const games=[];
  async function range(old,recent){
    if(!current())throw Error();
    const dates=day(old)+'-'+day(recent);
    const response=await fetch('https://site.api.espn.com/apis/site/v2/sports/basketball/womens-college-basketball/scoreboard?groups=50&limit=500&dates='+dates,{signal:AbortSignal.timeout(15000)});
    if(!response.ok)throw Error();
    const d=await response.json();
    if(!Array.isArray(d.events))throw Error();
    if(d.events.length>=500){
      if(old===recent)throw Error();
      const mid=Math.floor((old+recent)/2);
      await range(old,mid+1);await range(mid,recent);return;
    }
    for(const event of d.events){
      const final=womensFinal(event);
      if(final)games.push(final);
    }
  }
  for(let i=0;i<49;i+=7)await range(i+6,i);
  return {provider:'espn-wbb-finals',games,fetched_at:new Date().toISOString()};
}
if(typeof module!=='undefined')module.exports={collegeDefense,womensFinal};
