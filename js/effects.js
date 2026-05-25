// Astral Clash — VFX (auras, beams, projectiles, hits, charge)

const VFX = (function () {

  // Generic active-effects list owned by the engine
  const effects = [];

  function add(effect) { effects.push(effect); return effect; }

  function update(dt, fighters) {
    for (let i = effects.length - 1; i >= 0; i--) {
      const e = effects[i];
      e.update(dt, fighters);
      if (e.dead) {
        if (e.dispose) e.dispose();
        if (e.group && e.group.parent) e.group.parent.remove(e.group);
        effects.splice(i, 1);
      }
    }
    resolveClashes(dt, fighters);
  }

  function clear(scene) {
    for (const e of effects) {
      if (e.group && e.group.parent) e.group.parent.remove(e.group);
      if (e.dispose) e.dispose();
    }
    effects.length = 0;
    endBeamClash();
  }

  // ---- Beam / projectile clash ----
  let beamClash = null;

  function endBeamClash() {
    if (beamClash && beamClash.orb && beamClash.orb.parent) beamClash.orb.parent.remove(beamClash.orb);
    beamClash = null;
  }

  function clashPower(o) {
    if (!o) return 1;
    const ki = (o.def && o.def.stats && o.def.stats.ki) || 0.7;
    return ki + (o.ki || 0) / 100 + (o.clashMash || 0) * 0.4 + (o.transformed ? 0.6 : 0);
  }

  function findBeamPair() {
    const beams = effects.filter(e => e.kind === 'beam' && !e.dead && e.owner && e.getOrigin && e.getDir);
    for (let i = 0; i < beams.length; i++) {
      for (let j = i + 1; j < beams.length; j++) {
        const a = beams[i], b = beams[j];
        if (a.owner === b.owner) continue;
        const oa = a.getOrigin(), ob = b.getOrigin();
        const between = ob.clone().sub(oa);
        const dist = between.length();
        if (dist < 1 || dist > a.length + b.length) continue;
        const bn = between.clone().multiplyScalar(1 / dist);
        if (a.getDir().dot(bn) < 0.35) continue;     // A must aim toward B
        if (b.getDir().dot(bn) > -0.35) continue;    // B must aim back toward A
        return { a, b, oa, ob };
      }
    }
    return null;
  }

  function resolveClashes(dt, fighters) {
    // Opposing ki-blasts annihilate on contact
    const blasts = effects.filter(e => e.kind === 'kiblast' && !e.dead);
    for (let i = 0; i < blasts.length; i++) {
      for (let j = i + 1; j < blasts.length; j++) {
        const a = blasts[i], b = blasts[j];
        if (a.owner === b.owner) continue;
        const pa = a.group.position, pb = b.group.position;
        if (pa.distanceTo(pb) < (a.radius || 0.5) + (b.radius || 0.5) + 0.7) {
          const scene = a.group.parent;
          if (scene) spawnHitSpark(scene, pa.clone().add(pb).multiplyScalar(0.5), 0xffffff, 1.6);
          a.dead = true; b.dead = true;
        }
      }
    }

    // Head-on beams: sustained power struggle resolved by stats + ki + mashing
    const pair = findBeamPair();
    if (!pair) { if (beamClash) endBeamClash(); return; }
    const { a, b, oa, ob } = pair;
    const scene = a.group.parent;
    if (!scene) return;

    if (!beamClash || beamClash.a !== a || beamClash.b !== b) {
      endBeamClash();
      const orb = new THREE.Mesh(
        new THREE.SphereGeometry(1, 20, 14),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      scene.add(orb);
      beamClash = { a, b, bal: 0, orb, t: 0 };
    }
    const c = beamClash;
    c.t += dt;
    // keep both beams alive while the struggle lasts
    a.time = Math.min(a.time, a.life * 0.45);
    b.time = Math.min(b.time, b.life * 0.45);

    const escal = 1 + c.t * 0.25;                                  // struggle intensifies over time
    c.bal += (clashPower(a.owner) - clashPower(b.owner)) * dt * 0.35 * escal;
    c.bal += (Math.random() - 0.5) * dt * 0.25;                    // jitter so mirror matches still tip
    if (c.t > 7) c.bal += (c.bal >= 0 ? 1 : -1) * dt * 0.6;        // hard timeout — force a winner
    c.bal = Math.max(-1.05, Math.min(1.05, c.bal));

    const p = Math.max(0.05, Math.min(0.95, 0.5 + c.bal * 0.45));
    c.orb.position.copy(oa.clone().lerp(ob, p));
    c.orb.scale.setScalar(1.4 + Math.sin(c.t * 30) * 0.25 + Math.abs(c.bal) * 0.6);
    if (window.Juice) window.Juice.flash(0.18 + Math.abs(c.bal) * 0.2);

    if (c.bal >= 1.0 || c.bal <= -1.0) {
      const winner = c.bal >= 1.0 ? a.owner : b.owner;
      const loser = c.bal >= 1.0 ? b.owner : a.owner;
      const contact = c.orb.position.clone();
      const dir = loser.center().clone().sub(contact);
      if (dir.lengthSq() < 0.01) dir.set(0, 0, 1);
      dir.normalize().multiplyScalar(20); dir.y = 8;
      loser.takeHit({ damage: 160, knockback: dir, source: winner, color: 0xffffff, unblockable: true });
      spawnHitSpark(scene, contact, 0xffffff, 3.2);
      a.dead = true; b.dead = true;
      if (window.Juice) window.Juice.flash(1.5);
      endBeamClash();
    }
  }

  // ---- Hit spark ----
  function spawnHitSpark(scene, position, color, scale = 1) {
    const g = new THREE.Group();
    const flash = new THREE.Mesh(
      new THREE.SphereGeometry(0.6 * scale, 12, 8),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    g.add(flash);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.3 * scale, 0.55 * scale, 24),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false })
    );
    ring.rotation.x = Math.random() * Math.PI;
    ring.rotation.y = Math.random() * Math.PI;
    g.add(ring);
    // shards
    for (let i = 0; i < 8; i++) {
      const shard = new THREE.Mesh(
        new THREE.BoxGeometry(0.06 * scale, 0.06 * scale, 0.4 * scale),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      const a = Math.random() * Math.PI * 2;
      const b = (Math.random() - 0.5) * Math.PI;
      const dir = new THREE.Vector3(Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b));
      shard.position.copy(dir.clone().multiplyScalar(0.4 * scale));
      shard.lookAt(dir.clone().multiplyScalar(2).add(shard.position));
      shard.userData = { vel: dir.multiplyScalar(8 + Math.random() * 4) };
      g.add(shard);
    }
    g.position.copy(position);
    scene.add(g);
    const e = {
      group: g, time: 0, life: 0.45,
      update(dt) {
        this.time += dt;
        const t = this.time / this.life;
        flash.scale.setScalar(1 + t * 3);
        flash.material.opacity = Math.max(0, 1 - t * 1.8);
        ring.scale.setScalar(1 + t * 4);
        ring.material.opacity = Math.max(0, 0.9 - t);
        for (const c of g.children) {
          if (c.userData.vel) {
            c.position.addScaledVector(c.userData.vel, dt);
            c.material.opacity = Math.max(0, 0.9 - t * 1.4);
          }
        }
        if (this.time > this.life) this.dead = true;
      }
    };
    return add(e);
  }

  // ---- Ki blast projectile ----
  function spawnKiBlast(scene, origin, direction, color, opts) {
    opts = opts || {};
    const speed = opts.speed || 36;
    const damage = opts.damage || 60;
    const radius = opts.radius || 0.55;
    const owner = opts.owner;
    const life = opts.life || 2.2;

    const g = new THREE.Group();
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(radius, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    g.add(core);
    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(radius * 1.8, 16, 12),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    g.add(halo);
    // Trail
    const trailMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false });
    const trail = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.6, 0.02, 2.6, 12, 1, true), trailMat);
    trail.position.z = -1.3;
    trail.rotation.x = Math.PI / 2;
    g.add(trail);

    g.position.copy(origin);
    g.lookAt(origin.clone().add(direction));
    scene.add(g);

    const vel = direction.clone().normalize().multiplyScalar(speed);
    const e = {
      group: g, time: 0, life,
      update(dt, fighters) {
        this.time += dt;
        g.position.addScaledVector(vel, dt);
        core.scale.setScalar(1 + Math.sin(this.time * 24) * 0.15);
        halo.material.opacity = 0.5 + Math.sin(this.time * 10) * 0.15;
        // collision
        if (fighters) {
          for (const f of fighters) {
            if (f === owner || !f.alive) continue;
            const d = g.position.distanceTo(f.center());
            if (d < radius + 1.0) {
              f.takeHit({ damage, knockback: vel.clone().normalize().multiplyScalar(8), source: owner, color });
              spawnHitSpark(scene, g.position.clone(), color, 1.2);
              this.dead = true;
              return;
            }
          }
        }
        // Out of arena
        if (g.position.y < -120 || g.position.length() > 380 || this.time > this.life) {
          spawnHitSpark(scene, g.position.clone(), color, 0.7);
          this.dead = true;
        }
      }
    };
    e.kind = 'kiblast'; e.owner = owner; e.radius = radius; e.clashColor = color;
    return add(e);
  }

  // ---- Beam (sustained or pulsed) ----
  function spawnBeam(scene, opts) {
    // opts: owner, getOrigin (fn), getDirection (fn), color, length, radius, life, damagePerSec, tickInterval
    const color = opts.color || 0xffffff;
    const length = opts.length || 32;
    const radius = opts.radius || 0.7;
    const life = opts.life || 1.0;

    const g = new THREE.Group();
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.55, radius, length, 18, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    beam.rotation.x = Math.PI / 2;
    beam.position.z = length / 2;
    g.add(beam);
    const halo = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 1.4, radius * 2.1, length, 18, 1, true),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    halo.rotation.x = Math.PI / 2;
    halo.position.z = length / 2;
    g.add(halo);
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(radius * 1.6, 16, 12),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    head.position.z = length;
    g.add(head);
    scene.add(g);

    let lastDamage = 0;
    const tickInterval = opts.tickInterval || 0.18;
    const e = {
      group: g, time: 0, life,
      update(dt, fighters) {
        this.time += dt;
        const origin = opts.getOrigin();
        const dir = opts.getDirection().clone().normalize();
        g.position.copy(origin);
        const tgt = origin.clone().add(dir);
        g.lookAt(tgt);
        // Animate
        const pulse = 0.9 + Math.sin(this.time * 28) * 0.08;
        beam.scale.x = beam.scale.y = pulse;
        halo.material.opacity = 0.45 + Math.sin(this.time * 14) * 0.15;
        // Damage tick — find closest fighter within cylinder
        lastDamage += dt;
        if (lastDamage >= tickInterval && fighters) {
          lastDamage = 0;
          for (const f of fighters) {
            if (f === opts.owner || !f.alive) continue;
            const rel = f.center().clone().sub(origin);
            const along = rel.dot(dir);
            if (along < 0 || along > length) continue;
            const perp = rel.clone().addScaledVector(dir, -along).length();
            if (perp < radius * 2.2 + 0.8) {
              f.takeHit({ damage: opts.damagePerTick || 5, knockback: dir.clone().multiplyScalar(2), source: opts.owner, color });
              spawnHitSpark(scene, f.center().clone(), color, 0.8);
            }
          }
        }
        // Fade out late
        const t = this.time / this.life;
        if (t > 0.8) {
          const a = 1 - (t - 0.8) / 0.2;
          beam.material.opacity = 0.85 * a;
          halo.material.opacity *= a;
          head.material.opacity = 0.8 * a;
        }
        if (this.time > this.life) this.dead = true;
      }
    };
    e.kind = 'beam';
    e.owner = opts.owner;
    e.getOrigin = opts.getOrigin;
    e.getDir = () => opts.getDirection().clone().normalize();
    e.length = length;
    e.clashColor = color;
    return add(e);
  }

  // ---- Charge sphere (held at hands while charging) ----
  function spawnChargeOrb(scene, getPosition, color) {
    const g = new THREE.Group();
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 14, 10),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1.0, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    g.add(core);
    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(0.35, 14, 10),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    g.add(halo);
    scene.add(g);
    const e = {
      group: g, time: 0, dead: false,
      setProgress(p) { this.progress = p; },
      progress: 0,
      cancel() { this.dead = true; },
      update(dt) {
        this.time += dt;
        const pos = getPosition();
        g.position.copy(pos);
        const s = 0.6 + this.progress * 1.4 + Math.sin(this.time * 30) * 0.05;
        g.scale.setScalar(s);
      }
    };
    return add(e);
  }

  // ---- AOE Burst (ultimate) ----
  function spawnAOEBurst(scene, position, color, opts) {
    opts = opts || {};
    const maxR = opts.maxR || 14;
    const damage = opts.damage || 220;
    const life = opts.life || 0.9;
    const owner = opts.owner;

    const g = new THREE.Group();
    g.position.copy(position);
    const sphere = new THREE.Mesh(
      new THREE.SphereGeometry(1, 28, 18),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    g.add(sphere);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.9, 1.1, 48),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false })
    );
    ring.rotation.x = -Math.PI / 2;
    g.add(ring);
    scene.add(g);

    let hit = false;
    const e = {
      group: g, time: 0, life,
      update(dt, fighters) {
        this.time += dt;
        const t = this.time / this.life;
        const r = 1 + t * maxR;
        sphere.scale.setScalar(r);
        sphere.material.opacity = 0.7 * (1 - t);
        ring.scale.setScalar(r * 1.2);
        ring.material.opacity = 1 - t;
        if (!hit && t > 0.3 && fighters) {
          hit = true;
          for (const f of fighters) {
            if (f === owner || !f.alive) continue;
            const d = f.center().distanceTo(position);
            if (d < maxR + 1.5) {
              const dir = f.center().clone().sub(position).normalize();
              f.takeHit({ damage, knockback: dir.multiplyScalar(20), source: owner, color });
              spawnHitSpark(scene, f.center().clone(), color, 2.2);
            }
          }
        }
        if (this.time > this.life) this.dead = true;
      }
    };
    return add(e);
  }

  // ---- Dash trail puff ----
  function spawnDashTrail(scene, position, color) {
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(0.4, 10, 8),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    m.position.copy(position);
    scene.add(m);
    const e = {
      group: m, time: 0, life: 0.35,
      update(dt) {
        this.time += dt;
        const t = this.time / this.life;
        m.scale.setScalar(1 + t * 2);
        m.material.opacity = 0.5 * (1 - t);
        if (this.time > this.life) this.dead = true;
      }
    };
    return add(e);
  }

  return { update, clear, effects, spawnHitSpark, spawnKiBlast, spawnBeam, spawnChargeOrb, spawnAOEBurst, spawnDashTrail };
})();
