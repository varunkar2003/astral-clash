// Astral Clash — procedural humanoid model builder
// Builds an anime-styled toon-shaded fighter from a character def. NO STICK FIGURES.
// Returns a Group with skeleton refs attached at root.userData.rig

const ModelBuilder = (function () {

  // --- Cel shading (FighterZ look) ---
  // A 4-band toon ramp: hard steps instead of a smooth gradient = flat anime shading.
  // Sampled by N·L; NearestFilter keeps the bands crisp.
  const CEL_RAMP = (function () {
    const steps = new Uint8Array([90, 165, 225, 255]); // shadow, mid, light, hot
    const tex = new THREE.DataTexture(steps, steps.length, 1, THREE.RedFormat);
    tex.minFilter = THREE.NearestFilter;
    tex.magFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    return tex;
  })();

  // Inverted-hull ink outline: a back-face shell pushed out along normals, drawn solid dark.
  // Shared by every fighter part — only the material is shared; geometry is per-mesh.
  const OUTLINE_MAT = new THREE.ShaderMaterial({
    uniforms: {
      thickness: { value: 0.022 },
      ocolor: { value: new THREE.Color(0x0a0710) },
    },
    vertexShader: `
      uniform float thickness;
      void main() {
        vec3 p = position + normal * thickness;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 ocolor;
      void main() { gl_FragColor = vec4(ocolor, 1.0); }`,
    side: THREE.BackSide,
  });

  // Cel-shaded material — flat banded lighting via the ramp. (Name kept as toonMat to
  // avoid churn at the ~40 call sites; PBR opts like roughness/metalness are ignored.)
  function toonMat(color, opts = {}) {
    return new THREE.MeshToonMaterial({
      color,
      gradientMap: CEL_RAMP,
      emissive: opts.emissive || 0x000000,
      emissiveIntensity: opts.emissiveIntensity || 0,
    });
  }

  function glowMat(color, intensity = 0.9) {
    return new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95 });
  }

  // Rounded-box geometry built from a segmented box whose corners are pushed onto a
  // rounded-box surface (SDF round). computeVertexNormals() then shades the bevels
  // smoothly. Core-only — RoundedBoxGeometry lives in addons that this build doesn't load.
  function roundedBoxGeo(w, h, d, r, seg = 5) {
    r = Math.min(r, w / 2, h / 2, d / 2);
    const geo = new THREE.BoxGeometry(w, h, d, seg, seg, seg);
    const pos = geo.attributes.position;
    const hx = w / 2 - r, hy = h / 2 - r, hz = d / 2 - r;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const qx = Math.max(-hx, Math.min(hx, x));
      const qy = Math.max(-hy, Math.min(hy, y));
      const qz = Math.max(-hz, Math.min(hz, z));
      const dx = x - qx, dy = y - qy, dz = z - qz;
      const len = Math.hypot(dx, dy, dz);
      if (len > 1e-5) {
        const s = r / len;
        pos.setXYZ(i, qx + dx * s, qy + dy * s, qz + dz * s);
      }
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    return geo;
  }

  function buildHair(style, color, hairCol, accent) {
    const g = new THREE.Group();
    const mat = toonMat(hairCol);
    mat.userData.isHair = true; // tagged so transformations can recolor just the hair
    const accentMat = toonMat(accent, { emissive: accent, emissiveIntensity: 0.2 });
    switch (style) {
      case 'spike-tall': {
        // Tall spiky hair — radial spikes pointing up/back
        const base = new THREE.Mesh(new THREE.SphereGeometry(0.36, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.55), mat);
        base.position.y = 0.05;
        g.add(base);
        for (let i = 0; i < 9; i++) {
          const spike = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.42, 6), mat);
          const a = (i / 9) * Math.PI - Math.PI * 0.1;
          spike.position.set(Math.cos(a) * 0.18, 0.28 + Math.sin(a) * 0.05, -Math.sin(a) * 0.18 - 0.06);
          spike.rotation.set(-0.4 + Math.sin(a) * 0.3, 0, Math.cos(a) * 0.3);
          g.add(spike);
        }
        // top spikes
        for (let i = 0; i < 5; i++) {
          const spike = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.36, 6), mat);
          spike.position.set((i - 2) * 0.09, 0.32, -0.02);
          spike.rotation.set(-0.2, 0, (i - 2) * 0.18);
          g.add(spike);
        }
        break;
      }
      case 'long-flow': {
        // Long flowing hair — back panel + side strands
        const back = new THREE.Mesh(roundedBoxGeo(0.62, 0.95, 0.22, 0.13, 6), mat);
        back.position.set(0, -0.05, -0.18);
        g.add(back);
        const crown = new THREE.Mesh(new THREE.SphereGeometry(0.36, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.6), mat);
        crown.position.y = 0.06;
        g.add(crown);
        // Front bangs
        const bangsL = new THREE.Mesh(roundedBoxGeo(0.22, 0.32, 0.12, 0.055, 4), mat);
        bangsL.position.set(-0.18, 0.0, 0.22);
        bangsL.rotation.z = 0.4;
        g.add(bangsL);
        const bangsR = bangsL.clone(); bangsR.position.x = 0.18; bangsR.rotation.z = -0.4; g.add(bangsR);
        // Accent streak
        const streak = new THREE.Mesh(roundedBoxGeo(0.08, 0.7, 0.18, 0.04, 4), accentMat);
        streak.position.set(0.14, -0.05, -0.12);
        g.add(streak);
        break;
      }
      case 'bald-horns': {
        // Bald with two curved horns
        const skull = new THREE.Mesh(new THREE.SphereGeometry(0.34, 18, 14), toonMat(0x6a5a48));
        skull.position.y = 0.0;
        g.add(skull);
        for (const s of [-1, 1]) {
          const horn = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.32, 8), accentMat);
          horn.position.set(0.18 * s, 0.24, -0.05);
          horn.rotation.set(-0.3, 0, 0.45 * s);
          g.add(horn);
        }
        break;
      }
      case 'short-swept': {
        const base = new THREE.Mesh(new THREE.SphereGeometry(0.36, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.55), mat);
        base.position.y = 0.04;
        g.add(base);
        // sweep tuft to the side
        const tuft = new THREE.Mesh(roundedBoxGeo(0.34, 0.16, 0.2, 0.07, 4), mat);
        tuft.position.set(0.04, 0.18, 0.18);
        tuft.rotation.z = -0.5;
        g.add(tuft);
        // Side spike
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.34, 6), mat);
        spike.position.set(0.28, 0.12, 0.06);
        spike.rotation.z = -0.9;
        g.add(spike);
        break;
      }
      case 'mohawk': {
        const skull = new THREE.Mesh(new THREE.SphereGeometry(0.34, 18, 14), toonMat(0x5a3e22));
        skull.position.y = 0.0; g.add(skull);
        const fin = new THREE.Mesh(roundedBoxGeo(0.14, 0.38, 0.52, 0.06, 5), mat);
        fin.position.set(0, 0.22, -0.02);
        g.add(fin);
        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.18, 6), mat);
        tip.position.set(0, 0.46, -0.02); g.add(tip);
        break;
      }
      case 'short-warrior': {
        const base = new THREE.Mesh(new THREE.SphereGeometry(0.36, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.6), mat);
        base.position.y = 0.03; g.add(base);
        // Two side tufts
        for (const s of [-1, 1]) {
          const t = new THREE.Mesh(roundedBoxGeo(0.1, 0.18, 0.22, 0.045, 3), mat);
          t.position.set(0.3 * s, -0.02, 0);
          t.rotation.z = -0.4 * s;
          g.add(t);
        }
        break;
      }
    }
    return g;
  }

  function buildArm(side, def, mats) {
    // side: -1 left, 1 right
    const x = 0.52 * side * def.build.shoulders;
    const root = new THREE.Group();
    root.position.set(x, 1.66, 0);

    // Shoulder pad
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.21 * def.build.shoulders, 20, 14), mats.armor);
    shoulder.position.set(0, 0.04, 0);
    shoulder.scale.set(1, 0.85, 1);
    root.add(shoulder);

    // Shoulder accent rim
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.2 * def.build.shoulders, 0.022, 12, 28), mats.accent);
    rim.position.copy(shoulder.position);
    rim.rotation.x = Math.PI / 2;
    root.add(rim);

    // Upper arm pivot at shoulder
    const upperPivot = new THREE.Group();
    upperPivot.position.set(0, -0.02, 0);
    root.add(upperPivot);

    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.42, 8, 18), mats.skin);
    upper.position.y = -0.28;
    upperPivot.add(upper);

    // Elbow pivot
    const lowerPivot = new THREE.Group();
    lowerPivot.position.y = -0.52;
    upperPivot.add(lowerPivot);

    // Lower arm: wrap with armor band
    const lower = new THREE.Mesh(new THREE.CapsuleGeometry(0.115, 0.4, 8, 18), mats.skin);
    lower.position.y = -0.24;
    lowerPivot.add(lower);
    const wrap = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.135, 0.18, 20), mats.armor);
    wrap.position.y = -0.36;
    lowerPivot.add(wrap);

    // Hand (fist)
    const hand = new THREE.Mesh(roundedBoxGeo(0.2, 0.22, 0.18, 0.07, 5), mats.armor);
    hand.position.y = -0.55;
    lowerPivot.add(hand);
    const knuckles = new THREE.Mesh(roundedBoxGeo(0.205, 0.07, 0.185, 0.03, 3), mats.accent);
    knuckles.position.y = -0.5; lowerPivot.add(knuckles);

    return { root, upperPivot, lowerPivot, hand };
  }

  function buildLeg(side, def, mats) {
    const x = 0.22 * side;
    const root = new THREE.Group();
    root.position.set(x, 0.95, 0);

    const upperPivot = new THREE.Group();
    root.add(upperPivot);
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.48, 8, 18), mats.cloth);
    upper.position.y = -0.32; upperPivot.add(upper);

    const kneePivot = new THREE.Group();
    kneePivot.position.y = -0.6;
    upperPivot.add(kneePivot);

    const lower = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.42, 8, 18), mats.cloth);
    lower.position.y = -0.28; kneePivot.add(lower);

    // Shin armor
    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.22, 20), mats.armor);
    shin.position.y = -0.46; kneePivot.add(shin);
    // Knee guard
    const knee = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 12), mats.armor);
    knee.position.y = -0.6; upperPivot.add(knee);

    // Boot
    const boot = new THREE.Mesh(roundedBoxGeo(0.28, 0.16, 0.42, 0.07, 5), mats.armor);
    boot.position.set(0, -0.62, 0.04); kneePivot.add(boot);
    const bootTip = new THREE.Mesh(roundedBoxGeo(0.26, 0.14, 0.1, 0.045, 3), mats.accent);
    bootTip.position.set(0, -0.62, 0.24); kneePivot.add(bootTip);

    return { root, upperPivot, kneePivot };
  }

  // Additive fresnel aura shell — used by both procedural and GLB rigs.
  function buildAura(C) {
    const auraMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color(C.aura) },
        uInner: { value: new THREE.Color(C.auraInner) },
        uIntensity: { value: 0.0 },
      },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vView;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vView = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform float uTime; uniform vec3 uColor; uniform vec3 uInner; uniform float uIntensity;
        varying vec3 vNormal; varying vec3 vView;
        void main() {
          float fres = pow(1.0 - max(dot(vNormal, vView), 0.0), 2.4);
          float pulse = 0.5 + 0.5 * sin(uTime * 4.0);
          vec3 col = mix(uColor, uInner, fres);
          float a = fres * (0.55 + 0.35 * pulse) * uIntensity;
          gl_FragColor = vec4(col, a);
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const aura = new THREE.Mesh(new THREE.SphereGeometry(0.95, 18, 14), auraMat);
    aura.position.y = 1.2; aura.scale.set(1.1, 1.6, 1.1);
    return { aura, auraMat };
  }

  // ---- GLB (rigged model) support ----
  const _gltfCache = {};
  let _loader = null;

  // Preload every model named in window.MODEL_ASSETS into a cache. Calls done() when
  // all attempts settle (failures are tolerated — those characters stay procedural).
  function preload(done) {
    const assets = window.MODEL_ASSETS || {};
    const ids = Object.keys(assets);
    if (!ids.length || !window.GLTFLoader) { if (done) done(); return; }
    _loader = _loader || new window.GLTFLoader();
    let pending = ids.length;
    const settle = () => { if (--pending === 0 && done) done(); };
    ids.forEach(id => {
      _loader.load(assets[id].url,
        gltf => {
          _gltfCache[id] = gltf;
          const names = (gltf.animations || []).map(c => c.name);
          // Prints the EXACT clip names inside your .glb — copy these into the manifest's `clips`
          console.log(`[AstralClash] loaded model "${id}" — clips: ${names.length ? names.join(', ') : '(none)'}`);
          settle();
        },
        undefined,
        err => { console.warn('[AstralClash] model load failed for', id, '— using procedural.', err); settle(); }
      );
    });
  }

  function hasGLB(id) { return !!_gltfCache[id]; }

  // Build a skinned rig from a cached glTF: clones skeleton, sets up an AnimationMixer,
  // and exposes play()/clipFor() so the fighter can crossfade clips by action name.
  function buildGLB(def) {
    const a = window.MODEL_ASSETS[def.id];
    const cached = _gltfCache[def.id];
    const C = def.colors;
    if (!window.SkeletonClone) console.warn('[AstralClash] SkeletonClone (SkeletonUtils) missing — skinned animation will be frozen in bind pose.');
    const model = window.SkeletonClone ? window.SkeletonClone(cached.scene) : cached.scene.clone(true);
    model.rotation.y = a.rotOffset || 0; // spin to face the game's forward (−Z) if the model faces elsewhere
    model.traverse(o => {
      if (o.isMesh) {
        o.castShadow = true;
        o.frustumCulled = false;
        // geometry/material are shared with the cached glTF — don't let teardown dispose them
        o.userData.glbShared = true;
      }
    });

    const root = new THREE.Group();
    root.add(model);

    // --- Auto-fit from the skeleton ---
    // Skinned meshes ignore their node's TRS (glTF spec), so a fixed `scale` is unreliable
    // and node scales can lie (this model: armature ×100, mesh ×32). Measure the actual
    // bone span and scale to a target height. Immune to the model's internal scaling.
    const tmpV = new THREE.Vector3();
    function boneBox() {
      model.updateWorldMatrix(true, true);
      const b = new THREE.Box3();
      let any = false;
      model.traverse(o => { if (o.isBone) { any = true; b.expandByPoint(o.getWorldPosition(tmpV)); } });
      return any ? b : new THREE.Box3().setFromObject(model);
    }
    model.scale.setScalar(1);
    model.position.set(0, 0, 0);
    const h0 = boneBox().getSize(tmpV).y;
    const targetH = a.targetHeight || 2.0;
    const s = (a.scale != null) ? a.scale : (h0 > 1e-4 ? targetH / h0 : 1);
    model.scale.setScalar(s);
    const grounded = boneBox();
    model.position.y = -grounded.min.y + (a.yOffset || 0); // drop the lowest bone onto the platform
    console.log(`[AstralClash] ${def.id}: fit scale=${s.toFixed(4)} (skeleton ${h0.toFixed(2)} -> ${(h0 * s).toFixed(2)} units)`);

    const { aura, auraMat } = buildAura(C);
    root.add(aura);

    const rig = {
      root, model, isGLB: true, aura, auraMat, def,
      mixer: null, proceduralGLB: false,
      // stubs so any stray reference to a procedural sub-rig won't throw
      body: model, headGroup: model, hair: model,
    };

    if (a.procedural) {
      // Hand-author animation by rotating the real skeleton bones (no clips needed)
      rig.proceduralGLB = true;
      rig.pose = setupProceduralRig(model, a);
      rig.pose('idle', 0, 0, 0); // neutral stance for the select-screen portrait
    } else {
      setupClipRig(rig, model, cached, a); // play the .glb's own animation clips via a mixer
    }

    root.userData.rig = rig;
    return rig;
  }

  // Clip-driven rig: AnimationMixer playing the file's own clips (crossfade by action).
  function setupClipRig(rig, model, cached, a) {
    const mixer = new THREE.AnimationMixer(model);
    rig.mixer = mixer;
    const clips = {};
    (cached.animations || []).forEach(c => {
      const tracks = c.tracks.filter(t => t.name.endsWith('.quaternion'));
      clips[c.name] = tracks.length ? new THREE.AnimationClip(c.name, c.duration, tracks) : c;
    });
    const map = a.clips || {};
    const firstClip = (cached.animations && cached.animations[0]) ? cached.animations[0].name : null;
    const idleClip = map.idle || firstClip;
    const actions = {};
    function actionFor(name) {
      if (!name || !clips[name]) return null;
      if (!actions[name]) actions[name] = mixer.clipAction(clips[name]);
      return actions[name];
    }
    let current = null;
    rig.play = function (name, fade = 0.18) {
      const act = actionFor(name) || actionFor(idleClip);
      if (!act || act === current) return;
      act.reset().setEffectiveWeight(1).fadeIn(fade).play();
      if (current) current.fadeOut(fade);
      current = act;
    };
    rig.clipFor = function (action) { return map[action] || idleClip; };
    rig.currentClip = null;
    if (idleClip) { rig.play(idleClip, 0); rig.currentClip = idleClip; }
  }

  // Procedural rig: hand-authored animation that rotates the model's real bones.
  // Rotations are expressed about the CHARACTER's axes (X=right, Y=up, Z=forward) and
  // converted into each bone's parent space, so the rotation PLANES are correct regardless
  // of the rig's unknown local bone orientations. Direction/amount are tunable via `sign`.
  // Returns pose(action, t, at, step): t=anim time, at=time in current action, step=combo index.
  function setupProceduralRig(model, opts) {
    model.updateWorldMatrix(true, true);
    // Match ANY named node (some exporters don't tag joints as Bone) — rotating the joint
    // node still drives the skin since it IS the skeleton bone object.
    const all = {};
    let boneCount = 0;
    // Normalize names: lowercase + strip non-alphanumerics. three's GLTFLoader removes dots
    // from bone names ("upper_arm.L" -> "upper_armL"), so patterns must be dot/underscore-free.
    model.traverse(o => { if (o.name) all[o.name.toLowerCase().replace(/[^a-z0-9]/g, '')] = o; if (o.isBone) boneCount++; });
    const find = (...keys) => {
      for (const k of keys) { const n = Object.keys(all).find(b => b.includes(k)); if (n) return all[n]; }
      return null;
    };
    const B = {
      chest: find('chest', 'spine2', 'spine1', 'spine', 'upperchest'),
      head: find('head'),
      armUL: find('upperarml', 'upperarmleft', 'leftarm', 'larmupper'),
      armUR: find('upperarmr', 'upperarmright', 'rightarm', 'rarmupper'),
      armLL: find('lowerarml', 'forearml', 'leftforearm'),
      armLR: find('lowerarmr', 'forearmr', 'rightforearm'),
      legUL: find('upperlegl', 'thighl', 'leftupleg'),
      legUR: find('upperlegr', 'thighr', 'rightupleg'),
      legLL: find('lowerlegl', 'shinl', 'leftleg', 'calfl'),
      legLR: find('lowerlegr', 'shinr', 'rightleg', 'calfr'),
      handL: find('handl', 'lefthand'),
      handR: find('handr', 'righthand'),
    };
    // Diagnostics — printed to console AND an on-screen overlay (DevTools may be blocked)
    const matched = Object.keys(B).filter(k => B[k]);
    const dbg = `GLB DEBUG  SkeletonClone:${!!window.SkeletonClone}  bones:${boneCount}  matched:${matched.length}/${Object.keys(B).length}\n`
      + Object.keys(B).map(k => `${k}=${B[k] ? B[k].name : 'MISSING'}`).join('  ');
    console.log('[AstralClash] ' + dbg);
    const rest = {}, pInv = {};
    for (const k in B) if (B[k]) {
      rest[k] = B[k].quaternion.clone();
      pInv[k] = B[k].parent.getWorldQuaternion(new THREE.Quaternion()).invert();
    }

    const s = opts.sign || {};
    const SGN = { leg: s.leg || 1, arm: s.arm || 1, armDown: s.armDown || 1, twist: s.twist || 1, elbow: (s.elbow != null ? s.elbow : -1) };
    const DOWN = (opts.armDown != null) ? opts.armDown : 1.3; // bring T-pose arms to the sides

    const AXX = new THREE.Vector3(1, 0, 0), AXY = new THREE.Vector3(0, 1, 0), AXZ = new THREE.Vector3(0, 0, 1);
    const _q = new THREE.Quaternion(), _t = new THREE.Quaternion(), _a = new THREE.Vector3();
    // Rotate a bone about the character's axes: pitch=X(sagittal swing), yaw=Y(twist), roll=Z(frontal)
    function set(key, pitch, yaw, roll) {
      const b = B[key]; if (!b) return;
      _q.identity();
      if (pitch) { _a.copy(AXX).applyQuaternion(pInv[key]); _q.multiply(_t.setFromAxisAngle(_a, pitch)); }
      if (yaw) { _a.copy(AXY).applyQuaternion(pInv[key]); _q.multiply(_t.setFromAxisAngle(_a, yaw)); }
      if (roll) { _a.copy(AXZ).applyQuaternion(pInv[key]); _q.multiply(_t.setFromAxisAngle(_a, roll)); }
      b.quaternion.copy(_q).multiply(rest[key]);
    }
    function reset() { for (const k in B) if (B[k]) B[k].quaternion.copy(rest[k]); }

    const dL = DOWN * SGN.armDown, dR = -DOWN * SGN.armDown; // arms-to-sides (down) roll for L / R
    const uL = -dL, uR = -dR;                                 // arms-overhead roll (opposite)
    const A = SGN.arm, L = SGN.leg, TW = SGN.twist;
    const FW = -1.6 * A; // forward arm reach (pitch on the rolled-DOWN arm); flip via sign.arm
    const EB = SGN.elbow; // elbow-fold direction; flip via sign.elbow if forearms hyperextend

    // --- Robust limb aiming: point a limb's rest direction toward a model-space target.
    // Correct regardless of bone orientation (used for punches/kicks so they truly reach forward).
    const childOf = { armUL: 'armLL', armUR: 'armLR', armLL: 'handL', armLR: 'handR', legUL: 'legLL', legUR: 'legLR' };
    const restDir = {}, pW = {}, pWi = {};
    model.updateWorldMatrix(true, true);
    for (const k in childOf) {
      const b = B[k], c = B[childOf[k]];
      if (!b || !c) continue;
      pW[k] = b.parent.getWorldQuaternion(new THREE.Quaternion());
      pWi[k] = pW[k].clone().invert();
      const bw = b.getWorldPosition(new THREE.Vector3());
      const cw = c.getWorldPosition(new THREE.Vector3());
      restDir[k] = cw.sub(bw).normalize();
    }
    const _r = new THREE.Quaternion(), _tq = new THREE.Quaternion(), _dir = new THREE.Vector3();
    function aim(key, dx, dy, dz, amt) {
      const b = B[key]; if (!b || !restDir[key]) return;
      _dir.set(dx, dy, dz).normalize();
      _r.setFromUnitVectors(restDir[key], _dir);
      _tq.copy(pWi[key]).multiply(_r).multiply(pW[key]).multiply(rest[key]);
      b.quaternion.copy(rest[key]).slerp(_tq, amt);
    }
    const FZ = A; // forward = model +Z (flip with sign.arm if punches reach backward)

    // NOTE: arms rest in a T-pose (pointing sideways). The roll (dL/dR) brings them DOWN;
    // ONLY THEN does pitch swing them forward/back. So a forward reach = full down-roll + pitch FW.
    // Reaching poses keep the full down-roll (never un-roll, or the hand just waggles sideways).
    return function pose(action, t, at, step) {
      reset();
      const breath = Math.sin(t * 1.6) * 0.05;
      switch (action) {
        case 'idle': {
          set('armUL', 0.05 + breath, 0, dL); set('armUR', 0.05 - breath, 0, dR);
          set('armLL', EB * 0.25, 0, 0); set('armLR', EB * 0.25, 0, 0);
          set('chest', breath * 0.2, 0, 0);
          break;
        }
        case 'walk': case 'fly': { // running stride — driving thighs, tucking knees, pumping arms
          const sp = t * 11;
          const sw = Math.sin(sp), co = Math.cos(sp);
          set('legUL', sw * 0.95 * L, 0, 0); set('legUR', -sw * 0.95 * L, 0, 0);
          set('legLL', 0.3 + Math.max(0, -co) * 1.2, 0, 0); set('legLR', 0.3 + Math.max(0, co) * 1.2, 0, 0);
          set('armUL', sw * 0.7 * A, 0, dL); set('armUR', -sw * 0.7 * A, 0, dR);
          // elbows bent ~90° forward, RELATIVE to the upper arm so they pump as one unit (no flapping)
          set('armLL', 0, -1.45, 0); set('armLR', 0, 1.45, 0);
          set('chest', 0, -sw * 0.16 * TW, 0);
          break;
        }
        case 'dash': {
          set('chest', -0.4, 0, 0);
          set('armUL', FW * 0.4, 0, dL); set('armUR', FW * 0.4, 0, dR);
          set('armLL', EB * 0.8, 0, 0); set('armLR', EB * 0.8, 0, 0);
          set('legUL', 0.3 * L, 0, 0); set('legUR', -0.3 * L, 0, 0);
          break;
        }
        case 'attack': case 'dashAttack': {
          // Real jab: elbow CHAMBERED (bent) at rest, snaps STRAIGHT at full reach, then retracts
          const sw = Math.sin(Math.min(1, at / 0.32) * Math.PI);
          if ((step || 0) % 2 === 0) { // right cross — shoulder forward, forearm pistons out, off-hand to hip
            aim('armUR', 0, 0.04, FZ, 0.82 + 0.16 * sw);
            aim('armLR', 0, (1 - sw) * 0.22, FZ * (0.4 + 0.6 * sw), 1);
            set('armUL', 0.12, 0, dL); aim('armLL', 0, 0.1, -FZ * 0.4, 0.55); // off-hand chambered back
            set('chest', -0.1 * sw, -0.5 * sw * TW, 0);
          } else { // left cross
            aim('armUL', 0, 0.04, FZ, 0.82 + 0.16 * sw);
            aim('armLL', 0, (1 - sw) * 0.22, FZ * (0.4 + 0.6 * sw), 1);
            set('armUR', 0.12, 0, dR); aim('armLR', 0, 0.1, -FZ * 0.4, 0.55);
            set('chest', -0.1 * sw, 0.5 * sw * TW, 0);
          }
          break;
        }
        case 'heavyAttack': { // front snap kick — thigh drives up, knee folds then snaps the shin out
          const sw = Math.sin(Math.min(1, at / 0.45) * Math.PI);
          aim('legUR', 0, -0.35, FZ, sw); set('legLR', 1.7 * (1 - sw), 0, 0);
          set('legUL', -0.12 * sw * L, 0, 0); set('legLL', 0.2, 0, 0);
          set('chest', 0, 0.3 * sw * TW, 0);
          set('armUL', FW * 0.3 * sw, 0, dL); set('armUR', 0.3 * sw, 0, dR);
          set('armLL', EB * 0.9, 0, 0); set('armLR', EB * 0.9, 0, 0);
          break;
        }
        case 'uppercut': { // rising right hook — arm swings from down up overhead
          const sw = Math.sin(Math.min(1, at / 0.5) * Math.PI);
          set('armUR', FW * 0.5 * sw, 0, dR + (uR - dR) * sw); set('armLR', EB * (0.9 - 0.6 * sw), 0, 0);
          set('armUL', 0.1, 0, dL); set('armLL', EB * 0.9, 0, 0); set('chest', -0.2 * sw, 0, 0);
          break;
        }
        case 'spike': { // overhead double smash (airborne): start up, slam down-forward
          const sw = Math.sin(Math.min(1, at / 0.45) * Math.PI);
          set('armUL', FW * 0.5 * sw, 0, uL + (dL - uL) * sw); set('armUR', FW * 0.5 * sw, 0, uR + (dR - uR) * sw);
          set('armLL', EB * 0.5 * (1 - sw), 0, 0); set('armLR', EB * 0.5 * (1 - sw), 0, 0);
          set('chest', 0.2 + sw * 0.4, 0, 0);
          break;
        }
        case 'kiblast': { // palm thrust — forearm chambers then extends forward
          const k = Math.sin(Math.min(1, at / 0.28) * Math.PI);
          aim('armUR', 0, 0, FZ, 0.5 + 0.5 * k);
          aim('armLR', 0, (1 - k) * 0.7, FZ * (k - (1 - k) * 0.4), 1);
          set('armUL', 0.15, 0, dL);
          set('chest', 0, -0.2 * k * TW, 0);
          break;
        }
        case 'charge': { // Kamehameha wind-up — hands cupped back at the hip
          set('armUL', 0.3 * A, 0, dL); set('armUR', 0.3 * A, 0, dR);
          set('armLL', EB * 1.7, 0, 0); set('armLR', EB * 1.7, 0, 0);
          set('chest', 0, 0.25 * TW, 0);
          set('legUL', 0.2 * L, 0, 0); set('legUR', -0.2 * L, 0, 0);
          break;
        }
        case 'beam': { // Kamehameha release — both arms thrust forward
          const p = Math.sin(t * 22) * 0.05;
          set('armUL', FW + p, 0, dL); set('armUR', FW + p, 0, dR);
          set('armLL', EB * 0.15, 0, 0); set('armLR', EB * 0.15, 0, 0);
          set('chest', 0.1, 0, 0);
          break;
        }
        case 'ultimate': { // Spirit Bomb — arms raised overhead
          const k = Math.sin(Math.min(1, at / 0.6) * Math.PI);
          set('armUL', FW * 0.2 * k, 0, dL + (uL - dL) * k); set('armUR', FW * 0.2 * k, 0, dR + (uR - dR) * k);
          set('armLL', EB * 0.4, 0, 0); set('armLR', EB * 0.4, 0, 0);
          set('chest', -0.3 * k, 0, 0);
          break;
        }
        case 'guard': {
          const tr = Math.sin(t * 30) * 0.02;
          set('armUL', FW * 0.55, 0, dL); set('armUR', FW * 0.55, 0, dR);
          set('armLL', EB * 1.7 + tr, 0, 0); set('armLR', EB * 1.7 - tr, 0, 0);
          set('chest', 0.12, 0, 0);
          set('legLL', 0.3, 0, 0); set('legLR', 0.3, 0, 0);
          break;
        }
        case 'throw': {
          const sw = Math.sin(Math.min(1, at / 0.5) * Math.PI);
          set('armUL', FW * sw, 0, dL); set('armUR', FW * sw, 0, dR);
          set('armLL', EB * 0.4 * sw, 0, 0); set('armLR', EB * 0.4 * sw, 0, 0);
          set('chest', 0, 0.4 * sw * TW, 0);
          break;
        }
        case 'hit': {
          const f = 1 - Math.min(1, at / 0.4);
          set('chest', 0.35 * f, 0, 0);
          set('armUL', 0.4 * f, 0, dL); set('armUR', 0.4 * f, 0, dR);
          set('armLL', EB * 0.3, 0, 0); set('armLR', EB * 0.3, 0, 0);
          set('head', 0.3 * f, 0, 0);
          break;
        }
        case 'ko': {
          set('chest', 0.9, 0, 0); set('head', -0.4, 0, 0);
          set('armUL', 0.6, 0, dL); set('armUR', 0.6, 0, dR);
          set('armLL', EB * 0.5, 0, 0); set('armLR', EB * 0.5, 0, 0);
          set('legUL', 0.4 * L, 0, 0); set('legUR', 0.4 * L, 0, 0);
          break;
        }
        default: { // any unmapped action → relaxed stance
          set('armUL', 0.05, 0, dL); set('armUR', 0.05, 0, dR);
          set('armLL', EB * 0.25, 0, 0); set('armLR', EB * 0.25, 0, 0);
        }
      }
    };
  }

  function build(def) {
    // Use a rigged GLB if one is loaded for this character; otherwise build procedurally.
    if (window.MODEL_ASSETS && window.MODEL_ASSETS[def.id] && _gltfCache[def.id]) {
      try { return buildGLB(def); }
      catch (e) { console.warn('[AstralClash] GLB build failed for', def.id, '— procedural fallback.', e); }
    }
    const C = def.colors;
    const mats = {
      skin: toonMat(C.skin, { roughness: 0.58, metalness: 0.0, envMapIntensity: 0.55 }),
      cloth: toonMat(C.cloth, { roughness: 0.82, metalness: 0.05, envMapIntensity: 0.6 }),
      armor: toonMat(C.armor, { roughness: 0.32, metalness: 0.85, envMapIntensity: 1.1 }),
      accent: toonMat(C.accent, { emissive: C.accent, emissiveIntensity: 0.45, roughness: 0.35, metalness: 0.5, envMapIntensity: 1.0 }),
      glow: glowMat(C.glow),
    };

    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);

    // Torso (cloth bodysuit)
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.45 * def.build.shoulders, 0.72, 8, 24), mats.cloth);
    torso.position.y = 1.42;
    torso.scale.set(1, 1, 0.78);
    body.add(torso);

    // Chest armor plate (rounded so it reads as a sculpted breastplate, not a slab)
    const chest = new THREE.Mesh(roundedBoxGeo(0.92 * def.build.shoulders, 0.74, 0.34, 0.14, 7), mats.armor);
    chest.position.set(0, 1.5, 0.16); body.add(chest);

    // Chest accent emblem
    const emblem = new THREE.Mesh(new THREE.CircleGeometry(0.12, 24), mats.accent);
    emblem.position.set(0, 1.58, 0.34); body.add(emblem);
    const emblemRing = new THREE.Mesh(new THREE.RingGeometry(0.13, 0.155, 24), mats.accent);
    emblemRing.position.set(0, 1.58, 0.341); body.add(emblemRing);

    // Belt
    const belt = new THREE.Mesh(roundedBoxGeo(0.92 * def.build.shoulders, 0.16, 0.42, 0.07, 4), mats.armor);
    belt.position.set(0, 1.04, 0); body.add(belt);
    const buckle = new THREE.Mesh(roundedBoxGeo(0.18, 0.14, 0.06, 0.03, 3), mats.accent);
    buckle.position.set(0, 1.04, 0.23); body.add(buckle);

    // Hips
    const hips = new THREE.Mesh(roundedBoxGeo(0.72, 0.28, 0.42, 0.12, 5), mats.cloth);
    hips.position.set(0, 0.92, 0); body.add(hips);

    // Neck
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.16, 16), mats.skin);
    neck.position.y = 1.92; body.add(neck);

    // Head
    const headGroup = new THREE.Group();
    headGroup.position.y = 2.08;
    body.add(headGroup);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.3 * def.build.head, 18, 14), mats.skin);
    head.scale.set(1, 1.1, 0.95);
    headGroup.add(head);

    // Eyes
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0a0a14 });
    const eyeGlow = new THREE.MeshBasicMaterial({ color: C.accent });
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), eyeMat);
      eye.position.set(0.1 * s, 0.03, 0.27);
      headGroup.add(eye);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 4), eyeGlow);
      pupil.position.set(0.1 * s, 0.04, 0.29);
      headGroup.add(pupil);
    }
    // Brow line
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.04, 0.05), toonMat(0x1a1410));
    brow.position.set(0, 0.11, 0.27); headGroup.add(brow);

    // Hair
    const hair = buildHair(def.hair, def, C.hairCol, C.accent);
    hair.position.y = 0.18;
    headGroup.add(hair);

    // Arms
    const armL = buildArm(-1, def, mats);
    const armR = buildArm(1, def, mats);
    body.add(armL.root, armR.root);
    // Resting pose — arms slightly outward
    armL.upperPivot.rotation.z = -0.18;
    armR.upperPivot.rotation.z = 0.18;
    armL.upperPivot.rotation.x = 0.05;
    armR.upperPivot.rotation.x = 0.05;

    // Legs
    const legL = buildLeg(-1, def, mats);
    const legR = buildLeg(1, def, mats);
    body.add(legL.root, legR.root);

    // Cape/scarf for select characters
    if (def.id === 'lyra' || def.id === 'solas') {
      const cape = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.4, 4, 8), new THREE.MeshToonMaterial({ color: C.accent, side: THREE.DoubleSide, gradientMap: CEL_RAMP }));
      cape.position.set(0, 1.2, -0.28); cape.rotation.x = 0.08;
      body.add(cape);
    }

    // AURA — additive fresnel shell (shared helper; GLB models reuse it too)
    const { aura, auraMat } = buildAura(C);
    root.add(aura);

    // Solid body parts cast shadows AND get an inverted-hull ink outline (FighterZ look).
    // Skip the additive aura shell and the unlit glints (eyes/glow = MeshBasicMaterial).
    // Collect first, then add outline meshes — mutating during traverse() is unsafe.
    const solids = [];
    root.traverse(o => {
      if (o.isMesh && o !== aura && o.material &&
          !o.material.isMeshBasicMaterial && o.material.type !== 'ShaderMaterial') {
        solids.push(o);
      }
    });
    for (const m of solids) {
      m.castShadow = true;
      // Thickness ~ part size, so small pieces (knuckles, brow) get thin lines and the
      // torso a bolder one. clone() shares the compiled shader, only the uniform differs.
      m.geometry.computeBoundingSphere();
      const r = m.geometry.boundingSphere ? m.geometry.boundingSphere.radius : 0.3;
      const omat = OUTLINE_MAT.clone();
      omat.uniforms.thickness.value = Math.min(0.03, Math.max(0.01, r * 0.06));
      const outline = new THREE.Mesh(m.geometry, omat);
      outline.position.copy(m.position);
      outline.quaternion.copy(m.quaternion);
      outline.scale.copy(m.scale);
      outline.renderOrder = -1; // draw the hull before the fill
      m.parent.add(outline);
    }

    // Rig refs
    const rig = {
      root, body, headGroup, hair,
      armL, armR, legL, legR,
      aura, auraMat,
      mats,
      def,
      // animation state
      time: 0,
    };
    root.userData.rig = rig;
    return rig;
  }

  return { build, preload, hasGLB };
})();
