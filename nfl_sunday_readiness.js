// Use the same ESPN-matched fixtures as the player view. The schedule is
// insufficient to infer a live result, betting recommendation or inactive list.
(() => {
  const root = document.getElementById('nfl-sunday-readiness');
  if (!root) return;
  const state = document.getElementById('nfl-sunday-status');
  const list = document.getElementById('nfl-sunday-games');
  const dateKey = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York',
    month: '2-digit',
    day: '2-digit',
    year: 'numeric',
  });
  const clock = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    hour: 'numeric',
    minute: '2-digit',
  });
  const day = (d) => {
    const parts = Object.fromEntries(dateKey.formatToParts(d).map((x) => [x.type, x.value]));
    return Date.UTC(+parts.year, +parts.month - 1, +parts.day);
  };
  const today = day(new Date());
  const sunday = today + ((7 - new Date(today).getUTCDay()) % 7) * 86400000;
  const label = new Date(sunday).toLocaleDateString('en-US', {
    timeZone: 'UTC',
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });
  async function load() {
    try {
      const r = await fetch('./feed/americanfootball_nfl_line_movement.json', {
        cache: 'no-store',
        signal: AbortSignal.timeout(15000),
      });
      if (!r.ok) throw Error();
      const data = await r.json();
      if (data.schedule_status !== 'OK' || !Array.isArray(data.current_slate)) throw Error();
      const events = new Map(),
        teams = new Set(),
        ambiguous = new Set();
      for (const g of data.current_slate) {
        const time = Date.parse(g?.event_start);
        if (
          !Number.isFinite(time) ||
          day(time) !== sunday ||
          g.schedule_source !== 'ESPN scoreboard' ||
          !g.event_id ||
          !g.away ||
          !g.home ||
          g.away === g.home
        )
          continue;
        if (events.has(g.event_id)) ambiguous.add(g.event_id);
        for (const team of [g.home, g.away]) {
          if (teams.has(team)) ambiguous.add(team);
          teams.add(team);
        }
        events.set(g.event_id, g);
      }
      const games = Array.from(events.values())
        .filter((g) => ![g.home, g.away, g.event_id].some((v) => ambiguous.has(v)))
        .sort((a, b) => Date.parse(a.event_start) - Date.parse(b.event_start));
      if (!games.length) throw Error();
      for (const g of games) {
        const box = document.createElement('div');
        box.className = 'nfl-sunday-game';
        const title = document.createElement('strong');
        title.textContent = g.away + ' at ' + g.home;
        const kickoff = document.createElement('span');
        kickoff.textContent = clock.format(Date.parse(g.event_start)) + ' ET';
        box.append(title, kickoff);
        if (Date.parse(g.event_start) > Date.now()) {
          const link = document.createElement('a');
          link.textContent = 'Matchup and players ›';
          link.href =
            './matchup.html?' +
            new URLSearchParams({ sport: 'americanfootball_nfl', event: g.event_id, start: g.event_start });
          link.style.color = '#baff55';
          box.append(link);
        } else {
          const note = document.createElement('small');
          note.textContent = 'Scheduled kickoff passed · live status unverified';
          box.append(note);
        }
        list.append(box);
      }
      state.textContent =
        label +
        ' · ' +
        games.length +
        ' scheduled · ESPN scoreboard. Confirm kickoff and inactives before using a projection.';
    } catch {
      list.replaceChildren();
      state.textContent = 'UNAVAILABLE · No verified schedule for ' + label + '.';
    }
  }
  load();
})();
