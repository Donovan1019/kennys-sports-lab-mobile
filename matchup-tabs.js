(() => {
  const market = window.KSLMatch;
  const q = new URLSearchParams(location.search), sport = q.get('sport'), id = q.get('event');
  const tip = Date.parse(q.get('start')), tabs = document.querySelector('#match-tabs');
  const panel = document.querySelector('#match-panel');
  if (!market || !tabs || !panel || !id || !Number.isFinite(tip)) return;
  const el = (tag, text, cls) => {
    const e = document.createElement(tag);
    if (text != null) e.textContent = text;
    if (cls) e.className = cls;
    return e;
  };
  const card = (title,...lines) => {
    const a = el('article');
    a.append(el('h3',title),...lines.map(line=>el('p',line)));
    return a;
  };
  const pct = n => Number.isFinite(n) ? (100*n).toFixed(1)+'%' : '—';
  const signed = n => n > 0 ? '+'+n : String(n ?? '—');
  const clock = v => new Date(v).toLocaleTimeString('en-US',{timeZone:'America/New_York',
    month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})+' ET';
  const book = {draftkings:'DraftKings',fanduel:'FanDuel',betmgm:'BetMGM'};
  const label = k => ({h2h:'Moneyline',spreads:'Spread',totals:'Total',
    player_points_rebounds_assists:'Points + rebounds + assists',player_pass_tds:'Passing TDs',
    player_pass_yds:'Passing yards',player_rush_yds:'Rushing yards',
    player_reception_yds:'Receiving yards'}[k] || k.replace(/^player_/,'').replaceAll('_',' '));
  const pick = (text,values,describe) => {
    const select = el('select');
    select.setAttribute('aria-label',text);
    select.append(new Option(text,''));
    for (const v of new Set(values)) select.append(new Option(describe(v),v));
    return select;
  };
  let refreshView;
  async function board(props) {
    const all = await market.prices(props);
    if (!all.length) return [card('UNAVAILABLE',Date.now()>=tip?'Pregame window closed.':
      'No matching '+(props?'player lines':'game prices')+' in the past 24 hours. Check the teams, start time and feed coverage.')];
    const wrap = el('article',null,'quote-board'), controls = el('div',null,'quote-controls');
    const summary = el('p'), list = el('div'), more = el('button','Show more');
    const books = pick('All books',all.map(r=>r.bookmaker),k=>book[k]);
    const markets = pick('All markets',all.map(r=>r.market),label);
    const player = pick('All players',props?all.map(r=>r.player).sort():[],k=>k);
    if (props) controls.append(player);
    controls.append(markets,books);
    let limit=32;
    function paint() {
      if (Date.now()>=tip) { wrap.replaceChildren(el('p','UNAVAILABLE · Pregame window closed.')); return; }
      const rows = all.filter(r=>(!player.value||player.value===r.player) &&
        (!books.value||books.value===r.bookmaker) && (!markets.value||markets.value===r.market) &&
        market.recent(r.updated_at,Date.now(),86400000));
      const current=rows.filter(r=>market.recent(r.updated_at));
      rows.sort((a,b)=>Number(market.recent(b.updated_at))-Number(market.recent(a.updated_at)) ||
        (a.player||'').localeCompare(b.player||'') || a.market.localeCompare(b.market) ||
        a.bookmaker.localeCompare(b.bookmaker) || a.point-b.point || a.selection.localeCompare(b.selection));
      summary.textContent=rows.length ? current.length+' current · '+(rows.length-current.length)+
        ' expired · Reference prices only' : 'No lines match these filters.';
      list.replaceChildren();
      for (const r of rows.slice(0,limit)) {
        const row=el('div',null,'quote-line'), body=el('div'), value=el('div');
        const point=r.point==null?'':' '+(r.market==='spreads'?signed(r.point):r.point);
        body.append(el('strong',props?r.player:r.selection+point),
          el('small',label(r.market)+(props?' · '+r.selection+point:'')+' · '+book[r.bookmaker]));
        const fresh=market.recent(r.updated_at);
        value.append(el('strong',fresh?signed(r.price):'Expired'),el('small',clock(r.updated_at)));
        row.classList.toggle('expired',!fresh);
        row.append(body,value);
        list.append(row);
      }
      more.hidden=rows.length<=limit;
    }
    more.onclick=()=>{limit+=32;paint()};
    controls.repaint=paint;
    controls.onchange=()=>{limit=32;paint()};
    wrap.append(controls,summary,list,more);
    paint();
    return [wrap];
  }
  const defs = [
    ['Game odds',()=>board(false)],['Player props',()=>board(true)],
    ['Models',async g=>{
      const s=g?.score_simulation, items=[];
      if(s?.trials===10000 && market.recent(s.cutoff,Date.now(),86400000) &&
         Date.now()<tip && Number.isFinite(s.projected_total))
        items.push(card('Score simulation · Research',g.away+' '+pct(s.away_win_probability)+' · '+
          g.home+' '+pct(s.home_win_probability),'Projected total '+s.projected_total.toFixed(1)+' · 10,000 trials'));
      const seen=new Set();
      for (const r of await market.decisions()) {
        const key=[r.model_source,r.selection,r.model_probability].join('|');
        if (!seen.has(key)) items.push(card(r.selection+' · '+pct(r.model_probability),r.model_source+' · Research'));
        seen.add(key);
      }
      for (const key of ['_model_predictions','_ml_predictions']) {
        const feed=await market.load(sport.split('_')[1]+key);
        if (!market.recent(feed?.generated_at,Date.now(),86400000)) continue;
        const rows=market.select(await market.schedule,sport,id,tip,feed.predictions);
        for(const r of rows) {
          const p=r.model_probability??r.win_probability, team=r.team||r.selection;
          if(!Number.isFinite(p)||!team||p<0||p>1)continue;
          const source=r.model_source||feed.model_version||feed.model||'Published forecast';
          if(!seen.has([source,team,p].join('|')))items.push(card(team+' · '+pct(p),source+' · Research'));
        }
      }
      return items;
    }],
    ['Rest and travel',async()=>{
      if(sport!=='basketball_nba')return [card('UNAVAILABLE','Travel reports currently cover NBA games.')];
      const f=await market.load('nba_2026_27_b2b');
      return (f?.upcoming_b2b||[]).filter(r=>String(r.game_id)===id).map(r=>
        card(r.team+' · Back-to-back',r.previous_date+' → '+r.date,r.from+' → '+r.to,r.pattern,f.source));
    }],
    ['Line Movements',async g=>g?[card('Market movement · '+(g.quote_freshness_status||'UNVERIFIED'),
      'Home probability change '+(Number.isFinite(g.median_change_pp)?g.median_change_pp.toFixed(2)+' pp':'unavailable'),
      'Last observed home probability '+pct(g.latest_home_probability),'Historical research')]:[]],
    ['EV Picks',async()=> (await market.decisions()).map(r=>card(r.selection+' · '+r.bet_status,
      'Model '+pct(r.model_probability)+' · Fair '+signed(r.fair_odds)+' · '+book[r.bookmaker]+' '+signed(r.offered_odds),
      r.reason||'Research only'))],
    ['Consensus',async g=>{
      const c=market.consensus(await market.prices());
      return [c.home==null ? card('UNAVAILABLE','Two current, complete moneyline pairs are required.') :
        card('No-vig consensus · '+c.books+' books',g.away+' '+pct(1-c.home),g.home+' '+pct(c.home),
        'Market reference only')];
    }]
  ];
  let seq=0;
  async function show(i) {
    const token=++seq;
    clearTimeout(refreshView);
    Array.from(tabs.children).forEach((b,j)=>b.setAttribute('aria-selected',String(i===j)));
    panel.replaceChildren(el('p','Loading matchup data…'));
    try {
      const games=(await market.schedule||[]).filter(g=>g.schedule_source==='ESPN scoreboard' &&
        String(g.event_id)===id && Date.parse(g.event_start)===tip);
      const g=games.length===1?games[0]:null;
      const items=g?await defs[i][1](g):[];
      if(token!==seq)return;
      panel.replaceChildren(...(items.length?items:[card('UNAVAILABLE','No matching current records for this game.')]));
      if(g&&defs[i][0]==='Line Movements')window.KSLMarketSpace?.(panel,g);
      if(i<2) {
        const controls=panel.querySelector('.quote-controls');
        const tick=()=>{if(token===seq&&controls?.isConnected){controls.repaint();if(Date.now()<tip)refreshView=setTimeout(tick,30000)}};
        refreshView=setTimeout(tick,Math.max(0,Math.min(30000,tip-Date.now())));
      } else if(i>=5&&Date.now()<tip) refreshView=setTimeout(()=>show(i),Math.min(30000,tip-Date.now()));
    } catch {
      if(token===seq)panel.replaceChildren(card('UNAVAILABLE','The matchup feed could not be read.'));
    }
  }
  defs.forEach(([name],i)=>{
    const b=el('button',name);
    b.type='button';b.setAttribute('role','tab');b.onclick=()=>show(i);tabs.append(b);
  });
  show(0);
})();
