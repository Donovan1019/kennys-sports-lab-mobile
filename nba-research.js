function nbaCompare(games,teamId,playerId,mateId,stat,position){
  const played=[],missed=[],defense=[],seen=new Set();
  for(const game of games){
    if(seen.has(game.id))continue;
    seen.add(game.id);
    const team=game.teams.find(t=>t.id===teamId);
    if(!team)continue;
    const opponent=game.teams.find(t=>t.id!==teamId);
    const active=opponent.players.filter(p=>p.stats);
    const classified=active.every(p=>/^(PG|SG|G|SF|PF|F|C)$/.test(p.pos));
    const group=active.filter(p=>p.pos.endsWith(position));
    if(classified&&group.length)defense.push(group.reduce((n,p)=>n+p.stats[stat],0));
    const player=team.players.find(p=>p.id===playerId);
    const mate=team.players.find(p=>p.id===mateId);
    if(!player?.stats||!mate||playerId===mateId)continue;
    if(mate.out===true)missed.push(player.stats[stat]);
    else if(mate.stats)played.push(player.stats[stat]);
  }
  return {played,missed,defense};
}
if(typeof module!=='undefined')module.exports={nbaCompare};
else {
  const panel=document.getElementById('nbaPanel');
  const select=(label,entries)=>{
    const control=document.createElement('select');
    const wrap=document.createElement('label');
    wrap.textContent=label;wrap.style.flex='1 1 190px';control.style.width='100%';
    wrap.append(control);panel.append(wrap);
    for(const [value,name] of entries)control.add(new Option(name,value));
    return control;
  };
  function nbaResearch(d,root,status){
    panel.replaceChildren();
    const games=d.games;
    const teams=new Map(),names=new Map();
    for(const game of games)for(const team of game.teams){
      teams.set(team.id,team.name);
      if(!names.has(team.id))names.set(team.id,new Map());
      for(const p of team.players)if(p.stats)names.get(team.id).set(p.id,p.name);
    }
    const sorted=m=>[...m].sort((a,b)=>a[1].localeCompare(b[1]));
    const team=select('Team',sorted(teams)),pos=select('Opponent position',[['G','Guards'],['F','Forwards'],['C','Centers']]);
    const stat=select('Stat',[[0,'Points'],[1,'Rebounds'],[2,'Assists']]);
    const player=select('Player',[]),mate=select('Teammate',[]);
    const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
    const put=(el,tag,msg)=>{const n=document.createElement(tag);n.textContent=msg;el.append(n);return n};
    function draw(){
      root.replaceChildren();
      const k=Number(stat.value),label=stat.selectedOptions[0].text.toLowerCase();
      const {played,missed,defense}=nbaCompare(games,team.value,player.value,mate.value,k,pos.value);
      const box=put(root,'article','');
      put(box,'small','DEFENSE BY POSITION');
      put(box,'h3',teams.get(team.value)+' vs '+pos.selectedOptions[0].text.toLowerCase());
      const list=(parent,title,a)=>{
        put(parent,'b',title+' · '+(a.length?mean(a).toFixed(1)+' '+label+' per game':'No verified games'));
        if(a.length)put(parent,'small',a.length+' games'+(a.length<5?' · Small sample':'')+' · Latest first · '+a.join(', '));
      };
      list(box,'Allowed',defense);
      put(box,'p','Combined opponent totals by listed position. Games with unavailable or mixed position labels, or no players in this group, are excluded.');
      const card=put(root,'article','');
      put(card,'small','TEAMMATE SPLITS');
      put(card,'h3',player.selectedOptions[0].text+' · '+label);
      const name=mate.selectedOptions[0].text;
      list(card,name+' played',played);list(card,name+' DNP',missed);
      if(played.length>=5&&missed.length>=5){
        const diff=mean(missed)-mean(played);
        put(card,'h3',(diff>0?'+':'')+diff.toFixed(1)+' '+label+' when teammate missed');
      }
      put(card,'p','Only appearances by the selected player count. Missing teammates are excluded unless the box score confirms a DNP. Differences require five games in each group and do not establish cause.');
    }
    function fillMate(){
      const old=mate.value;
      mate.replaceChildren();
      const list=sorted(names.get(team.value)).filter(([id])=>id!==player.value);
      for(const [id,name] of list)mate.add(new Option(name,id));
      if(list.some(([id])=>id===old))mate.value=old;
      draw();
    }
    function fillPlayers(){
      player.replaceChildren();
      for(const [id,name] of sorted(names.get(team.value)))player.add(new Option(name,id));
      fillMate();
    }
    team.onchange=fillPlayers;player.onchange=fillMate;mate.onchange=stat.onchange=pos.onchange=draw;
    status.textContent='ESPN · Latest game '+new Date(games[0].date).toLocaleDateString('en-US',{timeZone:'America/New_York'})+' · '+games.length+' of '+d.total+' archived finals in 32 days · Snapshot '+new Date(d.generated).toLocaleString('en-US',{timeZone:'America/New_York'})+' ET';
    fillPlayers();
  }
  window.nbaResearch=nbaResearch;
}
