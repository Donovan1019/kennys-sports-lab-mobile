// Embed a separately labeled read-only projection without adding a consensus vote.
(function (B) {
  'use strict';
  const memo = new Map(),
    sKey = (s) => './big-ben.html?league=' + s;
  const show = (row, message) => {
    row.title = message;
    row.lastElementChild.textContent = message;
  };
  function cached(s) {
    const old = memo.get(s);
    if (old && Date.now() - old.asOf < 60000) return old.data;
    const data = B.board(s);
    memo.set(s, { asOf: Date.now(), data });
    return data;
  }
  function link(s, g) {
    const a = document.createElement('a');
    a.textContent = 'Big Ben ↗';
    a.href = sKey(s) + (g ? '&game=' + encodeURIComponent(g.event_id) : '');
    a.style.cssText = 'text-decoration:underline;color:#baff55;font-weight:800';
    a.title = 'Separate research model, excluded from the consensus vote';
    return a;
  }
  const pct = (p) => (100 * p).toFixed(1) + '%';
  async function attach(s, row, fixture) {
    try {
      const data = await cached(s),
        g = B.findGame(s, data, fixture);
      if (!g?.ben) return show(row, 'N/A');
      const x = g.ben,
        abbr = (t) => data.clubs.find((c) => c.name === t)?.ab || t;
      const cells =
        s === 'NBA'
          ? [
              x.home === x.away ? 'Even' : abbr(x.home > x.away ? g.home : g.away),
              pct(x.home),
              (x.spread > 0 ? '+' : '') + x.spread.toFixed(1),
              x.total.toFixed(1),
            ]
          : [pct(x.away), pct(x.home)];
      row.firstElementChild.replaceChildren(link(s, g));
      cells.forEach((v, i) => (row.children[i + 1].textContent = v));
      row.title = 'Outside consensus · simulated ties ' + pct(x.tie);
      const expiry = () => {
        if (Date.now() >= g.t) row.remove();
      };
      setTimeout(expiry, Math.max(0, g.t - Date.now()));
    } catch (e) {
      show(row, 'N/A');
    }
  }
  async function fallback(host) {
    host.replaceChildren(link('NFL'));
    try {
      const { games, clubs } = await cached('NFL');
      if (!games.length) throw Error();
      const title = document.createElement('p');
      title.textContent = 'Big Ben only · upcoming games · excluded from consensus';
      host.append(title);
      for (const g of games) {
        const a = link('NFL', g),
          club = (name) => clubs.find((c) => c.name === name)?.ab || name;
        a.style.display = 'block';
        a.style.padding = '10px 0';
        a.textContent =
          club(g.away) +
          ' at ' +
          club(g.home) +
          ' · ' +
          (g.ben
            ? g.ben.awayScore.toFixed(1) + ' – ' + g.ben.homeScore.toFixed(1)
            : 'Unavailable') +
          ' ↗';
        host.append(a);
        setTimeout(() => a.remove(), Math.max(0, g.t - Date.now()));
      }
    } catch (e) {
      host.append(' · Schedule unavailable');
    }
  }
  B.attach = attach;
  B.fallback = fallback;
})(window.BigBen);
