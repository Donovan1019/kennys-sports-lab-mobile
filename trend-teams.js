'use strict';
function teamTrends(data,league,now){
  const fetched=Date.parse(data?.fetched_at);
  if(!['NBA','NHL','NFL'].includes(league)||data?.league!==league.toLowerCase()||
    data.source!=='espn-public-completed-league-games'||!Array.isArray(data.games)||!(fetched<=now))return [];
  const teams=new Map(),seen=new Set();
  for(const g of data.games){
    const t=Date.parse(g?.date);
    if(!g?.event_id||!g.home||!g.away||g.home===g.away||!(t<fetched)||
      ![g.home_score,g.away_score].every(n=>Number.isInteger(n)&&n>=0)||g.home_score+g.away_score===0)continue;
    if(seen.has(g.event_id))return [];
    seen.add(g.event_id);
    for(const side of ['home','away']){
      const team=g[side],other=side==='home'?'away':'home';
      if(!teams.has(team))teams.set(team,[]);
      teams.get(team).push({t,side,scored:g[side+'_score'],allowed:g[other+'_score']});
    }
  }
  const rows=[];
  for(const [team,games] of teams){
    games.sort((a,b)=>b.t-a.t);
    const recent=games.slice(0,10);
    if(recent.length<10||fetched-recent[9].t>120*86400000)continue;
    const sum=recent.reduce((n,g)=>n+g.allowed,0);
    const split=(label,list)=>{
      if(!list.length)return label+' · no games';
      const wins=list.filter(g=>g.scored>g.allowed).length;
      const ties=list.filter(g=>g.scored===g.allowed).length;
      return label+' · '+wins+'W '+(list.length-wins-ties)+'L'+(ties?' '+ties+'T':'')+' · '+
        (list.reduce((n,g)=>n+g.allowed,0)/list.length).toFixed(1)+' allowed'+(list.length<5?' (small sample)':'');
    };
    const lines=['home','away'].map(side=>split(side==='home'?'Home':'Away',recent.filter(g=>g.side===side)));
    for(const result of ['win','loss']){
      lines.push(split('After '+result,recent.filter((g,i)=>{
        const prev=games[i+1];
        return prev&&g.t>prev.t&&g.t-prev.t<30*86400000&&(result==='win'?prev.scored>prev.allowed:prev.scored<prev.allowed);
      })));
    }
    rows.push({team,sum,lines,start:recent[0].t});
  }
  rows.sort((a,b)=>a.sum-b.sum||a.team.localeCompare(b.team));
  return rows.map(r=>({...r,rank:1+rows.filter(x=>x.sum<r.sum).length,total:rows.length}));
}
function rotationNote(r,now){
  const time=Date.parse(r.officialAt);
  if(r.league!=='NBA'||!(time<=now&&now-time<3600000)||!Array.isArray(r.rotation))return '';
  const outs=r.rotation.filter(s=>typeof s==='string'&&s.includes(' · Out · ')&&!s.startsWith(r.player+' · '));
  return outs.length?'Listed out for '+r.team+' — '+outs.join(' / '):'';
}
if(typeof module!=='undefined')module.exports={teamTrends,rotationNote};
