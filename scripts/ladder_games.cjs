'use strict';
const {quotes,recent}=require('../matchup-markets.js');
const {decimal,day}=require('../ladder-engine.js');
const avg=a=>a.reduce((s,x)=>s+x,0)/a.length;
const combat=l=>['ufc','pfl'].includes(l);
function valid(g){
  return g?.event_id&&g.home&&g.away&&g.home!==g.away&&
    [g.home_score,g.away_score].every(v=>Number.isInteger(v)&&v>=0)&&Number.isFinite(Date.parse(g.date));
}
function value(g,team,market){
  if(market==='Total')return g.home_score+g.away_score;
  return (g.home_score-g.away_score)*(g.home===team?1:-1);
}
// Select distinct prior games from both sides. Opponent margins are reversed.
function sample(g,rows,team,market){
  const other=g.home===team?g.away:g.home;
  const logs=[],counts=[0,0];
  for(const row of rows){
    const i=[row.home,row.away].includes(team)?0:[row.home,row.away].includes(other)?1:-1;
    if(i<0||counts[i]>=10)continue;
    counts[i]++;
    logs.push({date:row.date,value:value(row,i?other:team,market)*(i&&market!=='Total'?-1:1),i});
    if(logs.length===20)break;
  }
  return {logs,counts};
}
function build(league,sport,calendar,feed,results,now,context){
  const legs=[],summary={quotes:0,pairs:0,markets:{}};
  const done=reason=>({legs,summary:{...summary,reason}});
  const mma=combat(league);
  if(!feed||!recent(feed.fetched_at,now))return done('No fresh game prices');
  const slate=(calendar?.current_slate||[]).filter(g=>g.schedule_source==='ESPN scoreboard'&&
    Date.parse(g.event_start)>now&&day(Date.parse(g.event_start))===day(now));
  if(!slate.length)return done('No matching upcoming schedule');
  if(!results||results.league!==league||results.source!=='espn-public-completed-league-games'||
     !recent(results.fetched_at,now,72*3600000)||!Array.isArray(results.games))return done('Final scores unavailable or stale');
  const days=mma?3650:['nfl','ncaaf','epl'].includes(league)?400:150;
  const rows=results.games.filter(r=>valid(r)&&Date.parse(r.date)>now-days*86400000&&
    Date.parse(r.date)<Date.parse(results.fetched_at)&&day(Date.parse(r.date))<day(now))
    .sort((x,y)=>Date.parse(y.date)-Date.parse(x.date));
  if(new Set(rows.map(x=>String(x.event_id))).size!==rows.length)return done('Ambiguous history');
  for(const g of slate){
    const start=Date.parse(g.event_start),groups=new Map();
    if(mma&&(!g.confirmed||!recent(g.checked,now,1800000)))continue;
    for(const r of quotes(slate,sport,String(g.event_id),start,feed,false,now)){
      if(!recent(r.updated_at,now)||mma&&r.market!=='h2h'||league==='epl'&&r.market==='h2h')continue;
      if(r.market!=='h2h'&&Math.abs(r.point)%1!==.5)continue;
      const home=r.event.split(' @ ')[1]===r.selection;
      const k=JSON.stringify([r.bookmaker,r.market,r.market==='spreads'&&!home?-r.point:r.point]);
      if(!groups.has(k))groups.set(k,[]);
      groups.get(k).push(r);summary.quotes++;
    }
    const cache=new Map();
    for(const pair of groups.values()){
      if(pair.length!==2||pair[0].selection===pair[1].selection)continue;
      const margin=pair.reduce((s,r)=>s+1/decimal(r.price),0);
      if(margin<1||margin>1.2)continue;
      summary.pairs++;
      for(const r of pair){
        const market={h2h:mma?'Fight winner':'Moneyline',spreads:'Spread',totals:'Total'}[r.market];
        const total=market==='Total',team=total||r.selection===r.event.split(' @ ')[1]?g.home:g.away;
        const opponent=team===g.home?g.away:g.home;
        const line=r.point??0,side=total?r.selection:'Win';
        const key=team+market;
        if(!cache.has(key))cache.set(key,sample(g,rows,team,market));
        const {logs,counts}=cache.get(key),n=logs.length;
        if(Math.min(...counts)<4||logs.some(l=>!total&&l.value+line===0))continue;
        const hit=x=>total?(side==='Over'?x>line:x<line):x+line>0;
        const vals=logs.map(l=>l.value),projection=avg(vals);
        const hits=vals.filter(hit).length,last=vals.slice(0,5).filter(hit).length;
        const p=(hits+2)/(n+4),cost=1/decimal(r.price),marketP=cost/margin;
        if(last<3||hits/n<.60||p<.54||p<=cost||p-marketP>.19||!hit(projection))continue;
        const rates=counts.map((c,i)=>logs.filter(l=>l.i===i&&hit(l.value)).length/c);
        if(Math.min(...rates)<.5)continue;
        const observed=Math.min(...pair.map(x=>Date.parse(x.updated_at)));
        if(!cache.has('context'))cache.set('context',context(g));
        const info=cache.get('context');
        if(info.blocked)continue;
        legs.push({kind:'game',league:league.toUpperCase(),sport,game:g.event_id,event:r.event,team,opponent,
          player:total?g.away+' @ '+g.home:team,id:league+'/event/'+g.event_id,book:r.bookmaker,
          market,line,side,price:r.price,observed,start,until:Math.min(start,observed+900000),
          n,hits,last,values:vals.slice(0,10),latest:day(Date.parse(logs[0].date)),projection,counts,rates,
          p,cost,marketP,historyAt:results.fetched_at,provider:feed.source,source:results.source,
          score:p-Math.sqrt(p*(1-p)/(n+4)),status:'RESEARCH',...info});
        summary.markets[market]=(summary.markets[market]||0)+1;
      }
    }
  }
  return done(legs.length?'Screened':summary.pairs?'Pass · form, availability or price':'No exact two-sided lines');
}
function settle(leg,results,generated){
  if(results?.league!==leg.league.toLowerCase()||results.source!=='espn-public-completed-league-games'||
    !(Date.parse(results.fetched_at)>leg.start&&Date.parse(results.fetched_at)<=Date.parse(generated)))return;
  const matches=results.games?.filter(g=>valid(g)&&String(g.event_id)===String(leg.game).replace(/^espn-/,'')&&
    Date.parse(g.date)===leg.start&&[g.home,g.away].includes(leg.team)&&[g.home,g.away].includes(leg.opponent));
  if(matches?.length!==1)return;
  const x=value(matches[0],leg.team,leg.market);
  const edge=leg.market==='Total'?(leg.side==='Over'?x-leg.line:leg.line-x):x+leg.line;
  if(!edge)return;
  leg.actual=x;leg.result=edge>0?'W':'L';
}
module.exports={build,settle};
