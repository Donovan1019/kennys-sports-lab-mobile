const fs=require('node:fs');
async function get(url){
 const r=await fetch(url,{signal:AbortSignal.timeout(20000)});
 if(!r.ok)throw Error('HTTP '+r.status);
 return r;
}
async function probe(){
 for(const [sport,league] of [['hockey','nhl'],['football','nfl']]){
  const games=require('./feed/'+league+'_completed_games.json').games;
  const d=await (await get('https://site.api.espn.com/apis/site/v2/sports/'+sport+'/'+league+'/summary?event='+games.at(-1).event_id)).json();
  console.log(league,JSON.stringify(d.boxscore.players[0].statistics.map(s=>[s.name,s.labels,s.athletes[0]?.athlete?.position?.abbreviation,s.athletes[0]?.stats])));
 }
 try{
  const s=await (await get('https://data.vsin.com/betting-splits/?source=DK&view=all')).text();
  console.log('Public page',s.length,s.match(/<title>[^<]+/i)?.[0]);
  console.log('Sample',s.match(/<tr[^>]*>[\s\S]*?<\/tr>/gi)?.find(x=>x.includes('%'))?.replace(/\s+/g,' ').slice(0,2300));
 }catch(e){console.log(e.message)}
}
probe()
