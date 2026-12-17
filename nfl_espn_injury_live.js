// The NFL collector publishes ESPN observations on our origin. Keep official
// inactive reports and these supplemental listings separate.
(() => {
  const parent = document.getElementById('nfl-injury-report');
  if (!parent || window.KSL_ACTIVE_SPORT !== 'NFL') return;
  function add(root, tag, text = '') {
    const e = document.createElement(tag);
    e.textContent = text;
    root.append(e);
    return e;
  }
  const wrap = add(parent, 'section');
  wrap.id = 'nfl-espn-injury-live';
  add(wrap, 'h3', 'ESPN injury listings');
  const state = add(wrap, 'p', 'Checking the latest injury report…');
  state.setAttribute('role', 'status');
  const list = add(wrap, 'div');
  const source = add(wrap, 'a', 'Cross-check ESPN injury reports');
  source.href = 'https://www.espn.com/nfl/injuries';
  source.target = '_blank';
  source.rel = 'noopener noreferrer';
  source.style.color = '#baff55';
  async function load() {
    try {
      const response = await fetch('./feed/nfl_injury_observations.json', {
        cache: 'no-store',
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) throw Error('Feed unavailable.');
      const data = await response.json();
      const stamp = Date.parse(data.checked_at);
      const age = Date.now() - stamp;
      if (!Number.isFinite(age) || age < 0 || age > 6 * 3600000)
        throw Error('No snapshot from the last six hours.');
      if (
        data.source_url !== 'https://site.api.espn.com/apis/site/v2/sports/football/nfl/injuries' ||
        data.status !== 'OBSERVED_UNVERIFIED_FOR_GAME_DAY' ||
        !Array.isArray(data.injuries)
      )
        throw Error('Source unavailable.');
      const groups = new Map();
      let count = 0;
      for (const item of data.injuries) {
        if (
          item?.source !== 'ESPN injury feed' ||
          ![item.player, item.team, item.status].every((v) => typeof v === 'string' && v.trim())
        )
          continue;
        if (!groups.has(item.team)) groups.set(item.team, new Set());
        groups.get(item.team).add(item.player + ' · ' + item.status);
      }
      for (const [team, rows] of groups) {
        const details = add(list, 'details');
        add(details, 'summary', team + ' · ' + rows.size + ' entries');
        for (const line of rows) add(details, 'p', line);
        count += rows.size;
      }
      if (!count) throw Error('No matching observations.');
      const clock = new Date(stamp).toLocaleString('en-US', {
        timeZone: 'America/New_York',
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      });
      state.textContent =
        count + ' ESPN listings · checked ' + clock + ' ET. Game-day status remains unverified.';
    } catch (e) {
      list.replaceChildren();
      state.textContent =
        'UNAVAILABLE · ' +
        e.message +
        ' Check the official inactive lists before assuming a player will play.';
    }
  }
  load();
})();
