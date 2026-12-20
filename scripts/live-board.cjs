// One bounded page per explicit dispatch. Never read closing or pregame fallback prices.
const fs=require('node:fs');
const leagues=['NBA','NFL','NHL','MLB','WNBA','NCAAB','NCAAW','NCAAF','UFC','PFL'];
function snapshot(events,league,now){
  if(!Array.isArray(events)||!leagues.includes(league))throw Error('Invalid live response');
  const games=[];
  for(const e of events){
    const s=e?.status,start=Date.parse(s?.startsAt);
    if(e?.leagueID!==league||!e.eventID||s?.started!==true||!(start<=now)||s.ended||s.finalized||s.cancelled||s.completed||s.postponed||s.suspended)continue;
    const name=t=>t?.names?.long||t?.names?.medium;
    const home=name(e.teams?.home),away=name(e.teams?.away);
    if(!home||!away||home===away)continue;
    const lines=[];
    for(const m of Object.values(e.odds||{})){
      if(!m?.periodID||!m.statID||!m.betTypeID||!m.sideID||!m.statEntityID||m.started===false||m.ended||m.cancelled||m.available===false)continue;
      const id=m.statEntityID,player=e.players?.[id];
      const person=player?.names?.display||name(player)||player?.name;
      const team=id==='home'?home:id==='away'?away:id==='all'?'Game':null;
      if(!person&&!team)continue;
      for(const [book,q] of Object.entries(m.byBookmaker||{})){
        const at=Date.parse(q?.lastUpdatedAt),price=Number(q?.odds);
        if(!['draftkings','fanduel','betmgm','onyx'].includes(book)||q?.available!==true||
          !(start<at&&at<=now&&now-at<120000)||!Number.isInteger(price)||Math.abs(price)<100||Math.abs(price)>=100000)continue;
        const point=q.spread??q.overUnder;
        if(['sp','ou'].includes(m.betTypeID)&&(point==null||String(point).trim()===''||!Number.isFinite(Number(point))))continue;
        lines.push({book,price,at,period:m.periodID,kind:person?'Player prop':({ml:'Moneyline',sp:'Spread',ou:'Total'}[m.betTypeID]||'Other'),
          label:[person||team,m.statID,m.betTypeID,m.sideID,point].filter(x=>x!=null).join(' · ')});
      }
    }
    games.push({event:e.eventID,title:away+' @ '+home,start,lines});
  }
  return {league,generated:now,games};
}
module.exports={snapshot};
if(require.main===module)(async()=>{
  const league=process.env.LEAGUE,key=process.env.SPORTSGAMEODDS_API_KEY;
  if(!key||!leagues.includes(league))throw Error('Missing key or unsupported league');
  const query=new URLSearchParams({leagueID:league,started:'true',ended:'false',oddsAvailable:'true',limit:'10'});
  const res=await fetch('https://api.sportsgameodds.com/v2/events?'+query,{headers:{'x-api-key':key},signal:AbortSignal.timeout(15000)});
  if(!res.ok)throw Error('Live provider HTTP '+res.status);
  const payload=await res.json();
  if(payload.success===false)throw Error('Live provider rejected request');
  const data=snapshot(payload.data,league,Date.now());
  fs.mkdirSync('feed/live',{recursive:true});
  fs.writeFileSync('feed/live/'+league+'.json',JSON.stringify(data));
  console.log(data.games.length+' active events, '+data.games.reduce((n,g)=>n+g.lines.length,0)+' recent quotes');
})();
