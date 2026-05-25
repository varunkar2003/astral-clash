// Astral Clash — Arena (floating sky platform)
const Arena = (function () {

  function buildSky(scene) {
    const geo = new THREE.SphereGeometry(800, 32, 24);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: {
        uTop: { value: new THREE.Color(0x1a1238) },
        uMid: { value: new THREE.Color(0xff7e64) },
        uHorizon: { value: new THREE.Color(0xffc28a) },
      },
      vertexShader: `varying vec3 vWorld; void main() { vWorld = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `
        uniform vec3 uTop; uniform vec3 uMid; uniform vec3 uHorizon;
        varying vec3 vWorld;
        void main() {
          float h = normalize(vWorld).y;
          vec3 col;
          if (h > 0.0) col = mix(uMid, uTop, smoothstep(0.0, 0.7, h));
          else col = mix(uHorizon, uMid, smoothstep(-0.3, 0.0, h));
          gl_FragColor = vec4(col, 1.0);
        }`
    });
    const mesh = new THREE.Mesh(geo, mat);
    scene.add(mesh);
    return mesh;
  }

  function buildSun(scene) {
    const sun = new THREE.Mesh(
      new THREE.SphereGeometry(28, 24, 18),
      new THREE.MeshBasicMaterial({ color: 0xffd680 })
    );
    sun.position.set(-220, 120, -360);
    scene.add(sun);
    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(56, 24, 18),
      new THREE.MeshBasicMaterial({ color: 0xffb360, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    halo.position.copy(sun.position);
    scene.add(halo);
    return sun;
  }

  function buildClouds(scene) {
    const group = new THREE.Group();
    const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffd6c8, roughness: 1, emissive: 0x3b1f2a, emissiveIntensity: 0.2 });
    for (let i = 0; i < 60; i++) {
      const cloud = new THREE.Group();
      const blobs = 4 + Math.floor(Math.random() * 4);
      for (let j = 0; j < blobs; j++) {
        const r = 8 + Math.random() * 12;
        const b = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8), cloudMat);
        b.position.set((Math.random() - 0.5) * 22, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 22);
        b.scale.y = 0.55;
        cloud.add(b);
      }
      const angle = Math.random() * Math.PI * 2;
      const dist = 140 + Math.random() * 320;
      cloud.position.set(Math.cos(angle) * dist, -20 + Math.random() * 90, Math.sin(angle) * dist);
      group.add(cloud);
    }
    scene.add(group);
    return group;
  }

  function buildPlatform(scene) {
    const group = new THREE.Group();
    // Main disc
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(30, 36, 4, 48),
      new THREE.MeshStandardMaterial({ color: 0xb0a896, roughness: 0.85 })
    );
    disc.position.y = -2; disc.receiveShadow = true; group.add(disc);
    // Top inset
    const top = new THREE.Mesh(
      new THREE.CylinderGeometry(28, 28, 0.4, 48),
      new THREE.MeshStandardMaterial({ color: 0xe6dfcb, roughness: 0.7 })
    );
    top.position.y = 0.2; top.receiveShadow = true; group.add(top);

    // Glyph ring inlay
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(22, 26, 64),
      new THREE.MeshBasicMaterial({ color: 0x6a5a3a, transparent: true, opacity: 0.35 })
    );
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.41; group.add(ring);

    const innerRing = new THREE.Mesh(
      new THREE.RingGeometry(8, 10, 48),
      new THREE.MeshBasicMaterial({ color: 0x4a3a22, transparent: true, opacity: 0.4 })
    );
    innerRing.rotation.x = -Math.PI / 2; innerRing.position.y = 0.42; group.add(innerRing);

    // Edge pillars
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const pillar = new THREE.Mesh(
        new THREE.BoxGeometry(2.4, 6, 2.4),
        new THREE.MeshStandardMaterial({ color: 0x8a7d68, roughness: 0.9 })
      );
      pillar.position.set(Math.cos(a) * 30, 2.7, Math.sin(a) * 30);
      pillar.castShadow = true; pillar.receiveShadow = true;
      group.add(pillar);
      const cap = new THREE.Mesh(
        new THREE.BoxGeometry(3.0, 0.6, 3.0),
        new THREE.MeshStandardMaterial({ color: 0xb59f7c, roughness: 0.7 })
      );
      cap.position.set(Math.cos(a) * 30, 6.0, Math.sin(a) * 30);
      cap.castShadow = true; group.add(cap);
      const torch = new THREE.Mesh(
        new THREE.SphereGeometry(0.6, 12, 10),
        new THREE.MeshBasicMaterial({ color: 0xffb14a })
      );
      torch.position.set(Math.cos(a) * 30, 6.7, Math.sin(a) * 30); group.add(torch);
    }

    // Lower mountain — chunk hanging underneath
    const chunk = new THREE.Mesh(
      new THREE.ConeGeometry(34, 60, 12, 1),
      new THREE.MeshStandardMaterial({ color: 0x6e5a44, roughness: 1.0 })
    );
    chunk.position.y = -36; chunk.rotation.y = Math.PI / 12; group.add(chunk);
    // Hanging chunks
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const c = new THREE.Mesh(
        new THREE.DodecahedronGeometry(3 + Math.random() * 3, 0),
        new THREE.MeshStandardMaterial({ color: 0x5e4a36, roughness: 1 })
      );
      c.position.set(Math.cos(a) * 22, -14 - Math.random() * 12, Math.sin(a) * 22);
      group.add(c);
    }

    // Floating rocks orbiting arena
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const dist = 60 + Math.random() * 60;
      const r = new THREE.Mesh(
        new THREE.DodecahedronGeometry(2 + Math.random() * 3, 0),
        new THREE.MeshStandardMaterial({ color: 0x6a5a44, roughness: 1 })
      );
      r.position.set(Math.cos(a) * dist, 6 + Math.random() * 18, Math.sin(a) * dist);
      r.userData.spin = { ax: Math.random() * 0.01, ay: Math.random() * 0.01 };
      group.add(r);
    }

    scene.add(group);
    return group;
  }

  function build(scene) {
    scene.fog = new THREE.FogExp2(0xffb38a, 0.0018);
    const sky = buildSky(scene);
    const sun = buildSun(scene);
    const clouds = buildClouds(scene);
    const platform = buildPlatform(scene);

    // Lighting
    const sunLight = new THREE.DirectionalLight(0xfff0d8, 1.4);
    sunLight.position.set(-200, 200, -200);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(2048, 2048);
    // Tight ortho frustum around the arena keeps shadow texels sharp despite the distant light
    const sc = sunLight.shadow.camera;
    sc.near = 200; sc.far = 520;
    sc.left = -50; sc.right = 50; sc.top = 50; sc.bottom = -50;
    sunLight.shadow.bias = -0.0004;
    sunLight.shadow.normalBias = 0.04;
    scene.add(sunLight);
    const rimLight = new THREE.DirectionalLight(0xff7e64, 0.6);
    rimLight.position.set(200, 80, 200);
    scene.add(rimLight);
    const hemi = new THREE.HemisphereLight(0xffd8b8, 0x3a2a44, 0.8);
    scene.add(hemi);

    return { sky, sun, clouds, platform, sunLight };
  }

  function update(arena, dt) {
    // Slow cloud drift
    arena.clouds.children.forEach((c, i) => {
      c.rotation.y += dt * 0.02;
      const off = i * 0.1;
      c.position.y += Math.sin(performance.now() * 0.0003 + off) * 0.02;
    });
    // Spin floating rocks
    arena.platform.children.forEach(c => {
      if (c.userData && c.userData.spin) {
        c.rotation.x += c.userData.spin.ax;
        c.rotation.y += c.userData.spin.ay;
      }
    });
  }

  return { build, update };
})();
