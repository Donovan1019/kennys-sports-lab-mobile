'use strict';
const Pulse=(()=>{
  const norm=x=>String(x??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'').replace(/^losangelesclippers$/,'laclippers');
  const avg=a=>a.reduce((s,v)=>s+v,0)/a.length;
  const basketball=['NBA','WNBA','NCAAB','NCAAW'];
  const names={points:'Points',rebounds:'Rebounds',assists:'Assists',threePointersMade:'Threes',pra:'Points + Rebounds + Assists',
    passing_yards:'Passing yards',passing_touchdowns:'Passing touchdowns',rushing_yards:'Rushing yards',receiving_yards:'Receiving yards',
    receiving_receptions:'Receptions',shots_onGoal:'Shots on goal',batting_hits:'Hits',pitching_strikeouts:'Strikeouts'};
  function metric(stat,league){
    if(league==='NHL'&&stat==='points')return 'Goals';
    return String(stat).split('+').map(k=>names[k]||k).join(' + ');
  }
  const mins=x=>/^\d+:\d\d$/.test(x)?Number(x.split(':')[0])+Number(x.split(':')[1])/60:Number(x);
  function clock(league,status){
    const [length,n]=league==='NBA'?[12,4]:league==='NCAAB'?[20,2]:basketball.includes(league)?[10,4]:league==='NHL'?[20,3]:[15,4];
    const period=status.period,remain=Number.isFinite(status.clock)?status.clock/60:mins(status.displayClock);
    const half=/halftime/i.test(status.type?.detail+' '+status.type?.shortDetail+' '+status.type?.name);
    const total=length*n,elapsed=half?total/2:period*length-remain;
    if(!(period>=1&&period<=n&&remain>=0&&remain<=length&&elapsed>0&&elapsed<total))return null;
    return {period,length,total,elapsed,half,remaining:total-elapsed};
  }
  // ESPN category labels are reused across sports and positions.
  function players(summary,league){
    const map=new Map();
    for(const side of summary.boxscore?.players||[])for(const block of side.statistics||[]){
      const cat=norm(block.name),labels=block.labels||block.names||[];
      for(const a of block.athletes||[]){
        if(a.didNotPlay||!a.athlete?.id||!a.athlete.displayName||!Array.isArray(a.stats))continue;
        const id=String(a.athlete.id),key=side.team.id+'|'+id;
        const p=map.get(key)||{id,player:a.athlete.displayName,team:side.team.displayName,teamId:String(side.team.id),abbr:side.team.abbreviation,stats:{},raw:[]};
        const s=p.stats;
        labels.forEach((label,i)=>{
          const raw=a.stats[i],tag=String(label).toUpperCase();
          if(raw==null||raw===''||raw==='--')return;
          p.raw.push(tag+' '+raw);
          const pair=String(raw).match(/^(\d+)[-/](\d+)$/);
          const num=pair?+pair[1]:mins(raw);
          if(!Number.isFinite(num))return;
          let k;
          if(basketball.includes(league)){
            k={PTS:'Points',REB:'Rebounds',AST:'Assists',MIN:'Minutes',PF:'Fouls','3PT':'Threes','3PM':'Threes',STL:'Steals',BLK:'Blocks',TO:'Turnovers'}[tag];
            if(pair&&['FG','FT'].includes(tag)){s[tag+' made']=num;s[tag+' attempts']=+pair[2]}
          }else if(league==='NHL')k={G:'Goals',A:'Assists',S:'Shots on goal',SOG:'Shots on goal',TOI:'Minutes',SV:'Saves'}[tag];
          else if(league==='NFL'||league==='NCAAF'){
            const maps={passing:{YDS:'Passing yards',TD:'Passing touchdowns',ATT:'Pass attempts'},rushing:{YDS:'Rushing yards',CAR:'Carries'},receiving:{YDS:'Receiving yards',REC:'Receptions',TGTS:'Targets',TGT:'Targets'}};
            k=maps[cat]?.[tag];
            if(cat==='passing'&&pair&&tag==='C/ATT')s['Pass attempts']=+pair[2];
          }else if(league==='MLB')k=cat==='pitching'?{K:'Strikeouts',SO:'Strikeouts',PC:'Pitch count','PC-ST':'Pitch count'}[tag]:cat==='batting'?{H:'Hits',AB:'At bats',HR:'Home runs'}[tag]:null;
          if(k)s[k]=num;
        });
        map.set(key,p);
      }
    }
    return [...map.values()].filter(p=>p.raw.length&&p.stats.Minutes!==0);
  }
  function total(stats,market){
    const parts=market.split(' + ').map(k=>stats[k]);
    return parts.every(Number.isFinite)?parts.reduce((s,v)=>s+v,0):null;
  }
  function history(db,p,market,start){
    const logs=[],seen=new Set();
    for(const g of db?.games||[]){
      const date=Date.parse(g.date),id=g.game_id||g.event_id;
      if(!id||seen.has(id)||!(date<start-86400000&&date>start-145*86400000)||!g.values)continue;
      const v=total(g.values,market),m=g.values.Minutes;
      if(v===null||v<0||!(m>0&&Number.isFinite(m)))continue;
      logs.push({date,v,m});seen.add(id);
    }
    logs.sort((a,b)=>b.date-a.date);
    if(logs.length<8||start-logs[0].date>14*86400000)return;
    return logs.slice(0,15);
  }
  function risks(p,league,c,margin){
    const s=p.stats,out=[];
    if(basketball.includes(league)){
      const max=league.startsWith('NCAA')?5:6;
      if(s.Fouls>=max-1||s.Fouls>=3&&c&&c.elapsed<=c.total/2)out.push('Foul trouble');
      if(margin>=18&&c&&c.elapsed>=c.total/2)out.push('Blowout risk');
      if(s['FG attempts']>=6){
        const pct=s['FG made']/s['FG attempts'];
        if(pct>=.7||pct<=.25)out.push(pct>=.7?'Hot shooting':'Cold shooting');
      }
    }
    return out;
  }
  function project(p,market,c,logs,flags){
    const current=total(p.stats,market),m=p.stats.Minutes;
    if(!c||current===null||!logs||!(m>=4&&m<=c.elapsed+1)||c.remaining<1)return;
    const normal=avg(logs.map(x=>x.m)),base=avg(logs.map(x=>x.v));
    if(!(normal>0&&base>0))return;
    const expected=normal*c.elapsed/c.total;
    const role=m/expected;
    const left=Math.min(c.remaining,Math.max(0,normal-m+.45*(m-expected)));
    const adjusted=left*(flags.includes('Foul trouble')?.78:1)*(flags.includes('Blowout risk')?.75:1);
    const rate=(base/normal*32+current)/(32+m);
    return {current,base,normal,role,left:adjusted,rate,finish:current+rate*adjusted,n:logs.length};
  }
  // Share draws across all prices, thresholds and sides of one market.
  function distribution(model){
    if(!model||!(model.left>0&&model.rate>0&&model.rate<6))return;
    let seed=19831;
    const random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)+.5)/4294967296;
    const n=20000,counts=[[],[],[],[]];
    for(let i=0;i<n;i++){
      const max=model.max??model.left+5;
      const minutes=Math.min(max,Math.max(0,model.left+4*random()-2));
      const rate=model.rate*(.7+.6*random());
      const means=[Math.max(0,minutes-3)*rate*.85,minutes*rate,Math.min(max,minutes+3)*rate*1.15,(minutes+4)*rate];
      let arrival=-Math.log(random()),total=model.current;
      for(let j=0;j<means.length;j++){
        while(arrival<=means[j]){total++;arrival-=Math.log(random())}
        counts[j][total]=(counts[j][total]||0)+1;
      }
    }
    return {n,counts};
  }
  function simulate(model,line,side,draws=distribution(model)){
    if(!draws||!(model.current<line&&line%1===.5)||!['over','under'].includes(side))return;
    const over=side==='over';
    const chance=i=>draws.counts[i].reduce((sum,v,j)=>sum+((j>line)===over?v:0),0)/draws.n;
    return {p:chance(1),stress:chance(over?0:2),extra:chance(3),n:draws.n};
  }
  function join(g,game,r,roster){
    if(!r.playerId||!r.player||!g.home||!g.away||!(Math.abs(game.start-g.start)<=600000)||
       norm(game.home)!==norm(g.home)||norm(game.away)!==norm(g.away))return;
    const team=r.teamId&&(r.teamId===g.homeId?g.home:r.teamId===g.awayId?g.away:null);
    if(r.teamId&&!team)return;
    const match=roster.filter(p=>norm(p.player)===norm(r.player)&&(!team||norm(p.team)===norm(team)));
    if(match.length===1)return match[0];
  }
  const decimal=o=>o>0?1+o/100:1-100/o;
  function periodEstimate(c,period,model,current){
    if(!c||!model||!Number.isFinite(current)||current<0)return;
    const match=/^([1-4])([qh])$/.exec(period);
    if(!match)return;
    const index=Number(match[1]),half=match[2]==='h';
    if(half?index>2:c.total/c.length!==4)return;
    const length=half?c.total/2:c.length,end=index*length;
    if(c.elapsed>=end||c.elapsed<end-length&&current!==0)return;
    const time=Math.min(length,end-c.elapsed);
    return current+model.rate*model.left*time/c.remaining;
  }
  function opportunities(roster,p){
    const same=roster.filter(row=>row.teamId===p.teamId),out=[];
    const keys=['FG attempts','Targets','Carries','Shots on goal'];
    for(const k of keys){
      const group=same.filter(x=>Number.isFinite(x.stats[k]));
      const count=group.reduce((n,x)=>n+x.stats[k],0);
      if(group.length>=2&&count>0&&Number.isFinite(p.stats[k]))out.push({key:k,share:p.stats[k]/count});
    }
    return out;
  }
  function grade(actual,line,side){
    if(!Number.isFinite(actual))return 'Pending';
    return actual===line?'Push':(actual>line)===(side==='over')?'Hit':'Miss';
  }
  return {norm,metric,basketball,players,clock,total,history,project,distribution,simulate,risks,join,decimal,grade,periodEstimate,opportunities};
})();
if(typeof module!=='undefined')module.exports=Pulse;
