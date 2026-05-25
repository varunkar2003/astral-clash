// Astral Clash — Engine: main loop, scenes, input, split-screen rendering

(function () {
  const canvas = document.getElementById('game');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setClearColor(0x05060a, 1);
  // Soft shadows ground the fighters so forms read as 3D volume (not flat cutouts)
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // NOTE: global tone mapping is intentionally left off (NoToneMapping). All the additive
  // VFX, sun and torches are MeshBasicMaterial — tone mapping would dull them. The new "3D"
  // look comes from shadows, env reflections and smooth PBR shading, not tone mapping.
  // If you ever want filmic falloff, set renderer.toneMapping = THREE.ACESFilmicToneMapping
  // and add `toneMapped: false` to the additive materials in effects.js / arena.js first.

  // One-time environment map so MeshStandardMaterial armor/skin pick up real reflections.
  // Built procedurally from a warm-sky equirect gradient — no external HDR / addons needed.
  const envMap = buildEnvMap(renderer);
  // Exposed so the character-select preview (ui.js, its own renderer) can build its own env —
  // without one, metallic armor renders nearly black in the preview.
  window.__buildEnvMap = buildEnvMap;

  function buildEnvMap(renderer) {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 256;
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0.00, '#241a4a'); // zenith (deep violet)
    g.addColorStop(0.45, '#ff8a5c'); // upper sky (warm orange)
    g.addColorStop(0.58, '#ffd6a0'); // horizon glow
    g.addColorStop(0.62, '#caa884'); // horizon line
    g.addColorStop(1.00, '#2a2230'); // ground bounce
    ctx.fillStyle = g; ctx.fillRect(0, 0, 512, 256);
    // Soft sun disc so highlights have a hotspot to reflect
    const rg = ctx.createRadialGradient(120, 72, 0, 120, 72, 80);
    rg.addColorStop(0.0, 'rgba(255,245,210,1)');
    rg.addColorStop(0.4, 'rgba(255,200,140,0.5)');
    rg.addColorStop(1.0, 'rgba(255,200,140,0)');
    ctx.fillStyle = rg; ctx.fillRect(0, 0, 512, 256);

    const tex = new THREE.Texture(c);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;

    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const env = pmrem.fromEquirectangular(tex).texture;
    pmrem.dispose();
    tex.dispose();
    return env;
  }

  let W = window.innerWidth, H = window.innerHeight;
  function resize() {
    W = window.innerWidth; H = window.innerHeight;
    renderer.setSize(W, H, false);
    if (typeof state !== 'undefined' && state.scene) {
      state.cameras.forEach(cam => {
        const aspect = state.mode === '2p' ? (W / 2) / H : W / H;
        cam.aspect = aspect;
        cam.updateProjectionMatrix();
      });
    }
  }

  // ---------------- Input ----------------
  const keys = Object.create(null);
  const edges = Object.create(null);

  window.addEventListener('keydown', e => {
    const k = normalizeKey(e);
    if (!keys[k]) edges[k] = true;
    keys[k] = true;
    // Prevent default for game keys
    if (gameKeys.has(k)) e.preventDefault();
    if (k === 'Escape' && state.screen === 'fight') togglePause();
  });
  window.addEventListener('keyup', e => {
    const k = normalizeKey(e);
    keys[k] = false;
  });

  function normalizeKey(e) {
    // Use code where available
    const c = e.code;
    if (!c) return e.key;
    // Numpad codes are like 'Numpad0'
    if (c.startsWith('Numpad')) return c;
    if (c.startsWith('Arrow')) return c;
    if (c.startsWith('Key')) return c.slice(3);
    if (c === 'Space') return 'Space';
    if (c === 'ShiftLeft') return 'ShiftL';
    if (c === 'ShiftRight') return 'ShiftR';
    if (c === 'ControlLeft') return 'CtrlL';
    if (c === 'ControlRight') return 'CtrlR';
    if (c === 'Tab') return 'Tab';
    if (c === 'Enter') return 'Enter';
    if (c === 'Escape') return 'Escape';
    return c;
  }
  const gameKeys = new Set([
    'W','A','S','D','Space','ShiftL','J','K','L','U','I','Tab','R','F','Q','G','T',
    'ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftR',
    'Numpad0','Numpad1','Numpad2','Numpad3','Numpad4','Numpad5','Numpad6','Numpad7','Numpad8','Numpad9','NumpadAdd','NumpadSubtract'
  ]);

  function consumeEdge(k) {
    const v = !!edges[k];
    edges[k] = false;
    return v;
  }

  function buildP1Input(camera, allFighters, self) {
    // Camera-relative movement
    const f = new THREE.Vector3(); camera.getWorldDirection(f); f.y = 0; f.normalize();
    const r = new THREE.Vector3(); r.crossVectors(f, new THREE.Vector3(0, 1, 0)).normalize();
    let mx = 0, mz = 0;
    if (keys['W']) { mx += f.x; mz += f.z; }
    if (keys['S']) { mx -= f.x; mz -= f.z; }
    if (keys['A']) { mx -= r.x; mz -= r.z; }
    if (keys['D']) { mx += r.x; mz += r.z; }
    const L = Math.hypot(mx, mz); if (L > 1) { mx /= L; mz /= L; }
    let vert = 0;
    if (keys['R']) vert += 1;
    if (keys['F']) vert -= 1;

    return {
      move: { x: mx, y: 0, z: mz },
      vert,
      jumpPressed: consumeEdge('Space'),
      flyPressed: consumeEdge('Space') ? false : false, // we'll override below
      dashPressed: consumeEdge('ShiftL'),
      lightPressed: consumeEdge('J'),
      heavyPressed: consumeEdge('K'),
      kiPressed: consumeEdge('L'),
      specialPressed: consumeEdge('U'),
      ultPressed: consumeEdge('I'),
      lockOnPressed: consumeEdge('Tab'),
      findTarget: () => findNearestEnemy(self, allFighters),
      _spaceTap: false, // computed below
    };
  }

  // Space is jump on ground / toggle fly handled via single press: tap to jump while grounded; tap while airborne enables fly; tap while flying disables fly.
  // We implement: any Space press triggers handleSpace below per-fighter via jumpPressed; the fighter does logic. We'll have one flag and let the fighter map jump on grounded, flyToggle otherwise.
  // To avoid the consume-twice bug above (consumeEdge called twice), reimplement:
  // Gamepad: standard mapping. Edges are computed against the previous frame's snapshot,
  // committed at the end of stepFight via commitPads().
  const padState = [{ prev: [] }, { prev: [] }];
  function readPad(idx) {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const gp = pads && pads[idx];
    if (!gp) return null;
    const cur = gp.buttons.map(b => b.pressed);
    const prev = padState[idx].prev;
    padState[idx].cur = cur;
    return { axes: gp.axes, edge: i => !!cur[i] && !prev[i], held: i => !!cur[i] };
  }
  function commitPads() {
    for (let i = 0; i < 2; i++) if (padState[i].cur) padState[i].prev = padState[i].cur;
  }

  function buildInput(scheme, camera, allFighters, self) {
    const k = scheme;
    const f = new THREE.Vector3(); camera.getWorldDirection(f); f.y = 0; f.normalize();
    const r = new THREE.Vector3(); r.crossVectors(f, new THREE.Vector3(0, 1, 0)).normalize();
    let mx = 0, mz = 0;
    if (keys[k.up]) { mx += f.x; mz += f.z; }
    if (keys[k.down]) { mx -= f.x; mz -= f.z; }
    if (keys[k.left]) { mx -= r.x; mz -= r.z; }
    if (keys[k.right]) { mx += r.x; mz += r.z; }
    let vert = 0;
    if (keys[k.flyUp]) vert += 1;
    if (keys[k.flyDown]) vert -= 1;

    // Gamepad merge — left stick is camera-relative; buttons OR with the keyboard
    const pad = readPad(k.pad);
    if (pad) {
      const ax = Math.abs(pad.axes[0]) > 0.22 ? pad.axes[0] : 0;
      const ay = Math.abs(pad.axes[1]) > 0.22 ? pad.axes[1] : 0;
      mx += f.x * (-ay) + r.x * ax;
      mz += f.z * (-ay) + r.z * ax;
      if (pad.held(12)) vert += 1;
      if (pad.held(13)) vert -= 1;
    }
    const L = Math.hypot(mx, mz); if (L > 1) { mx /= L; mz /= L; }
    vert = Math.max(-1, Math.min(1, vert));

    const padJump = pad ? pad.edge(0) : false;
    const spaceTapped = consumeEdge(k.jump) || padJump;
    const dashEdge = consumeEdge(k.dash) || (pad ? pad.edge(1) : false);
    const blockHeld = !!keys[k.block] || (pad ? pad.held(4) : false);

    return {
      move: { x: mx, y: 0, z: mz },
      vert,
      // jump only if on ground & not flying; flyToggle otherwise. Decide here.
      jumpPressed: spaceTapped && self.grounded && !self.flying,
      flyPressed: spaceTapped && (!self.grounded || self.flying),
      dashPressed: dashEdge,
      lightPressed: consumeEdge(k.light) || (pad && pad.edge(2)),
      heavyPressed: consumeEdge(k.heavy) || (pad && pad.edge(3)),
      kiPressed: consumeEdge(k.ki) || (pad && pad.edge(5)),
      specialPressed: consumeEdge(k.special) || (pad && pad.edge(7)),
      ultPressed: consumeEdge(k.ult) || (pad && pad.edge(6)),
      lockOnPressed: consumeEdge(k.lock) || (pad && pad.edge(11)),
      throwPressed: consumeEdge(k.throw) || (pad && pad.edge(10)),
      transformPressed: consumeEdge(k.transform) || (pad && pad.edge(9)),
      // Burst = hold guard + tap dash while being combo'd
      burstPressed: blockHeld && dashEdge,
      blockHeld,
      findTarget: () => findNearestEnemy(self, allFighters),
    };
  }

  const SCHEMES = {
    p1: {
      up: 'W', down: 'S', left: 'A', right: 'D',
      jump: 'Space', dash: 'ShiftL', flyUp: 'R', flyDown: 'F', block: 'Q',
      light: 'J', heavy: 'K', ki: 'L', special: 'U', ult: 'I', lock: 'Tab',
      throw: 'G', transform: 'T',
      pad: 0,
    },
    p2: {
      up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight',
      jump: 'Numpad0', dash: 'ShiftR', flyUp: 'NumpadAdd', flyDown: 'NumpadSubtract', block: 'Numpad9',
      light: 'Numpad1', heavy: 'Numpad2', ki: 'Numpad3', special: 'Numpad4', ult: 'Numpad5', lock: 'Numpad7',
      throw: 'Numpad6', transform: 'Numpad8',
      pad: 1,
    },
  };

  function findNearestEnemy(self, all) {
    let best = null, bd = Infinity;
    for (const o of all) {
      if (o === self || !o.alive) continue;
      const d = o.position.distanceTo(self.position);
      if (d < bd) { bd = d; best = o; }
    }
    return best;
  }

  // ---------------- Game state ----------------
  const state = {
    screen: 'title', // title, select, fight, victory
    mode: '1p',
    scene: null,
    arena: null,
    fighters: [],
    cameras: [],
    cameraOffsets: [],
    ai: [],
    hud: null,
    timeLeft: 99,
    fightActive: false,
    selection: null,
    paused: false,
    training: false,
    round: 1,
    roundWins: [0, 0],
    combo: [{ n: 0, t: 0 }, { n: 0, t: 0 }],
  };
  window.__state = state;

  // ---------------- Juice (game feel) ----------------
  // Global hooks called from Fighter.takeHit. Decouples combat from camera/UI.
  const fx = { hitStop: 0, shake: 0, slowmo: 0 };
  const ROUNDS_TO_WIN = 2;

  window.Juice = {
    hit({ attacker, target, damage, worldPos, big }) {
      fx.hitStop = Math.max(fx.hitStop, big ? 0.14 : Math.min(0.1, 0.03 + damage * 0.0006));
      fx.shake = Math.max(fx.shake, big ? 1.5 : Math.min(0.9, 0.15 + damage * 0.004));
      if (big) fx.slowmo = Math.max(fx.slowmo, 0.55);
      if (attacker) {
        const i = state.fighters.indexOf(attacker);
        if (i >= 0) { state.combo[i].n++; state.combo[i].t = 1.3; }
      }
      if (worldPos && damage > 0) popDamage(worldPos, Math.round(damage), { big });
    },
    block({ worldPos }) {
      fx.shake = Math.max(fx.shake, 0.25);
      if (worldPos) popDamage(worldPos, 'BLOCK', { block: true });
    },
    parry({ worldPos }) {
      fx.hitStop = Math.max(fx.hitStop, 0.12);
      fx.shake = Math.max(fx.shake, 0.55);
      if (worldPos) popDamage(worldPos, 'PARRY!', { parry: true });
    },
    guardBreak({ worldPos }) {
      fx.hitStop = Math.max(fx.hitStop, 0.1);
      fx.shake = Math.max(fx.shake, 0.7);
      if (worldPos) popDamage(worldPos, 'GUARD BREAK', { parry: true });
    },
    tech({ worldPos }) {
      fx.shake = Math.max(fx.shake, 0.3);
      if (worldPos) popDamage(worldPos, 'TECH', { block: true });
    },
    // Generic shake: transformations, bursts, the beam-clash struggle.
    // NOTE: shake only — never hit-stop. The clash calls this every frame, and any
    // hit-stop here would freeze the sim (and the struggle, which runs on scaled dt).
    flash(power) {
      fx.shake = Math.max(fx.shake, power || 0.6);
    },
  };

  function popDamage(worldPos, text, opts = {}) {
    const idxs = state.mode === '2p' ? [0, 1] : [0];
    idxs.forEach(idx => {
      const cam = state.cameras[idx];
      if (!cam) return;
      const v = worldPos.clone().project(cam);
      if (v.z > 1) return;
      let x, y;
      if (state.mode === '2p') {
        const halfW = W / 2, baseX = idx === 0 ? 0 : halfW;
        x = baseX + (v.x * 0.5 + 0.5) * halfW;
        y = (1 - (v.y * 0.5 + 0.5)) * H;
      } else {
        x = (v.x * 0.5 + 0.5) * W;
        y = (1 - (v.y * 0.5 + 0.5)) * H;
      }
      UI.floatText(text, x, y, opts);
    });
  }

  function applyShake(cam, amt) {
    if (amt <= 0) return;
    const s = amt * 0.45;
    cam.position.x += (Math.random() * 2 - 1) * s;
    cam.position.y += (Math.random() * 2 - 1) * s;
    cam.position.z += (Math.random() * 2 - 1) * s * 0.5;
    cam.rotation.z += (Math.random() * 2 - 1) * amt * 0.025;
  }

  window.addEventListener('resize', resize);
  resize();

  function goTitle() {
    teardownFight();
    state.screen = 'title';
    UI.showTitle(mode => {
      state.mode = mode;             // '1p' | '2p' | 'training'
      state.training = mode === 'training';
      goSelect();
    });
    renderEmpty();
  }

  function goSelect() {
    state.screen = 'select';
    UI.showCharacterSelect(state.mode, (sel) => {
      state.selection = sel;
      startFight(sel);
    }, () => goTitle());
    renderEmpty();
  }

  function renderEmpty() {
    // Soft idle background animation behind menus
    if (state.scene) renderer.setScissorTest(false), renderer.render(state.scene, state.cameras[0] || new THREE.PerspectiveCamera());
    else renderer.clear();
  }

  // ---------------- Fight ----------------
  function startFight(sel) {
    teardownFight();
    state.screen = 'fight';
    state.timeLeft = 99;
    state.round = 1;
    state.roundWins = [0, 0];
    state.combo = [{ n: 0, t: 0 }, { n: 0, t: 0 }];
    state.paused = false;
    fx.hitStop = 0; fx.shake = 0; fx.slowmo = 0;

    const scene = new THREE.Scene();
    state.scene = scene;
    scene.environment = envMap; // reflections for all MeshStandardMaterials in this scene
    state.arena = Arena.build(scene);
    scene.userData.fighters = [];

    const p1Def = CHAR_BY_ID[sel.p1];
    const p2Def = CHAR_BY_ID[sel.p2];

    const f1 = new Fighter(scene, p1Def, {
      id: 'p1', team: 1, position: new THREE.Vector3(-6, 0, 0), facing: Math.PI / 2,
    });
    const f2 = new Fighter(scene, p2Def, {
      id: 'p2', team: 2, position: new THREE.Vector3(6, 0, 0), facing: -Math.PI / 2,
    });
    state.fighters = [f1, f2];
    scene.userData.fighters = state.fighters;
    // Auto lock-on so the cameras find the opponent
    f1.lockOnTarget = f2;
    f2.lockOnTarget = f1;

    // Cameras
    const aspect = state.mode === '2p' ? (W / 2) / H : W / H;
    const cam1 = new THREE.PerspectiveCamera(60, aspect, 0.1, 1000);
    const cam2 = new THREE.PerspectiveCamera(60, aspect, 0.1, 1000);
    state.cameras = [cam1, cam2];
    // Initial camera placement
    placeBehindCamera(cam1, f1, true);
    placeBehindCamera(cam2, f2, true);

    // AI for solo
    state.ai = [];
    if (state.mode === '1p') {
      state.ai[1] = new FighterAI(f2);
    }

    // HUD
    state.hud = UI.buildHUD(state.mode, state.fighters);
    UI.banner('FIGHT', 'fight', 1100);
    state.fightActive = true;
    state.startTime = performance.now();
  }

  function teardownFight() {
    if (state.scene) {
      // dispose tree (but never the shared geometry/materials of cached GLB models)
      state.scene.traverse(o => {
        if (o.userData && o.userData.glbShared) return;
        if (o.geometry) o.geometry.dispose && o.geometry.dispose();
        if (o.material) {
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          mats.forEach(m => m.dispose && m.dispose());
        }
      });
      state.scene = null;
    }
    VFX.clear();
    state.fighters = [];
    state.cameras = [];
    state.ai = [];
    if (state.hud && state.hud.el) state.hud.el.remove();
    state.hud = null;
    state.fightActive = false;
    state.paused = false;
    if (UI.hidePause) UI.hidePause();
  }

  function placeBehindCamera(cam, fighter, snap = false) {
    // Behind & slightly above, looking forward (or toward locked target)
    const lockOn = fighter.lockOnTarget;
    let yaw = fighter.facingY;
    if (lockOn && lockOn.alive) {
      // Align camera behind player on the player->target axis
      const dx = lockOn.position.x - fighter.position.x;
      const dz = lockOn.position.z - fighter.position.z;
      yaw = Math.atan2(dx, dz);
    }
    const heightOff = 3.4;
    const distOff = 7.5;
    const back = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)).multiplyScalar(distOff);
    const desiredPos = fighter.position.clone().add(back);
    desiredPos.y = fighter.position.y + heightOff;

    // If locked, look at midpoint between fighter and target
    let lookTarget;
    if (lockOn && lockOn.alive) {
      lookTarget = fighter.center().clone().lerp(lockOn.center(), 0.55);
    } else {
      lookTarget = fighter.center().clone().addScaledVector(fighter.forward(), 4);
    }

    if (snap) {
      cam.position.copy(desiredPos);
    } else {
      cam.position.lerp(desiredPos, 0.12);
    }
    cam.lookAt(lookTarget);
  }

  // ---------------- Main loop ----------------
  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000); last = now;

    if (state.fightActive && !state.paused) {
      try { stepFight(dt); } catch (e) { console.error('stepFight error', e); state.fightActive = false; }
      renderFight();
    } else if (state.scene && state.screen === 'fight') {
      // Paused or between-round freeze — keep the scene on screen, frozen
      renderFight();
    } else {
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, W, H);
      renderer.clear();
    }
  }
  requestAnimationFrame(frame);

  function stepFight(dt) {
    const [f1, f2] = state.fighters;

    // Time scale — hit-stop freezes the sim; ultimate slow-mo runs it slowed
    let scale = 1;
    if (fx.hitStop > 0) { fx.hitStop = Math.max(0, fx.hitStop - dt); scale = 0; }
    else if (fx.slowmo > 0) { fx.slowmo = Math.max(0, fx.slowmo - dt); scale = 0.35; }
    const sdt = dt * scale;

    const live = f1.alive && f2.alive && state.timeLeft > 0;

    // Build + apply inputs only when running (skip during the hit-stop freeze)
    if (sdt > 0 && live) {
      const in1 = buildInput(SCHEMES.p1, state.cameras[0], state.fighters, f1);
      let in2;
      if (state.mode === '2p') in2 = buildInput(SCHEMES.p2, state.cameras[1], state.fighters, f2);
      else if (state.ai[1]) in2 = state.ai[1].poll(sdt, state.fighters);
      else in2 = blankInput(); // training dummy stands still
      f1.applyInput(in1, sdt);
      f2.applyInput(in2, sdt);
    }

    f1.step(sdt, state.fighters);
    f2.step(sdt, state.fighters);
    Arena.update(state.arena, sdt);
    VFX.update(sdt, state.fighters);
    commitPads();

    // Training: gift the player resources, keep the dummy alive and full
    if (state.training) {
      f1.ki = f1.maxKi; f1.ult = f1.maxUlt;
      if (!f2.alive) { f2.alive = true; f2.action = 'idle'; f2.actionLock = 0; f2.velocity.set(0, 0, 0); }
      f2.hp = f2.maxHp;
      f2.guardMeter = f2.maxGuard;
    }

    // Cameras follow, then cinematic FOV (zoom during slow-mo) + screen shake
    placeBehindCamera(state.cameras[0], f1);
    placeBehindCamera(state.cameras[1], f2);
    const wantFov = fx.slowmo > 0 ? 50 : 60;
    state.cameras.forEach(c => { c.fov += (wantFov - c.fov) * Math.min(1, dt * 8); c.updateProjectionMatrix(); });
    fx.shake = Math.max(0, fx.shake - dt * 4);
    applyShake(state.cameras[0], fx.shake);
    if (state.mode === '2p') applyShake(state.cameras[1], fx.shake);

    // Timer (paused in training)
    if (state.timeLeft > 0 && live && !state.training) state.timeLeft -= sdt;

    // Combo counters — real-time decay
    for (let i = 0; i < 2; i++) {
      const c = state.combo[i];
      if (c.t > 0) { c.t -= dt; if (c.t <= 0) c.n = 0; }
      UI.updateCombo(i, c.n);
    }

    // HUD + reticles
    UI.updateHUD(state.hud, state.fighters, state.timeLeft);
    updateReticle(state.hud.reticles[0], f1, state.cameras[0], 0);
    updateReticle(state.hud.reticles[1], f2, state.cameras[1], 1);

    // Round / match resolution (training never ends)
    if (!state.training && state.fightActive && (!f1.alive || !f2.alive || state.timeLeft <= 0)) {
      endRound(f1, f2);
    }
  }

  function endRound(f1, f2) {
    state.fightActive = false;
    let winner = null;
    if (!f1.alive && f2.alive) winner = f2;
    else if (!f2.alive && f1.alive) winner = f1;
    else if (f1.hp > f2.hp) winner = f1;
    else if (f2.hp > f1.hp) winner = f2;

    if (winner) state.roundWins[state.fighters.indexOf(winner)]++;
    if (state.hud && state.hud.setRoundPips) state.hud.setRoundPips(state.roundWins, ROUNDS_TO_WIN);
    UI.banner('K.O.', 'ko', 1400);

    const matchOver = state.roundWins[0] >= ROUNDS_TO_WIN || state.roundWins[1] >= ROUNDS_TO_WIN;
    if (matchOver) {
      const matchWinner = state.roundWins[0] === state.roundWins[1] ? winner
        : (state.roundWins[0] > state.roundWins[1] ? f1 : f2);
      setTimeout(() => {
        UI.showVictory(matchWinner, (which) => {
          if (which === 'rematch') startFight(state.selection);
          else goSelect();
        }, () => goTitle());
      }, 1700);
    } else {
      state.round++;
      setTimeout(() => {
        if (state.screen !== 'fight') return;
        resetRound();
        UI.banner('ROUND ' + String(state.round).padStart(2, '0'), 'fight', 1000);
        setTimeout(() => { if (state.screen === 'fight') state.fightActive = true; }, 700);
      }, 1700);
    }
  }

  function resetRound() {
    const [f1, f2] = state.fighters;
    const starts = [new THREE.Vector3(-6, 0, 0), new THREE.Vector3(6, 0, 0)];
    const faces = [Math.PI / 2, -Math.PI / 2];
    state.fighters.forEach((f, i) => {
      f.hp = f.maxHp; f.ki = 50; f.ult = 0;
      f.alive = true;
      f.action = 'idle'; f.actionTime = 0; f.actionLock = 0;
      f.hitstun = 0; f.blockStun = 0; f.invuln = 0;
      f.guarding = false; f.guardMeter = f.maxGuard;
      f.recvCombo = 0; f.recvComboT = 0;
      f.clashMash = 0;
      if (f.transformed) f.revertTransform();
      f.flying = false; f.grounded = true;
      f.velocity.set(0, 0, 0);
      f.position.copy(starts[i]);
      f.facingY = faces[i]; f.targetFacingY = faces[i];
      f.cd = { kiblast: 0, special: 0, ult: 0, dash: 0 };
      if (f.beamActive) { f.beamActive.dead = true; f.beamActive = null; }
    });
    f1.lockOnTarget = f2; f2.lockOnTarget = f1;
    if (state.ai[1]) state.ai[1] = new FighterAI(f2);
    state.combo = [{ n: 0, t: 0 }, { n: 0, t: 0 }];
    state.timeLeft = 99;
    fx.hitStop = 0; fx.slowmo = 0; fx.shake = 0;
    state.cameras.forEach(c => { c.fov = 60; c.updateProjectionMatrix(); });
    VFX.clear();
    placeBehindCamera(state.cameras[0], f1, true);
    placeBehindCamera(state.cameras[1], f2, true);
  }

  function togglePause() {
    if (state.screen !== 'fight') return;
    if (!state.fightActive && !state.paused) return;
    state.paused = !state.paused;
    if (state.paused) {
      UI.showPause(state.fighters, () => { state.paused = false; UI.hidePause(); },
        () => { UI.hidePause(); goTitle(); });
    } else {
      UI.hidePause();
    }
  }

  function updateReticle(reticleEl, fighter, camera, idx) {
    if (!reticleEl) return;
    const tgt = fighter.lockOnTarget;
    if (!tgt || !tgt.alive) { reticleEl.style.display = 'none'; return; }
    const pos = tgt.center().clone();
    const v = pos.project(camera);
    if (v.z > 1) { reticleEl.style.display = 'none'; return; }
    // Map to viewport
    let x, y;
    if (state.mode === '2p') {
      const halfW = W / 2;
      const baseX = idx === 0 ? 0 : halfW;
      x = baseX + (v.x * 0.5 + 0.5) * halfW;
      y = (1 - (v.y * 0.5 + 0.5)) * H;
    } else {
      x = (v.x * 0.5 + 0.5) * W;
      y = (1 - (v.y * 0.5 + 0.5)) * H;
    }
    reticleEl.style.left = x + 'px';
    reticleEl.style.top = y + 'px';
    reticleEl.style.display = 'block';
  }

  function renderFight() {
    renderer.setScissorTest(true);
    if (state.mode === '2p') {
      // Left view
      renderer.setViewport(0, 0, W / 2, H);
      renderer.setScissor(0, 0, W / 2, H);
      renderer.render(state.scene, state.cameras[0]);
      // Right view
      renderer.setViewport(W / 2, 0, W / 2, H);
      renderer.setScissor(W / 2, 0, W / 2, H);
      renderer.render(state.scene, state.cameras[1]);
    } else {
      renderer.setViewport(0, 0, W, H);
      renderer.setScissor(0, 0, W, H);
      renderer.render(state.scene, state.cameras[0]);
    }
  }

  // Preload any rigged GLB models listed in the manifest (characters stay procedural until ready)
  if (ModelBuilder.preload) ModelBuilder.preload();

  // Boot
  goTitle();

})();
