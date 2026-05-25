// Astral Clash — Fighter class (state, physics, animation, combat)

class Fighter {
  constructor(scene, def, options) {
    this.scene = scene;
    this.def = def;
    this.id = options.id;
    this.team = options.team; // 1 or 2
    this.color = options.color;

    this.rig = ModelBuilder.build(def);
    this.root = this.rig.root;
    this.root.position.copy(options.position);
    this.root.rotation.y = options.facing || 0;
    scene.add(this.root);

    // Movement
    this.velocity = new THREE.Vector3();
    this.position = this.root.position;
    this.facingY = options.facing || 0;
    this.targetFacingY = this.facingY;
    this.grounded = true;
    this.flying = false;

    // Stats
    this.maxHp = 1000;
    this.hp = 1000;
    this.maxKi = 100;
    this.ki = 50;
    this.ult = 0;
    this.maxUlt = 100;

    // Combat state
    this.alive = true;
    this.action = 'idle'; // idle, walk, fly, dash, attack, kiblast, beam, charge, hit, ko
    this.actionTime = 0;
    this.actionLock = 0; // remaining duration unable to start a new action
    this.hitlag = 0;
    this.hitstun = 0;
    this.invuln = 0;

    // Lock-on
    this.lockOnTarget = null;

    // Animation
    this.animTime = 0;
    this.walkPhase = 0;

    // Combo / charge
    this.comboStep = 0;
    this.comboTimer = 0;
    this.dashAttackWindow = 0; // brief window after a dash to perform a lunging strike
    this.beamActive = null;
    this.chargeOrb = null;
    this.chargeKind = null;
    this.chargeTime = 0;

    // Cooldowns
    this.cd = { kiblast: 0, special: 0, ult: 0, dash: 0 };

    // Defense
    this.guarding = false;
    this.guardTime = 0;        // seconds the guard has been held (for the parry window)
    this.maxGuard = 100;
    this.guardMeter = 100;
    this.blockStun = 0;
    // Combo damage scaling (tracked on the receiver)
    this.recvCombo = 0;
    this.recvComboT = 0;

    // Transform / power-up state
    this.transformed = false;
    this.transformTimer = 0;
    this.powerMul = 1;
    this.speedMul = 1;
    this.kiRegenMul = 1;
    // Throw + beam-clash mash
    this.clashMash = 0;
  }

  center() {
    return this.position.clone().add(new THREE.Vector3(0, 1.4, 0));
  }

  handsPosition() {
    // forward of chest
    const fwd = new THREE.Vector3(0, 0, 1).applyEuler(new THREE.Euler(0, this.facingY, 0));
    return this.position.clone().add(new THREE.Vector3(0, 1.5, 0)).addScaledVector(fwd, 0.9);
  }

  forward() {
    return new THREE.Vector3(0, 0, 1).applyEuler(new THREE.Euler(0, this.facingY, 0));
  }

  toTarget() {
    if (!this.lockOnTarget || !this.lockOnTarget.alive) return null;
    return this.lockOnTarget.center().clone().sub(this.center());
  }

  // ------------- Input handling -------------
  applyInput(input, dt) {
    if (!this.alive) return;
    // Combo breaker — spend ki to burst out of a combo while stunned
    if (this.hitstun > 0) {
      if (input.burstPressed && this.ki >= 50 && this.recvCombo > 0) { this.doBurst(); return; }
      this.hitstun -= dt;
      return;
    }
    // Transform countdown + clash-mash decay
    if (this.transformed) { this.transformTimer -= dt; if (this.transformTimer <= 0) this.revertTransform(); }
    this.clashMash = Math.max(0, this.clashMash - dt * 4);

    // Reduce cooldowns
    for (const k in this.cd) this.cd[k] = Math.max(0, this.cd[k] - dt);
    this.actionLock = Math.max(0, this.actionLock - dt);
    this.invuln = Math.max(0, this.invuln - dt);
    this.blockStun = Math.max(0, this.blockStun - dt);
    this.dashAttackWindow = Math.max(0, this.dashAttackWindow - dt);
    this.comboTimer = Math.max(0, this.comboTimer - dt);
    if (this.comboTimer <= 0) this.comboStep = 0;

    // Guard (hold block) — only while grounded and not committed to an action
    const wantGuard = !!input.blockHeld && this.grounded && this.actionLock <= 0 && this.blockStun <= 0;
    if (wantGuard) {
      if (!this.guarding) { this.guarding = true; this.guardTime = 0; }
      else this.guardTime += dt;
    } else {
      this.guarding = false;
    }
    if (!this.guarding) this.guardMeter = Math.min(this.maxGuard, this.guardMeter + dt * 22);

    // Lock-on toggle (edge)
    if (input.lockOnPressed) {
      if (this.lockOnTarget) this.lockOnTarget = null;
      else this.lockOnTarget = input.findTarget(this);
    }
    // Always re-acquire if dead
    if (this.lockOnTarget && !this.lockOnTarget.alive) this.lockOnTarget = null;

    // Face target while locked
    if (this.lockOnTarget) {
      const t = this.toTarget();
      this.targetFacingY = Math.atan2(t.x, t.z);
    }

    // Movement input vector (camera-relative)
    const move = input.move; // {x, y, z} normalized

    // Flight toggle
    if (input.flyPressed) {
      this.flying = !this.flying;
      if (this.flying) this.velocity.y = 4;
    }

    // Apply movement
    const speedBase = (7 + (this.def.stats.speed - 0.5) * 4) * this.speedMul;
    if (this.actionLock <= 0) {
      if (this.flying) {
        // Free movement
        this.velocity.x = move.x * speedBase;
        this.velocity.z = move.z * speedBase;
        // Vertical: pressing up/space = ascend, ctrl/down = descend (input.vert)
        this.velocity.y = (input.vert || 0) * speedBase * 0.7;
      } else {
        this.velocity.x = move.x * speedBase;
        this.velocity.z = move.z * speedBase;
        // jump
        if (input.jumpPressed && this.grounded) {
          this.velocity.y = 10;
          this.grounded = false;
        }
      }

      // Face direction of motion if not locked-on and moving
      if (!this.lockOnTarget && (Math.abs(move.x) > 0.05 || Math.abs(move.z) > 0.05)) {
        this.targetFacingY = Math.atan2(move.x, move.z);
      }
    }

    // Smooth turning
    const dy = this.targetFacingY - this.facingY;
    const wrapped = Math.atan2(Math.sin(dy), Math.cos(dy));
    this.facingY += wrapped * Math.min(1, dt * 12);

    // While guarding: plant in place, no dash/attacks (kept facing the target above)
    if (this.guarding) {
      this.action = 'guard';
      this.velocity.x *= Math.pow(0.0001, dt);
      this.velocity.z *= Math.pow(0.0001, dt);
      this.ki = Math.min(this.maxKi, this.ki + dt * 8);
      return;
    }

    // Dash
    if (input.dashPressed && this.cd.dash <= 0 && this.actionLock <= 0) {
      this.dash(move);
    }

    // Attacks
    if (this.actionLock <= 0) {
      if (input.transformPressed && this.canTransform()) this.transform();
      else if (input.throwPressed) this.throwAttempt();
      else if (input.lightPressed) this.attackLight();
      else if (input.heavyPressed) this.attackHeavy();
      else if (input.kiPressed && this.cd.kiblast <= 0 && this.ki >= 12) this.fireKiBlast();
      else if (input.specialPressed && this.cd.special <= 0 && this.ki >= this.def.abilities.special.cost) this.useSpecial();
      else if (input.ultPressed && this.ult >= this.maxUlt && this.ki >= 50) this.useUltimate();
    }

    // Regen ki when not actively attacking (transform boosts regen)
    const regen = (this.action === 'idle' || this.action === 'walk' || this.action === 'fly') ? 14 : 5;
    this.ki = Math.min(this.maxKi, this.ki + dt * regen * this.kiRegenMul);
  }

  canTransform() { return !!this.def.transform && !this.transformed && this.ult >= 50; }

  // ------------- Physics step -------------
  step(dt, others) {
    if (!this.alive) {
      this.animTime += dt;
      // Slow descend after KO
      this.position.addScaledVector(this.velocity, dt);
      this.velocity.y -= 16 * dt;
      if (this.position.y < 0) { this.position.y = 0; this.velocity.set(0, 0, 0); }
      this.animate(dt);
      return;
    }

    // Apply gravity if not flying
    if (!this.flying) {
      this.velocity.y -= 22 * dt;
    } else {
      this.velocity.y *= Math.pow(0.001, dt); // gentle damping
      this.velocity.y += 0; // no gravity
    }

    this.position.addScaledVector(this.velocity, dt);

    // Ground at y=0 (top of arena disc)
    if (this.position.y <= 0) {
      this.position.y = 0;
      if (!this.flying) {
        if (!this.grounded && this.velocity.y < -2) {
          // Land puff could go here
        }
        this.velocity.y = 0;
        this.grounded = true;
      }
    } else {
      this.grounded = false;
    }

    // Clamp to arena bounds — soft pushback if too far horizontally
    const horiz = Math.hypot(this.position.x, this.position.z);
    const maxR = 38;
    if (horiz > maxR) {
      // Hard clamp position and reverse velocity
      const nx = this.position.x / horiz;
      const nz = this.position.z / horiz;
      this.position.x = nx * maxR;
      this.position.z = nz * maxR;
      // Bounce velocity inward
      const vDotN = this.velocity.x * nx + this.velocity.z * nz;
      if (vDotN > 0) {
        this.velocity.x -= vDotN * nx * 1.4;
        this.velocity.z -= vDotN * nz * 1.4;
      }
    }

    // Horizontal damping when not actively moving (during attacks, hitstun etc)
    if (this.actionLock > 0) {
      this.velocity.x *= Math.pow(0.02, dt);
      this.velocity.z *= Math.pow(0.02, dt);
    }
    // Vertical bounds
    if (this.position.y > 60) {
      this.position.y = 60; if (this.velocity.y > 0) this.velocity.y = 0;
    }
    if (this.position.y < -40) {
      // Out of arena: KO
      this.hp = 0;
      this.onKO();
    }

    // Push apart from other fighters
    for (const o of others) {
      if (o === this) continue;
      const d = this.position.distanceTo(o.position);
      const minD = 1.6;
      if (d > 0 && d < minD) {
        const push = (minD - d) * 8 * dt;
        const dir = this.position.clone().sub(o.position).normalize();
        this.position.addScaledVector(dir, push);
      }
    }

    // Compute action label
    const sp = Math.hypot(this.velocity.x, this.velocity.z);
    if (this.actionLock <= 0) {
      if (this.guarding) this.action = 'guard';
      else if (this.flying) this.action = 'fly';
      else if (sp > 0.5) this.action = 'walk';
      else this.action = 'idle';
    }

    // Combo-scaling window decay
    this.recvComboT = Math.max(0, this.recvComboT - dt);
    if (this.recvComboT <= 0) this.recvCombo = 0;

    this.actionTime += dt;
    this.animate(dt);

    // Aura intensity from ki
    const fillFrac = this.ki / this.maxKi;
    let intensity = 0.3 + fillFrac * 0.7;
    if (this.action === 'beam' || this.action === 'charge') intensity = 1.4;
    if (this.ult >= this.maxUlt) intensity = Math.max(intensity, 1.0);
    if (this.transformed) intensity = Math.max(intensity, 1.35);
    this.rig.auraMat.uniforms.uIntensity.value += (intensity - this.rig.auraMat.uniforms.uIntensity.value) * Math.min(1, dt * 6);
    this.rig.auraMat.uniforms.uTime.value += dt;
  }

  // ------------- Animation -------------
  animate(dt) {
    // Rigged GLB models play skeletal clips via the mixer instead of posing primitives
    if (this.rig.isGLB) { this._animateGLB(dt); return; }
    this.animTime += dt;
    const t = this.animTime;
    const r = this.rig;
    this.root.rotation.y = this.facingY;

    // Reset to base pose
    r.armL.upperPivot.rotation.set(0.05, 0, -0.18);
    r.armR.upperPivot.rotation.set(0.05, 0, 0.18);
    r.armL.lowerPivot.rotation.set(-0.3, 0, 0);
    r.armR.lowerPivot.rotation.set(-0.3, 0, 0);
    r.legL.upperPivot.rotation.set(0, 0, 0.04);
    r.legR.upperPivot.rotation.set(0, 0, -0.04);
    r.legL.kneePivot.rotation.set(0.1, 0, 0);
    r.legR.kneePivot.rotation.set(0.1, 0, 0);
    r.headGroup.rotation.set(0, 0, 0);
    r.body.position.set(0, 0, 0);
    r.body.rotation.set(0, 0, 0);

    // Look at lock-on slightly
    if (this.lockOnTarget) {
      const t2 = this.toTarget();
      const local = new THREE.Vector3().copy(t2).applyEuler(new THREE.Euler(0, -this.facingY, 0));
      r.headGroup.rotation.y = Math.max(-0.5, Math.min(0.5, Math.atan2(local.x, local.z) * 0.6));
      r.headGroup.rotation.x = Math.max(-0.4, Math.min(0.4, -Math.atan2(local.y, Math.hypot(local.x, local.z)) * 0.6));
    }

    if (!this.alive) {
      // Crumpled
      r.body.rotation.x = -1.0; r.body.position.y = -0.6;
      r.armL.upperPivot.rotation.z = -1.4;
      r.armR.upperPivot.rotation.z = 1.4;
      r.armL.upperPivot.rotation.x = 0.8;
      r.armR.upperPivot.rotation.x = 0.8;
      return;
    }

    switch (this.action) {
      case 'idle': {
        // Breath bob
        const bob = Math.sin(t * 1.6) * 0.04;
        r.body.position.y = bob;
        // Subtle arm sway
        r.armL.upperPivot.rotation.x = 0.05 + Math.sin(t * 1.6) * 0.05;
        r.armR.upperPivot.rotation.x = 0.05 - Math.sin(t * 1.6) * 0.05;
        break;
      }
      case 'walk': {
        // Run cycle
        this.walkPhase += dt * 9;
        const p = this.walkPhase;
        r.legL.upperPivot.rotation.x = Math.sin(p) * 0.8;
        r.legR.upperPivot.rotation.x = -Math.sin(p) * 0.8;
        r.legL.kneePivot.rotation.x = Math.max(0, Math.cos(p)) * 0.7 + 0.1;
        r.legR.kneePivot.rotation.x = Math.max(0, -Math.cos(p)) * 0.7 + 0.1;
        r.armL.upperPivot.rotation.x = -Math.sin(p) * 0.6 + 0.1;
        r.armR.upperPivot.rotation.x = Math.sin(p) * 0.6 + 0.1;
        r.armL.lowerPivot.rotation.x = -0.6;
        r.armR.lowerPivot.rotation.x = -0.6;
        r.body.position.y = Math.abs(Math.sin(p)) * 0.08;
        // Slight torso twist
        r.body.rotation.y = -Math.sin(p) * 0.15;
        break;
      }
      case 'fly': {
        // Superman pose-ish — lean forward, arms back
        r.body.rotation.x = -0.35;
        r.body.position.y = 0.2 + Math.sin(t * 4) * 0.05;
        r.armL.upperPivot.rotation.x = 0.8;
        r.armR.upperPivot.rotation.x = 0.8;
        r.armL.upperPivot.rotation.z = -0.6;
        r.armR.upperPivot.rotation.z = 0.6;
        r.armL.lowerPivot.rotation.x = 0.0;
        r.armR.lowerPivot.rotation.x = 0.0;
        // Legs trail
        r.legL.upperPivot.rotation.x = 0.4;
        r.legR.upperPivot.rotation.x = 0.4;
        r.legL.kneePivot.rotation.x = 0.4;
        r.legR.kneePivot.rotation.x = 0.4;
        break;
      }
      case 'dash': {
        r.body.rotation.x = -0.5;
        r.armL.upperPivot.rotation.x = 1.2;
        r.armR.upperPivot.rotation.x = 1.2;
        r.armL.upperPivot.rotation.z = -0.3;
        r.armR.upperPivot.rotation.z = 0.3;
        break;
      }
      case 'attack': {
        const u = Math.min(1, this.actionTime / 0.32);
        const swing = Math.sin(u * Math.PI);
        if (this.comboStep % 2 === 0) {
          // Right hook
          r.armR.upperPivot.rotation.x = -0.5 + swing * 1.6;
          r.armR.upperPivot.rotation.z = 0.3 - swing * 0.8;
          r.armR.lowerPivot.rotation.x = -0.3 - swing * 1.0;
          r.body.rotation.y = -swing * 0.5;
        } else {
          // Left hook
          r.armL.upperPivot.rotation.x = -0.5 + swing * 1.6;
          r.armL.upperPivot.rotation.z = -0.3 + swing * 0.8;
          r.armL.lowerPivot.rotation.x = -0.3 - swing * 1.0;
          r.body.rotation.y = swing * 0.5;
        }
        break;
      }
      case 'heavyAttack': {
        const u = Math.min(1, this.actionTime / 0.52);
        const swing = Math.sin(u * Math.PI);
        // Big double smash from above
        r.armL.upperPivot.rotation.x = -1.6 + swing * 2.8;
        r.armR.upperPivot.rotation.x = -1.6 + swing * 2.8;
        r.armL.upperPivot.rotation.z = -0.3;
        r.armR.upperPivot.rotation.z = 0.3;
        r.body.rotation.x = -0.3 + swing * 0.6;
        r.body.position.y = -swing * 0.25;
        break;
      }
      case 'kiblast': {
        // Quick palm-out
        const u = Math.min(1, this.actionTime / 0.28);
        const k = Math.sin(u * Math.PI);
        r.armR.upperPivot.rotation.x = -1.6;
        r.armR.upperPivot.rotation.z = 0.2;
        r.armR.lowerPivot.rotation.x = 0.1 + k * 0.0;
        r.body.rotation.y = -k * 0.15;
        break;
      }
      case 'beam':
      case 'charge': {
        // Two-hand charge / fire
        r.armL.upperPivot.rotation.x = -1.5;
        r.armR.upperPivot.rotation.x = -1.5;
        r.armL.upperPivot.rotation.z = -0.6;
        r.armR.upperPivot.rotation.z = 0.6;
        r.armL.lowerPivot.rotation.x = -0.5;
        r.armR.lowerPivot.rotation.x = -0.5;
        r.body.rotation.x = -0.15;
        break;
      }
      case 'hit': {
        const u = Math.min(1, this.actionTime / 0.4);
        const f = 1 - u;
        r.body.rotation.x = 0.4 * f;
        r.armL.upperPivot.rotation.x = 0.6 * f;
        r.armR.upperPivot.rotation.x = 0.6 * f;
        break;
      }
      case 'guard': {
        // Braced defensive stance — forearms crossed in front
        const tremble = Math.sin(t * 30) * 0.02;
        r.body.rotation.x = 0.12;
        r.armL.upperPivot.rotation.set(-0.55, 0, -0.45);
        r.armR.upperPivot.rotation.set(-0.55, 0, 0.45);
        r.armL.lowerPivot.rotation.x = -1.55 + tremble;
        r.armR.lowerPivot.rotation.x = -1.55 - tremble;
        r.legL.kneePivot.rotation.x = 0.35;
        r.legR.kneePivot.rotation.x = 0.35;
        r.body.position.y = -0.06;
        break;
      }
      case 'ultimate': {
        const u = Math.min(1, this.actionTime / 0.6);
        const k = Math.sin(u * Math.PI);
        // Arms thrown wide, head up
        r.armL.upperPivot.rotation.x = -2.0 * k;
        r.armR.upperPivot.rotation.x = -2.0 * k;
        r.armL.upperPivot.rotation.z = -1.0 * k;
        r.armR.upperPivot.rotation.z = 1.0 * k;
        r.body.rotation.x = -0.4 * k;
        break;
      }
      case 'uppercut': {
        // Rising one-arm launcher
        const u = Math.min(1, this.actionTime / 0.5);
        const s = Math.sin(u * Math.PI);
        r.armR.upperPivot.rotation.x = 0.5 - s * 2.7;
        r.armR.upperPivot.rotation.z = 0.15;
        r.armR.lowerPivot.rotation.x = -0.2;
        r.armL.upperPivot.rotation.x = 0.3;
        r.body.rotation.x = -s * 0.3;
        r.body.position.y = s * 0.18;
        break;
      }
      case 'spike': {
        // Two-hand overhead slam (air)
        const u = Math.min(1, this.actionTime / 0.45);
        const s = Math.sin(u * Math.PI);
        r.armL.upperPivot.rotation.x = -2.5 + s * 3.4;
        r.armR.upperPivot.rotation.x = -2.5 + s * 3.4;
        r.armL.upperPivot.rotation.z = -0.2;
        r.armR.upperPivot.rotation.z = 0.2;
        r.body.rotation.x = 0.15 + s * 0.5;
        break;
      }
      case 'dashAttack': {
        // Forward shoulder/elbow thrust
        const u = Math.min(1, this.actionTime / 0.32);
        const s = Math.sin(u * Math.PI);
        r.body.rotation.x = -0.4;
        r.armR.upperPivot.rotation.x = -1.0 - s * 0.9;
        r.armR.lowerPivot.rotation.x = -0.2;
        r.armL.upperPivot.rotation.x = 0.7;
        r.body.position.y = -0.05;
        break;
      }
      case 'throw': {
        // Lunge grab then twist-toss
        const u = Math.min(1, this.actionTime / 0.5);
        const s = Math.sin(u * Math.PI);
        r.armL.upperPivot.rotation.x = -1.3 * s;
        r.armR.upperPivot.rotation.x = -1.3 * s;
        r.armL.upperPivot.rotation.z = -0.35;
        r.armR.upperPivot.rotation.z = 0.35;
        r.body.rotation.y = s * 0.7;
        r.body.rotation.x = -0.1;
        break;
      }
    }
  }

  // Drive a rigged GLB: procedural bone posing, or crossfade the file's clips
  _animateGLB(dt) {
    const rig = this.rig;
    this.root.rotation.y = this.facingY;
    const action = this.alive ? this.action : 'ko';
    if (rig.proceduralGLB) {
      this.animTime += dt;
      rig.pose(action, this.animTime, this.actionTime, this.comboStep);
      return;
    }
    const clip = rig.clipFor(action);
    if (clip !== rig.currentClip) { rig.play(clip, 0.16); rig.currentClip = clip; }
    if (rig.mixer) rig.mixer.update(dt);
  }

  // ------------- Actions -------------
  dash(move) {
    let dir = new THREE.Vector3(move.x, 0, move.z);
    if (dir.lengthSq() < 0.01) dir.copy(this.forward());
    dir.normalize();
    this.velocity.x = dir.x * 28;
    this.velocity.z = dir.z * 28;
    if (this.flying) this.velocity.y = 0;
    this.cd.dash = 0.55;
    this.invuln = 0.18;
    this.actionLock = 0.18;
    this.dashAttackWindow = 0.45; // press light/heavy now for a lunging dash attack
    this.action = 'dash';
    this.actionTime = 0;
    // dash trail
    VFX.spawnDashTrail(this.scene, this.center(), this.def.colors.glow);
  }

  // Slide toward the locked target so strikes connect
  _lungeToTarget(maxDist, speed) {
    const tgt = this.lockOnTarget;
    if (!tgt) return;
    const d = tgt.position.clone().sub(this.position);
    const dist = d.length();
    if (dist > 2.0 && dist < maxDist) {
      d.normalize();
      this.velocity.x = d.x * speed;
      this.velocity.z = d.z * speed;
    }
  }

  attackLight() {
    // Lunging dash attack out of a dash
    if (this.dashAttackWindow > 0) { this.dashAttack(false); return; }

    this.comboStep = this.comboStep + 1;
    this.comboTimer = 0.8;
    this.actionTime = 0;
    this.action = 'attack';

    if (!this.grounded) {
      // Air rekka — quick juggles that keep the foe afloat
      this.actionLock = 0.26;
      const dmg = 30 + (this.comboStep % 3) * 4;
      setTimeout(() => this.checkMeleeHit(dmg, 2.0, 4, { juggle: true }), 90);
      this._lungeToTarget(11, 12);
      return;
    }

    // Ground string — 3-hit auto-combo (jab → cross → hook); the 3rd nudges them back
    const step = (this.comboStep - 1) % 3;
    this.actionLock = step === 2 ? 0.34 : 0.28;
    const dmg = [34, 40, 48][step];
    const knock = step === 2 ? 7 : 3.5;
    setTimeout(() => this.checkMeleeHit(dmg, 1.9, knock), 110);
    this.ult = Math.min(this.maxUlt, this.ult + 1.5);
    this._lungeToTarget(12, 14);
  }

  attackHeavy() {
    // Lunging dash attack out of a dash
    if (this.dashAttackWindow > 0) { this.dashAttack(true); return; }

    this.actionTime = 0;
    this.comboTimer = 0.8; // keep the chain alive into the launcher
    this.ult = Math.min(this.maxUlt, this.ult + 4);

    if (!this.grounded) {
      // Air spike — slam the foe toward the ground
      this.action = 'spike';
      this.actionLock = 0.5;
      this.velocity.y = Math.min(this.velocity.y, -6);
      setTimeout(() => this.checkMeleeHit(80, 2.4, 8, { spike: true }), 200);
      this._lungeToTarget(12, 12);
      return;
    }

    // Grounded launcher — pops the foe up and hops you after them for a juggle
    this.action = 'uppercut';
    this.actionLock = 0.5;
    setTimeout(() => {
      this.checkMeleeHit(62, 2.2, 5, { launch: true });
      if (!this.flying) { this.velocity.y = 9; this.grounded = false; }
    }, 220);
    this._lungeToTarget(13, 16);
  }

  dashAttack(heavy) {
    this.dashAttackWindow = 0;
    this.action = 'dashAttack';
    this.actionTime = 0;
    this.actionLock = heavy ? 0.4 : 0.3;
    const f = this.forward();
    this.velocity.x = f.x * 22;
    this.velocity.z = f.z * 22;
    setTimeout(() => this.checkMeleeHit(heavy ? 70 : 50, 2.2, heavy ? 14 : 9), 90);
    this.ult = Math.min(this.maxUlt, this.ult + 3);
  }

  fireKiBlast() {
    this.action = 'kiblast';
    this.actionTime = 0;
    this.actionLock = 0.28;
    this.cd.kiblast = 0.32;
    this.ki -= 12;
    this.clashMash += 1; // contributes to a beam/projectile clash
    const dir = this.aimDirection();
    const origin = this.handsPosition();
    VFX.spawnKiBlast(this.scene, origin, dir, this.def.colors.glow, {
      owner: this, damage: 55 * this.powerMul, radius: 0.55, speed: 42,
    });
    this.ult = Math.min(this.maxUlt, this.ult + 2);
  }

  useSpecial() {
    const a = this.def.abilities.special;
    this.ki -= a.cost;
    this.cd.special = 1.2;
    this.ult = Math.min(this.maxUlt, this.ult + 10);
    this.clashMash += 2; // beams/blasts feed a clash struggle

    switch (a.type) {
      case 'beam': {
        this.action = 'beam';
        this.actionTime = 0;
        this.actionLock = 1.1;
        const self = this;
        const beam = VFX.spawnBeam(this.scene, {
          owner: this,
          color: this.def.colors.glow,
          length: a.range || 32,
          radius: 0.8,
          life: 1.0,
          damagePerTick: (a.damage || 7) * this.powerMul,
          tickInterval: 0.16,
          getOrigin: () => self.handsPosition(),
          getDirection: () => self.aimDirection(),
        });
        this.beamActive = beam;
        break;
      }
      case 'kamehameha': {
        // Cup-hands charge, then unleash a thick azure wave (clashes with other beams)
        this.action = 'charge';
        this.actionTime = 0;
        this.actionLock = 1.5;
        const self = this;
        const orb = VFX.spawnChargeOrb(this.scene, () => self.handsPosition(), 0x66ccff);
        if (orb.setProgress) orb.setProgress(1);
        setTimeout(() => {
          if (orb) orb.cancel();
          if (!self.alive) return;
          self.action = 'beam';
          self.actionTime = 0;
          const beam = VFX.spawnBeam(self.scene, {
            owner: self,
            color: 0x4db8ff,
            length: a.range || 42,
            radius: 1.3,
            life: 1.3,
            damagePerTick: (a.damage || 12) * self.powerMul,
            tickInterval: 0.12,
            getOrigin: () => self.handsPosition(),
            getDirection: () => self.aimDirection(),
          });
          self.beamActive = beam;
          self.clashMash += 2;
          if (window.Juice) window.Juice.flash(0.6);
        }, 600);
        break;
      }
      case 'spread': {
        this.action = 'kiblast';
        this.actionTime = 0;
        this.actionLock = 0.5;
        const count = a.count || 5;
        const baseDir = this.aimDirection();
        const origin = this.handsPosition();
        for (let i = 0; i < count; i++) {
          const ang = (i - (count - 1) / 2) * 0.16;
          const dir = baseDir.clone().applyEuler(new THREE.Euler(0, ang, 0));
          VFX.spawnKiBlast(this.scene, origin, dir, this.def.colors.glow, {
            owner: this, damage: 32 * this.powerMul, radius: 0.4, speed: 46,
          });
        }
        break;
      }
      case 'heavy-blast': {
        this.action = 'beam';
        this.actionTime = 0;
        this.actionLock = 0.7;
        const origin = this.handsPosition();
        const dir = this.aimDirection();
        VFX.spawnKiBlast(this.scene, origin, dir, this.def.colors.glow, {
          owner: this, damage: (a.damage || 110) * this.powerMul, radius: 1.2, speed: 28,
        });
        break;
      }
      case 'teleport-melee': {
        // Teleport behind target
        const tgt = this.lockOnTarget || this.nearestEnemy();
        if (tgt) {
          const back = new THREE.Vector3(0, 0, -2.4).applyEuler(new THREE.Euler(0, tgt.facingY, 0));
          this.position.copy(tgt.position).add(back);
          this.position.y = Math.max(this.position.y, 0);
          this.targetFacingY = tgt.facingY;
          this.facingY = tgt.facingY;
          // flash teleport
          VFX.spawnHitSpark(this.scene, this.center(), this.def.colors.glow, 2);
          setTimeout(() => this.checkMeleeHit(a.damage || 90, 2.6, 18), 60);
          this.action = 'heavyAttack';
          this.actionTime = 0;
          this.actionLock = 0.55;
        }
        break;
      }
    }
  }

  useUltimate() {
    const a = this.def.abilities.ultimate;
    this.ult = 0;
    this.ki = Math.max(0, this.ki - 40);
    this.cd.ult = 8.0;
    this.action = 'ultimate';
    this.actionTime = 0;
    this.actionLock = 1.1;
    this.invuln = 0.7;

    const self = this;
    setTimeout(() => {
      const target = self.lockOnTarget || self.nearestEnemy();
      let pos;
      if (a.type === 'aoe-slam') {
        // Slam at target location
        pos = target ? target.center().clone() : self.center().clone().addScaledVector(self.forward(), 6);
        // dramatic upward jolt
        self.velocity.y = 6;
      } else if (a.type === 'orb-grow') {
        pos = target ? target.center().clone() : self.center().clone().addScaledVector(self.forward(), 8);
      } else {
        pos = self.center().clone();
      }
      VFX.spawnAOEBurst(self.scene, pos, self.def.colors.glow, {
        owner: self, damage: (a.damage || 240) * self.powerMul, maxR: 16, life: 1.1,
      });
    }, 600);
  }

  // ------------- Transform (power-up) -------------
  transform() {
    const t = this.def.transform;
    if (!t) return;
    this.ult = Math.max(0, this.ult - 50);
    this.transformed = true;
    this.transformTimer = t.duration || 18;
    this.powerMul = t.powerMul || 1.3;
    this.speedMul = t.speedMul || 1.12;
    this.kiRegenMul = t.kiRegenMul || 1.5;
    this.invuln = Math.max(this.invuln, 0.6);
    // recolor aura + hair, swell the aura
    const u = this.rig.auraMat.uniforms;
    u.uColor.value.set(t.aura); u.uInner.value.set(t.auraInner);
    this._setHairColor(t.hairCol);
    this.rig.aura.scale.set(1.32, 1.92, 1.32);
    VFX.spawnHitSpark(this.scene, this.center(), t.aura, 2.6);
    if (window.Juice) window.Juice.flash(1.1, this.center());
  }

  revertTransform() {
    this.transformed = false;
    this.transformTimer = 0;
    this.powerMul = 1; this.speedMul = 1; this.kiRegenMul = 1;
    const c = this.def.colors;
    const u = this.rig.auraMat.uniforms;
    u.uColor.value.set(c.aura); u.uInner.value.set(c.auraInner);
    this._setHairColor(c.hairCol);
    this.rig.aura.scale.set(1.1, 1.6, 1.1);
  }

  _setHairColor(col) {
    if (!this.rig.hair) return;
    this.rig.hair.traverse(o => {
      if (o.isMesh && o.material && o.material.userData && o.material.userData.isHair) {
        o.material.color.set(col);
      }
    });
  }

  // ------------- Throw (beats block) -------------
  throwAttempt() {
    this.action = 'throw';
    this.actionTime = 0;
    this.actionLock = 0.5;
    setTimeout(() => this._resolveThrow(), 150);
    this._lungeToTarget(4, 8);
  }

  _resolveThrow() {
    const fwd = this.forward();
    for (const o of (this.scene.userData.fighters || [])) {
      if (o === this || !o.alive) continue;
      const rel = o.center().clone().sub(this.center());
      const dist = rel.length();
      if (dist > 2.7) continue;
      if (rel.normalize().dot(fwd) < 0.0 && dist > 1.5) continue; // must be in front
      // Throw tech — both grabbing at once: push apart, no damage
      if (o.action === 'throw' && o.actionTime < 0.32) {
        this.velocity.addScaledVector(fwd, -7);
        o.velocity.addScaledVector(fwd, 7);
        VFX.spawnHitSpark(this.scene, o.center().clone(), 0xffffff, 1.2);
        if (window.Juice) window.Juice.tech({ worldPos: o.center().clone() });
        return;
      }
      o.takeThrow({ damage: 75 * this.powerMul, source: this, dir: fwd });
      return;
    }
  }

  takeThrow({ damage, source, dir }) {
    if (!this.alive || this.invuln > 0) return;
    this.guarding = false; // throws ignore guard entirely
    this.recvCombo = this.recvComboT > 0 ? this.recvCombo + 1 : 1;
    this.recvComboT = 1.3;
    const scaled = damage * Math.max(0.5, 1 - (this.recvCombo - 1) * 0.06);
    this.hp = Math.max(0, this.hp - scaled);
    this.velocity.set(dir.x * 16, 9, dir.z * 16);
    this.grounded = false;
    this.hitstun = 0.6; this.actionLock = 0.6;
    this.action = 'hit'; this.actionTime = 0;
    if (this.beamActive) { this.beamActive.dead = true; this.beamActive = null; }
    if (source) source.ult = Math.min(source.maxUlt, source.ult + scaled * 0.06);
    if (window.Juice) window.Juice.hit({ attacker: source, target: this, damage: scaled, worldPos: this.center(), big: false });
    if (this.hp <= 0) this.onKO();
  }

  // ------------- Combo breaker (burst) -------------
  doBurst() {
    this.ki = Math.max(0, this.ki - 50);
    this.hitstun = 0; this.recvCombo = 0; this.recvComboT = 0;
    this.invuln = 0.7; this.actionLock = 0.25;
    this.action = 'dash'; this.actionTime = 0;
    this.velocity.set(0, this.flying ? 0 : 6, 0);
    // Shove nearby foes off
    for (const o of (this.scene.userData.fighters || [])) {
      if (o === this || !o.alive) continue;
      const rel = o.center().clone().sub(this.center());
      if (rel.length() < 4.5) {
        const d = rel.normalize();
        o.velocity.addScaledVector(d, 14); o.velocity.y += 4;
        o.hitstun = Math.max(o.hitstun, 0.25); o.actionLock = Math.max(o.actionLock, 0.25);
        o.action = 'hit'; o.actionTime = 0;
      }
    }
    VFX.spawnHitSpark(this.scene, this.center(), this.def.colors.glow, 2.6);
    if (window.Juice) window.Juice.flash(0.9, this.center());
  }

  aimDirection() {
    if (this.lockOnTarget) {
      return this.lockOnTarget.center().clone().sub(this.handsPosition()).normalize();
    }
    return this.forward();
  }

  nearestEnemy() { return this.scene.userData.fighters.find(f => f !== this && f.alive); }

  checkMeleeHit(damage, range, knock, opts = {}) {
    damage *= this.powerMul; // transform amplifies all strikes
    const others = this.scene.userData.fighters || [];
    for (const o of others) {
      if (o === this || !o.alive) continue;
      const fwd = this.forward();
      const rel = o.center().clone().sub(this.center());
      const dist = rel.length();
      if (dist > range) continue;
      // require enemy roughly in front (or full range if very close)
      const ang = rel.normalize().dot(fwd);
      if (ang < 0.3 && dist > 1.5) continue;
      let kb;
      if (opts.launch) kb = fwd.clone().multiplyScalar(knock * 0.4).setY(0);
      else if (opts.spike) kb = fwd.clone().multiplyScalar(knock * 0.3).setY(0);
      else if (opts.juggle) kb = fwd.clone().multiplyScalar(knock * 0.5).setY(2);
      else kb = fwd.clone().multiplyScalar(knock).setY(knock * 0.3);
      o.takeHit({ damage, knockback: kb, source: this, color: this.def.colors.glow, launch: opts.launch, spike: opts.spike });
      VFX.spawnHitSpark(this.scene, o.center().clone(), this.def.colors.glow, (opts.launch || opts.spike) ? 1.4 : 1.0);
    }
  }

  takeHit({ damage, knockback, source, color, unblockable, launch, spike }) {
    if (!this.alive || this.invuln > 0) return;
    const here = this.center();

    // Perfect parry — guard within the parry window negates the hit and staggers the attacker
    if (this.guarding && !unblockable && this.guardTime <= 0.16) {
      this.ki = Math.min(this.maxKi, this.ki + 18);
      this.ult = Math.min(this.maxUlt, this.ult + 8);
      this.guardMeter = this.maxGuard;
      if (source) { source.hitstun = 0.5; source.actionLock = 0.5; source.action = 'hit'; source.actionTime = 0; }
      VFX.spawnHitSpark(this.scene, here, 0xffffff, 1.6);
      if (window.Juice) window.Juice.parry({ worldPos: here });
      return;
    }

    // Block — chip damage and drains the guard meter; an emptied meter is a guard break
    if (this.guarding && !unblockable) {
      this.hp = Math.max(0, this.hp - damage * 0.12);
      this.guardMeter -= damage * 0.5;
      this.velocity.addScaledVector(knockback, 0.25);
      this.ki = Math.min(this.maxKi, this.ki + damage * 0.02);
      VFX.spawnHitSpark(this.scene, here, 0x9fd8ff, 0.7);
      if (this.guardMeter <= 0) {
        this.guarding = false;
        this.guardMeter = this.maxGuard * 0.4;
        this.hitstun = 0.7; this.blockStun = 0.7; this.actionLock = 0.7;
        this.action = 'hit'; this.actionTime = 0;
        if (window.Juice) window.Juice.guardBreak({ worldPos: here });
      } else if (window.Juice) {
        window.Juice.block({ worldPos: here });
      }
      if (this.hp <= 0) this.onKO();
      return;
    }

    // Combo damage scaling — diminishing returns as the receiver's combo grows
    this.recvCombo = this.recvComboT > 0 ? this.recvCombo + 1 : 1;
    this.recvComboT = 1.3;
    const scaled = damage * Math.max(0.35, 1 - (this.recvCombo - 1) * 0.08);

    this.hp = Math.max(0, this.hp - scaled);
    this.ult = Math.min(this.maxUlt, this.ult + scaled * 0.05);
    this.ki = Math.min(this.maxKi, this.ki + scaled * 0.04);
    this.velocity.addScaledVector(knockback, 1);
    if (launch) {
      this.velocity.y = 16; this.grounded = false; this.flying = false;
      this.hitstun = 0.55; this.actionLock = 0.55;
    } else if (spike) {
      this.velocity.y = -24; this.flying = false;
      this.hitstun = 0.4; this.actionLock = 0.4;
    } else {
      this.hitstun = 0.22; this.actionLock = 0.22;
    }
    this.action = 'hit';
    this.actionTime = 0;
    // Cancel beam if any
    if (this.beamActive) { this.beamActive.dead = true; this.beamActive = null; }
    if (source) source.ult = Math.min(source.maxUlt, source.ult + scaled * 0.06);

    if (window.Juice) window.Juice.hit({ attacker: source, target: this, damage: scaled, worldPos: here, big: scaled >= 140 });

    if (this.hp <= 0) this.onKO();
  }

  onKO() {
    this.alive = false;
    this.flying = false;
    this.action = 'ko';
    this.actionLock = 99;
    this.velocity.y = Math.max(this.velocity.y, 6);
  }
}
