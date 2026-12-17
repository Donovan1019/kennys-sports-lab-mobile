/* A listed player is not a confirmed starter. Never reuse an injury across fixtures. */
(() => {
  const query = new URLSearchParams(location.search);
  if (query.get('sport') !== 'basketball_nba') return;
  const raw =
    'https://raw.githubusercontent.com/Donovan1019/kennys-sports-lab-mobile/main/feed/nba_injury_reports.json';
  const local = './feed/nba_injury_reports.json';
  const zone = 'America/New_York';
  const day = new Intl.DateTimeFormat('en-CA', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const clock = new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
  const states = new Set(['Available', 'Out', 'Probable', 'Questionable', 'Doubtful']);
  const normalize = (name) =>
    String(name || '')
      .normalize('NFD')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
  const team = (name) => normalize(name).replace(/^losangelesclippers$/, 'laclippers');
  const et = (ms) =>
    new Date(ms).toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZone: zone,
    }) + ' ET';
  const limit = 4 * 3600000;
  let snapshot = null,
    timer,
    loading = false,
    last = 0;
  const observers = new Set();
  const el = (tag, t, cls) => {
    const n = document.createElement(tag);
    if (t != null) n.textContent = t;
    if (cls) n.className = cls;
    return n;
  };
  const valid = (data) =>
    data?.schema === 1 &&
    Array.isArray(data.games) &&
    /^https:\/\/ak-static\.cms\.nba\.com\/referee\/injury\/Injury-Report_\d{4}-\d\d-\d\d_\d\d_\d\d[AP]M\.pdf$/.test(
      data.source,
    ) &&
    Number.isFinite(Date.parse(data.published_at)) &&
    Date.parse(data.published_at) <= Date.now();
  function select(g, data = snapshot, now = Date.now()) {
    const tip = Date.parse(g?.event_start),
      published = Date.parse(data?.published_at);
    const error = (message) => ({ message, teams: [] });
    if (
      g?.schedule_source !== 'ESPN scoreboard' ||
      String(g.event_id) !== query.get('event') ||
      tip !== Date.parse(query.get('start')) ||
      !g.away ||
      !g.home ||
      g.away === g.home
    )
      return error('UNVERIFIED · No unique schedule match.');
    if (now >= tip) return error('Pregame reporting closed at game time.');
    if (!valid(data) || published > now || published >= tip)
      return error('UNAVAILABLE · No verified NBA report.');
    if (now - published >= limit)
      return error('STALE · Last NBA report ' + et(published) + '. Statuses hidden.');
    const parts = Object.fromEntries(day.formatToParts(tip).map((p) => [p.type, p.value]));
    const localDate = [parts.year, parts.month, parts.day].join('-');
    const games = data.games.filter(
      (x) =>
        x &&
        x.date_et === localDate &&
        x.clock_et === clock.format(tip).slice(0, 5) &&
        team(x.away) === team(g.away) &&
        team(x.home) === team(g.home),
    );
    if (games.length !== 1) return error('UNVERIFIED · No unique NBA report for this game.');
    const row = games[0];
    const teams = [];
    for (const name of [row.away, row.home]) {
      const entry = row.teams?.[name];
      if (
        typeof entry?.submitted !== 'boolean' ||
        !Array.isArray(entry.players) ||
        (!entry.submitted && entry.players.length)
      )
        return error('UNVERIFIED · Incomplete team report.');
      const seen = new Set();
      for (const p of entry.players) {
        const id = p?.player_id == null ? normalize(p?.player) : String(p.player_id);
        if (!id || !p.player || !states.has(p.status) || seen.has(id))
          return error('UNVERIFIED · Ambiguous player report.');
        seen.add(id);
      }
      teams.push({ name, submitted: entry.submitted, players: entry.players });
    }
    return { teams, source: data.source, stamp: et(published) };
  }
  function groupFor(result, teamName) {
    return result.teams.find((t) => team(t.name) === team(teamName));
  }
  function player(result, teamName, p) {
    const group = groupFor(result, teamName);
    if (!group?.submitted) return null;
    const matches = group.players.filter(
      (x) =>
        x.player_id &&
        String(x.player_id) === String(p.id) &&
        normalize(x.player) === normalize(p.displayName),
    );
    return matches.length === 1 ? matches[0] : null;
  }
  function badge(p) {
    const b = el('span', p.status, 'availability-badge');
    b.dataset.status = p.status;
    return b;
  }
  function source(result) {
    const a = el('a', 'NBA report · ' + result.stamp + ' ↗', 'availability-source');
    a.href = result.source;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    return a;
  }
  function notify() {
    clearTimeout(timer);
    const now = Date.now();
    for (const { g, fn } of observers) fn(select(g));
    const tip = Date.parse(query.get('start'));
    if (now >= tip || !Number.isFinite(tip)) return;
    const expiry = Date.parse(snapshot?.published_at) + limit;
    const next = Math.min(tip, expiry > now ? expiry : Infinity, now + 900000);
    timer = setTimeout(
      () => {
        notify();
        if (!document.hidden && Date.now() < tip) refresh();
      },
      Math.max(100, next - now + 50),
    );
  }
  async function refresh() {
    if (loading) return;
    loading = true;
    try {
      // Actions updates the repository between Pages deployments. Use the newest valid report.
      await Promise.all(
        [local, raw].map(async (url) => {
          try {
            const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(10000) });
            if (!response.ok) return;
            const data = await response.json();
            if (
              valid(data) &&
              (!snapshot || Date.parse(data.published_at) > Date.parse(snapshot.published_at))
            ) {
              snapshot = data;
              notify();
            }
          } catch {
            /* The other copy may still be available. */
          }
        }),
      );
    } finally {
      last = Date.now();
      loading = false;
      notify();
    }
  }
  function watch(g, fn) {
    observers.add({ g, fn });
    if (snapshot || last) fn(select(g));
    if (!last) refresh();
  }
  function panel(host, g, compact = false) {
    const box = el('details', null, 'availability-panel');
    box.open = !compact;
    const summary = el('summary', 'Checking NBA report…');
    const body = el('div');
    box.append(summary, body);
    host.append(box);
    watch(g, (result) => {
      body.replaceChildren();
      if (result.message) {
        summary.textContent = 'NBA report · ' + result.message;
        return;
      }
      const list = result.teams.flatMap((t) => t.players);
      const out = list.filter((p) => p.status === 'Out').length;
      const uncertain = list.filter((p) => !['Out', 'Available'].includes(p.status)).length;
      const pending = result.teams.filter((t) => !t.submitted).length;
      summary.textContent =
        pending === 2
          ? 'NBA report · Both teams pending'
          : 'NBA report · ' +
            out +
            ' out · ' +
            uncertain +
            ' uncertain' +
            (pending ? ' · 1 team pending' : '');
      body.append(source(result));
      for (const group of result.teams) {
        body.append(el('h4', group.name));
        if (!group.submitted) {
          body.append(el('p', 'Report not yet submitted.'));
          continue;
        }
        if (!group.players.length) body.append(el('p', 'No players listed.'));
        for (const p of group.players) {
          const line = el('div', null, 'availability-row');
          line.append(el('strong', p.player), badge(p));
          if (p.reason) line.append(el('small', p.reason));
          body.append(line);
        }
      }
      body.append(
        el('p', 'Out includes assignments and other absences. Starting lineups remain unverified.'),
      );
    });
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || !observers.size) return;
    notify();
    if (Date.now() - last > 900000) refresh();
  });
  window.KSLNBAReport = { watch, player, panel, badge, source, select, groupFor };
})();
