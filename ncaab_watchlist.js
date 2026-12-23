/* Research watchlist for full-game half-point props. */
const NCAABWatchlist = (() => {
  const parts = {points:['PTS'],points_alternate:['PTS'],rebounds:['REB'],assists:['AST'],
    threes:['3PT'],points_rebounds:['PTS','REB'],points_assists:['PTS','AST'],
    rebounds_assists:['REB','AST'],points_rebounds_assists:['PTS','REB','AST']};
  const normalize = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
  const key = (...values) => JSON.stringify(values);
  const average = values => values.reduce((a,b)=>a+b,0)/values.length;
  const et = new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'});
  const number = value => value == null || String(value).trim()==='' ? NaN : Number(value);

  function index(rows, directory, date) {
    const aliases = new Map(), players = new Map();
    for (const t of directory) {
      for (const label of [t.displayName,t.shortDisplayName,t.location,t.abbreviation].filter(Boolean)) {
        const alias=normalize(label), id=String(t.id);
        if (!aliases.has(alias)) aliases.set(alias,id);
        else if (aliases.get(alias)!==id) aliases.set(alias,null);
      }
    }
    const year=Number(date.slice(0,4))-(date.slice(5,7)<'07'?1:0);
    for (const r of rows) {
      if (!r.canonical_player_id || !(r.date >= year+'-07-01' && r.date < date) || !(number(r.statistics?.MIN)>0)) continue;
      const id=key(String(r.team_id),normalize(r.player_name));
      if (!players.has(id)) players.set(id,new Map());
      const identities=players.get(id);
      if (!identities.has(r.canonical_player_id)) identities.set(r.canonical_player_id,new Map());
      identities.get(r.canonical_player_id).set(r.event_id,r);
    }
    return {aliases,players};
  }

  function scan(feed, history, date, now=Date.now()) {
    const result={cards:[],considered:0,reason:''}, age=2*3600000;
    const fresh=time=>Number.isFinite(time) && time<=now && now-time<=age;
    const captured=Date.parse(feed?.fetched_at);
    if (feed?.status!=='ok' || feed.sport!=='basketball_ncaab' || !Array.isArray(feed.odds) || !history) {
      result.reason='Player history or sportsbook feed unavailable.'; return result;
    }
    if (!fresh(captured)) {result.reason='The sportsbook snapshot is stale.'; return result;}
    const best=new Map();
    for (const q of feed.odds) {
      const tip=Date.parse(q.commence_time), updated=Date.parse(q.updated_at), price=number(q.price), line=number(q.point);
      if (!(tip>now) || et.format(tip)!==date || !fresh(updated) || updated>captured ||
          !q.event_id || !q.player_id || !['draftkings','fanduel'].includes(q.bookmaker) ||
          !['Under','Over'].includes(q.selection) || !Number.isInteger(price) || Math.abs(price)<100 ||
          !(line>0 && line%1===0.5)) continue;
      const stats=parts[String(q.market).replace(/^player_/,'')];
      if (!Array.isArray(stats)) continue;
      result.considered++;
      const team=history.aliases.get(normalize(q.team));
      const teams=String(q.event).split(' @ ').map(label=>history.aliases.get(normalize(label)));
      if (!team || teams.length!==2 || teams.filter(id=>id===team).length!==1) continue;
      const ids=history.players.get(key(team,normalize(q.player)));
      if (ids?.size!==1) continue;
      const logs=[...ids.values().next().value.values()].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,8);
      if (logs.length!==8) continue;
      const totals=logs.map(r=>stats.reduce((sum,k)=>sum+number(k==='3PT'?String(r.statistics[k]).split('-')[0]:r.statistics[k]),0));
      if (!totals.every(Number.isFinite)) continue;
      const mins=logs.map(r=>number(r.statistics.MIN)), minutes=average(mins.slice(0,3));
      const rate=average(totals)/average(mins), projection=minutes*rate;
      const over=q.selection==='Over', direction=over?1:-1;
      if (direction*(projection-line)<=0) continue;
      const hits=totals.filter(v=>direction*(v-line)>0).length;
      const breakeven=price<0?-price/(100-price):100/(100+price);
      // Smooth the observed frequency. Used only to screen research candidates.
      const frequency=(hits+1)/10;
      if (frequency<=breakeven) continue;
      const sensitivity=Math.abs(minutes-average(mins.slice(3)));
      const fragile=direction*(projection-line)<=rate*sensitivity;
      const card={q,minutes,projection,hits,breakeven,fragile,delta:frequency-breakeven};
      const id=key(q.event_id,q.player_id,q.market.replace('_alternate',''));
      if (!best.has(id) || best.get(id).delta<card.delta) best.set(id,card);
    }
    result.cards=[...best.values()].sort((a,b)=>Number(a.fragile)-Number(b.fragile)||b.delta-a.delta).slice(0,10);
    if (!result.cards.length) result.reason=result.considered?'No offered side qualified on matched eight-game history.':'No fresh upcoming half-point lines for this date.';
    return result;
  }
  return {index,scan};
})();
if (typeof module!=='undefined') module.exports=NCAABWatchlist;
