'use strict';
// Historical filters affect eligibility only. No conversion to model probabilities.
function screenHistory(data,history){
  const time=Date.parse(data.generated),stamp=Date.parse(history?.generated);
  const games=history?.games;
  if(!(stamp<=time&&time-stamp<=48*3600000)||!Array.isArray(games)||!games.length||
    !games.every(g=>Date.parse(g.date)<stamp&&g.teams?.length===2)||new Set(games.map(g=>g.id)).size!==games.length)return null;
  const teams=new Map();
  for(const g of games){
    for(const [i,t] of g.teams.entries()){
      if(!teams.has(t.name))teams.set(t.name,[]);
      teams.get(t.name).push({players:t.players,against:g.teams[1-i].players,date:Date.parse(g.date)});
    }
  }
  const cache=new Map();
  function check(r){
    if(r.league!=='NBA')return r;
    const keys=r.market.split(' + ').map(m=>['Points','Rebounds','Assists'].indexOf(m));
    if(keys.includes(-1))return r;
    const own=teams.get(r.team),opp=teams.get(r.opponent);
    if(!own||!opp||[own,opp].some(a=>time-Math.max(...a.map(g=>g.date))>5*86400000))return r;
    const id=r.id.split('/').pop(),logs=own.map(g=>({p:g.players.find(p=>p.id===id),players:g.players})).filter(g=>g.p?.stats);
    const positions=new Set(logs.map(g=>g.p.pos));
    if(positions.size!==1||logs.length<5)return r;
    const pos=logs[0].p.pos;
    if(!['G','F','C'].includes(pos))return r;
    const value=p=>keys.reduce((n,k)=>n+p.stats[k],0);
    const hit=p=>r.side==='Over'?value(p)>r.line:value(p)<r.line;
    const notes=[],flags=[],key=pos+r.market;
    if(!cache.has(key)){
      const averages=[];
      for(const [name,rows] of teams){
        const totals=rows.map(g=>g.against.filter(p=>p.stats&&p.pos===pos)).filter(a=>a.length).map(a=>a.reduce((n,p)=>n+value(p),0));
        if(totals.length>=8)averages.push({name,n:totals.length,avg:totals.reduce((n,v)=>n+v,0)/totals.length});
      }
      cache.set(key,averages);
    }
    const list=cache.get(key),op=list.find(t=>t.name===r.opponent);
    if(op&&list.length>=25){
      const rank=1+list.filter(t=>t.avg<op.avg).length;
      notes.push(r.opponent+' vs '+pos+' · '+op.avg.toFixed(1)+' combined '+r.market+' allowed per game · '+rank+'/'+list.length+' (fewest first) · '+op.n+' games');
      if((r.side==='Over'?rank<=5:rank>list.length-5)&&r.last<4)flags.push('Adverse position matchup and fewer than four hits in five');
    }
    const age=time-Date.parse(r.officialAt);
    if(age>=0&&age<=3600000&&r.official?.startsWith('https://ak-static.cms.nba.com/')&&Array.isArray(r.rotation)){
      for(const entry of r.rotation){
        if(!entry.includes(' · Out · '))continue;
        const name=entry.split(' · ')[0];
        const samples=logs.map(g=>({p:g.p,m:g.players.find(x=>x.name===name&&x.id!==id)})).filter(g=>g.m);
        if(new Set(samples.map(g=>g.m.id)).size!==1)continue;
        const off=samples.filter(g=>g.m.out===true),on=samples.filter(g=>g.m.stats);
        if(Math.min(on.length,off.length)<5)continue;
        const a=off.filter(g=>hit(g.p)).length,b=on.filter(g=>hit(g.p)).length;
        notes.push(name+' · '+a+'/'+off.length+' hits when DNP vs '+b+'/'+on.length+' when playing');
        if(a/off.length<=.4&&b/on.length>=.6)flags.push('Lower hit rate without '+name);
      }
    }
    return notes.length?{...r,splitNote:notes.join(' • '),splitFlag:flags.join(' • ')}:r;
  }
  const legs=data.legs.map(check);
  return {legs,stamp,latest:Math.max(...games.map(g=>Date.parse(g.date)))};
}
if(typeof module!=='undefined')module.exports=screenHistory;
