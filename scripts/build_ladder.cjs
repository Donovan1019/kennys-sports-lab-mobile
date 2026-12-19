'use strict';
const fs=require('node:fs'),path=require('node:path');
const {rank,decimal,day}=require('../ladder-engine.js');
const {quotes,norm,recent}=require('../matchup-markets.js');
const gamesEngine=require('./ladder_games.cjs');
const sports={nba:'basketball_nba',nhl:'icehockey_nhl',nfl:'americanfootball_nfl',
  ncaab:'basketball_ncaab',wnba:'basketball_wnba',mlb:'baseball_mlb',
  ncaaf:'americanfootball_ncaaf',ufc:'mma_mixed_martial_arts',pfl:'mma_pfl',epl:'soccer_epl'};
const labels={points_alternate:'Points',points:'Points',assists:'Assists',rebounds:'Rebounds',threes:'Threes',goals:'Goals',
  shots_on_goal:'Shots on goal',points_rebounds:'Points + Rebounds',points_assists:'Points + Assists',
  rebounds_assists:'Rebounds + Assists',points_rebounds_assists:'Points + Rebounds + Assists',
  pass_yds:'Passing yards',rush_yds:'Rushing yards',pass_tds:'Passing touchdowns',
  receptions:'Receptions',reception_yds:'Receiving yards',hits:'Hits',strikeouts:'Strikeouts',
  total_bases:'Total bases',takedowns:'Takedowns',significant_strikes:'Significant strikes',shots:'Shots'};
const sources={nba:'espn-public-boxscore',nhl:'nhl-official-boxscore',ncaab:'ESPN college box scores',nfl:'nflverse-stats-player-week'};
const mean=xs=>xs.reduce((a,b)=>a+b,0)/xs.length;
const key=x=>norm(x).replace(/[^a-z0-9]/g,'');
const hours=3600000;
function history(player,metric,league,today,now){
  const records=[],seen=new Set();
  for(const g of player.games||[]){
    if(!g?.values)continue;
    const id=g.game_id||g.event_id;
    if(!id)continue;
    let date=String(g.date||'').slice(0,10);
    if(league==='nfl'){
      const season=Number(today.slice(0,4))-(Number(today.slice(5,7))<3?1:0);
      if(g.season!==season||g.season_type!=='REG'||!Number.isInteger(g.week)||g.week<1||g.week>18)continue;
      date=season+' W'+String(g.week).padStart(2,'0');
    }else if(!/^\d{4}-\d\d-\d\d$/.test(date)||date>=today||
      !(Date.parse(date)>=now-145*24*hours))continue;
    const parts=metric.split(' + ').map(k=>g.values[k]);
    if(!parts.every(v=>Number.isFinite(v)&&v>=0))continue;
    if(seen.has(id))return [];
    seen.add(id);
    const usage=league==='nfl'?(metric.startsWith('Passing')?'Pass Attempts':metric.startsWith('Rushing')?'Rush Attempts':'Targets'):'Minutes';
    const value=parts.reduce((a,b)=>a+b,0);
    if(g.values.Minutes===0)continue;
    records.push({date,value,usage:g.values[usage],unit:usage,vs:g.opponent_abbr,
      attempts:g.values['Three-point attempts'],ice:g.values['Time on ice']});
  }
  records.sort((a,b)=>b.date.localeCompare(a.date));
  if(league!=='nfl'&&records.length&&now-Date.parse(records[0].date)>14*24*hours)return [];
  return records.slice(0,20);
}
const teamKey=s=>key(s)==='losangelesclippers'?'laclippers':key(s);
const playerKey=s=>key(norm(s).replace(/\s+(jr|sr|ii|iii|iv)$/,''));
const clocks=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hour:'2-digit',minute:'2-digit',hour12:true});
const espn={wnba:'basketball/wnba',mlb:'baseball/mlb',ncaaf:'football/college-football',epl:'soccer/eng.1',nba:'basketball/nba',nhl:'hockey/nhl',nfl:'football/nfl',ncaab:'basketball/mens-college-basketball'};
function officialReport(report,now){
  const root='https://ak-static.cms.nba.com/referee/injury/Injury-Report_';
  if(report?.schema!==1||!Array.isArray(report.games)||!recent(report.published_at,now,4*hours))return false;
  const stamp=Date.parse(report.published_at);
  return report.source===root+day(stamp)+'_'+clocks.format(stamp).replace(':','_').replace(/\s/g,'')+'.pdf';
}
// A missing box score cannot distinguish a DNP from missing coverage.
function rotationRisks(entries,players,teams,today,now){
  const risks=[];
  for(const row of entries){
    if(row?.status==='Available'||/^G League - (Two-Way|On Assignment)$/i.test(row?.reason||''))continue;
    const matches=players.filter(p=>p&&teams.includes(key(p.team))&&
      (row?.player_id!=null?String(p.id)===String(row.player_id):
        row?.player&&playerKey(p.name)===playerKey(row.player)));
    const p=matches.length===1?matches[0]:null;
    const avg=metric=>{
      const logs=p?history(p,metric,'nba',today,now).filter(g=>now-Date.parse(g.date)<=30*24*hours).slice(0,10):[];
      return logs.length>=3?mean(logs.map(g=>g.value)):null;
    };
    const minutes=avg('Minutes'),points=avg('Points'),assists=avg('Assists');
    const major=minutes>=30||points>=18||assists>=6;
    if(major||[minutes,points,assists].includes(null)||!row?.status)
      risks.push((row?.player||'Unknown teammate')+' · '+(row?.status||'unknown')+
        (major?' · key role':' · role unverified'));
  }
  return risks;
}
function availability(report,game,player,team,now,context){
  const unknown='Availability unverified';
  if(!officialReport(report,now))return unknown;
  const matches=report.games.filter(x=>x?.date_et===day(now)&&x.clock_et===clocks.format(Date.parse(game.event_start)).slice(0,5)&&
    teamKey(x.home)===teamKey(game.home)&&teamKey(x.away)===teamKey(game.away));
  if(matches.length!==1)return unknown;
  const groups=Object.entries(matches[0].teams||{}).filter(([label])=>teamKey(label)===teamKey(team));
  const t=groups.length===1&&groups[0][1];
  if(t?.submitted!==true||!Array.isArray(t.players))return unknown;
  if(context)context.team=t;
  const entries=t.players.filter(x=>x&&((x.player_id!=null&&String(x.player_id)===String(player.id))||
    playerKey(x.player)===playerKey(player.name)));
  if(!entries.length)return 'Not listed on submitted report';
  const entry=entries[0];
  return entries.length===1&&entry.status==='Available'&&key(entry.player)===key(player.name)&&
    (entry.player_id==null||String(entry.player_id)===String(player.id))?'Reported available':null;
}
function riskIndex(league,report,now){
  if(report?.league!==league||!espn[league]||!recent(report.checked,now,30*60000)||
    report.source!=='https://site.api.espn.com/apis/site/v2/sports/'+espn[league]+'/injuries')return new Map();
  const index=new Map();
  for(const [team,rows] of Object.entries(report.teams||{})){
    if(!teamKey(team)||!Array.isArray(rows))continue;
    const group=index.get(teamKey(team))||new Set();
    for(const r of rows){
      if(!playerKey(r?.name)||!norm(r.status))continue;
      group.add(playerKey(r.name));
      if(r.id&&['nba','ncaab'].includes(league))group.add('id:'+r.id);
    }
    if(group.size)index.set(teamKey(team),group);
  }
  return index;
}
// An abbreviated official box score needs a unique full-name roster match.
function nhlIdentity(name,team,roster,now){
  if(!recent(roster?.generated_at,now,48*hours))return '';
  const teams=roster.teams.filter(t=>key(t.displayName)===key(team));
  if(teams.length!==1)return '';
  const initials=x=>key(x)[0]+key(x.split(/\s+/).slice(1).join(' '));
  const matches=(roster.rosters[teams[0].id]?.players||[]).filter(p=>p.id&&p.displayName&&
    initials(p.displayName)===initials(name));
  return matches.length===1&&key(matches[0].displayName)===key(name)?initials(name):'';
}
// Require two complete five-game windows. Never fill missing attempts/ice time with zero.
function workload(logs,field){
  const xs=logs.slice(0,10).map(x=>x[field]);
  if(xs.length!==10||!xs.every((v,i)=>field==='ice'?Number.isFinite(v)&&v>0:
    Number.isInteger(v)&&v>=logs[i].value))return null;
  return {last:mean(xs.slice(0,5)),prior:mean(xs.slice(5))};
}
function analyze(league,data,now){
  const sport=sports[league], {feed,stats,injuries,calendar,results}=data;
  const today=day(now),summary={league:league.toUpperCase(),count:0,pairs:0,qualified:0};
  const legs=[];
  const done=reason=>({summary:{...summary,reason},legs});
  if(!feed)return done('No integrated player lines');
  if(feed.status!=='ok'||feed.sport!==sport||!Array.isArray(feed.odds))return done('Unverified player feed');
  const scheduled=(calendar?.current_slate||[]).filter(g=>g?.schedule_source==='ESPN scoreboard'&&
    Date.parse(g.event_start)>now&&day(Date.parse(g.event_start))===today);
  if(!scheduled.length)return done('No remaining games on the verified ET schedule');
  if(!recent(feed.fetched_at,now))return done('Prices expired');
  if(!stats||!Array.isArray(stats.players)||stats.source!==(sources[league]||'espn-public-boxscore')||
    (stats.sport&&stats.sport!==league)||!recent(stats.fetched_at,now,48*hours))return done('No current verified game logs');
  if(league==='nfl'&&data.audit?.status!=='SOURCE_PROVENANCE_VERIFIED')return done('NFL game logs unverified');
  const risks=riskIndex(league,data.listings,now),excluded=new Set();
  summary.listedTeams=risks.size;
  if(risks.size)summary.screenAt=data.listings.checked;
  if(league==='nba'&&officialReport(injuries,now))summary.officialAt=injuries.published_at;
  const rotations=new Map(),byName=new Map();
  for(const p of stats.players){
    if(!p?.id||!key(p.name)||!Array.isArray(p.games))continue;
    const k=key(p.name);
    if(!byName.has(k))byName.set(k,[]);
    byName.get(k).push(p);
  }
  for(const g of scheduled){
    const start=Date.parse(g.event_start);
    const rows=quotes(scheduled,sport,String(g.event_id),start,feed,true,now);
    const pairs=new Map();
    for(const r of rows){
      if(!recent(r.updated_at,now)||r.point%1!==.5||!key(r.player)||!r.player_id)continue;
      const k=JSON.stringify([r.event_id,r.team,r.player_id,key(r.player),r.market.replace(/_alternate$/,''),r.point,r.bookmaker]);
      if(!pairs.has(k))pairs.set(k,[]);
      pairs.get(k).push(r);
      summary.count++;
    }
    for(const pair of pairs.values()){
      if(pair.length!==2||pair[0].selection===pair[1].selection)continue;
      const [a,b]=pair, metric=labels[a.market.slice(7)];
      const overround=1/decimal(a.price)+1/decimal(b.price);
      if(!metric||overround<1||overround>1.2)continue;
      summary.pairs++;
      const side=a.event.split(' @ ')[0]===a.team?'away':'home',other=side==='away'?'home':'away';
      const code=side=>{
        const c=g.team_aliases?.[side]?.[0];
        return league==='nhl'?({NJ:'NJD',TB:'TBL',SJ:'SJS',LA:'LAK',WSH:'WSH',UTAH:'UTA'}[c]||c):c;
      };
      const abbr=code(side),opp=code(other);
      let possible=byName.get(key(a.player))||[];
      if(league==='nhl'&&!possible.length){
        const short=nhlIdentity(a.player,g[side],data.roster,now);
        possible=(byName.get(short)||[]).filter(p=>/^[A-Z]\.\s/i.test(p.name));
      }
      const players=possible.filter(p=>league==='ncaab' ?
        p.team_id!=null&&String(p.team_id)===String(g.espn_team_ids?.[side]):
        key(p.team)&&[key(g[side]),key(abbr)].includes(key(p.team)));
      if(players.length!==1)continue;
      const player=players[0];
      // No receiver markets without route and cornerback evidence.
      if(league==='nfl'&&(['WR','TE'].includes(player.position)||['Receiving yards','Receptions'].includes(metric)))continue;
      const context={};
      const available=availability(league==='nba'?injuries:null,g,{...player,name:a.player},g[side],now,context);
      const flags=risks.get(teamKey(g[side]));
      if(!available||flags?.has(playerKey(a.player))||flags?.has('id:'+player.id)){
        excluded.add(player.id);
        continue;
      }
      const official=available!=='Availability unverified'?injuries.source:null;
      const logs=history(player,metric,league,today,now),n=logs.length;
      if(n<8)continue;
      if(official&&!rotations.has(context.team))
        rotations.set(context.team,rotationRisks(context.team.players,stats.players,[key(g[side]),key(abbr)],today,now));
      const usage=logs.map(x=>x.usage).filter(Number.isFinite);
      const role=usage.length>=8?{unit:logs[0].unit,last:mean(usage.slice(0,5)),prior:mean(usage.slice(5))}:null;
      if(role&&role.prior>0&&Math.abs(role.last/role.prior-1)>.35)continue;
      const opponents=logs.filter(x=>opp&&x.vs===opp);
      const allowed=results?.source==='espn-public-completed-league-games'&&recent(results.fetched_at,now,72*hours)?
        results.games.filter(x=>Date.parse(x.date)<now&&Date.parse(x.date)>now-100*24*hours&&
          [x.home,x.away].includes(g[other])).sort((x,y)=>Date.parse(y.date)-Date.parse(x.date))
          .slice(0,10).map(x=>x.home===g[other]?x.away_score:x.home_score).filter(Number.isFinite):[];
      for(const r of pair){
        const hit=x=>r.selection==='Over'?x.value>r.point:x.value<r.point;
        const hits=logs.filter(hit).length,last=logs.slice(0,5).filter(hit).length;
        const p=(hits+2)/(n+4),cost=1/decimal(r.price),marketP=cost/overround;
        const projection=mean(logs.map(x=>x.value));
        if(last<3||hits/n<.60||p<.54||p<=cost||p-marketP>.19||!hit({value:projection}))continue;
        if(opponents.length>=3&&opponents.filter(hit).length/opponents.length<.4)continue;
        const observed=Math.min(...pair.map(x=>Date.parse(x.updated_at)));
        const uncertainty=Math.sqrt(p*(1-p)/(n+4));
        legs.push({league:summary.league,sport,game:g.event_id,event:r.event,team:g[side],opponent:g[other],
          id:league+'/'+player.id,player:r.player,book:r.bookmaker,market:metric,side:r.selection,line:r.point,
          price:r.price,start,observed,until:Math.min(start,observed+900000),p,cost,marketP,projection,
          oppCode:opp,n,hits,last,values:logs.slice(0,10).map(x=>x.value),latest:logs[0].date,role,available,official,
          ...(metric==='Threes'?{attempts:workload(logs,'attempts')}:{}),
          ...(league==='nhl'?{ice:workload(logs,'ice')}:{}),
          rotation:official?rotations.get(context.team):undefined,
          officialAt:official?injuries.published_at:null,screenAt:flags?data.listings.checked:null,
          vs:opponents.length?{hits:opponents.filter(hit).length,n:opponents.length}:null,
          allowed:allowed.length>=5?{avg:mean(allowed),n:allowed.length}:null,
          source:stats.source,provider:feed.source,historyAt:stats.fetched_at,
          score:p-uncertainty-(last<4?.015:0)-(available==='Availability unverified'?.01:0),
          status:'RESEARCH'});
      }
    }
  }
  summary.excluded=excluded.size;
  summary.qualified=legs.length;
  return done(legs.length?'Screened':summary.count?'No paired lines passed the evidence and value checks':'No matching fresh player lines');
}
// Forward paper test. Lock the first default card each ET day, including its original price.
// Grade only completed logs matched to the saved identity. Never re-select with later lines.
function updateClubRecord(records,out,ticket,read){
  if(!Array.isArray(records)||records.some(r=>!r?.date||!Array.isArray(r.legs)))
    throw Error('Invalid 1000 Club history');
  const byLeague=new Map();
  for(const record of records){
    if(record.date>=out.date||record.result!=='PENDING')continue;
    for(const leg of record.legs){
      if(leg.result!=='PENDING')continue;
      const league=leg.league.toLowerCase();
      if(leg.kind==='game'){
        for(const suffix of ['_ladder_finals','_completed_games']){
          if(leg.result!=='PENDING')break;
          if(!byLeague.has(league+suffix))byLeague.set(league+suffix,read(league+suffix));
          gamesEngine.settle(leg,byLeague.get(league+suffix),out.generated);
        }
        continue;
      }
      if(!byLeague.has(league))byLeague.set(league,read(league==='nhl'?'nhl_official_player_stats':league+'_player_stats'));
      const stats=byLeague.get(league);
      if(!sources[league]||stats?.source!==sources[league]||!Array.isArray(stats.players)||
         !(Date.parse(stats.fetched_at)>leg.start&&Date.parse(stats.fetched_at)<=Date.parse(out.generated)))continue;
      const players=stats.players.filter(p=>league+'/'+p.id===leg.id);
      if(players.length!==1||!Array.isArray(players[0].games))continue;
      const games=players[0].games.filter(g=>{
        if(league==='nhl')return g.date===record.date&&leg.oppCode&&g.opponent_abbr===leg.oppCode;
        const id=String(g.game_id||g.event_id||'').replace(/^espn-/,'');
        return id&&id===String(leg.game).replace(/^espn-/,'')&&(!g.date||g.date.slice(0,10)===record.date);
      });
      if(games.length!==1)continue;
      const v=games[0].values;
      if(!v||(league==='nba'&&!(v.Minutes>0))||v.Minutes===0)continue;
      const parts=leg.market.split(' + ').map(k=>v[k]);
      if(!parts.every(x=>Number.isFinite(x)&&x>=0))continue;
      leg.actual=parts.reduce((a,b)=>a+b,0);
      leg.result=(leg.side==='Over'?leg.actual>leg.line:leg.actual<leg.line)?'W':'L';
    }
    if(record.legs.every(l=>['W','L'].includes(l.result))){
      record.result=record.legs.every(l=>l.result==='W')?'W':'L';
      record.graded=out.generated;
    }
  }
  if(ticket.legs&&!records.some(r=>r.date===out.date)){
    records.push({date:out.date,generated:out.generated,book:ticket.book,odds:ticket.odds,
      p:ticket.p,stress:ticket.legs.reduce((p,l)=>p*(l.p-.03),1),result:'PENDING',
      legs:ticket.legs.map(({kind,league,game,start,event,team,opponent,oppCode,id,player,market,side,line,price,p,observed})=>
        ({kind,league,game,start,event,team,opponent,oppCode,id,player,market,side,line,price,p,observed,result:'PENDING'}))});
  }
  return records;
}
function gameContext(league,game,now,report,stats,listings){
  if(league==='nba'){
    const rotation=[];
    for(const side of ['away','home']){
      const context={};
      availability(report,game,{name:'',id:''},game[side],now,context);
      if(!context.team||!Array.isArray(stats?.players)||stats.source!==sources.nba||!recent(stats.fetched_at,now,48*hours))
        return {blocked:true};
      rotation.push(...rotationRisks(context.team.players,stats.players,
        [key(game[side]),key(game.team_aliases?.[side]?.[0])],day(now),now));
    }
    return {available:'Both team reports checked',rotation,official:report.source,officialAt:report.published_at,
      blocked:rotation.length>0};
  }
  if(['ufc','pfl'].includes(league))return {blocked:game.confirmed!==true,screenAt:game.checked,
    available:'Scheduled bout · both fighters matched'};
  const flags=riskIndex(league,listings,now);
  const checked=[game.home,game.away].every(t=>flags.has(teamKey(t)));
  return {screenAt:checked?listings.checked:null,available:checked?'Team reports present · impact unverified':'Team availability unverified'};
}
function main(){
  const read=k=>{try{return JSON.parse(fs.readFileSync(path.join('feed',k+'.json'),'utf8'))}catch{return null}};
  const check=k=>{try{return JSON.parse(fs.readFileSync(path.join('data','ladder_checks',k+'.json'),'utf8'))}catch{return null}};
  const now=Date.now(),out={schema:1,date:day(now),generated:new Date(now).toISOString(),legs:[],coverage:[]};
  for(const [league,slug] of Object.entries(sports)){
    const feed=read(league+'_props');
    try{
      const stats=(feed||league==='nba')&&read(league==='nhl'?'nhl_official_player_stats':league+'_player_stats');
      const listings=check(league),calendar=read(slug+'_line_movement');
      const injuries=league==='nba'&&[check('nba_official'),read('nba_injury_reports')].filter(r=>officialReport(r,now))
        .sort((a,b)=>Date.parse(b.published_at)-Date.parse(a.published_at))[0];
      const results=read(league+'_completed_games');
      const {legs,summary}=analyze(league,{feed,stats,injuries,calendar,results,listings,
        roster:league==='nhl'&&read('team_directory_nhl'),audit:league==='nfl'&&read('nfl_player_stats_audit')},now);
      try{
        const staged=check(league+'_schedule');
        const finals=[read(league+'_ladder_finals'),results].filter(Boolean)
          .sort((a,b)=>Date.parse(b.fetched_at)-Date.parse(a.fetched_at))[0];
        const prices=['ufc','pfl'].includes(league)?
          [read('ladder_mma'),read('mma_mixed_martial_arts')].filter(Boolean).sort((a,b)=>Date.parse(b.fetched_at)-Date.parse(a.fetched_at))[0]:read(slug);
        const alts=check(slug+'_alts');
        if(prices&&alts?.sport===slug&&alts.source===prices.source&&alts.fetched_at===prices.fetched_at)
          prices.odds=prices.odds.concat(alts.odds);
        const extra=gamesEngine.build(league,prices?.sport==='mma_mixed_martial_arts'&&league==='pfl'?prices.sport:slug,
          staged||calendar,prices,finals,now,g=>gameContext(league,g,now,injuries,stats,listings));
        summary.games=extra.summary;legs.push(...extra.legs);
      }catch(error){summary.games={reason:'Invalid game data'};console.warn(league,error.message)}
      out.coverage.push(summary);out.legs.push(...legs);
      console.log(league,summary.count,summary.pairs,summary.qualified,summary.reason,'risk exclusions',summary.excluded??0,summary.officialAt||'');
    }catch(error){
      console.warn(league,error.message);
      out.coverage.push({league:league.toUpperCase(),reason:'Invalid input',qualified:0,count:0});
    }
  }
  const tickets=rank(out,now);
  console.log('Ladder Up',tickets.map(t=>[t.target,t.odds??'PASS',t.legs?.length||0]));
  const club=rank(out,now,'',0,true)[0];
  console.log('1000 Club',club.odds??'PASS',club.legs?.length||0,club.audit);
  const recordPath=path.join('feed','club1000_history.json');
  const records=fs.existsSync(recordPath)?JSON.parse(fs.readFileSync(recordPath,'utf8')):[];
  updateClubRecord(records,out,club,read);
  fs.writeFileSync(recordPath,JSON.stringify(records)+'\n');
  const prior=read('ladder_up');
  if(!out.legs.length&&prior?.schema===1&&prior.date===out.date&&prior.legs?.length&&
      prior.legs.every(r=>r.until<=now)&&out.coverage.some(r=>r.reason==='Prices expired')){
    console.log('Preserving expired research with its original publication time');
    return;
  }
  fs.writeFileSync('feed/ladder_up.json',JSON.stringify(out)+'\n');
}
if(require.main===module)main();
module.exports={analyze,history,availability,updateClubRecord};
