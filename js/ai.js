// Astral Clash — Simple AI controller for single-player

class FighterAI {
  constructor(fighter) {
    this.fighter = fighter;
    this.target = null;
    this.decisionTimer = 0;
    this.intent = 'approach'; // approach, strafe, blast, special, retreat
    this.dashTimer = 0;
    this.aggression = 0.6;
  }

  // Returns input object compatible with Fighter.applyInput
  poll(dt, fighters) {
    const f = this.fighter;
    this.target = fighters.find(o => o !== f && o.alive) || null;
    if (!this.target) return blankInput();

    if (!f.lockOnTarget) f.lockOnTarget = this.target;

    const toT = this.target.position.clone().sub(f.position);
    const dist = toT.length();
    const horizDist = Math.hypot(toT.x, toT.z);
    const altDiff = toT.y;

    // Pick intent occasionally
    this.decisionTimer -= dt;
    if (this.decisionTimer <= 0) {
      this.decisionTimer = 0.7 + Math.random() * 0.9;
      const roll = Math.random();
      if (dist > 14) {
        this.intent = roll < 0.5 ? 'approach' : (roll < 0.85 ? 'blast' : 'special');
      } else if (dist > 5) {
        this.intent = roll < 0.4 ? 'approach' : (roll < 0.7 ? 'blast' : (roll < 0.9 ? 'special' : 'strafe'));
      } else {
        this.intent = roll < 0.6 ? 'melee' : (roll < 0.8 ? 'strafe' : 'retreat');
      }
    }

    // Engage flying if target is high
    const wantFly = (altDiff > 2 && !f.flying) || (this.target.flying && !f.flying);
    const wantLand = (!this.target.flying && f.flying && Math.random() < 0.01);

    const input = blankInput();
    input.findTarget = () => this.target;

    // Defensive guard — start a short block when the foe is close and swinging
    this.guardHold = (this.guardHold || 0) - dt;
    const foeSwinging = this.target.action === 'attack' || this.target.action === 'heavyAttack';
    if (this.guardHold <= 0 && foeSwinging && dist < 4.2 && Math.random() < 0.09) {
      this.guardHold = 0.3 + Math.random() * 0.35;
    }
    if (this.guardHold > 0) {
      // Hold guard and skip offence this frame (face the target via lock-on)
      input.blockHeld = true;
      input.move.x = 0; input.move.z = 0;
      return input;
    }

    // Movement vector toward / away in world space
    const dir = new THREE.Vector3(toT.x, 0, toT.z); if (dir.lengthSq() > 0.001) dir.normalize();

    if (this.intent === 'approach' || this.intent === 'melee') {
      input.move.x = dir.x; input.move.z = dir.z;
    } else if (this.intent === 'retreat') {
      input.move.x = -dir.x; input.move.z = -dir.z;
    } else if (this.intent === 'strafe') {
      const tan = new THREE.Vector3(-dir.z, 0, dir.x);
      input.move.x = tan.x; input.move.z = tan.z;
    } else {
      // blast / special — stand-ish, small strafe
      input.move.x = -dir.x * 0.2; input.move.z = -dir.z * 0.2;
    }

    // Vertical for flying chase
    if (f.flying) {
      input.vert = Math.max(-1, Math.min(1, altDiff * 0.5));
    }

    // Trigger flight toggle (edge)
    if (wantFly && !this._wasFlying) input.flyPressed = true;
    if (wantLand) input.flyPressed = true;
    this._wasFlying = wantFly;

    // Trigger actions
    if (this.intent === 'melee' && dist < 3) {
      if (Math.random() < 0.5) input.lightPressed = true;
      else input.heavyPressed = true;
    } else if (this.intent === 'blast' && dist < 28 && f.ki >= 15) {
      input.kiPressed = true;
    } else if (this.intent === 'special' && f.ki >= f.def.abilities.special.cost && f.cd.special <= 0) {
      input.specialPressed = true;
    }

    // Transform when the gauge allows and not already powered up
    if (f.def.transform && !f.transformed && f.ult >= 60 && Math.random() < 0.02) {
      input.transformPressed = true;
    }

    // Throw to crack a turtling opponent (throws beat block)
    if (dist < 2.6 && this.target.guarding && Math.random() < 0.08) {
      input.throwPressed = true;
    }

    // Ultimate when full and close-ish
    if (f.ult >= f.maxUlt && f.ki >= 50 && dist < 22 && Math.random() < 0.04) {
      input.ultPressed = true;
    }

    // Dash chase or evade
    this.dashTimer -= dt;
    if (this.dashTimer <= 0 && f.cd.dash <= 0) {
      if ((this.intent === 'approach' && dist > 6 && dist < 22) || (this.target.hp < 200 && Math.random() < 0.4)) {
        input.dashPressed = true;
        this.dashTimer = 1.4 + Math.random();
      }
    }

    return input;
  }
}

function blankInput() {
  return {
    move: { x: 0, y: 0, z: 0 },
    vert: 0,
    jumpPressed: false, flyPressed: false, dashPressed: false,
    lightPressed: false, heavyPressed: false, kiPressed: false,
    specialPressed: false, ultPressed: false, lockOnPressed: false,
    blockHeld: false, throwPressed: false, transformPressed: false, burstPressed: false,
    findTarget: null,
  };
}
window.blankInput = blankInput;
