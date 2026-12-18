/* Shared by league pages and the simulator. A posted quote is not a model pick. */
(() => {
  const sports = {NBA:'basketball_nba', NHL:'icehockey_nhl', NFL:'americanfootball_nfl', NCAAB:'basketball_ncaab'};
  const books = {draftkings:'DraftKings', fanduel:'FanDuel'};
  const games = {h2h:'Moneyline', spreads:'Spread', totals:'Total'};
  const stats = {
    player_points:'Points', player_points_alternate:'Alternate points', player_goals:'Goals',
    player_assists:'Assists', player_rebounds:'Rebounds', player_threes:'Threes',
    player_points_assists:'Points + assists', player_points_rebounds:'Points + rebounds',
    player_points_rebounds_assists:'PRA', player_rebounds_assists:'Rebounds + assists',
    player_shots_on_goal:'Shots on goal', player_pass_yds:'Passing yards',
    player_pass_tds:'Passing TDs', player_rush_yds:'Rushing yards',
    player_reception_yds:'Receiving yards', player_receptions:'Receptions'
  };
  const minute = 60000;
  const valid = s => typeof s === 'string' && !!s.trim();
  const stamp = s => valid(s) && /(?:Z|[+-]\d\d:\d\d)$/.test(s) ? Date.parse(s) : NaN;
  const clock = new Intl.DateTimeFormat('en-US', {timeZone:'America/New_York',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
  const et = t => clock.format(t)+' ET';
  function inspect(data, league, prop, now) {
    const empty = issue => ({rows:[], issue});
    const sport = sports[league];
    if (!data) return empty('Unavailable');
    const t = stamp(data.fetched_at);
    const allowed = prop ? ['sportsgameodds-v2-player-props','the-odds-api-v4-event-props'] :
      ['sportsgameodds-v2','the-odds-api-v4'];
    if (!sport || data.sport!==sport || !allowed.includes(data.source) ||
        (data.status!=null && data.status!=='ok') || !Array.isArray(data.odds) ||
        !Number.isFinite(t) || t>now) return empty('Unverified feed');
    if (now-t>15*minute) return empty('Stale · '+et(t));
    const rows = data.odds.filter(r => {
      if (!r || !valid(r.event_id) || !valid(r.event) || (r.sport!=null && r.sport!==sport) ||
          !Object.hasOwn(books,r.bookmaker) || !Number.isInteger(r.price) ||
          Math.abs(r.price)<100 || Math.abs(r.price)>=100000 || !(stamp(r.commence_time)>now)) return false;
      const age = now-stamp(r.updated_at);
      if (!(age>=0 && age<=15*minute)) return false;
      const teams = r.event.split(' @ ');
      if (teams.length!==2 || !teams.every(valid) || teams[0]===teams[1]) return false;
      const ou = ['Over','Under'].includes(r.selection);
      if (prop) return Object.hasOwn(stats,r.market) && valid(r.player) && teams.includes(r.team) &&
        ou && Number.isFinite(r.point) && r.point>0;
      if (r.player || !Object.hasOwn(games,r.market)) return false;
      if (r.market==='totals') return ou && Number.isFinite(r.point) && r.point>0;
      return teams.includes(r.selection) && (r.market==='h2h' ? r.point==null : Number.isFinite(r.point));
    });
    return {rows, issue:rows.length ? '' : 'No current pregame quotes', t};
  }
  if (typeof document==='undefined') { module.exports = {inspect}; return; }
  const el = (tag,text,cls) => {
    const n=document.createElement(tag);
    if (text) n.textContent=text;
    if (cls) n.className=cls;
    return n;
  };
  const selector = document.getElementById('sport');
  let host = document.querySelector('details.lab-markets');
  if (!host && selector) {
    host=el('details',null,'lab-markets');
    host.append(el('summary','Game odds & player props'));
    (document.getElementById('ksl-matchup-integrity')||document.querySelector('main')).prepend(host);
  }
  if (!host) return;
  const status=el('span',null,'lab-status'), tools=el('div',null,'lab-tools'), list=el('div');
  status.setAttribute('role','status');
  host.querySelector('summary').append(status);
  const filter=el('select'), search=el('input'), refresh=el('button','Check updates'), more=el('button','Show more');
  search.type='search';
  search.placeholder='Find team or player';
  search.setAttribute('aria-label',search.placeholder);
  filter.setAttribute('aria-label','Market');
  more.type=refresh.type='button';
  for (const [id,name] of Object.entries({game:'Game odds',prop:'Player props',...games,...stats})) filter.add(new Option(name,id));
  tools.append(filter,refresh,search);
  const note=el('p');
  host.append(tools,note,list,more);
  let league, inputs, sequence=0, limit=16;
  const price=n=>n>0?'+'+n:String(n);
  function render() {
    if (!inputs) return;
    const now=Date.now();
    const [a,b]=inputs.map((d,i)=>inspect(d,league,i===1,now));
    status.textContent='Games · '+(a.issue||new Set(a.rows.map(r=>r.event_id)).size+' upcoming')+
      '  /  Props · '+(b.issue||b.rows.length+' prices');
    if (!host.open) return;
    const key=filter.value, prop=key==='prop'||Object.hasOwn(stats,key);
    const result=prop?b:a, term=search.value.trim().toLowerCase();
    const rows=result.rows.filter(r=>(key==='game'||key==='prop'||r.market===key) &&
      (r.event+' '+(r.player||'')).toLowerCase().includes(term))
      .sort((x,y)=>stamp(x.commence_time)-stamp(y.commence_time)||x.event.localeCompare(y.event)||
        (x.player||'').localeCompare(y.player||'')||x.market.localeCompare(y.market)||x.bookmaker.localeCompare(y.bookmaker));
    note.textContent=result.issue ? result.issue+'. No current prices to display.' :
      rows.length+' reference prices · Checked '+et(result.t)+' · Quotes expire after 15 minutes.';
    list.replaceChildren();
    let last;
    for (const r of rows.slice(0,limit)) {
      if (r.event_id!==last) {
        last=r.event_id;
        const title=el('h4',r.event,'lab-event');
        title.prepend(el('small',et(stamp(r.commence_time))));
        list.append(title);
      }
      const row=el('div',null,'lab-quote');
      const line=r.point==null?'':' '+(r.market==='spreads'?price(r.point):r.point);
      const label=el('div',r.player||games[r.market]);
      label.append(el('small',(prop?r.team+' · '+stats[r.market]+' · ':'')+r.selection+line));
      const value=el('div',price(r.price),'lab-price');
      value.append(el('small',books[r.bookmaker]),el('small',et(stamp(r.updated_at))));
      row.append(label,value);
      list.append(row);
    }
    more.hidden=rows.length<=limit;
    if (!rows.length && !result.issue) list.append(el('p','No matching prices. Try another market or search.'));
  }
  async function load() {
    const task=++sequence;
    league=host.dataset.league||selector.value;
    inputs=null;
    limit=16;
    status.textContent='Checking '+league+'…';
    list.replaceChildren();
    note.textContent='';
    more.hidden=refresh.disabled=true;
    const next=await Promise.all([sports[league],league.toLowerCase()+'_props'].map(async name=>{
      try {
        const r=await fetch('./feed/'+name+'.json',{cache:'no-store',signal:AbortSignal.timeout(12000)});
        return r.ok ? await r.json() : null;
      } catch {return null}
    }));
    if (task!==sequence) return;
    inputs=next;
    refresh.disabled=false;
    render();
  }
  selector?.addEventListener('change',()=>{search.value='';filter.value='game';load()});
  search.oninput=filter.onchange=()=>{limit=16;render()};
  more.onclick=()=>{limit+=16;render()};
  refresh.onclick=load;
  host.addEventListener('toggle',render);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden) load()});
  setInterval(()=>{if(!document.hidden) render()},15000);
  load();
})();
