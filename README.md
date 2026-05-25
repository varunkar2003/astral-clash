# Astral Clash

A browser-based 3D aerial fighting game built with vanilla JavaScript and [Three.js](https://threejs.org/). Pick from seven original fighters (plus a guest Saiyan), take flight, and trade beam volleys, dash mixups, and ultimate slams in split-screen versus or solo arcade.

No build step. No npm install. Just a static web server.

## Features

- **Seven original characters** plus a special guest, each with unique stats, abilities, transformations, and ki ultimates
- **Full 3D arena combat** with flight, dash, lock-on, blocking, parries, guard breaks, throws, and combo bursts
- **Split-screen 2P** local versus, or **1P arcade vs. AI**
- **Gamepad + keyboard** support (P1 and P2 schemes)
- **Procedural environment lighting** with PBR materials, soft shadows, and HDR-style env reflections — no external HDR assets required
- **CDN-loaded Three.js** via importmap — zero local dependencies

## Run it locally

The game uses ES modules and loads a `.glb` model, so it must be served over HTTP (opening `index.html` directly via `file://` will not work).

Pick any of these:

```bash
# Python 3
python -m http.server 8000

# Node (npx, no install)
npx serve .

# PHP
php -S localhost:8000
```

Then open <http://localhost:8000>.

## Controls

### Player 1 (keyboard)

| Action | Key |
| --- | --- |
| Move | `W` `A` `S` `D` |
| Fly up / down | `R` / `F` |
| Jump / toggle fly | `Space` |
| Dash | `Left Shift` |
| Block | `Q` |
| Light attack | `J` |
| Heavy attack | `K` |
| Ki blast | `L` |
| Special | `U` |
| Ultimate | `I` |
| Lock-on | `Tab` |
| Throw | `G` |
| Transform | `T` |

### Player 2 (keyboard)

| Action | Key |
| --- | --- |
| Move | Arrow keys |
| Fly up / down | `Numpad +` / `Numpad -` |
| Jump / toggle fly | `Numpad 0` |
| Dash | `Right Shift` |
| Block | `Numpad 9` |
| Light / Heavy / Ki | `Numpad 1` / `2` / `3` |
| Special / Ultimate | `Numpad 4` / `5` |
| Throw / Lock-on / Transform | `Numpad 6` / `7` / `8` |

### Gamepad

Standard mapping for both players: face buttons map to light / heavy / ki / special / ultimate, shoulder buttons handle block and burst, D-pad up/down flies, sticks move and aim.

### System

- `Esc` — pause / resume during a fight
- Hold block + tap dash mid-combo — **burst** (knock the opponent off you for ki cost)

## Roster

| Fighter | Title | Playstyle |
| --- | --- | --- |
| **Kael** | Crimson Berserker | Rushdown bruiser — overwhelming pressure, weak defense |
| **Lyra** | Storm Sage | Zoner — long beams and fast ki regen, fragile up close |
| **Onyx** | Void Brawler | Grappler — teleport mixups and crushing power, slow |
| **Vex** | Frost Phantom | Speed assassin — fastest mover, hit-and-run shard pressure |
| **Solas** | Sun Monk | All-rounder — balanced stats, strong neutral beam game |
| **Drako** | Earth Titan | Heavyweight wall — top power & defense, slowest fighter |
| **Goku** | Saiyan Warrior | Legendary all-rounder — devastating Kamehameha zoning |

Every character has a transformation (`T` / `Numpad 8`) that boosts power, speed, and ki regen for a limited time.

## Project structure

```
.
├── index.html              # Entry point — importmap + script bootstrap
├── style.css               # All UI styling (HUD, menus, character select)
├── assets/
│   └── models/
│       └── goku.glb        # GLTF model used for Goku (others are procedural)
└── js/
    ├── assets.js           # Asset preloading
    ├── characters.js       # Roster definitions, stats, abilities, colors
    ├── modelbuilder.js     # Procedural character mesh construction
    ├── arena.js            # Arena geometry, lighting, sky
    ├── effects.js          # VFX — beams, auras, hit sparks, damage popups
    ├── fighter.js          # Per-fighter state, movement, combat, abilities
    ├── ai.js               # AI opponent behavior
    ├── ui.js               # Title, character select, HUD, victory screens
    └── engine.js           # Main loop, input, split-screen rendering, scenes
```

## Tech

- **Three.js 0.160.0** — loaded from [unpkg](https://unpkg.com/) via an importmap, exposed as a global so the classic-script game files can use it without bundling
- **GLTFLoader** + **SkeletonUtils** — for the rigged Goku model
- **PMREMGenerator** — generates an environment map from a procedural sky gradient so PBR armor and skin reflect realistic light without an external HDR file

## Browser support

Any modern desktop browser with WebGL2, ES modules, and importmap support. Tested in current Chrome, Edge, and Firefox.

## Credits

- Three.js — © three.js authors
- Goku 3D model — `assets/models/goku.glb`
- Fonts — Orbitron, Rajdhani, JetBrains Mono (via Google Fonts)
- All characters, art direction, and game design — original
