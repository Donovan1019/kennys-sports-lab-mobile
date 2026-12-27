/* Full-game yardage screening using completed nflverse weekly logs. */
(() => {
  'use strict';
  const names = 'Cardinals:ARI Falcons:ATL Ravens:BAL Bills:BUF Panthers:CAR Bears:CHI Bengals:CIN Browns:CLE Cowboys:DAL Broncos:DEN Lions:DET Packers:GB Texans:HOU Colts:IND Jaguars:JAX Chiefs:KC Raiders:LV Chargers:LAC Rams:LA Dolphins:MIA Vikings:MIN Patriots:NE Saints:NO Giants:NYG Jets:NYJ Eagles:PHI Steelers:PIT 49ers:SF Seahawks:SEA Buccaneers:TB Titans:TEN Commanders:WAS';
  const teams = Object.fromEntries(names.split(' ').map(pair => pair.split(':')));
  const norm = value => String(value || '').toLowerCase().replace(/[^a-z0-9]/g,'');
  const code = name => teams[String(name).split(' ').pop()] || ({LAR:'LA',WSH:'WAS',JAC:'JAX'}[name] || name);
  const mean = values => values.reduce((sum,x) => sum+x,0)/values.length;
  function select(stats, schedule, quotes, now) {
    const day = new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York'});
    const games = schedule.filter(g => Date.parse(g.commence_time)>now && day.format(new Date(g.commence_time))===day.format(now));
    const season = new Date(now).getUTCFullYear() - (new Date(now).getUTCMonth()<2 ? 1 : 0);
    const picks = [];
    for (const [pos,field,volume,market] of [['QB','Passing yards','Pass Attempts','player_pass_yds'],['WR','Receiving yards','Targets','player_reception_yds']]) {
      const allowed = new Map(), players = [];
      for (const p of stats.players.filter(p => p.position===pos)) {
        const history = p.games.filter(g => g.season===season && g.season_type==='REG' && g.game_id && g.opponent_abbr && Number.isFinite(g.values[field])).sort((a,b)=>b.week-a.week);
        for (const g of history) {
          const opp = code(g.opponent_abbr);
          if (!allowed.has(opp)) allowed.set(opp,new Map());
          const totals = allowed.get(opp);
          totals.set(g.game_id,(totals.get(g.game_id)||0)+g.values[field]);
        }
        if(history.length>=6) players.push({p,history});
      }
      const ranks = Array.from(allowed,([team,logs])=>({team,ypg:mean([...logs.values()]),n:logs.size})).filter(d=>d.n>=6).sort((a,b)=>b.ypg-a.ypg);
      for (const game of games) {
        for (const [team,opp] of [[game.home,game.away],[game.away,game.home]]) {
          const rank=ranks.findIndex(d=>d.team===code(opp));
          if(rank<0 || rank>=10) continue;
          const options=[];
          for(const {p,history} of players.filter(x=>code(x.p.team)===code(team))) {
            const recent=history.slice(0,4);
            const usage=mean(recent.map(g=>g.values[volume]||0));
            if(usage<(pos==='QB'?15:3) || !(history[0].values[volume]>0)) continue;
            const sample=history.slice(0,10).map(g=>g.values[field]);
            const projection=(mean(sample)+mean(recent.map(g=>g.values[field])))/2;
            const offers=quotes.filter(q=>norm(q.event)===norm(game.event) && Math.abs(Date.parse(q.commence_time)-Date.parse(game.commence_time))<=600000 && norm(q.player)===norm(p.name) && (!q.team||code(q.team)===code(team)) && q.market===market && q.selection==='Over' && ['draftkings','fanduel'].includes(q.bookmaker) && Number.isFinite(q.point) && q.point>0 && Number.isFinite(q.price) && Math.abs(q.price)>=100 && now-Date.parse(q.updated_at)>=0 && now-Date.parse(q.updated_at)<=21600000);
            let best=null;
            for(const q of offers) {
              const wins=sample.filter(y=>y>q.point).length, losses=sample.filter(y=>y<q.point).length;
              const profit=q.price>0?q.price/100:100/-q.price;
              const edge=((wins+1)*profit-(losses+1))/(sample.length+2);
              if(projection>q.point && edge>0 && (!best||edge>best.edge)) best={q,edge,wins};
            }
            options.push({name:p.name,pos,team,opp,rank:rank+1,allowed:ranks[rank].ypg,projection,usage,volume,best,n:sample.length,kickoff:game.commence_time});
          }
          options.sort((a,b)=>(b.best?.edge??-1)-(a.best?.edge??-1)||b.usage-a.usage);
          if(options.length) picks.push(options[0]);
        }
      }
    }
    return picks.sort((a,b)=>(b.best?.edge??-1)-(a.best?.edge??-1)||a.rank-b.rank||b.usage-a.usage);
  }
  if(typeof module!=='undefined' && module.exports){module.exports=select;return;}
  const panel=document.getElementById('nfl-weak-defense');
  if(!panel)return;
  const output=panel.querySelector('[data-output]');
  const read=async path=>{const r=await fetch('./feed/'+path+'.json',{cache:'no-store'});if(!r.ok)throw Error(path);return r.json();};
  async function render(){
    try {
      const [stats,calendar,prices]=await Promise.all([read('nfl_player_stats'),read('independent_game_inputs'),read('nfl_props').catch(()=>({odds:[]}))]);
      const picks=select(stats,calendar.games,prices.odds||[],Date.now());
      output.replaceChildren();
      const add=(parent,tag,value)=>{const el=document.createElement(tag);el.textContent=value;parent.append(el);return el;};
      if(!picks.length)add(output,'p','No qualifying upcoming games today.');
      for(const x of picks){
        const card=document.createElement('article');output.append(card);
        const label=x.pos==='QB'?'passing':'receiving';
        add(card,'h3',x.best?x.name+' · Over '+x.best.q.point+' '+label+' yards':x.name+' · '+label+' yards watch');
        add(card,'p',x.opp+' allows '+x.allowed.toFixed(1)+' '+x.pos+' yards/game (#'+x.rank+' most). Projection '+x.projection.toFixed(1)+' yards · '+x.usage.toFixed(1)+' '+x.volume.toLowerCase()+'/game over last four appearances.');
        if(x.best)add(card,'p',x.best.q.bookmaker+' '+(x.best.q.price>0?'+':'')+x.best.q.price+' · cleared in '+x.best.wins+'/'+x.n+' games · quote '+new Date(x.best.q.updated_at).toLocaleTimeString('en-US',{timeZone:'America/New_York'})+' ET');
        else add(card,'p','Watch only · no qualifying current Over price.');
      }
    } catch {output.textContent='Player logs or schedule unavailable.';}
  }
  render();
})();
