(async () => {
  const root = document.getElementById('lab-tools'),
    dir = root?.querySelector('.lab-directory');
  if (!dir) return;
  if (!root.open)
    await new Promise((resolve) => {
      function open() {
        if (root.open) {
          root.removeEventListener('toggle', open);
          resolve();
        }
      }
      root.addEventListener('toggle', open);
    });
  const links = [...dir.querySelectorAll('a')].map((a) => ({
    name: a.textContent,
    href: a.getAttribute('href'),
  }));
  if (!links.length) return;
  const B = window.BABYLON;
  if (!B) {
    dir.classList.add('launch-fallback');
    return;
  }
  const el = (tag, cls, t) => {
    let n = document.createElement(tag);
    n.className = cls;
    if (t) n.textContent = t;
    return n;
  };
  let stage = el('div', 'launch-stage'),
    canvas = el('canvas', ''),
    controls = el('div', 'launch-controls'),
    prev = el('button', '', '‹'),
    next = el('button', '', '›'),
    name = el('div', 'launch-name'),
    count = el('div', 'launch-count'),
    enter = el('a', 'launch-enter', 'Enter module'),
    select = el('select', 'launch-select'),
    help = el('div', 'launch-help', 'Swipe across the carousel or tap a module');
  canvas.setAttribute('aria-label', 'Interactive three-dimensional module carousel');
  prev.type = next.type = 'button';
  prev.setAttribute('aria-label', 'Previous module');
  next.setAttribute('aria-label', 'Next module');
  select.setAttribute('aria-label', 'Choose module');
  links.forEach((l, i) => {
    let o = el('option', '', l.name);
    o.value = i;
    select.append(o);
  });
  let middle = el('div', '');
  middle.append(name, count);
  controls.append(prev, middle, next);
  stage.append(canvas, help, controls, enter, select);
  dir.before(stage);
  dir.classList.add('launch-fallback');
  let engine;
  try {
    if (navigator.gpu && B.WebGPUEngine && !matchMedia('(pointer: coarse)').matches) {
      try {
        engine = new B.WebGPUEngine(canvas, { antialias: true });
        await engine.initAsync();
        stage.dataset.renderer = 'webgpu';
      } catch (err) {
        engine?.dispose();
        engine = null;
      }
    }
    if (!engine) {
      engine = new B.Engine(canvas, true);
      stage.dataset.renderer = 'webgl';
    }
    canvas.addEventListener(
      'webglcontextlost',
      () => {
        dir.classList.add('launch-fallback');
        stage.remove();
        engine.dispose();
      },
      { once: true },
    );
    let scene = new B.Scene(engine);
    scene.clearColor = new B.Color4(0.025, 0.035, 0.02, 1);
    let camera = new B.ArcRotateCamera(
      'camera',
      -Math.PI / 2,
      1.35,
      6.65,
      new B.Vector3(0, 1.02, -4.6),
      scene,
    );
    camera.fov = 0.85;
    new B.HemisphericLight('ambient', new B.Vector3(0, 1, 0), scene).intensity = 0.9;
    let key = new B.PointLight('key', new B.Vector3(0, 5, -5), scene);
    key.intensity = 2;

    scene.imageProcessingConfiguration.toneMappingEnabled = false;
    scene.imageProcessingConfiguration.exposure = 1;
    scene.imageProcessingConfiguration.contrast = 1;
    let metal = new B.PBRMaterial('obsidian', scene);
    metal.albedoColor = new B.Color3(0.035, 0.045, 0.038);
    metal.metallic = 0.85;
    metal.roughness = 0.32;
    let neon = new B.StandardMaterial('neon', scene);
    neon.emissiveColor = new B.Color3(0.25, 1, 0.08);
    neon.disableLighting = true;
    let floor = B.MeshBuilder.CreateCylinder(
      'platform',
      { diameter: 14, height: 0.35, tessellation: 96 },
      scene,
    );
    floor.position.y = -0.48;
    floor.material = metal;
    for (let j = 0; j < 3; j++) {
      let rail = B.MeshBuilder.CreateTorus(
        'rail' + j,
        { diameter: 5 + j * 3, thickness: 0.035, tessellation: 96 },
        scene,
      );
      rail.position.y = -0.28;
      rail.material = neon;
    }
    for (let j = 0; j < 12; j++) {
      let a = (j * Math.PI) / 6;
      if (Math.cos(a) < 0) continue;
      let pillar = B.MeshBuilder.CreateBox('pillar' + j, { width: 0.3, height: 4, depth: 0.5 }, scene);
      pillar.position.set(Math.sin(a) * 7, 1.5, Math.cos(a) * 7);
      pillar.material = metal;
      let strip = B.MeshBuilder.CreateBox('strip' + j, { width: 0.045, height: 3.6, depth: 0.52 }, scene);
      strip.position.copyFrom(pillar.position);
      strip.material = neon;
    }
    let ring = new B.TransformNode('carousel', scene),
      radius = 5.1,
      step = (2 * Math.PI) / links.length;
    const faces = [];
    let panels = links.map((l, i) => {
      let a = i * step,
        mesh = B.MeshBuilder.CreateBox('module' + i, { width: 1.85, height: 2.3, depth: 0.22 }, scene);
      mesh.parent = ring;
      mesh.position.set(Math.sin(a) * radius, 1, -Math.cos(a) * radius);
      mesh.rotation.y = -a;
      mesh.metadata = { i };
      let tex = new B.DynamicTexture('module' + i, { width: 512, height: 640 }, scene, true);
      let c = tex.getContext();
      const gradient = c.createLinearGradient(0, 0, 512, 640);
      gradient.addColorStop(0, '#36512b');
      gradient.addColorStop(0.55, '#142316');
      gradient.addColorStop(1, '#07110a');
      c.fillStyle = gradient;
      c.fillRect(0, 0, 512, 640);
      c.strokeStyle = '#a4e83d';
      c.lineWidth = 7;
      c.strokeRect(12, 12, 488, 616);
      c.fillStyle = '#a4e83d';
      c.font = 'italic 900 100px sans-serif';
      c.textAlign = 'center';
      c.fillText(String(i + 1).padStart(2, '0'), 256, 210);
      c.fillStyle = '#e5ffd1';
      c.font = l.name.length < 6 ? '900 99px sans-serif' : 'bold 58px sans-serif';
      let words = l.name.split(' '),
        line = '',
        y = 330;
      for (let w of words) {
        if (c.measureText(line + ' ' + w).width > 450 && line) {
          c.fillText(line, 256, y, 455);
          y += 68;
          line = w;
        } else line += (line ? ' ' : '') + w;
      }
      c.fillText(line, 256, y, 455);
      c.font = '24px sans-serif';
      c.fillStyle = '#a4e83d';
      c.fillRect(135, 500, 242, 5);
      c.font = 'bold 28px sans-serif';
      c.fillText('KENNY’S LAB', 256, 560);
      tex.update();
      let mat = new B.StandardMaterial('panel' + i, scene);
      mat.diffuseTexture = tex;
      mat.disableLighting = true;
      mat.emissiveColor = B.Color3.White();
      mesh.material = metal;
      const face = B.MeshBuilder.CreatePlane('label' + i, { width: 1.85, height: 2.3 }, scene);
      face.position.z = -0.112;
      face.parent = mesh;
      face.material = mat;
      face.metadata = { i };
      faces.push(mat);
      let base = B.MeshBuilder.CreateBox('pedestal' + i, { width: 2.05, height: 0.24, depth: 0.85 }, scene);
      base.parent = mesh;
      base.position.y = -1.3;
      base.material = metal;
      let rim = B.MeshBuilder.CreateBox('rim' + i, { width: 2.02, height: 0.045, depth: 0.87 }, scene);
      rim.parent = base;
      rim.position.y = 0.13;
      rim.material = neon;
      return mesh;
    });
    scene.fogMode = B.Scene.FOGMODE_LINEAR;
    scene.fogStart = 7;
    scene.fogEnd = 14;
    scene.fogColor = new B.Color3(0.025, 0.04, 0.025);
    let frames = 60;
    let index = 0,
      target = 0;
    function choose(i) {
      frames = 60;
      let n = (i + links.length) % links.length;
      let delta = n - index;
      if (delta > links.length / 2) delta -= links.length;
      if (delta < -links.length / 2) delta += links.length;
      target += delta * step;
      index = n;
      name.textContent = links[n].name;
      count.textContent = n + 1 + ' / ' + links.length;
      enter.href = links[n].href;
      select.value = n;
      panels.forEach((p, j) => {
        p.scaling.setAll(j === n ? 1.12 : 0.94);
        p.position.y = j === n ? 1.25 : 1.05;
        faces[j].emissiveColor = B.Color3.White().scale(j === n ? 1 : 0.65);
      });
    }
    prev.onclick = () => choose(index - 1);
    next.onclick = () => choose(index + 1);
    select.onchange = () => choose(+select.value);
    let x = 0;
    canvas.addEventListener('pointerdown', (e) => (x = e.clientX));
    canvas.addEventListener('pointerup', (e) => {
      let dx = e.clientX - x;
      if (Math.abs(dx) > 25) {
        choose(index + (dx < 0 ? 1 : -1));
        return;
      }
      let rect = canvas.getBoundingClientRect(),
        pick = scene.pick(
          ((e.clientX - rect.left) * engine.getRenderWidth()) / rect.width,
          ((e.clientY - rect.top) * engine.getRenderHeight()) / rect.height,
        );
      if (pick?.hit && Number.isInteger(pick.pickedMesh?.metadata?.i)) choose(pick.pickedMesh.metadata.i);
    });
    choose(0);
    // Preserve direct navigation even when the carousel loads.
    help.textContent = '3D' + ' • Swipe or tap a module';
    let reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    engine.runRenderLoop(() => {
      if (root.open && !document.hidden && canvas.clientWidth && frames > 0) {
        frames--;
        camera.beta = 1.36;
        ring.rotation.y += (target - ring.rotation.y) * (reduced ? 1 : 0.14);
        scene.render();
      }
    });
    let resize = () => {
      frames = 60;
      engine.resize();
    };
    root.addEventListener('toggle', resize);
    new ResizeObserver(resize).observe(canvas);
  } catch (e) {
    engine?.dispose();
    stage.remove();
    dir.classList.add('launch-fallback');
  }
})();
