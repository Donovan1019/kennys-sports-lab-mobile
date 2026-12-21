'use strict';
const Finder=(()=>{
  const $=id=>document.getElementById(id);
  const tabs=['Players to Watch','Player Pulse','Top 10','Diamond','Overs','Unders','Halftime','Periods','Mistakes','Reversals','Alternates','Traps','Watchlist','Results'];
  const fmt=x=>x.toFixed(1),pc=x=>fmt(100*x)+'%',signed=x=>(x>0?'+':'')+x;
  const et=t=>new Date(t).toLocaleTimeString('en-US',{timeZone:'America/New_York'})+' ET';
  const node=(root,tag,text,cls)=>{const x=document.createElement(tag);x.textContent=text;if(cls)x.className=cls;root.append(x);return x};
  let mode=tabs[0],seq,league,feed,db,events=[],busy=false,status='',timer,start,failed=0,simulations=new Map();
  const cache='ksl-live-research-1';
  const lastBox=new Map();
  let saved={watch:[],paper:[],prices:{}},local=true;
  try{const data=JSON.parse(localStorage.getItem(cache));if(Array.isArray(data?.watch)&&Array.isArray(data.paper)&&data.prices)saved=data}catch{local=false}
  function persist(){try{localStorage.setItem(cache,JSON.stringify(saved))}catch{local=false}}
  for(const name of tabs){
    const button=node($('tabs'),'button',name);
    button.onclick=()=>{mode=name;draw();button.scrollIntoView({block:'nearest',inline:'nearest'})};
  }
  $('lookup').oninput=()=>draw();
  function reset(sport,id,idle=false){
    mode=tabs[0];
    $('lookup').value='';
    seq=id;league=sport;events=[];feed=db=null;failed=0;busy=!idle;start=Date.now();simulations.clear();
    status=idle?'Tap Check snapshot.':'Checking active games…';draw();
  }
  function failure(){busy=false;status='ESPN player stats unavailable.';draw()}
  const keyFor=(g,r)=>[league,g.event,r.playerId,r.stat,r.period,r.side,r.line,r.book].join('|');
  function odds(d){
    feed=d;
    for(const g of d.games)for(const r of g.lines){
      if(!r.playerId||r.at+120000<=Date.now())continue;
      const key=keyFor(g,r),old=saved.prices[key];
      if(!old||old.at<r.at)saved.prices[key]={at:r.at,price:r.price,previous:old?.price};
    }
    saved.prices=Object.fromEntries(Object.entries(saved.prices).filter(([,v])=>Date.now()-v.at<86400000).slice(-2000));
    persist();draw();
  }
  function gradeGame(id,players){
    for(const pick of saved.paper){
      if(pick.league!==league||pick.game!==id||pick.result!=='Pending')continue;
      const p=players.find(x=>x.id===pick.playerId&&x.teamId===pick.teamId);
      if(!p)continue;
      const actual=Pulse.total(p.stats,pick.market);
      if(actual!==null){pick.actual=actual;pick.result=Pulse.grade(actual,pick.line,pick.side)}
    }
    persist();
  }
  async function slate(sport,id,all,path,read){
    if(id!==seq)return;
    const active=all.filter(e=>e.status?.type?.state==='in'&&/^\d+$/.test(e.id));
    const pending=saved.paper.filter(x=>x.league===sport&&x.result==='Pending');
    const ids=[...new Set(pending.map(p=>p.game))].filter(g=>!active.some(e=>e.id===g)&&/^\d+$/.test(g)).slice(-5);
    status=active.length?'Reading live box scores…':'No games in progress.';
    const jobs=active.slice(0,10).map(e=>e.id).concat(ids);
    const now=Date.now();
    const history=Pulse.basketball.includes(sport)&&active.length?
      read('./feed/'+sport.toLowerCase()+'_player_stats.json').then(d=>{
        if(seq===id&&d.source===(sport==='NCAAB'?'ESPN college box scores':'espn-public-boxscore')&&Array.isArray(d.players)&&Date.parse(d.fetched_at)<=Date.now()&&Date.now()-Date.parse(d.fetched_at)<72*3600000){
          db=new Map(d.players.map(p=>[String(p.id),p]));draw();
        }
      }).catch(()=>{}):null;
    async function worker(){
      while(jobs.length&&seq===id){
        const event=jobs.shift(),e=active.find(x=>x.id===event);
        try{
          const d=await read('https://site.api.espn.com/apis/site/v2/sports/'+path+'/summary?event='+event);
          if(seq!==id)return;
          const match=d.header?.competitions?.[0],s=match?.status;
          if(String(match?.id)!==event)throw Error();
          const players=Pulse.players(d,sport);
          if(s?.type?.completed===true&&s.type.state==='post'){gradeGame(event,players);continue}
          if(!e)continue;
          if(!players.length||s?.type?.state!=='in')throw Error();
          const team=which=>match.competitors.find(x=>x.homeAway===which),home=team('home'),away=team('away');
          const margin=Math.abs(Number(home.score)-Number(away.score));
          if(match.competitors.some(t=>!t.team?.displayName))throw Error();
          const game={id:event,home:home.team.displayName,away:away.team.displayName,start:Date.parse(e.date),players,
            clock:Pulse.clock(sport,s),margin,detail:s.type.shortDetail||s.type.detail,at:now};
          for(const p of players){
            p.key=sport+'|'+event+'|'+p.id;
            p.flags=Pulse.risks(p,sport,game.clock,margin);
            p.shares=Pulse.opportunities(players,p);
            const prior=lastBox.get(p.key);
            if(prior&&prior.at<now&&now-prior.at<1800000){
              p.previous=prior;
              for(const share of p.shares){
                const old=prior.shares.find(v=>v.key===share.key);
                if(old)share.delta=share.share-old.share;
              }
            }
            lastBox.set(p.key,{at:now,stats:p.stats,shares:p.shares});
          }
          events.push(game);draw();
        }catch{if(id===seq&&e)failed++}
      }
    }
    await Promise.all([worker(),worker(),worker(),history]);
    if(id!==seq)return;
    busy=false;
    status=active.length?events.length+' of '+active.length+' games with box scores'+(failed?' · '+failed+' unavailable':'')+(active.length>10?' · 10-game limit':''):'No games in progress.';
    draw();
  }
  function projection(g,p,market){
    const row=db?.get(p.id);
    if(!row||!Pulse.basketball.includes(league)||Pulse.norm(row.name)!==Pulse.norm(p.player)||
       (row.team_id!=null&&String(row.team_id)!==p.teamId))return;
    const logs=Pulse.history(row,p,market,g.start);
    const x=Pulse.project(p,market,g.clock,logs,p.flags);
    if(x)x.max=g.clock.remaining;
    return x;
  }
  function quotes(now){
    const rows=[];
    for(const g of feed?.games||[])for(const r of g.lines){
      if(r.kind!=='Player prop'||!r.player||r.at+120000<=now||!Number.isFinite(r.line)||r.type!=='ou'||!['over','under'].includes(r.side))continue;
      const market=Pulse.metric(r.stat,league),full=r.period==='game';
      const row={g,r,market,key:keyFor(g,r)};
      rows.push(row);
      for(const game of events){
        const p=Pulse.join(g,game,r,game.players);
        if(!p||game.at+120000<=now)continue;
        Object.assign(row,{game,p});
        row.current=full?Pulse.total(p.stats,market):r.actual;
        if(!full&&Math.abs(game.at-r.at)<=60000){
          row.periodFinish=Pulse.periodEstimate(game.clock,r.period,projection(game,p,market),r.actual);
        }
        if(!full||!Number.isFinite(row.current)||row.current>=r.line||Math.abs(game.at-r.at)>60000)break;
        if(!['Points','Rebounds','Assists','Threes','Points + Rebounds','Points + Assists','Rebounds + Assists','Points + Rebounds + Assists'].includes(market))break;
        const model=projection(game,p,market);
        if(!model||model.role<.5||model.role>1.65||!Number.isFinite(p.stats.Fouls)||p.stats.Fouls>=(league.startsWith('NCAA')?5:6)||!Number.isFinite(game.margin))break;
        const key=[p.key,market].join('|');
        if(!simulations.has(key))simulations.set(key,Pulse.distribution(model));
        const sim=Pulse.simulate(model,r.line,r.side,simulations.get(key));
        if(!sim)break;
        const dec=Pulse.decimal(r.price),ev=sim.p*dec-1;
        Object.assign(row,{model,sim,ev,cost:1/dec,stress:sim.stress*dec-1});
        break;
      }
    }
    const pairs=new Map();
    for(const x of rows){
      const r=x.r;
      x.pair=[x.g.event,r.book,r.playerId,r.stat,r.line,r.period].join('|');
      pairs.set(x.pair+r.side,x);
    }
    for(const x of rows)if(x.sim){
      const opposite=pairs.get(x.pair+(x.r.side==='over'?'under':'over'));
      if(opposite&&Math.abs(opposite.r.at-x.r.at)<30000){
        const sum=x.cost+1/Pulse.decimal(opposite.r.price);
        if(sum>=1&&sum<=1.2)x.fair=x.cost/sum;
      }
      x.clean=x.fair!=null&&x.p.flags.length===0&&x.model.role>=.75&&x.model.role<=1.25&&x.stress>0&&x.model.n>=12;
    }
    return rows.sort((a,b)=>Number(b.r.book==='onyx')-Number(a.r.book==='onyx')||(b.ev??-Infinity)-(a.ev??-Infinity));
  }
  function pin(card,p){
    const active=saved.watch.includes(p.key);
    const btn=node(card,'button',active?'★ Watching':'☆ Watch player','pin');
    btn.setAttribute('aria-pressed',active);
    btn.onclick=()=>{saved.watch=active?saved.watch.filter(k=>k!==p.key):[p.key,...saved.watch].slice(0,100);persist();draw()};
  }
  function rankWatch(rows){
    return rows.filter(x=>x.clean&&x.ev>0&&x.sim.p>.5)
        .sort((a,b)=>Number(b.r.book==='onyx')-Number(a.r.book==='onyx')||b.sim.p-a.sim.p||b.ev-a.ev);
  }
  function pickNote(card,x){
    const {p,r,model,sim}=x;
    const label=x.market.toLowerCase();
    const key={Points:'FG attempts',Rebounds:'Rebounds',Assists:'Assists',Threes:'3PT attempts'}[x.market];
    const volume=p.shares.find(s=>s.key===key);
    const evidence=volume ? ' Accounts for '+pc(volume.share)+' of reported team '+key.toLowerCase()+'.' : '';
    node(card,'b','Why this pick?');
    node(card,'p',p.player+' has '+x.current+' '+label+'.'+evidence+' With '+fmt(model.left)+' minutes projected to play, the model expects '+fmt(model.finish)+' against a line of '+r.line+'.');
    const risk=p.flags.length ? p.flags.join(' · ')+'. ' : '';
    node(card,'p',risk+'At '+signed(r.price)+', the '+r.side+' needs to hit '+pc(x.cost)+' of the time to break even. The regulation simulation gives it '+pc(sim.p)+'. Under the model’s adverse minutes and production assumptions, the estimate is '+pc(sim.stress)+'. '+(sim.p<=x.cost?'The price is too steep at this estimate.':sim.stress<=x.cost?'The price advantage disappears in that scenario.':'The estimate still clears the price in that scenario.'));
  }
  function watchSummary(card,x){
        const {r}=x;
        node(card,'h2',r.player+' · '+r.side.toUpperCase()+' '+r.line+' '+x.market);
        node(card,'small',r.book+' '+signed(r.price)+' · Full game · '+x.game.detail);
        const room=Math.floor(r.line)-x.current;
        node(card,'p',x.current+' now · '+(r.side==='over'?'Needs '+(room+1)+' more':'Can add at most '+room+' more')+' to hit.');
        node(card,'small',pc(x.sim.p)+' estimated chance in regulation · '+fmt(x.model.finish)+' projected · Price checked '+et(r.at));
    pickNote(card,x);
  }
  function playerCard(box,game,p,rows){
    const card=node(box,'article','');
    node(card,'small',p.team+' · '+game.detail);
    node(card,'h2',p.player);
    const candidates=rankWatch(rows.filter(x=>x.p===p));
    if(candidates.length)watchSummary(card,candidates[0]);
    else node(card,'p',rows.some(x=>x.p===p)?'Pass · No qualifying line for this player.':'No pick · No fresh matched player line.');
    const details=node(card,'details','');
    node(details,'summary','Show player stats and projections');
    node(details,'p',p.raw.join(' · '));
    for(const share of p.shares)node(details,'small',share.key+' · '+pc(share.share)+' of reported team volume'+
      (share.delta!=null?' · '+signed(Number(fmt(100*share.delta)))+' pp since last check':''));
    if(p.previous){
      const diff=Object.keys(p.stats).filter(k=>p.stats[k]!==p.previous.stats[k]&&Number.isFinite(p.previous.stats[k]))
        .map(k=>k+' '+signed(Number(fmt(p.stats[k]-p.previous.stats[k]))));
      if(diff.length)node(details,'small','Since '+et(p.previous.at)+' · '+diff.join(' / '));
    }
    if(p.flags.length)node(details,'p',p.flags.join(' · '),'risk');
    const s=p.stats;
    if(s['FG attempts']!=null&&s['FT attempts']!=null&&s.Turnovers!=null&&s.Minutes>0)
      node(details,'small',fmt((s['FG attempts']+.44*s['FT attempts']+s.Turnovers)*36/s.Minutes)+' shooting and turnover possessions per 36 min · Estimate');
    let shown=0;
    for(const market of ['Points','Rebounds','Assists','Threes']){
      const x=projection(game,p,market);
      if(!x)continue;
      if(!shown)node(details,'small',fmt(x.left)+' estimated minutes left · '+x.n+' prior games · Minutes pace '+pc(x.role)+' of usual');
      node(details,'p',market+' · '+x.current+' now → '+fmt(x.finish)+' projected · '+fmt(x.base)+' usual');
      shown++;
    }
    if(!shown)node(details,'small',Pulse.basketball.includes(league)?'Projection unavailable · Check recent game logs, minutes and regulation clock.':'Live stats only · No validated finish model for this sport.');
    for(const x of rows.filter(x=>x.p===p).slice(0,4))node(details,'small',x.r.period.toUpperCase()+' · '+x.market+' '+x.r.side+' '+x.r.line+' · '+x.r.book+' '+signed(x.r.price));
    pin(card,p);
  }
  function priceCard(box,x){
    const {r,p,game,model,sim}=x,card=node(box,'article','');
    node(card,'small',r.book+' · '+r.period.toUpperCase()+' · '+(game?.detail||x.g.title)+' · Expires '+et(r.at+120000));
    node(card,'h2',r.player+' · '+x.market);
    node(card,'div',r.side.toUpperCase()+' '+r.line+'  /  '+signed(r.price)+(r.alternate?' · Alternate':''),'numbers');
    const prev=saved.prices[x.key]?.previous;
    if(prev!=null)node(card,'small','Previous price at this line · '+signed(prev));
    if(Number.isFinite(x.current))node(card,'p',x.current+' recorded · '+(x.current>r.line?'Already above line':Math.floor(r.line-x.current)+1+' more to exceed'));
    if(p?.flags.length)node(card,'p',p.flags.join(' · '),'risk');
    if(Number.isFinite(x.periodFinish))node(card,'small','Period pace estimate '+fmt(x.periodFinish)+' · Assumes even remaining rotation. No simulation.');
    if(sim){
      pickNote(card,x);
      node(card,'p',fmt(model.finish)+' projected · '+fmt(model.left)+' min left · '+model.n+' prior games');
      node(card,'small','20,000 trials · '+pc(sim.p)+' model · '+pc(x.cost)+' break-even'+(x.fair!=null?' · '+pc(x.fair)+' no-vig':' · Opposite price unverified'));
      node(card,'small','If playing time changes · −5 min '+fmt(model.current+Math.max(0,model.left-5)*model.rate)+' projected · +4 min OT scenario '+pc(sim.extra));
      node(card,'p','Estimated EV '+pc(x.ev)+' · Stressed EV '+pc(x.stress));
      const prob=sim.stress;
      if(prob>0&&prob<1)node(card,'small','Stress break-even price '+signed(Math.ceil(prob>.5?-100*prob/(1-prob):100*(1/prob-1))));
      node(card,'small','Research only · Overtime excluded · Availability and role changes unverified');
      const exists=saved.paper.some(t=>t.key===x.key);
      const btn=node(card,'button',exists?'Saved to Results':'Save paper result','pin');btn.disabled=exists;
      btn.onclick=()=>{
        if(Date.now()>=Math.min(game.at,r.at)+120000){draw();return}
        saved.paper.unshift({version:1,key:x.key,league,game:game.id,teamId:p.teamId,playerId:p.id,player:p.player,market:x.market,side:r.side,line:r.line,price:r.price,book:r.book,p:sim.p,at:Date.now(),result:'Pending'});
        saved.paper=saved.paper.slice(0,200);persist();draw();
      };
    }else node(card,'small',!p?'No exact live box score match.':r.period!=='game'?'Period market · Full-game stats excluded.':'Estimate withheld · Check timing, line, history, playing time or availability.');
    if(p)pin(card,p);
  }
  function results(box){
    const list=saved.paper.filter(x=>x.league===league&&x.version===1);
    const graded=list.filter(x=>['Hit','Miss'].includes(x.result));
    node(box,'p','v1 · '+graded.filter(x=>x.result==='Hit').length+'/'+graded.length+' hits'+(graded.length?' · Brier '+avgScore(graded):'')+' · Selected paper sample only');
    node(box,'small','Tap Check snapshot to grade up to five pending games against final ESPN totals, including OT. No DNP inferred from missing data.');
    for(const t of list){
      const card=node(box,'article','');
      node(card,'b',t.result+' · '+t.player+' · '+t.side+' '+t.line+' '+t.market);
      node(card,'small',t.book+' '+signed(t.price)+' · '+pc(t.p)+' model · '+new Date(t.at).toLocaleDateString()+(t.actual!=null?' · Final '+t.actual:''));
    }
  }
  function avgScore(a){return (a.reduce((sum,t)=>sum+(Number(t.result==='Hit')-t.p)**2,0)/a.length).toFixed(3)}
  function draw(){
    clearTimeout(timer);
    const now=Date.now(),box=$('finder'),q=Pulse.norm($('lookup').value);
    box.replaceChildren();
    for(const btn of $('tabs').children)btn.setAttribute('aria-pressed',btn.textContent===mode);
    const rows=quotes(now),active=events.filter(e=>e.at+120000>now);
    const expiry=Math.min(...active.map(e=>e.at+120000),...rows.map(x=>x.r.at+120000));
    if(Number.isFinite(expiry))timer=setTimeout(draw,Math.max(1,expiry-now+2));
    $('health').textContent=(events.length&&!active.length?'Stats expired · Check snapshot again.':status)+' · '+rows.length+' fresh player totals · '+rows.filter(x=>x.sim).length+' simulated'+(local?'':' · Storage unavailable');
    if(mode==='Players to Watch'){
      const ranked=rankWatch(rows.filter(x=>Pulse.norm([x.r.player,x.p?.team,x.market].join(' ')).includes(q)));
      const shown=new Set();
      for(const x of ranked){
        if(shown.has(x.p.key))continue;
        shown.add(x.p.key);
        watchSummary(node(box,'article',''),x);
        if(shown.size===5)break;
      }
      if(!shown.size)node(box,'p',busy?'Checking live players and lines…':!feed&&!events.length?status:
        q?'No qualifying players match your search.':!rows.length?'No fresh player lines to watch. Check the snapshot status below or request new odds.':
        'Pass for now. No matched player line meets the model checks.');
      return;
    }
    if(mode==='Results'){results(box);return}
    if(['Player Pulse','Reversals','Traps','Watchlist'].includes(mode)){
      const list=active.flatMap(game=>game.players.map(p=>({game,p}))).filter(({p})=>
        Pulse.norm([p.player,p.team,...p.raw,...Object.keys(p.stats)].join(' ')).includes(q)&&
        (mode!=='Watchlist'||saved.watch.includes(p.key))&&(mode!=='Traps'||p.flags.length)&&
        (mode!=='Reversals'||p.flags.some(f=>f.includes('shooting'))));
      const priced=new Set(rows.map(x=>x.p));
      list.sort((a,b)=>Number(priced.has(b.p))-Number(priced.has(a.p))||(b.p.stats.Minutes||0)-(a.p.stats.Minutes||0));
      for(const {game,p} of list)playerCard(box,game,p,rows);
    }else{
      const seen=new Set();
      for(const x of rows){
        const r=x.r;
        if(!Pulse.norm([r.player,r.book,x.market,x.g.title].join(' ')).includes(q))continue;
        if(mode==='Diamond'&&!x.clean||mode==='Mistakes'&&!(x.fair!=null&&x.sim.p-x.fair>=.05&&x.ev>0)||
          mode==='Halftime'&&!x.game?.clock?.half||mode==='Periods'&&r.period==='game'||
          mode==='Alternates'&&!r.alternate||mode==='Overs'&&r.side!=='over'||mode==='Unders'&&r.side!=='under')continue;
        if(mode==='Top 10'||mode==='Diamond'){
          if(!(x.ev>0&&x.fair!=null)||seen.has(x.p.key))continue;
          seen.add(x.p.key);
        }
        priceCard(box,x);
        if(mode==='Top 10'&&seen.size===10)break;
      }
    }
    if(!box.children.length)node(box,'p',busy?'Checking player data…':mode==='Watchlist'?'No active watched players. Use Watch player in Player Pulse.':
      'PASS · No matching '+mode+' entries. Check Player Pulse or the sportsbook lines below.');
  }
  document.addEventListener('visibilitychange',draw);
  reset($('league').value,0,true);
  return {reset,slate,failure,odds};
})();
