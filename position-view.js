function positionRows(snapshot,league,key,stat,now){
 const data=snapshot?.[league];
 if(!data?.games?.length||!(Date.parse(snapshot.generated)<=now))return [];
 const byTeam=new Map(),ids=new Set();
 for(const g of data.games){
   if(ids.has(g.id)||g.teams?.length!==2||!(Date.parse(g.date)<Date.parse(snapshot.generated)))return [];
   ids.add(g.id);
   for(const [i,t] of g.teams.entries()){
     const value=g.teams[1-i].groups[key]?.[stat];
     if(!Number.isFinite(value))continue;
     if(!byTeam.has(t.name))byTeam.set(t.name,[]);
     byTeam.get(t.name).push({value,date:g.date});
   }
 }
 const rows=[];
 for(const [team,logs] of byTeam){
   if(logs.length<5)continue;
   logs.sort((a,b)=>Date.parse(b.date)-Date.parse(a.date));
   const sample=logs.slice(0,10),values=sample.map(x=>x.value);
   rows.push({team,values,latest:sample[0].date,avg:values.reduce((a,b)=>a+b,0)/values.length});
 }
 rows.sort((a,b)=>a.avg-b.avg);
 return rows.map(r=>({...r,rank:1+rows.filter(x=>x.avg<r.avg).length}));
}
if(typeof module!=='undefined')module.exports=positionRows;
else window.positionView=function(snapshot,league,panel,rows,info){
 const nfl=league==='nfl';
 const groups=nfl?{'QB passing':['Passing yards'],'RB rushing':['Rushing yards'],'WR receiving':['Receiving yards','Receptions','Targets'],'TE receiving':['Receiving yards','Receptions','Targets'],'RB receiving':['Receiving yards','Receptions','Targets']}:{F:['Goals','Assists','Shots on goal'],D:['Goals','Assists','Shots on goal']};
 const control=(label)=>{
   const el=document.createElement('select');el.setAttribute('aria-label',label);panel.append(el);return el;
 };
 const position=control('Position'),stat=control('Statistic');
 for(const key of Object.keys(groups))position.add(new Option(nfl?key:key==='F'?'Forwards':'Defensemen',key));
 function draw(){
   rows.replaceChildren();
   const list=positionRows(snapshot,league,position.value,stat.selectedIndex,Date.now());
   if(!list.length){info.textContent='No verified five-game samples.';return}
   const data=snapshot[league];
   info.textContent='ESPN · '+data.games.length+'/'+data.total+' archived finals · '+list.length+' teams ranked by fewest allowed. Last 5–10 games with recorded group stats. Missing groups excluded.'+(nfl?' Positions use roster IDs when absent from game logs.':'');
   list.forEach(r=>{
     const card=document.createElement('article');
     for(const [tag,str] of [['small','Rank '+r.rank+' · Through '+new Date(r.latest).toLocaleDateString('en-US',{timeZone:'America/New_York'})],['h3',r.team],['b',r.avg.toFixed(1)+' '+stat.selectedOptions[0].text.toLowerCase()+' allowed per game'],['small',r.values.length+' games · Latest first · '+r.values.join(', ')]]){
       const el=document.createElement(tag);el.textContent=str;card.append(el);
     }
     rows.append(card);
   });
 }
 position.onchange=()=>{stat.replaceChildren();for(const name of groups[position.value])stat.add(new Option(name));draw()};
 stat.onchange=draw;position.onchange();
};
