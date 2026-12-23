/* One identity check for the matchup market, model and roster views. */
(() => {
  const aliases = {
    2393: 'Middle Tennessee State Blue Raiders', 2755: 'Grambling St Tigers',
    2739: 'Wisconsin Green Bay Phoenix', 155: 'North Dakota Fighting Sioux',
    2447: 'Nicholls State Colonels', 2277: 'Houston Baptist Huskies',
    2253: 'Grand Canyon Antelopes', 2571: 'South Dakota St.', 232: 'College of Charleston',
    2729: 'William And Mary Tribe', 27: 'California Riverside Highlanders',
    2031: 'Arkansas Little Rock Trojans', 2608: "St Mary's Gaels", 23: 'San Jose State', 2612: 'St. Peters'
  };
  const norm = value => typeof value === 'string'
    ? value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[.’']/g, '').replace(/\s+/g, ' ').trim() : '';
  const time = v => typeof v === 'string' && /(?:Z|[+-]\d\d:\d\d)$/.test(v) ? Date.parse(v) : NaN;
  const recent = (v, now = Date.now(), limit = 900000) =>
    time(v) <= now && now - time(v) <= limit;
  const start = r => time(r.commence_time ?? r.start_time ?? r.event_start);
  function names(game, side, sport) {
    const values = [game[side]];
    if (sport === 'basketball_nba' && game[side]==='LA Clippers') values.push('Los Angeles Clippers');
    if (sport === 'basketball_ncaab') {
      const labels = game.team_aliases?.[side];
      if (Array.isArray(labels)) values.push(...labels.slice(1));
      values.push(aliases[game.espn_team_ids?.[side]]);
    }
    return new Set(values.map(norm).filter(Boolean));
  }
  function select(slate, sport, id, tip, rows, now = Date.now()) {
    if (!Array.isArray(slate) || !Array.isArray(rows) || !(tip > now)) return [];
    const games = slate.filter(g => g?.schedule_source === 'ESPN scoreboard' &&
      time(g.event_start) === tip && (!g.sport || g.sport === sport) &&
      norm(g.away) && norm(g.home) && norm(g.home) !== norm(g.away));
    const targets = games.filter(g => String(g.event_id) === id);
    if (targets.length !== 1) return [];
    const target = targets[0], index = new Map(), found = [];
    const labels = games.map(g => [g, names(g,'away',sport), names(g,'home',sport)]);
    for (const r of rows) {
      if (!r || !r.event_id || typeof r.event !== 'string' || (r.sport && r.sport !== sport)) continue;
      const key = String(r.event_id), fingerprint = norm(r.event) + '|' + start(r);
      if (!index.has(key)) index.set(key, fingerprint);
      else if (index.get(key) !== fingerprint) index.set(key, null);
      if (start(r) !== tip) continue;
      const pair = r.event.split(' @ ').map(norm);
      if (pair.length !== 2 || pair[0] === pair[1]) continue;
      const hits = labels.filter(([,a,h]) => a.has(pair[0]) && h.has(pair[1]));
      if (hits.length !== 1 || hits[0][0] !== target) continue;
      if (games.some(g => g !== target && String(g.event_id) === key)) return [];
      found.push(r);
    }
    const keys = new Set(found.map(r => String(r.event_id)));
    if (keys.size !== 1 || !index.get(String(found[0].event_id))) return [];
    if (index.has(id) && !keys.has(id)) return [];
    return found;
  }
  function quotes(slate, sport, id, tip, feed, props = false, now = Date.now()) {
    if (!feed || feed.sport !== sport || feed.status !== 'ok' ||
        !recent(feed.fetched_at, now, 86400000) ||
        !(props ? ['sportsgameodds-v2-player-props','the-odds-api-v4-event-props'] :
          ['sportsgameodds-v2','the-odds-api-v4']).includes(feed.source)) return [];
    return select(slate,sport,id,tip,feed.odds,now).filter(r => {
      if (!['draftkings','fanduel','betmgm'].includes(r.bookmaker) ||
          !Number.isInteger(r.price) || Math.abs(r.price)<100 || Math.abs(r.price)>=100000 ||
          time(r.updated_at)>time(feed.fetched_at) || !recent(r.updated_at,now,86400000)) return false;
      const teams = r.event.split(' @ ');
      if (props) return norm(r.player) && /^player_/.test(r.market) &&
        teams.includes(r.team) &&
        ((Number.isFinite(r.point) && r.point>0 && ['Over','Under'].includes(r.selection)) ||
         (r.market==='player_anytime_td' && r.point == null && ['Yes','No'].includes(r.selection)));
      if (r.player) return false;
      if (sport==='basketball_ncaab' && r.market==='team_totals') return teams.includes(r.description) && Number.isFinite(r.point) && r.point>0 && ['Over','Under'].includes(r.selection);
      if (r.market==='totals') return r.point>0 && Number.isFinite(r.point) && ['Over','Under'].includes(r.selection);
      return teams.includes(r.selection) && ((r.market==='h2h' && r.point==null) ||
        (r.market==='spreads' && Number.isFinite(r.point)));
    });
  }
  // No-vig reference requires both sides of the same market at each book.
  function consensus(rows, now = Date.now()) {
    const books = new Map(), prob = n => n > 0 ? 100/(100+n) : -n/(100-n);
    for (const r of rows) {
      if (r.market !== 'h2h' || !recent(r.updated_at,now) || start(r)<=now) continue;
      if (!books.has(r.bookmaker)) books.set(r.bookmaker, []);
      books.get(r.bookmaker).push(r);
    }
    const values = [];
    for (const pair of books.values()) {
      if (pair.length !== 2 || pair[0].selection === pair[1].selection ||
          pair[0].event_id !== pair[1].event_id || pair[0].event !== pair[1].event) continue;
      const [a,b] = pair, total = prob(a.price)+prob(b.price);
      values.push(prob(a.selection===a.event.split(' @ ')[1] ? a.price : b.price)/total);
    }
    values.sort((a,b) => a-b);
    return {books:values.length, home:values.length<2 ? null : values.length===2 ?
      (values[0]+values[1])/2 : values[1]};
  }
  const api = {select, quotes, consensus, recent, names, norm};
  if (typeof module !== 'undefined') { module.exports = api; return; }
  window.KSLMarketIdentity=api;
  if (!document.getElementById('match-panel')) return;
  const params = new URLSearchParams(location.search), sport = params.get('sport'),
    id = params.get('event'), tip = time(params.get('start'));
  if (!['basketball_nba','basketball_ncaab','americanfootball_nfl','icehockey_nhl'].includes(sport)) return;
  const cache = new Map();
  function load(name) {
    if (!cache.has(name)) cache.set(name,fetch('./feed/'+name+'.json',{cache:'no-store',
      signal:AbortSignal.timeout(12000)}).then(r=>r.ok?r.json():null).catch(()=>null));
    return cache.get(name);
  }
  const schedule = load(sport+'_line_movement').then(data=>data?.current_slate);
  const prices = async (props=false) => quotes(await schedule,sport,id,tip,
    await load(props?sport.split('_')[1]+'_props':sport),props);
  const decisions = async () => {
    const feed = await load('model_market_decisions');
    if (feed?.status!=='ok'|| !recent(feed.generated_at,Date.now(),86400000)) return [];
    const rows=select(await schedule,sport,id,tip,feed.decisions).filter(r=>r.sport===sport &&
      Number.isFinite(r.model_probability) && r.model_probability>0 && r.model_probability<1 &&
      r.event.split(' @ ').includes(r.selection));
    const odds=await prices();
    return rows.map(r=>{
      const current=odds.filter(x=>x.market==='h2h' && x.event_id===r.event_id &&
        x.selection===r.selection && x.bookmaker===r.bookmaker && recent(x.updated_at) &&
        x.price===r.offered_odds);
      return current.length===1 ? r : {...r,offered_odds:null,bet_status:'UNVERIFIED',
        reason:'No matching current price. Model estimate only.'};
    });
  };
  window.KSLMatch = {...api,load,schedule,prices,decisions};
})();
