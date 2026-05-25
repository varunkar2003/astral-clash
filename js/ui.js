// Astral Clash — UI: title, mode select, character select, HUD, victory

const UI = (function () {
  const ui = document.getElementById('ui');
  let comboEls = [null, null];
  let pauseEl = null;

  function clear() { ui.innerHTML = ''; }

  function showTitle(onMode) {
    clear();
    const el = document.createElement('div');
    el.className = 'screen title-screen';
    el.innerHTML = `
      <div class="title-mark">
        <span class="l1">ASTRAL</span>
        <span class="l2">CLASH</span>
      </div>
      <div class="title-tag">Aerial Combat · 6 Originals · 1P or Split</div>
      <div class="title-modes">
        <button class="mode-btn" data-mode="1p">
          <div class="num">MODE · 01</div>
          <div class="name">SOLO</div>
          <div class="desc">You vs the arena's challenger</div>
        </button>
        <button class="mode-btn" data-mode="2p">
          <div class="num">MODE · 02</div>
          <div class="name">VERSUS</div>
          <div class="desc">Local 2-player · split screen</div>
        </button>
        <button class="mode-btn" data-mode="training">
          <div class="num">MODE · 03</div>
          <div class="name">TRAINING</div>
          <div class="desc">Free practice · unkillable dummy</div>
        </button>
      </div>
      <div class="title-foot">PRESS A MODE TO BEGIN</div>
    `;
    ui.appendChild(el);
    el.querySelectorAll('.mode-btn').forEach(b => {
      b.addEventListener('click', () => onMode(b.dataset.mode));
    });
  }

  function showCharacterSelect(mode, onConfirm, onBack) {
    clear();
    const el = document.createElement('div');
    el.className = 'screen cs';
    el.innerHTML = `
      <div class="cs-header">
        <button class="cs-back">← BACK</button>
        <div class="cs-title">CHOOSE YOUR <span class="accent">FIGHTER</span></div>
        <div style="width:60px"></div>
      </div>
      <div class="cs-body">
        <div class="cs-side p1">
          <div class="player-tag">PLAYER 01</div>
          <div class="cs-portrait" id="p1-portrait"><div class="empty" id="p1-empty">SELECT YOUR CHARACTER</div></div>
          <div class="cs-info" id="p1-info" style="visibility:hidden;"></div>
        </div>
        <div class="cs-grid" id="grid"></div>
        <div class="cs-side p2">
          <div class="player-tag">${mode === '2p' ? 'PLAYER 02' : 'CHALLENGER'}</div>
          <div class="cs-portrait" id="p2-portrait"><div class="empty" id="p2-empty">${mode === '2p' ? 'SELECT YOUR CHARACTER' : 'RANDOMIZED'}</div></div>
          <div class="cs-info" id="p2-info" style="visibility:hidden;"></div>
        </div>
      </div>
      <div class="cs-foot">
        <div class="keys">
          <span>P1: </span><kbd>A</kbd><kbd>D</kbd> select <kbd>SPACE</kbd> lock
          ${mode === '2p' ? ' &nbsp;·&nbsp; <span>P2: </span><kbd>←</kbd><kbd>→</kbd> select <kbd>ENTER</kbd> lock' : ''}
        </div>
        <button class="cs-start" disabled>START FIGHT →</button>
      </div>
    `;
    ui.appendChild(el);

    const grid = el.querySelector('#grid');
    const p1Info = el.querySelector('#p1-info');
    const p2Info = el.querySelector('#p2-info');
    const startBtn = el.querySelector('.cs-start');

    // Hover tooltip — full ability breakdown floating by the cell
    const tip = document.createElement('div');
    tip.className = 'char-tip';
    tip.style.display = 'none';
    el.appendChild(tip);
    function showTip(c, cell) {
      const a = c.abilities;
      const col = c.colors.aura.toString(16).padStart(6, '0');
      tip.innerHTML = `
        <div class="tip-name" style="color:#${col}">${c.name}</div>
        <div class="tip-title">${c.title.toUpperCase()}</div>
        ${c.playstyle ? `<div class="tip-style">${c.playstyle}</div>` : ''}
        <div class="tip-row"><span>SPECIAL</span><b>${a.special.name}</b></div>
        <div class="tip-desc">${a.special.desc}</div>
        <div class="tip-row"><span>ULTIMATE</span><b>${a.ultimate.name}</b></div>
        <div class="tip-desc">${a.ultimate.desc}</div>
        ${c.transform ? `<div class="tip-row"><span>TRANSFORM</span><b style="color:#${col}">${c.transform.name}</b></div>` : ''}`;
      tip.style.display = 'block';
      const r = cell.getBoundingClientRect();
      const tr = tip.getBoundingClientRect();
      let left = r.left + r.width / 2 - tr.width / 2;
      left = Math.max(8, Math.min(window.innerWidth - tr.width - 8, left));
      let top = r.top - tr.height - 10;
      if (top < 8) top = r.bottom + 10;
      tip.style.left = left + 'px';
      tip.style.top = top + 'px';
    }
    function hideTip() { tip.style.display = 'none'; }

    let p1Sel = 0, p2Sel = mode === '2p' ? 1 : (1 + Math.floor(Math.random() * (CHARACTERS.length - 1)));
    let p1Locked = null, p2Locked = mode === '2p' ? null : CHARACTERS[p2Sel].id;

    // Build cells
    CHARACTERS.forEach((c, i) => {
      const cell = document.createElement('div');
      cell.className = 'cs-cell';
      cell.dataset.idx = i;
      const C = c.colors;
      cell.innerHTML = `
        <div class="swatch" style="background: radial-gradient(ellipse at 60% 30%, #${C.auraInner.toString(16).padStart(6,'0')} 0%, #${C.aura.toString(16).padStart(6,'0')} 40%, #0b0612 100%);"></div>
        <div class="idx">${String(i + 1).padStart(2, '0')}</div>
        <div class="sublabel">${c.title.toUpperCase()}</div>
        <div class="label">${c.name}</div>
      `;
      cell.addEventListener('click', () => {
        // Click in 1P sets P1; in 2P alternates (click locks for whichever side is unlocked)
        if (!p1Locked) { p1Sel = i; p1Locked = c.id; }
        else if (mode === '2p' && !p2Locked) { p2Sel = i; p2Locked = c.id; }
        else { p1Sel = i; p1Locked = c.id; if (mode !== '2p') p2Locked = CHARACTERS[p2Sel].id; }
        refresh();
      });
      cell.addEventListener('mouseenter', () => {
        showTip(c, cell);
        if (!p1Locked) { p1Sel = i; refresh(); }
        else if (mode === '2p' && !p2Locked) { p2Sel = i; refresh(); }
      });
      cell.addEventListener('mouseleave', hideTip);
      grid.appendChild(cell);
    });

    // 3D preview renderers
    const previewP1 = makePortraitPreview(el.querySelector('#p1-portrait'));
    const previewP2 = makePortraitPreview(el.querySelector('#p2-portrait'));

    function setInfo(infoEl, c) {
      const a = c.abilities;
      infoEl.innerHTML = `
        <div class="cname" style="color:#${c.colors.aura.toString(16).padStart(6,'0')}">${c.name}</div>
        <div class="ctitle">${c.title.toUpperCase()}</div>
        <div class="stats" style="color:#${c.colors.aura.toString(16).padStart(6,'0')}">
          <div class="stat-label">POWER</div><div class="stat-bar"><i style="width:${c.stats.power*100}%"></i></div>
          <div class="stat-label">SPEED</div><div class="stat-bar"><i style="width:${c.stats.speed*100}%"></i></div>
          <div class="stat-label">KI</div><div class="stat-bar"><i style="width:${c.stats.ki*100}%"></i></div>
          <div class="stat-label">DEFENSE</div><div class="stat-bar"><i style="width:${c.stats.defense*100}%"></i></div>
        </div>
        <div class="abilities" style="color:#e8ecf5">
          <div class="ability"><span class="k">SPECIAL</span><span>${a.special.name}</span></div>
          <div class="ability"><span class="k">ULTIMATE</span><span>${a.ultimate.name}</span></div>
          ${c.transform ? `<div class="ability"><span class="k">TRANSFORM</span><span>${c.transform.name}</span></div>` : ''}
        </div>
        ${c.playstyle ? `<div class="cstyle">${c.playstyle}</div>` : ''}
      `;
      infoEl.style.visibility = 'visible';
    }

    function refresh() {
      grid.querySelectorAll('.cs-cell').forEach((c, i) => {
        c.classList.remove('selecting-p1', 'selecting-p2', 'locked-p1', 'locked-p2');
        if (p1Locked && CHARACTERS[i].id === p1Locked) c.classList.add('locked-p1');
        if (p2Locked && CHARACTERS[i].id === p2Locked) c.classList.add('locked-p2');
        if (!p1Locked && i === p1Sel) c.classList.add('selecting-p1');
        if (mode === '2p' && p1Locked && !p2Locked && i === p2Sel) c.classList.add('selecting-p2');
      });
      // Show portraits
      const p1C = p1Locked ? CHAR_BY_ID[p1Locked] : CHARACTERS[p1Sel];
      const p2C = p2Locked ? CHAR_BY_ID[p2Locked] : CHARACTERS[p2Sel];
      previewP1.show(p1C);
      previewP2.show(p2C);
      el.querySelector('#p1-empty').style.display = 'none';
      el.querySelector('#p2-empty').style.display = 'none';
      setInfo(p1Info, p1C);
      setInfo(p2Info, p2C);
      startBtn.disabled = !(p1Locked && p2Locked);
    }

    refresh();

    // Keyboard
    function onKey(e) {
      if (e.repeat) return;
      const k = e.key.toLowerCase();
      // P1
      if (!p1Locked) {
        if (k === 'a' || k === 'arrowleft') { p1Sel = (p1Sel + CHARACTERS.length - 1) % CHARACTERS.length; refresh(); }
        if (k === 'd' || k === 'arrowright') { p1Sel = (p1Sel + 1) % CHARACTERS.length; refresh(); }
        if (k === 'w') { p1Sel = (p1Sel + CHARACTERS.length - 3) % CHARACTERS.length; refresh(); }
        if (k === 's') { p1Sel = (p1Sel + 3) % CHARACTERS.length; refresh(); }
        if (k === ' ' || k === 'enter') { p1Locked = CHARACTERS[p1Sel].id; if (mode !== '2p') p2Locked = p2Locked || CHARACTERS[p2Sel].id; refresh(); }
      } else if (mode === '2p' && !p2Locked) {
        if (k === 'arrowleft' || k === 'a') { p2Sel = (p2Sel + CHARACTERS.length - 1) % CHARACTERS.length; refresh(); }
        if (k === 'arrowright' || k === 'd') { p2Sel = (p2Sel + 1) % CHARACTERS.length; refresh(); }
        if (k === 'arrowup' || k === 'w') { p2Sel = (p2Sel + CHARACTERS.length - 3) % CHARACTERS.length; refresh(); }
        if (k === 'arrowdown' || k === 's') { p2Sel = (p2Sel + 3) % CHARACTERS.length; refresh(); }
        if (k === 'enter' || k === ' ') { p2Locked = CHARACTERS[p2Sel].id; refresh(); }
      }
      if (k === 'escape') { cleanup(); onBack(); }
      if (k === 'enter' && p1Locked && p2Locked) { cleanup(); onConfirm({ p1: p1Locked, p2: p2Locked, mode }); }
    }
    window.addEventListener('keydown', onKey);

    el.querySelector('.cs-back').addEventListener('click', () => { cleanup(); onBack(); });
    startBtn.addEventListener('click', () => { if (p1Locked && p2Locked) { cleanup(); onConfirm({ p1: p1Locked, p2: p2Locked, mode }); } });

    function cleanup() {
      window.removeEventListener('keydown', onKey);
      previewP1.dispose();
      previewP2.dispose();
    }
  }

  // 3D portrait preview — small Three.js scene per portrait
  function makePortraitPreview(container) {
    const canvas = document.createElement('canvas');
    container.appendChild(canvas);
    const rect = container.getBoundingClientRect();
    const w = rect.width || 320, h = rect.height || 420;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(w, h, false);
    const scene = new THREE.Scene();
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    // Reflections for the PBR armor/skin (built with this renderer); engine.js exposes the helper.
    if (window.__buildEnvMap) scene.environment = window.__buildEnvMap(renderer);
    const camera = new THREE.PerspectiveCamera(30, w / h, 0.1, 100);
    camera.position.set(0, 1.7, 4.2);
    camera.lookAt(0, 1.5, 0);

    // Dramatic lighting
    scene.add(new THREE.AmbientLight(0x99aaff, 0.45));
    const key = new THREE.DirectionalLight(0xffffff, 1.6);
    key.position.set(2, 4, 3); scene.add(key);
    const rim = new THREE.DirectionalLight(0xff5e7e, 0.9);
    rim.position.set(-3, 2, -2); scene.add(rim);

    let current = null;
    let stop = false;

    function show(charDef) {
      if (current) { scene.remove(current.root); }
      current = ModelBuilder.build(charDef);
      scene.add(current.root);
      current.auraMat.uniforms.uIntensity.value = 0.9;
    }

    function tick() {
      if (stop) return;
      requestAnimationFrame(tick);
      if (current) {
        current.time = (current.time || 0) + 0.016;
        // Gentle sway, facing camera
        current.root.rotation.y = Math.sin(current.time * 0.6) * 0.4;
        if (current.auraMat) current.auraMat.uniforms.uTime.value += 0.016;
        if (current.proceduralGLB && current.pose) {
          current.pose('idle', current.time, 0, 0); // hand-posed GLB idle
        } else if (current.mixer) {
          current.mixer.update(0.016); // clip-driven GLB idle
        } else {
          current.body.position.y = Math.sin(current.time * 1.8) * 0.04; // procedural primitive bob
        }
      }
      renderer.render(scene, camera);
    }
    tick();

    function dispose() {
      stop = true;
      renderer.dispose();
      canvas.remove();
    }
    return { show, dispose };
  }

  // ---- HUD ----
  function buildHUD(mode, fighters) {
    clear();
    const wrap = document.createElement('div');
    wrap.className = 'hud';
    const [f1, f2] = fighters;

    const c1 = f1.def.colors.aura.toString(16).padStart(6, '0');
    const c2 = f2.def.colors.aura.toString(16).padStart(6, '0');

    wrap.innerHTML = `
      <div class="hud-side p1">
        <div class="hud-name"><span style="color:#${c1}">${f1.def.name}</span><span class="badge">P1</span></div>
        <div class="bar hp"><i id="hp1"></i></div>
        <div class="bar ki"><i id="ki1"></i></div>
        <div class="bar ult"><i id="ult1"></i></div>
        <div class="bar guard"><i id="guard1"></i></div>
        <div class="hud-meta"><span>HP <span id="hp1n">1000</span></span><span>KI <span id="ki1n">050</span></span><span id="lock1">LOCK</span></div>
      </div>
      <div class="hud-center">
        <div class="hud-timer" id="timer">99</div>
        <div class="hud-round">${mode === '2p' ? 'VERSUS' : (mode === 'training' ? 'TRAINING' : 'SOLO')}</div>
        <div class="round-pips"><span class="pips" id="pips1"></span><span class="pips" id="pips2"></span></div>
      </div>
      <div class="hud-side p2">
        <div class="hud-name"><span class="badge">${mode === '2p' ? 'P2' : (mode === 'training' ? 'DUMMY' : 'CPU')}</span><span style="color:#${c2}">${f2.def.name}</span></div>
        <div class="bar hp"><i id="hp2"></i></div>
        <div class="bar ki"><i id="ki2"></i></div>
        <div class="bar ult"><i id="ult2"></i></div>
        <div class="bar guard"><i id="guard2"></i></div>
        <div class="hud-meta"><span id="lock2">LOCK</span><span>KI <span id="ki2n">050</span></span><span>HP <span id="hp2n">1000</span></span></div>
      </div>
      <div class="combo-pop p1" id="combo1"><span class="n">0</span><span class="lbl">HITS</span></div>
      <div class="combo-pop p2" id="combo2"><span class="n">0</span><span class="lbl">HITS</span></div>
      ${mode === '2p' ? '<div class="split-divider"></div>' : ''}
      ${reticleSVG('p1')}
      ${reticleSVG('p2')}
      <div class="controls-card p1">
        <div class="row"><span class="grp">MOVE</span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></div>
        <div class="row"><span class="grp">FLY/JUMP</span><kbd>SPACE</kbd> <span class="grp" style="min-width:auto">DASH</span><kbd>SHIFT</kbd></div>
        <div class="row"><span class="grp">FLY UP/DN</span><kbd>R</kbd>/<kbd>F</kbd></div>
        <div class="row"><span class="grp">PUNCH</span><kbd>J</kbd> <span class="grp" style="min-width:auto">HEAVY</span><kbd>K</kbd></div>
        <div class="row"><span class="grp">KI BLAST</span><kbd>L</kbd> <span class="grp" style="min-width:auto">SPECIAL</span><kbd>U</kbd></div>
        <div class="row"><span class="grp">ULTIMATE</span><kbd>I</kbd> <span class="grp" style="min-width:auto">LOCK</span><kbd>TAB</kbd></div>
      </div>
      ${mode === '2p' ? `
      <div class="controls-card p2">
        <div class="row"><kbd>↑</kbd><kbd>←</kbd><kbd>↓</kbd><kbd>→</kbd><span class="grp">MOVE</span></div>
        <div class="row"><kbd>N0</kbd><span class="grp">FLY/JUMP</span> <kbd>R-SHIFT</kbd><span class="grp" style="min-width:auto">DASH</span></div>
        <div class="row"><kbd>N+</kbd>/<kbd>N-</kbd><span class="grp">FLY UP/DN</span></div>
        <div class="row"><kbd>N1</kbd><span class="grp">PUNCH</span> <kbd>N2</kbd><span class="grp" style="min-width:auto">HEAVY</span></div>
        <div class="row"><kbd>N3</kbd><span class="grp">KI BLAST</span> <kbd>N4</kbd><span class="grp" style="min-width:auto">SPECIAL</span></div>
        <div class="row"><kbd>N5</kbd><span class="grp">ULTIMATE</span> <kbd>N7</kbd><span class="grp" style="min-width:auto">LOCK</span></div>
      </div>` : ''}
    `;
    ui.appendChild(wrap);

    comboEls = [document.getElementById('combo1'), document.getElementById('combo2')];
    const pips = [document.getElementById('pips1'), document.getElementById('pips2')];

    return {
      el: wrap,
      hp: [document.getElementById('hp1'), document.getElementById('hp2')],
      ki: [document.getElementById('ki1'), document.getElementById('ki2')],
      ult: [document.getElementById('ult1'), document.getElementById('ult2')],
      guard: [document.getElementById('guard1'), document.getElementById('guard2')],
      hpn: [document.getElementById('hp1n'), document.getElementById('hp2n')],
      kin: [document.getElementById('ki1n'), document.getElementById('ki2n')],
      lock: [document.getElementById('lock1'), document.getElementById('lock2')],
      timer: document.getElementById('timer'),
      reticles: [wrap.querySelector('.reticle.p1'), wrap.querySelector('.reticle.p2')],
      setRoundPips(wins, need) {
        for (let i = 0; i < 2; i++) {
          let s = '';
          for (let r = 0; r < need; r++) s += `<i class="${r < wins[i] ? 'on' : ''}"></i>`;
          pips[i].innerHTML = s;
        }
      },
    };
  }

  function reticleSVG(cls) {
    return `
      <div class="reticle ${cls}" style="display:none">
        <svg viewBox="0 0 56 56">
          <g fill="none" stroke="currentColor" stroke-width="2">
            <path d="M28 4 L36 4 M28 4 L28 12" />
            <path d="M52 28 L52 20 M52 28 L44 28" />
            <path d="M28 52 L20 52 M28 52 L28 44" />
            <path d="M4 28 L4 36 M4 28 L12 28" />
            <circle cx="28" cy="28" r="14" stroke-dasharray="4 6" opacity="0.7"/>
            <circle cx="28" cy="28" r="2" fill="currentColor" stroke="none"/>
          </g>
        </svg>
      </div>
    `;
  }

  function updateHUD(hud, fighters, timeLeft) {
    for (let i = 0; i < 2; i++) {
      const f = fighters[i];
      hud.hp[i].style.transform = `scaleX(${Math.max(0, f.hp / f.maxHp)})`;
      hud.ki[i].style.transform = `scaleX(${Math.max(0, f.ki / f.maxKi)})`;
      hud.ult[i].style.transform = `scaleX(${Math.max(0, f.ult / f.maxUlt)})`;
      if (hud.guard[i]) hud.guard[i].style.transform = `scaleX(${Math.max(0, (f.guardMeter || 0) / (f.maxGuard || 100))})`;
      hud.hpn[i].textContent = Math.ceil(f.hp).toString().padStart(4, '0');
      hud.kin[i].textContent = Math.ceil(f.ki).toString().padStart(3, '0');
      hud.lock[i].textContent = f.lockOnTarget ? 'LOCKED' : 'LOCK';
      hud.lock[i].style.opacity = f.lockOnTarget ? '1' : '0.4';
    }
    hud.timer.textContent = String(Math.max(0, Math.ceil(timeLeft))).padStart(2, '0');
  }

  function updateCombo(side, n) {
    const el = comboEls[side];
    if (!el) return;
    if (n >= 2) {
      el.querySelector('.n').textContent = n;
      if (el.style.display !== 'block') el.style.display = 'block';
      // retrigger the pop animation on each new hit
      el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
    } else if (el.style.display !== 'none') {
      el.style.display = 'none';
    }
  }

  // Floating combat text (damage numbers, BLOCK, PARRY!) at a screen position
  function floatText(text, x, y, opts = {}) {
    const el = document.createElement('div');
    el.className = 'dmg-num' + (opts.big ? ' big' : '') + (opts.block ? ' block' : '') + (opts.parry ? ' parry' : '');
    el.textContent = text;
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    ui.appendChild(el);
    setTimeout(() => el.remove(), 850);
  }

  function moveListHTML(fighters) {
    return fighters.map((f, i) => {
      const a = f.def.abilities;
      const col = f.def.colors.aura.toString(16).padStart(6, '0');
      return `<div class="ml-col">
        <div class="ml-name" style="color:#${col}">${f.def.name} <span class="ml-badge">${i === 0 ? 'P1' : 'P2'}</span></div>
        <div class="ml-row"><span>SPECIAL</span><b>${a.special.name}</b></div>
        <div class="ml-row"><span>ULTIMATE</span><b>${a.ultimate.name}</b></div>
      </div>`;
    }).join('');
  }

  function showPause(fighters, onResume, onQuit) {
    hidePause();
    pauseEl = document.createElement('div');
    pauseEl.className = 'pause-overlay';
    pauseEl.innerHTML = `
      <div class="pause-card">
        <div class="pause-title">PAUSED</div>
        <div class="pause-moves">${moveListHTML(fighters)}</div>
        <div class="pause-keys">
          <div class="ml-row"><span>MOVE</span><b>WASD / Stick</b></div>
          <div class="ml-row"><span>FLY · JUMP</span><b>SPACE / A</b></div>
          <div class="ml-row"><span>DASH</span><b>SHIFT / B</b></div>
          <div class="ml-row"><span>PUNCH · HEAVY</span><b>J · K / X · Y</b></div>
          <div class="ml-row"><span>KI · SPECIAL · ULT</span><b>L · U · I</b></div>
          <div class="ml-row"><span>GUARD</span><b>Q / LB</b></div>
          <div class="ml-row"><span>THROW (beats block)</span><b>G / Numpad 6</b></div>
          <div class="ml-row"><span>TRANSFORM (ult ≥ 50)</span><b>T / Numpad 8</b></div>
          <div class="ml-row"><span>BURST (escape combo)</span><b>hold Q + tap SHIFT</b></div>
          <div class="ml-row"><span>LOCK-ON</span><b>TAB</b></div>
        </div>
        <div class="pause-keys">
          <div class="pc-title">COMBOS</div>
          <div class="ml-row"><span>Auto string</span><b>J · J · J</b></div>
          <div class="ml-row"><span>Launcher → juggle</span><b>J J K → SPACE → J J K</b></div>
          <div class="ml-row"><span>Air spike (slam down)</span><b>(airborne) K</b></div>
          <div class="ml-row"><span>Dash attack</span><b>SHIFT → J / K</b></div>
        </div>
        <div class="pause-acts">
          <button class="primary" id="pResume">RESUME</button>
          <button id="pQuit">QUIT TO MENU</button>
        </div>
      </div>`;
    ui.appendChild(pauseEl);
    pauseEl.querySelector('#pResume').addEventListener('click', onResume);
    pauseEl.querySelector('#pQuit').addEventListener('click', onQuit);
  }

  function hidePause() {
    if (pauseEl) { pauseEl.remove(); pauseEl = null; }
  }

  function banner(text, kind = 'fight', duration = 1200) {
    const b = document.createElement('div');
    b.className = `banner ${kind}`;
    b.textContent = text;
    ui.appendChild(b);
    setTimeout(() => b.remove(), duration);
  }

  function showVictory(winner, onAgain, onMenu) {
    const v = document.createElement('div');
    v.className = 'victory';
    const c = winner ? winner.def.colors.aura.toString(16).padStart(6, '0') : 'ffffff';
    v.innerHTML = `
      <div class="label">${winner ? 'WINNER' : 'DRAW'}</div>
      <div class="winner" style="color:#${c}">${winner ? winner.def.name : '—'}</div>
      <div class="sub">${winner ? winner.def.title.toUpperCase() : ''}</div>
      <div class="acts">
        <button class="primary" id="vAgain">REMATCH</button>
        <button id="vRoster">CHARACTER SELECT</button>
        <button id="vMenu">MAIN MENU</button>
      </div>
    `;
    ui.appendChild(v);
    v.querySelector('#vAgain').addEventListener('click', () => { v.remove(); onAgain('rematch'); });
    v.querySelector('#vRoster').addEventListener('click', () => { v.remove(); onAgain('roster'); });
    v.querySelector('#vMenu').addEventListener('click', () => { v.remove(); onMenu(); });
  }

  return { showTitle, showCharacterSelect, buildHUD, updateHUD, banner, showVictory, clear,
    updateCombo, floatText, showPause, hidePause };
})();
