window.KSLTerrain = (root, games, keys) => {
  const E = (t, s) => {
    let n = document.createElement(t);
    if (s != null) n.textContent = s;
    return n;
  };
  let controls = E('div'),
    canvas = E('canvas'),
    info = E('p'),
    reset = E('button', 'Reset view');
  controls.className = 'terrain-controls';
  canvas.className = 'terrain-canvas';
  canvas.width = 720;
  canvas.height = 460;
  canvas.setAttribute('aria-label', 'Interactive three-dimensional historical performance chart');
  canvas.setAttribute('role', 'img');
  root.append(controls, canvas, info, reset);
  let ctx = canvas.getContext('2d'),
    metric = keys[0],
    yaw = -0.55,
    pitch = 0.62,
    zoom = 1,
    drag = null,
    selected = null;
  const rows = [...games].reverse();
  let hitAreas = [];
  function pick(e) {
    const bounds = canvas.getBoundingClientRect();
    const x = ((e.clientX - bounds.left) * canvas.width) / bounds.width;
    const y = ((e.clientY - bounds.top) * canvas.height) / bounds.height;
    const hit = hitAreas
      .slice()
      .reverse()
      .find((area) => Math.abs(x - area.x) < 24 && y >= area.top - 24 && y <= area.bottom + 18);
    selected = hit?.i ?? null;
    draw();
  }
  info.setAttribute('aria-live', 'polite');
  function draw() {
    if (!ctx) return;
    let W = canvas.width,
      H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    let bg = ctx.createRadialGradient(W / 2, H / 2, 10, W / 2, H / 2, W * 0.65);
    bg.addColorStop(0, '#243a13');
    bg.addColorStop(1, '#070907');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    let vals = rows.map((g) => g.values?.[metric]),
      max = Math.max(1, ...vals.filter(Number.isFinite));
    const project = (x, y, z) => {
      let a = x * Math.cos(yaw) - z * Math.sin(yaw),
        b = x * Math.sin(yaw) + z * Math.cos(yaw);
      return [W / 2 + a * zoom, H * 0.68 + (b * Math.sin(pitch) - y * Math.cos(pitch)) * zoom];
    };
    const poly = (pts, fill, stroke) => {
      ctx.beginPath();
      pts.forEach((p, i) => (i ? ctx.lineTo(...project(...p)) : ctx.moveTo(...project(...p))));
      ctx.closePath();
      if (fill) {
        ctx.fillStyle = fill;
        ctx.fill();
      }
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.stroke();
      }
    };
    for (let x = -250; x < 250; x += 50)
      for (let z = -100; z < 100; z += 50)
        poly(
          [
            [x, 0, z],
            [x + 50, 0, z],
            [x + 50, 0, z + 50],
            [x, 0, z + 50],
          ],
          null,
          '#33452a',
        );
    hitAreas = [];
    let bars = vals
      .map((v, i) => ({ v, i, x: (i - (vals.length - 1) / 2) * 48 }))
      .filter((o) => Number.isFinite(o.v))
      .sort((a, b) => b.x * Math.sin(yaw) - a.x * Math.sin(yaw));
    for (let { v, i, x } of bars) {
      let y = (v / max) * 220,
        l = x - 15,
        r = x + 15,
        f = -20,
        b = 20;
      poly(
        [
          [l, 0, f],
          [r, 0, f],
          [r, y, f],
          [l, y, f],
        ],
        i === selected ? '#d9ff8a' : '#79a92c',
        '#b5ed48',
      );
      poly(
        [
          [r, 0, f],
          [r, 0, b],
          [r, y, b],
          [r, y, f],
        ],
        '#3a581c',
        '#769b37',
      );
      poly(
        [
          [l, y, f],
          [r, y, f],
          [r, y, b],
          [l, y, b],
        ],
        '#c2ff55',
        '#d8ff91',
      );
      let p = project(x, y + 18, 0);
      hitAreas.push({ i, x: p[0], top: p[1], bottom: project(x, 0, 0)[1] });
      ctx.fillStyle = '#f0ffe0';
      ctx.font = 'bold 26px system-ui';
      ctx.textAlign = 'center';
      ctx.strokeStyle = '#0a1408';
      ctx.lineWidth = 4;
      ctx.strokeText(String(v), ...p);
      ctx.fillText(String(v), ...p);
    }
    info.textContent =
      selected === null
        ? metric + ' · ' + rows.length + ' games · Drag to turn or tap a bar'
        : rows[selected].date + ' · ' + metric + ' ' + (vals[selected] ?? 'Unavailable');
  }
  for (let k of keys) {
    let b = E('button', k);
    b.onclick = () => {
      metric = k;
      selected = null;
      for (let x of controls.children) x.setAttribute('aria-pressed', String(x === b));
      draw();
    };
    b.setAttribute('aria-pressed', String(k === metric));
    controls.append(b);
  }
  canvas.onpointerdown = (e) => {
    drag = { x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY };
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove = (e) => {
    if (!drag) return;
    yaw += (e.clientX - drag.x) * 0.012;
    pitch = Math.max(0.2, Math.min(1.2, pitch + (e.clientY - drag.y) * 0.009));
    drag.x = e.clientX;
    drag.y = e.clientY;
    draw();
  };
  canvas.onpointerup = (e) => {
    if (drag && Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < 6) pick(e);
    drag = null;
  };
  canvas.onpointercancel = () => (drag = null);
  reset.onclick = () => {
    selected = null;
    yaw = -0.55;
    pitch = 0.62;
    zoom = 1;
    draw();
  };
  draw();
};
