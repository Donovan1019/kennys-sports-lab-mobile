/* Original display jersey. Only a confirmed team and player ID may supply a number. */
(() => {
  const routes = {
    NBA: 'basketball/nba',
    NFL: 'football/nfl',
    NHL: 'hockey/nhl',
    NCAAB: 'basketball/mens-college-basketball',
  };
  const rosters = new Map();
  function lookup(url) {
    if (!rosters.has(url)) {
      rosters.set(
        url,
        fetch(url, { signal: AbortSignal.timeout(8000) })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
      );
    }
    return rosters.get(url);
  }
  const safeColor = (value) => (/^[0-9a-f]{6}$/i.test(value) ? '#' + value : null);
  const number = (value) => (/^\d{1,3}$/.test(String(value ?? '')) ? String(value) : '');
  const norm = (s) =>
    String(s || '')
      .normalize('NFD')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
  async function details(league, team, p) {
    const base = {
      color: safeColor(team.color),
      accent: safeColor(team.alternateColor),
      number: number(p.jersey),
      name: p.lastName || p.displayName,
      team: team.shortDisplayName || team.displayName,
      abbr: team.abbreviation || league,
    };
    if (!routes[league] || !/^\d+$/.test(team.id) || !p.id) return base;
    if (base.color && base.accent && base.number) return base;
    const url = 'https://site.api.espn.com/apis/site/v2/sports/' + routes[league] + '/teams/' + team.id;
    const matches = (remote) =>
      String(remote?.id) === String(team.id) && norm(remote.displayName) === norm(team.displayName);
    const [data, style] = await Promise.all([
      base.number ? null : lookup(url + '/roster'),
      base.color && base.accent ? null : lookup(url),
    ]);
    if (matches(style?.team)) {
      base.color = safeColor(style.team.color) || base.color;
      base.accent = safeColor(style.team.alternateColor) || base.accent;
    }
    if (!matches(data?.team)) return base;
    const entries = (data.athletes || [])
      .flatMap((x) => x.items || [x])
      .filter((x) => String(x.id) === String(p.id) && norm(x.displayName) === norm(p.displayName));
    const entry = entries.length === 1 ? entries[0] : null;
    return {
      ...base,
      color: safeColor(data.team.color) || base.color,
      number: number(entry?.jersey),
      name: entry?.lastName || base.name,
      rosterMismatch: Array.isArray(data.athletes) && data.athletes.length > 0 && !entry,
    };
  }
  const pi = Math.PI;
  const clamp = (v) => Math.max(0, Math.min(1, v));
  function ink(hex) {
    const n = parseInt(hex.slice(1), 16);
    return (n >> 16) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114 > 146 ? '#10170f' : '#fafbf1';
  }
  function textile(B, scene, meta, back) {
    const tex = new B.DynamicTexture(back ? 'nameplate' : 'chest', { width: 768, height: 1024 }, scene, true);
    const ctx = tex.getContext(),
      fg = ink(meta.color);
    const grad = ctx.createLinearGradient(0, 0, 768, 0);
    grad.addColorStop(0, '#070b08');
    grad.addColorStop(0.21, meta.color);
    grad.addColorStop(0.79, meta.color);
    grad.addColorStop(1, '#070b08');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 768, 1024);
    ctx.fillStyle = 'rgba(255,255,255,.085)';
    for (let j = 0; j < 1024; j += 8) for (let i = (j % 16) / 2; i < 768; i += 8) ctx.fillRect(i, j, 2, 3);
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    for (const x of [27, 709]) {
      ctx.fillStyle = meta.accent;
      ctx.fillRect(x, 0, 32, 1024);
      ctx.fillStyle = fg;
      ctx.fillRect(x + 14, 0, 4, 1024);
    }
    const lettering = (str, y, size, max) => {
      ctx.font = '900 ' + size + 'px Arial, sans-serif';
      ctx.lineWidth = Math.max(3, size * 0.047);
      ctx.strokeStyle = '#080e0a';
      ctx.strokeText(str, 384, y, max);
      ctx.lineWidth = Math.max(2, size * 0.025);
      ctx.strokeStyle = meta.accent;
      ctx.strokeText(str, 384, y, max);
      ctx.fillStyle = fg;
      ctx.fillText(str, 384, y, max);
    };
    lettering((back ? meta.name : meta.team).toUpperCase(), back ? 302 : 352, back ? 76 : 88, 490);
    lettering(meta.number || meta.abbr, back ? 726 : 750, meta.number ? 375 : 175, 425);
    ctx.fillStyle = meta.accent;
    ctx.fillRect(0, 905, 768, 20);
    ctx.fillStyle = fg;
    ctx.fillRect(0, 936, 768, 6);
    if (!back) {
      ctx.fillStyle = '#0c1310';
      ctx.fillRect(468, 823, 138, 49);
      ctx.fillStyle = '#dff8d3';
      ctx.font = 'bold 25px sans-serif';
      ctx.fillText('KSL   /   36', 537, 857);
    }
    tex.update();
    return tex;
  }
  function build({ B, scene, canvas, button, controls, alive, wake }, league, team, player) {
    const V = B.Vector3,
      M = B.MeshBuilder;
    const football = league === 'NFL',
      hockey = league === 'NHL',
      sleeves = football || hockey;
    const light = new B.HemisphericLight('sky', new V(0, 1, -0.2), scene);
    light.intensity = 0.77;
    light.groundColor = new B.Color3(0.68, 0.74, 0.68);
    for (const z of [-1, 1]) {
      const key = new B.DirectionalLight('edge', new V(z * 0.6, -0.5, z), scene);
      key.intensity = 0.58;
    }
    const camera = new B.ArcRotateCamera(
      'uniform camera',
      -pi / 2 - 0.21,
      1.48,
      5.4,
      new V(0, -0.08, 0),
      scene,
    );
    camera.lowerBetaLimit = 0.75;
    camera.upperBetaLimit = 2.3;
    camera.panningSensibility = 0;
    camera.attachControl(canvas, false);
    camera.pinchPrecision = 100;
    camera.wheelPrecision = 32;
    const status = document.createElement('p');
    status.className = 'portrait-status';
    status.setAttribute('role', 'status');
    status.textContent = 'Checking jersey number…';
    controls.before(status);
    scene.onDisposeObservable.add(() => status.remove());
    let distance = 5;
    function pose(angle) {
      camera.inertialAlphaOffset = camera.inertialBetaOffset = camera.inertialRadiusOffset = 0;
      camera.alpha = angle;
      camera.beta = 1.48;
      camera.radius = distance;
    }
    const poses = [
      ['Front', -pi / 2],
      ['Side', 0],
      ['Back', pi / 2],
    ];
    function mark(selected) {
      for (const b of controls.children) b.setAttribute('aria-pressed', String(b === selected));
    }
    for (const [label, angle] of poses) {
      const b = button(label, () => {
        pose(angle);
        mark(b);
      });
    }
    canvas.addEventListener('pointerdown', () => mark(null));
    const mat = (name, hex, emission = 0) => {
      const m = new B.StandardMaterial(name, scene);
      m.diffuseColor = B.Color3.FromHexString(hex);
      m.specularColor = new B.Color3(0.08, 0.08, 0.08);
      m.emissiveColor = m.diffuseColor.scale(emission);
      m.backFaceCulling = false;
      m.twoSidedLighting = true;
      return m;
    };
    const dark = mat('graphite', '#12201c'),
      trim = mat('binding', '#c6ff72'),
      sleeve = mat('sleeve', '#214937');
    const highlight = mat('stitch', '#ecf4d9'),
      lightStrip = mat('plinth light', '#a6f447', 0.5);
    const base = M.CreateCylinder(
      'uniform pedestal',
      { diameterTop: 3.24, diameterBottom: 3.47, height: 0.13, tessellation: 72 },
      scene,
    );
    base.position.y = -1.82;
    base.material = dark;
    const rim = M.CreateTorus('pedestal rim', { diameter: 3.23, thickness: 0.025, tessellation: 72 }, scene);
    rim.position.y = -1.75;
    rim.material = lightStrip;
    function tube(name, points, radius, material) {
      const t = M.CreateTube(name, { path: points, radius, tessellation: 8 }, scene);
      t.material = material;
    }
    // Curved front and back panels join along the sides and shoulders. The neck
    // and arm openings remain hollow. Folds run in the fabric's vertical direction.
    const cols = 96,
      rows = 56;
    function panelPoint(s, t, v) {
      const k = Math.abs(t),
        a = (t * pi) / 2,
        edge = Math.sin(a);
      const opening = clamp((v - 0.61) / 0.39);
      const neck = Math.sqrt(Math.max(0, 1 - (k / 0.25) ** 2));
      const shoulder = sleeves ? 0.17 : 0.1;
      const height = 1.58 - (s < 0 ? 0.47 : 0.17) * neck - shoulder * k * k - 0.32 * Math.pow(k, 5);
      const y = -1.55 + (height + 1.55) * v + 0.025 * Math.cos(t * 8) * Math.pow(1 - v, 6);
      const tuck = Math.sin(v * pi);
      const width = 1.12 - 0.13 * tuck + (football ? 0.12 : 0) * opening - (sleeves ? 0 : 0.28) * opening;
      const x = edge * width;
      const pleat =
        (0.045 * Math.sin(19 * t + v * 2) + 0.024 * Math.cos(35 * t - v * 4)) *
        (0.25 + 0.75 * Math.abs(edge)) *
        (1 - v);
      const depth = (0.39 + 0.1 * tuck + 0.07 * Math.cos(v * 7)) * Math.cos(a) + pleat * (1 - k);
      const z =
        s *
        (depth * (1 - Math.pow(v, 8)) +
          0.28 * neck * Math.pow(v, 8) +
          (0.25 + 0.12 * Math.sin(opening * pi)) * Math.pow(k, 4) * Math.sin(opening * pi));
      return new V(x, y, z);
    }
    const fabric = [];
    for (const side of [-1, 1]) {
      const m = mat(side === 1 ? 'back panel' : 'front panel', '#ffffff');
      const mesh = new B.Mesh(side === 1 ? 'jersey back' : 'jersey front', scene);
      const positions = [],
        uvs = [],
        indices = [],
        normals = [];
      for (let j = 0; j <= rows; j++)
        for (let i = 0; i <= cols; i++) {
          const t = (2 * i) / cols - 1;
          const point = panelPoint(side, t, j / rows);
          // Keep the side bands parallel through the taper without stretching the lettering.
          const u = 0.32 * Math.sin((t * pi) / 2) + 0.18 * t;
          positions.push(...point.asArray());
          uvs.push(0.5 - side * u, (point.y + 1.62) / 3.3);
          const a = j * (cols + 1) + i;
          if (i < cols && j < rows) {
            const face = [a, a + 1, a + cols + 1, a + 1, a + cols + 2, a + cols + 1];
            indices.push(...(side === -1 ? face : face.reverse()));
          }
        }
      B.VertexData.ComputeNormals(positions, indices, normals);
      const vd = new B.VertexData();
      Object.assign(vd, { positions, indices, normals, uvs });
      vd.applyToMesh(mesh);
      mesh.material = m;
      fabric.push(m);
      tube(
        'neck binding',
        Array.from({ length: 25 }, (_, i) => panelPoint(side, (i - 12) / 48, 1)),
        0.048,
        trim,
      );
      tube(
        'bottom hem',
        Array.from({ length: 65 }, (_, i) => panelPoint(side, i / 32 - 1, 0)),
        0.024,
        highlight,
      );
      for (const dir of [-1, 1]) {
        tube(
          'arm binding',
          Array.from({ length: 29 }, (_, i) => panelPoint(side, dir, 0.61 + (i * 0.39) / 28)),
          0.039,
          trim,
        );
        tube(
          'side piping',
          Array.from({ length: 29 }, (_, i) => panelPoint(side, dir * 0.82, i / 28)),
          0.014,
          trim,
        );
      }
    }
    if (sleeves)
      for (const dir of [-1, 1]) {
        const path = Array.from({ length: 31 }, (_, i) => {
          const a = i / 30;
          return new V(
            dir * (0.82 + 0.65 * a + 0.11 * Math.sin(a * pi)),
            1.15 - a * (hockey ? 2.03 : 0.78),
            0.01,
          );
        });
        const radius = (i) => (football ? 0.37 : 0.335) - i * 0.003;
        const arm = M.CreateTube(
          'sleeve',
          { path, radiusFunction: radius, tessellation: 32, cap: B.Mesh.CAP_START },
          scene,
        );
        arm.material = sleeve;
        for (const [i, finish] of [
          [21, trim],
          [25, highlight],
          [29, trim],
        ]) {
          const cuff = M.CreateTube(
            'sleeve stripe',
            { path: path.slice(i, i + 2), radius: radius(i) + 0.008, tessellation: 32 },
            scene,
          );
          cuff.material = finish;
        }
      }
    let lastTexture;
    function finish(meta) {
      if (!alive()) return;
      meta.color = meta.color || '#184132';
      meta.accent = meta.accent && meta.accent !== meta.color ? meta.accent : ink(meta.color);
      const signature = JSON.stringify(meta);
      if (signature === lastTexture) return;
      lastTexture = signature;
      sleeve.diffuseColor = B.Color3.FromHexString(meta.color);
      trim.diffuseColor = B.Color3.FromHexString(meta.accent);
      highlight.diffuseColor = B.Color3.FromHexString(ink(meta.color));
      fabric.forEach((m, i) => {
        const old = m.diffuseTexture;
        m.diffuseTexture = textile(B, scene, meta, i === 1);
        old?.dispose();
      });
      wake();
    }
    finish({
      name: player.lastName || player.displayName,
      team: team.shortDisplayName || team.displayName,
      abbr: team.abbreviation || league,
      color: safeColor(team.color),
      accent: safeColor(team.alternateColor),
      number: number(player.jersey),
    });
    details(league, team, player)
      .then((meta) => {
        if (!alive()) return;
        finish(meta);
        status.textContent =
          (meta.number ? 'Roster #' + meta.number : 'Number unavailable') +
          ' · 360° jersey design · Drag to turn';
      })
      .catch(() => {
        if (alive()) status.textContent = '360° jersey design · Drag to turn';
      });
    return (aspect) => {
      distance = Math.max(5.15, (sleeves ? 4.8 : 3.55) / aspect);
      camera.lowerRadiusLimit = distance * 0.7;
      camera.upperRadiusLimit = distance * 1.6;
      camera.radius = distance;
    };
  }
  window.KSLUniformDetails = details;
  window.KSLJersey = (host, league, team, p) =>
    !!team &&
    !!window.KSLStage?.mount(
      host,
      '360 degree jersey for ' + p.displayName,
      (ctx) => build(ctx, league, team, p),
      'portraiterror',
    );
})();
