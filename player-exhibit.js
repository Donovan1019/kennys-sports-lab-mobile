/* An on-device depth estimate of one photo, with the original aspect ratio. */
window.KSLPlayerExhibit = (host, player) => {
  const url = player?.headshot?.href;
  if (!url || !window.KSLStage) return false;
  return window.KSLStage.mount(
    host,
    'Interactive 3D portrait exhibit for ' + player.displayName,
    ({ B, scene, canvas, button, controls, fail, alive, wake }) => {
      const M = B.MeshBuilder,
        pi = Math.PI;
      const camera = new B.ArcRotateCamera('portrait', -pi / 2, 1.41, 5.3, new B.Vector3(0, 1.52, 0), scene);
      camera.lowerAlphaLimit = -pi / 2 - 0.46;
      camera.upperAlphaLimit = -pi / 2 + 0.46;
      camera.lowerBetaLimit = 1.05;
      camera.upperBetaLimit = 1.62;
      camera.panningSensibility = 0;
      camera.attachControl(canvas, false);
      const status = document.createElement('p');
      status.textContent = 'Loading player photo…';
      status.setAttribute('role', 'status');
      status.className = 'portrait-status';
      host.insertBefore(status, controls);
      const light = new B.HemisphericLight('studio', new B.Vector3(0, 1, -1), scene);
      light.intensity = 0.9;
      const material = (name, color, brightness = 0) => {
        const m = new B.StandardMaterial(name, scene);
        m.diffuseColor = B.Color3.FromHexString(color);
        m.emissiveColor = m.diffuseColor.scale(brightness);
        return m;
      };
      const metal = material('base', '#233931'),
        lime = material('rim', '#b6ff51', 0.6);
      for (let i = 0; i < 3; i++) {
        const step = M.CreateCylinder(
          'podium',
          { diameter: 3.56 - i * 0.25, height: 0.14, tessellation: 60 },
          scene,
        );
        step.position.y = i * 0.14;
        step.material = metal;
        const halo = M.CreateTorus(
          'trim',
          { diameter: 3.52 - i * 0.25, thickness: 0.024, tessellation: 60 },
          scene,
        );
        halo.position.y = step.position.y + 0.07;
        halo.material = lime;
      }
      for (const radius of [1.52, 1.62]) {
        const ring = M.CreateTorus(
          'backlight',
          { diameter: radius * 2, thickness: radius < 1.6 ? 0.023 : 0.009, tessellation: 90 },
          scene,
        );
        ring.position.set(0, 1.78, 0.9);
        ring.rotation.x = Math.PI / 2;
        ring.material = radius < 1.6 ? lime : metal;
      }
      let distance = 5.3,
        ratio = 1,
        photoWidth = 3.25,
        photoHeight = 2.36;
      function fit(aspect) {
        ratio = aspect;
        distance = Math.max(5.08, Math.max(3.55, photoWidth + 0.24) / ratio / 0.83 + 0.2);
        camera.lowerRadiusLimit = distance * 0.77;
        camera.upperRadiusLimit = distance * 1.38;
        camera.radius = distance;
      }
      function rotate(amt) {
        camera.inertialAlphaOffset = 0;
        camera.alpha = Math.min(camera.upperAlphaLimit, Math.max(camera.lowerAlphaLimit, camera.alpha + amt));
      }
      button('Rotate left', () => rotate(-0.22));
      button('Rotate right', () => rotate(0.22));
      button('Reset view', () => {
        camera.inertialAlphaOffset = camera.inertialBetaOffset = camera.inertialRadiusOffset = 0;
        camera.alpha = -pi / 2;
        camera.beta = 1.41;
        camera.radius = distance;
      });
      const photo = material('photo', '#ffffff');
      photo.backFaceCulling = false;
      photo.disableLighting = true;
      photo.emissiveColor = B.Color3.White();
      photo.useAlphaFromDiffuseTexture = true;
      let deadline = setTimeout(fail, 18000);
      scene.onDisposeObservable.add(() => {
        clearTimeout(deadline);
        status.remove();
      });
      const loaded = async () => {
        if (!alive()) return;
        clearTimeout(deadline);
        const { width, height } = texture.getSize();
        if (!width || !height) {
          fail();
          return;
        }
        photoHeight = Math.min(2.61, (3.75 * height) / width);
        photoWidth = (photoHeight * width) / height;
        fit(ratio);
        const source = M.CreatePlane('source portrait', { width: photoWidth, height: photoHeight }, scene);
        source.material = photo;
        source.position.y = 0.44 + photoHeight / 2;
        wake();
        status.textContent = 'Estimating depth on this device…';
        const fallback = () => {
          if (alive()) status.textContent = 'Depth unavailable · original photo';
        };
        deadline = setTimeout(fallback, 35000);
        try {
          const depth = await window.KSLPortraitDepth(url);
          if (!alive()) return;
          const { width: w, height: h, channels, data } = depth || {};
          if (
            ![w, h, channels].every((n) => Number.isInteger(n) && n > 0) ||
            !data ||
            data.length < w * h * channels
          )
            throw Error('Invalid depth');
          // UV origin is bottom left. Place near samples toward the camera at negative Z.
          const positions = [],
            uvs = [],
            indices = [],
            normals = [];
          const nx = 88,
            ny = 64;
          for (let row = 0; row <= ny; row++) {
            for (let col = 0; col <= nx; col++) {
              const u = col / nx,
                v = row / ny;
              const x = Math.round(u * (w - 1)),
                y = Math.round(v * (h - 1));
              const sample = data[(y * w + x) * channels];
              if (!Number.isFinite(sample) || sample < 0 || sample > 255) throw Error('Invalid sample');
              positions.push((u - 0.5) * photoWidth, (0.5 - v) * photoHeight, (0.5 - sample / 255) * 0.64);
              uvs.push(u, 1 - v);
              const i = row * (nx + 1) + col;
              if (col < nx && row < ny) indices.push(i, i + 1, i + nx + 1, i + 1, i + nx + 2, i + nx + 1);
            }
          }
          B.VertexData.ComputeNormals(positions, indices, normals);
          const mesh = new B.Mesh('AI depth portrait', scene);
          const geometry = new B.VertexData();
          Object.assign(geometry, { positions, uvs, indices, normals });
          geometry.applyToMesh(mesh);
          mesh.position.y = source.position.y;
          mesh.material = photo;
          source.dispose();
          status.textContent = 'AI-estimated portrait relief · limited-angle view';
          wake();
        } catch {
          fallback();
        } finally {
          clearTimeout(deadline);
        }
      };
      const texture = new B.Texture(
        url,
        scene,
        false,
        true,
        undefined,
        () => queueMicrotask(() => loaded().catch(fail)),
        () => queueMicrotask(fail),
      );
      texture.hasAlpha = true;
      photo.diffuseTexture = texture;
      return fit;
    },
    'portraiterror',
  );
};
