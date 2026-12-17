/* Shared mobile stage. One engine per visible exhibit, no idle rendering. */
(() => {
  const BGL = () => window.BABYLON;
  const live = new WeakMap();
  function unmount(host) {
    live.get(host)?.();
  }
  function mount(host, label, build, errorEvent) {
    const B = BGL();
    if (!B || !host?.isConnected) return false;
    unmount(host);
    const canvas = document.createElement('canvas');
    canvas.className = 'spatial-canvas';
    canvas.setAttribute('aria-label', label);
    const controls = document.createElement('div');
    controls.className = 'stage-actions';
    host.append(canvas, controls);
    let engine,
      scene,
      resize,
      observer,
      removal,
      disposed = false,
      visible = true;
    let frames = 1,
      fit;
    const wake = () => {
      frames = 50;
    };
    const button = (name, action) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = name;
      b.onclick = () => {
        action();
        wake();
      };
      controls.append(b);
      return b;
    };
    function dispose() {
      if (disposed) return;
      disposed = true;
      live.delete(host);

      resize?.disconnect();
      observer?.disconnect();
      removal?.disconnect();
      document.removeEventListener('visibilitychange', wake);
      canvas.removeEventListener('webglcontextlost', fail);
      engine?.stopRenderLoop();
      engine?.dispose();
      controls.remove();
      canvas.remove();
    }
    function fail() {
      if (disposed) return;
      dispose();
      host.dispatchEvent(new Event(errorEvent));
    }
    try {
      live.set(host, dispose);
      engine = new B.Engine(canvas, true, { stencil: false, doNotHandleContextLost: true });
      engine.setHardwareScalingLevel(1 / Math.min(window.devicePixelRatio || 1, 1.5));
      scene = new B.Scene(engine);
      scene.clearColor = new B.Color4(0.018, 0.033, 0.026, 1);
      canvas.addEventListener('webglcontextlost', fail);
      for (const type of ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'keydown'])
        canvas.addEventListener(type, wake, { passive: true });
      document.addEventListener('visibilitychange', wake);
      fit = build({ B, scene, canvas, controls, button, wake, fail, alive: () => !disposed });
      if (disposed) return false;
      function layout() {
        if (disposed || !canvas.clientWidth || !canvas.clientHeight) return;
        engine.resize();
        fit?.(canvas.clientWidth / canvas.clientHeight);
        wake();
      }
      layout();
      resize = new ResizeObserver(layout);
      resize.observe(canvas);
      observer = new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        if (visible) layout();
      });
      observer.observe(canvas);
      removal = new MutationObserver(() => {
        if (!canvas.isConnected) dispose();
      });
      removal.observe(document.body, { subtree: true, childList: true });
      scene.executeWhenReady(wake);
      engine.runRenderLoop(() => {
        if (disposed || document.hidden || !visible || frames <= 0) return;
        try {
          frames--;
          scene.render();
          if (scene.getWaitingItemsCount() > 0) frames = Math.max(2, frames);
        } catch {
          fail();
        }
      });
      return true;
    } catch {
      dispose();
      return false;
    }
  }
  window.KSLStage = { mount, unmount };
  const pi = Math.PI;
  function playingSurface(B, scene, hockey, football, combat) {
    const texture = new B.DynamicTexture('playing surface', { width: 1536, height: 768 }, scene, true);
    const ctx = texture.getContext();
    ctx.scale(1536 / 12, 768 / 6);
    ctx.translate(6, 3);
    ctx.fillStyle = football ? '#20553d' : hockey ? '#c7dbd8' : combat ? '#293234' : '#aa7641';
    ctx.fillRect(-6, -3, 12, 6);
    const line = (x, z, a, b) => {
      ctx.beginPath();
      ctx.moveTo(x, z);
      ctx.lineTo(a, b);
      ctx.stroke();
    };
    const circle = (x, z, r, from = 0, to = pi * 2) => {
      ctx.beginPath();
      ctx.arc(x, z, r, from, to);
      ctx.stroke();
    };
    ctx.lineWidth = 0.033;
    ctx.strokeStyle = '#fffbe1';
    if (football) {
      for (let i = -5; i < 5; i++) {
        if (i % 2 === 0) {
          ctx.fillStyle = '#ffffff0c';
          ctx.fillRect(i, -3, 1, 6);
        }
        line(i, -2.8, i, 2.8);
        for (let j = 1; j < 10; j++) for (let z of [-1, 1]) line(i + j / 10, 0.28 * z, i + j / 10, 0.4 * z);
        if (i === -5) continue;
        for (const sign of [-1, 1]) {
          ctx.save();
          ctx.translate(i, sign * 2.12);
          if (sign < 0) ctx.rotate(pi);
          ctx.font = 'bold .34px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillStyle = '#e1f2df';
          ctx.fillText(String(50 - Math.abs(i) * 10), 0, 0.12);
          ctx.restore();
        }
      }
      line(5, -2.8, 5, 2.8);
      for (const x of [-5.9, 5]) {
        ctx.fillStyle = '#112f24';
        ctx.fillRect(x, -2.8, 0.9, 5.6);
      }
    } else if (hockey) {
      ctx.strokeStyle = '#ac3645';
      line(0, -3, 0, 3);
      for (const s of [-1, 1]) {
        ctx.strokeStyle = '#246a64';
        ctx.lineWidth = 0.08;
        line(1.65 * s, -3, 1.65 * s, 3);
        ctx.lineWidth = 0.036;
        ctx.strokeStyle = '#b93444';
        line(5.2 * s, -3, 5.2 * s, 3);
        for (const z of [-1.35, 1.35]) {
          circle(3.8 * s, z, 0.82);
          circle(3.8 * s, z, 0.09);
          circle(1.18 * s, z, 0.065);
        }
      }
      ctx.strokeStyle = '#16736a';
      circle(0, 0, 0.82);
    } else if (!combat) {
      for (let i = 0; i < 40; i++) {
        for (let j = -1; j < 9; j++) {
          ctx.fillStyle = 'rgba(255,216,149,' + ((i * 13 + j * 7 + 45) % 13) / 55 + ')';
          ctx.fillRect(-6 + j * 1.5 + (i % 3) * 0.5, -3 + i * 0.15, 1.489, 0.143);
        }
      }
      for (const s of [-1, 1]) {
        ctx.save();
        ctx.scale(s, 1);
        ctx.fillStyle = '#17402f';
        ctx.fillRect(3.55, -0.94, 2.34, 1.88);
        ctx.strokeRect(3.55, -0.94, 2.34, 1.88);
        circle(3.55, 0, 0.74);
        circle(5.2, 0, 0.5, pi / 2, pi * 1.5);
        circle(5.2, 0, 2.81, pi * 0.61, pi * 1.39);
        for (const z of [-2.64, 2.64]) line(4.25, z, 5.9, z);
        ctx.restore();
      }
      line(0, -2.8, 0, 2.8);
      circle(0, 0, 0.85);
    }
    ctx.strokeRect(-5.9, -2.8, 11.8, 5.6);
    ctx.fillStyle = '#081d17';
    ctx.beginPath();
    ctx.arc(0, 0, 0.72, 0, 2 * pi);
    ctx.fill();
    ctx.font = 'italic 900 .5px sans-serif';
    ctx.fillStyle = '#bdff51';
    ctx.textAlign = 'center';
    ctx.fillText('KSL', 0, 0.18);
    texture.update();
    const mat = new B.StandardMaterial('venue finish', scene);
    mat.diffuseTexture = texture;
    mat.specularColor = new B.Color3(0.14, 0.16, 0.14);
    const surface = B.MeshBuilder.CreateGround('playing surface', { width: 12, height: 6 }, scene);
    surface.material = mat;
    surface.position.y = 0.02;
  }
  window.KSLSpatial = (host, p, context = {}) => {
    const valid = (v) => Number.isFinite(v) && v >= 0 && v <= 1;
    const neutral = p === null && context.preview === true;
    if (!neutral && !valid(p)) return false;
    const sport = String(
      context.sport || new URLSearchParams(location.search).get('sport') || '',
    ).toLowerCase();
    const hockey = /hockey|nhl/.test(sport),
      football = /football|nfl/.test(sport),
      combat = /mma|ufc|pfl/.test(sport);
    const league = hockey
      ? 'NHL'
      : football
        ? 'NFL'
        : sport.includes('ncaab')
          ? 'NCAAB'
          : sport.includes('wnba')
            ? 'WNBA'
            : 'NBA';
    return mount(
      host,
      'Interactive matchup arena',
      ({ B, scene, canvas, button, wake, alive }) => {
        const V = B.Vector3,
          M = B.MeshBuilder,
          color = B.Color3.FromHexString;
        const camera = new B.ArcRotateCamera('arena camera', -pi / 2, 0.96, 17, new V(0, 0.45, 0), scene);
        camera.panningSensibility = 0;
        camera.lowerBetaLimit = 0.045;
        camera.upperBetaLimit = 1.38;
        camera.lowerAlphaLimit = -pi + 0.08;
        camera.upperAlphaLimit = -0.08;
        camera.wheelPrecision = 25;
        camera.pinchPrecision = 55;
        if (context.compact) {
          canvas.style.touchAction = 'pan-y';
          let start;
          canvas.addEventListener('pointerdown', (e) => {
            start = [e.clientX, camera.alpha];
            canvas.setPointerCapture(e.pointerId);
          });
          canvas.addEventListener('pointermove', (e) => {
            if (start) camera.alpha = start[1] - (e.clientX - start[0]) * 0.008;
          });
          canvas.addEventListener('lostpointercapture', () => {
            start = null;
          });
        } else camera.attachControl(canvas, false);
        const fill = new B.HemisphericLight('fill', new V(0, 1, 0.3), scene);
        fill.intensity = 0.79;
        const key = new B.DirectionalLight('key', new V(-0.45, -1, 0.3), scene);
        key.intensity = 0.5;
        const material = (name, hex, glow = 0) => {
          const mat = new B.StandardMaterial(name, scene);
          mat.diffuseColor = color(hex);
          mat.emissiveColor = mat.diffuseColor.scale(glow);
          mat.specularColor = new B.Color3(0.12, 0.15, 0.12);
          return mat;
        };
        const dark = material('graphite', '#13251f'),
          rail = material('brushed metal', '#40534f'),
          white = material('lights', '#dbffdf', 0.6),
          lime = material('trim', '#acff3e', 0.55),
          orange = material('frame', '#ff522d', 0.2);
        const batches = new Map();
        function box(name, w, h, d, x, y, z, mat) {
          const mesh = M.CreateBox(name, { width: w, height: h, depth: d }, scene);
          mesh.position.set(x, y, z);
          mesh.material = mat;
          if (!batches.has(mat)) batches.set(mat, []);
          batches.get(mat).push(mesh);
          return mesh;
        }
        box('foundation', 12.5, 0.49, 6.45, 0, -0.26, 0, dark);
        box('concourse', 13, 0.12, 6.95, 0, -0.55, 0, rail);
        box('rim light', 12.6, 0.05, 6.52, 0, -0.42, 0, lime);
        playingSurface(B, scene, hockey, football, combat);
        for (const s of [-1, 1]) {
          if (football) {
            box('goal post', 0.07, 1.1, 0.07, 5.88 * s, 0.55, 0, lime);
            box('crossbar', 0.055, 0.055, 1.72, 5.88 * s, 1.1, 0, lime);
            for (const z of [-0.84, 0.84]) box('upright', 0.05, 1.45, 0.05, 5.88 * s, 1.8, z, lime);
          } else if (hockey) {
            for (const z of [-0.55, 0.55]) {
              box('post', 0.06, 0.62, 0.06, 5.2 * s, 0.32, z, orange);
              box('goal side', 0.42, 0.06, 0.06, 5.41 * s, 0.05, z, orange);
            }
            box('crossbar', 0.06, 0.06, 1.16, 5.2 * s, 0.64, 0, orange);
            box('boards', 0.12, 0.44, 6, 6.04 * s, 0.22, 0, white);
            box('boards', 12, 0.28, 0.09, 0, 0.14, 3.03 * s, white);
          } else if (!combat) {
            box('support', 0.16, 1.42, 0.21, 6.08 * s, 0.73, 0, dark);
            box('brace', 0.76, 0.085, 0.09, 5.78 * s, 1.43, 0, rail);
            box('backboard', 0.085, 0.72, 1.42, 5.42 * s, 1.53, 0, white);
            const hoop = M.CreateTorus('rim', { diameter: 0.46, thickness: 0.05, tessellation: 24 }, scene);
            hoop.position.set(5.15 * s, 1.3, 0);
            hoop.material = orange;
            const net = M.CreateCylinder(
              'net',
              { height: 0.36, diameterTop: 0.43, diameterBottom: 0.24, tessellation: 12 },
              scene,
            );
            net.position.set(5.15 * s, 1.1, 0);
            net.material = material('net', '#ffffff', 0.3);
            net.material.wireframe = true;
          }
          for (let tier = 0; tier < 6; tier++) {
            const z = 3.46 + tier * 0.37,
              y = 0.11 + tier * 0.24;
            for (let i = 0; i < 3; i++) {
              const x = s * (0.99 + i * 2.13);
              box('seats', 1.97, 0.27, 0.41, x, y, z, dark);
              box('seat edge', 1.97, 0.048, 0.05, x, y + 0.12, z - 0.2, tier % 3 === 2 ? lime : rail);
            }
          }
          for (let i = 0; i < 3; i++) {
            const x = s * (1 + i * 2.23);
            box('mast', 0.075, 2.72, 0.08, x, 1.36, 5.56, rail);
            box('light bank', 1.64, 0.38, 0.2, x, 2.76, 5.56, dark);
            for (let j = 0; j < 7; j++)
              box('bulb', 0.145, 0.19, 0.064, x - 0.64 + j * 0.215, 2.76, 5.435, white);
          }
        }
        if (combat) {
          const cage = M.CreateCylinder('octagon', { diameter: 5.9, tessellation: 8, height: 0.32 }, scene);
          cage.material = rail;
          cage.position.y = 0.16;
          for (let i = 0; i < 8; i++) {
            const a = (i * pi) / 4;
            box('cage post', 0.12, 1.28, 0.12, 2.95 * Math.cos(a), 0.95, 2.95 * Math.sin(a), lime);
            const b = a + pi / 8;
            box(
              'cage rail',
              0.06,
              0.06,
              2.26,
              2.72 * Math.cos(b),
              1.55,
              2.72 * Math.sin(b),
              dark,
            ).rotation.y = -b;
          }
        }
        // Batch static architecture by finish to keep the phone's draw-call count low.
        for (const meshes of batches.values()) if (meshes.length > 1) B.Mesh.MergeMeshes(meshes, true, true);
        function emblem(name, x) {
          if (!name || combat) return;
          const img = window.kslTeamIdentity?.team(league, name)?.querySelector('img');
          if (!img) return;
          const group = new B.TransformNode('team medallion', scene);
          group.position.set(x, 1.42, 1.28);
          group.billboardMode = B.Mesh.BILLBOARDMODE_ALL;
          const base = M.CreateCylinder(
            'emblem bezel',
            { diameter: 2.47, height: 0.2, tessellation: 48 },
            scene,
          );
          base.rotation.x = pi / 2;
          base.parent = group;
          base.material = dark;
          const rim = M.CreateTorus(
            'bezel trim',
            { diameter: 2.42, thickness: 0.045, tessellation: 48 },
            scene,
          );
          rim.rotation.x = pi / 2;
          rim.position.z = -0.105;
          rim.parent = group;
          rim.material = lime;
          const plane = M.CreatePlane('team identity display', { size: 2.11 }, scene);
          plane.parent = group;
          plane.position.z = -0.12;
          group.setEnabled(false);
          const apply = () => {
            if (!alive() || !img.getAttribute('src')) return;
            const tex = new B.Texture(
              img.src,
              scene,
              false,
              true,
              undefined,
              () => {
                if (alive()) {
                  group.setEnabled(true);
                  wake();
                }
              },
              () => {
                if (alive()) group.setEnabled(false);
              },
            );
            tex.hasAlpha = true;
            const face = material('logo', '#ffffff');
            face.disableLighting = true;
            face.diffuseTexture = tex;
            face.emissiveColor = B.Color3.White();
            face.useAlphaFromDiffuseTexture = true;
            face.backFaceCulling = false;
            plane.material = face;
          };
          if (img.getAttribute('src')) apply();
          else {
            const observer = new MutationObserver(() => {
              observer.disconnect();
              apply();
            });
            observer.observe(img, { attributes: true, attributeFilter: ['src'] });
            scene.onDisposeObservable.add(() => observer.disconnect());
          }
        }
        emblem(context.away, -3.42);
        emblem(context.home, 3.42);
        if (!neutral) {
          const away = valid(context.awayProbability) ? context.awayProbability : 1 - p;
          for (const [x, value, mat] of [
            [-3.42, away, white],
            [3.42, p, lime],
          ]) {
            const base = M.CreateBox('probability rail', { width: 3.5, height: 0.16, depth: 0.28 }, scene);
            base.position.set(x, 0.13, -3.03);
            base.material = dark;
            if (value > 0) {
              const bar = M.CreateBox(
                'probability fill',
                { width: 3.5 * value, height: 0.08, depth: 0.23 },
                scene,
              );
              bar.position.set(x - 1.75 * (1 - value), 0.25, -3.03);
              bar.material = mat;
            }
          }
        }
        let aspect = 1,
          selected = 0;
        const views = [
          ['Arena', -0.5 * pi, 0.98, 1],
          ['Overhead', -0.5 * pi, 0.06, 1],
          ['Sideline', -0.39 * pi, 1.25, 0.86],
        ];
        function position(i) {
          selected = i;
          const [, alpha, beta, zoom] = views[i];
          camera.inertialAlphaOffset = camera.inertialBetaOffset = camera.inertialRadiusOffset = 0;
          camera.alpha = alpha;
          camera.beta = beta;
          const distance = Math.max(12.3, 16.7 / aspect + 2.35);
          camera.lowerRadiusLimit = distance * 0.48;
          camera.upperRadiusLimit = distance * 1.7;
          camera.radius = distance * zoom;
          buttons.forEach((b, k) => b.setAttribute('aria-pressed', String(i === k)));
        }
        const buttons = views.map(([name], i) => button(name, () => position(i)));
        return (ratio) => {
          aspect = ratio;
          position(selected);
        };
      },
      'arenaerror',
    );
  };
})();
