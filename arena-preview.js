/* Use only the visible, verified schedule links. No extra network requests or synthetic odds. */
(() => {
  const root = document.getElementById('arena-preview'),
    schedule = document.getElementById('lab-schedule');
  if (!root || !schedule) return;
  const stage = root.querySelector('.preview-stage'),
    link = root.querySelector('a');
  const [prev, next] = root.querySelectorAll('button');
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
  let selected = null,
    timer;
  function update(delta = 0) {
    const now = Date.now();
    const games = Array.from(schedule.querySelectorAll('.lab-schedule-game[href]'))
      .filter((a) => !a.closest('[hidden]') && Number(a.dataset.start) > now)
      .sort((a, b) => Number(a.dataset.start) - Number(b.dataset.start));
    clearTimeout(timer);
    if (games.length)
      timer = setTimeout(() => update(), Math.min(2147483647, Number(games[0].dataset.start) - now + 100));
    const index = Math.max(0, games.indexOf(selected));
    const game = games[(index + delta + games.length) % games.length] || null;
    prev.disabled = next.disabled = games.length < 2;
    if (game === selected) return;
    selected = game;
    window.KSLStage?.unmount(stage);
    stage.replaceChildren();
    root.hidden = !game;
    if (!game) return;
    const [away, home] = Array.from(game.querySelectorAll('.ksl-arena-side'), (e) => e.dataset.team);
    const sport = game.dataset.sport;
    root.querySelector('#arena-time').textContent =
      sport + '  /  ' + formatter.format(+game.dataset.start) + ' ET';
    root.querySelector('#arena-teams').textContent = away + ' @ ' + home;
    link.href = game.href;
    link.setAttribute('aria-label', 'Open matchup for ' + away + ' at ' + home);
    function fallback() {
      const a = game.querySelector('.ksl-arena');
      if (a) stage.replaceChildren(a.cloneNode(true));
    }
    if (stage.restore) stage.removeEventListener('arenaerror', stage.restore);
    stage.restore = fallback;
    stage.addEventListener('arenaerror', fallback, { once: true });
    if (!window.KSLSpatial?.(stage, null, { sport, home, away, preview: true, compact: true })) fallback();
  }
  prev.onclick = () => update(-1);
  next.onclick = () => update(1);
  schedule.addEventListener('schedule-ready', () => update());
  new MutationObserver(() => update()).observe(schedule, {
    attributes: true,
    subtree: true,
    attributeFilter: ['hidden'],
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) update();
  });
  update();
})();
