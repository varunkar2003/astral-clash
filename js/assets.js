// Astral Clash — optional rigged-model manifest.
//
// HOW TO ADD A REAL 3D CHARACTER:
//   1. Get a rigged .glb with animation clips (e.g. Mixamo: pick a character, add
//      animations like Idle/Walking/Running/Punch, download each as glTF Binary (.glb)
//      "With Skin", then merge into one .glb — or grab a single .glb that already has
//      multiple clips). Quaternius / Sketchfab (CC0) also work.
//   2. Drop the file in  assets/models/  (e.g. assets/models/kael.glb).
//   3. Add an entry below keyed by the character id (kael, lyra, onyx, vex, solas, drako).
//   4. Set `clips` to map each game ACTION to the clip name inside your .glb.
//
// Any character WITHOUT an entry here keeps using the built-in procedural model,
// so you can convert the roster one at a time. If a file fails to load, that
// character silently falls back to procedural too.
//
// Game actions you can map (unmapped ones fall back to `idle`):
//   idle, walk, dash, hit, guard, attack, heavyAttack, uppercut, spike,
//   dashAttack, kiblast, beam, charge, ultimate, throw, fly, ko
//
// Tune `scale` so the model stands ~2.2 units tall, and `yOffset` so the feet sit at y=0.

const MODEL_ASSETS = {
  // Goku — rigged Sketchfab model with 4 clips: 00-IDLE, 01-OSSU, 02-STANCE, 03-KAMEHAMEHA.
  // Height ~5.96 units raw → scaled to ~2.2. Tune scale/yOffset if he's too big/small or floating.
  goku: {
    url: 'assets/models/goku.glb',
    // No fixed `scale` — the loader auto-fits to targetHeight from the skeleton.
    targetHeight: 2.1,
    rotOffset: 0,         // 180° from the previous Math.PI — face the opponent
    yOffset: 0.22,        // lift so the foot mesh (below the foot bone) rests on the platform
    procedural: true,     // hand-author animation by rotating the real bones (ignores `clips`)
    armDown: 1.3,         // bring the T-pose arms down to the sides (radians); lower if they cross the body
    // If a limb bends the wrong way, flip the matching sign (1 or -1):
    //   arm=reach fwd/back · leg=leg fwd/back · armDown=arms up vs down · twist=torso · elbow=forearm fold
    sign: { arm: 1, leg: 1, armDown: -1, twist: 1, elbow: -1 },
    clips: {
      idle: '00-IDLE',
      walk: '02-STANCE',
      dash: '02-STANCE',
      guard: '02-STANCE',
      hit: '00-IDLE',
      ko: '00-IDLE',
      attack: '01-OSSU',
      heavyAttack: '01-OSSU',
      dashAttack: '01-OSSU',
      uppercut: '01-OSSU',
      spike: '01-OSSU',
      kiblast: '03-KAMEHAMEHA',
      throw: '01-OSSU',
      charge: '03-KAMEHAMEHA',
      beam: '03-KAMEHAMEHA',
      ultimate: '03-KAMEHAMEHA',
      fly: '02-STANCE',
    },
  },

  // EXAMPLE — uncomment and edit once you have a file. Clip names are CASE-SENSITIVE
  // and must exactly match the animation track names inside your .glb.
  //
  // kael: {
  //   url: 'assets/models/kael.glb',
  //   scale: 1.0,
  //   yOffset: 0,
  //   clips: {
  //     idle: 'Idle',
  //     walk: 'Walking',
  //     dash: 'Running',
  //     hit: 'Hit',
  //     guard: 'Blocking',
  //     attack: 'Punch',
  //     heavyAttack: 'BigKick',
  //     uppercut: 'Uppercut',
  //     spike: 'Slam',
  //     dashAttack: 'Punch',
  //     kiblast: 'Throw',
  //     beam: 'Cast',
  //     charge: 'Cast',
  //     ultimate: 'Cast',
  //     throw: 'Grab',
  //     fly: 'Falling',
  //     ko: 'Death',
  //   },
  // },
};

window.MODEL_ASSETS = MODEL_ASSETS;
