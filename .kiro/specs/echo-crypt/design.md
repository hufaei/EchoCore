# Design: echo-crypt

## Overview

EchoCrypt is a static Vite app in `apps/echo-crypt`. It follows the [shared app conventions](../shared-app-conventions.md) for the workspace, the typecheck and test order, Pages deployment, audio start, sound craft, visuals, and testing. Where this design gives more detail, the detail applies to EchoCrypt only; nothing here overrides the shared file, with one deliberate exception: `pages.yml` builds the core and EchoCrypt explicitly and copies only EchoCrypt's `dist` (R19.1), instead of building "each app that exists". The owner reconciles this with SonarSight when both branches merge. The sibling [`sonar-sight` design](../sonar-sight/design.md) uses the same synthesis adapter, bus and snapshot model, variant picker, settings persistence, frame loop shape, and overlay canvas; this design keeps those parts the same and names the differences.

The app has two layers, like the core:

- **Pure modules** hold every game rule: level validation, the fixed-step simulation (player, noise, clap, stones, key, door, wraiths, hearing, navigation), input mapping, reveal and threat planning, captions, the hearing overlay model, the mixer, variant picking, the murmur scheduler, sound recipes as data, settings, and progress. They use no DOM or Web Audio types and run in Node under Vitest (R1.8).
- **Adapters** wire those rules to the DOM, the core audio engine, the core sonar renderer, the overlay canvas, and `OfflineAudioContext`. They contain no rules and are checked by hand with the checklists below.

The showcase idea is concept review F1: a wraith is a core `Listener`, and it decides what it hears with the same `spatialize` and `wallsBetween` calls, and the same `Tuning` object, that render the wraith's sounds for the player. Geometry is true; the mapping to sound is stylized (ADR-0001). The core gets no game vocabulary: wraiths, stones, keys, and doors are app data mapped onto walls, points, and listeners.

## Architecture

```mermaid
graph TD
  main[main.ts wiring] --> ui[ui.ts DOM adapter]
  main --> audio[audio.ts engine adapter]
  main --> view[view.ts sonar and overlay canvases]
  main --> synth[synth/render.ts OfflineAudioContext]
  main --> input[input.ts]
  main --> clock[clock.ts]
  main --> levels[levels.ts]
  main --> settings[settings.ts]
  main --> progress[progress.ts]
  levels --> level[level.ts parseLevel]
  main --> sim[sim.ts step]
  sim --> player[player.ts]
  sim --> wraith[wraith.ts]
  sim --> hearing[hearing.ts]
  sim --> rng[rng.ts]
  wraith --> nav[nav.ts grid and A*]
  wraith --> hearing
  player --> geom[geometry.ts]
  level --> geom
  nav --> geom
  main --> plan[audio-plan.ts]
  plan --> mixer[mixer.ts]
  plan --> variants[variants.ts]
  plan --> murmur[murmur.ts]
  variants --> rng
  murmur --> rng
  main --> reveal[reveal.ts]
  main --> threat[threat.ts]
  main --> captions[captions.ts]
  main --> hov[hearing-overlay.ts]
  synth --> recipes[synth/recipes.ts]
  synth --> rng
  config[config.ts tuning module]
  core[(@jltnoorg/echocore)]
  level --> core
  sim --> core
  player --> core
  wraith --> core
  hearing --> core
  nav --> core
  reveal --> core
  threat --> core
  plan --> core
  audio --> core
  view --> core
```

Every module may import `config.ts`; those edges are left out of the graph.

| Module | Layer | Contents |
| --- | --- | --- |
| `config.ts` | pure | The tuning module (R4.9): every gameplay starting value, `GAME_TUNING`, bus gains, sound levels, snapshot defaults, palette constants used by canvases |
| `rng.ts` | pure | `nextRandom(state)` (pure mulberry32 step), `createRng(seed)` (closure form for audio), `hashSeed(text)` |
| `geometry.ts` | pure | `pointSegmentDistance`, `closestPointOnSegment`, `nearestWall` (app helpers; the core exports no point-to-wall distance) |
| `level.ts` | pure | `Level`, `WraithSpec`, `Floor`, `LevelError`, `parseLevel`, `LEVEL_FORMAT`, `LEVEL_VERSION` |
| `levels.ts` | pure | `SHIPPED_LEVEL_IDS`, `loadShippedLevels(texts)` returning a playable or unavailable entry per level |
| `input.ts` | pure | `Command`, `KEY_BINDINGS`, `resolveKey`, `InputLatch`, `pressKey`, `releaseKey`, `addMouseTurn`, `takeFrame`, `InputFrame` |
| `clock.ts` | pure | `STEP_SECONDS`, `advanceClock`, `interpolateListener` |
| `hearing.ts` | pure | `Sound`, `HearingRecord`, `Hearer`, `perceivedLevel`, `hearSounds` |
| `nav.ts` | pure | `NavGrid`, `buildNavGrid`, `cellOf`, `cellCenter`, `isConnected`, `findPath`, `nearestReachableCell` |
| `player.ts` | pure | `Gait`, `PlayerState`, `gaitOf`, `movePlayer`, `wallContact` |
| `wraith.ts` | pure | `WraithMode`, `WraithState`, `ALLOWED_TRANSITIONS`, `createWraith`, `stepWraith` |
| `sim.ts` | pure | `SimState`, `SimEvent`, `createInitialState(level, attempt)`, `step(state, input, dt)`, `sceneWithoutWall` |
| `reveal.ts` | pure | `planClapReveal`, `planStonePulse`, `EchoPlan`, `MarkerReveal` |
| `threat.ts` | pure | `threatStrength`, `threatColor`, `ThreatWave`, `threatWaves` (the game uses these); `huntPulse`, `threatCues` (retained, unused by the game) |
| `guide.ts` | pure | `guideStep`, `CARD_TEXT`, `CONTROLS_HINT`, `NOISE_HINT`, `WAVE_HINT`, the guide state and observation types |
| `captions.ts` | pure | `describeBearing`, `captionFor`, `CaptionQueue` |
| `hearing-overlay.ts` | pure | `hearingOverlayModel(state)` returning drawing primitives |
| `mixer.ts` | pure | `BusId`, `composeGain`, `Snapshot`, `SNAPSHOTS`, `snapshotFactor`, `lowpassCap` |
| `variants.ts` | pure | `VariantPicker`, `createVariantPicker` (same contract as SonarSight) |
| `scale.ts` | pure | `D_MINOR_HZ`, `noteHz` |
| `murmur.ts` | pure | `Mood`, `MOODS`, `MurmurState`, `tickMurmur` |
| `audio-plan.ts` | pure | `SoundRequest`, `LoopRequest`, `planEventSounds`, `planLoops`, `headLockedCue`, `worldCue` |
| `settings.ts` | pure | Storage keys, `parseVolume`, `parseFlag`, `stepVolume` |
| `progress.ts` | pure | `parseProgress`, `markCleared`, `isUnlocked` |
| `controls.ts` | pure | `controlsModel()` (rows for the controls screen, from `KEY_BINDINGS`) |
| `synth/recipes.ts` | pure | `SoundId`, `RECIPES` (every sound as data) |
| `synth/sets.ts` | pure | `SOUND_SET_IDS`, `DEFAULT_SOUND_SET`, `applySoundSet`, `parseSoundSet` |
| `synth/render.ts` | adapter | Renders recipes with `OfflineAudioContext` into a sound bank |
| `audio.ts` | adapter | Owns the `AudioEngine`; plays `SoundRequest`s; drives loops with fades; volume |
| `view.ts` | adapter | Canvas sizing, the sonar renderer, the overlay canvas (markers, outlines, glints, the wraiths' sound ripples, hearing overlay) |
| `ui.ts` | adapter | Screens, dialogs, HUD, caption strip, live region, focus, pointer lock, `beforeunload` |
| `main.ts` | adapter | Startup, the frame loop, event dispatch, teardown |

Layout:

```text
apps/echo-crypt/
├── index.html
├── package.json
├── tsconfig.json
├── vite.config.ts
├── README.md
├── src/
│   ├── main.ts
│   ├── style.css
│   ├── levels/
│   │   ├── antechamber.echocrypt.json
│   │   ├── ossuary.echocrypt.json
│   │   └── bell-crypt.echocrypt.json
│   ├── synth/
│   │   ├── recipes.ts
│   │   └── render.ts
│   └── (the modules in the table above)
└── test/
    ├── arbitraries.ts
    ├── *.test.ts
    └── *.property.test.ts
```

Level files are imported with Vite's `?raw` suffix (`import antechamberText from './levels/antechamber.echocrypt.json?raw'`), so they are bundled (no runtime fetch, R1.7) and pass through `JSON.parse` and `parseLevel` like any untrusted text (R3.13). Tests import them the same way.

`tsconfig.json` extends `../../tsconfig.base.json` with `module: "ESNext"`, `moduleResolution: "Bundler"`, `types: ["vite/client"]`, `noEmit: true`, and includes `src`, `test`, and `vite.config.ts`. `vite.config.ts` sets `base: '/EchoCore/echo-crypt/'` (R1.6). EchoCrypt is scaffolded first, so SonarSight matches these files. `package.json` follows R1.1 to R1.4; the root scripts change as in R1.5.

## Conventions

- Coordinates, angles, and bearings follow the core convention exactly (`core-sdk.md`): meters, `x` east, `y` south, radians from `+x` toward `+y`, headings normalized to `(-PI, PI]`, positive relative bearing on the right.
- Simulation time is counted in steps of `STEP_SECONDS = 1 / 60`. Timers that decide transitions are integer step counters (`Math.round(seconds * 60)`), so no rule depends on summing floating-point `dt`. Presentation time is `performance.now() / 1000`, the renderer's clock.
- Gains are linear in `[0, 1]`. Levels in dB appear only in comments and in this design.
- Names carry units (`...Seconds`, `...Meters`, `...Radians`, `...Steps`).

## Components and Interfaces

### Core API used

Only these exports of `@jltnoorg/echocore` are used.

| Export | Use |
| --- | --- |
| `parseScene`, `SCENE_LIMITS`, `Scene`, `Wall`, `Vec2`, `Listener`, `SceneError` | Validate the embedded scene; types |
| `normalizeAngle` | Player and wraith headings, heading interpolation |
| `probe`, `ProbeResult`, `RayHit` | Clap (360 rays, 30 m), stone throw (1 ray, 8 m), stone pulse (90 rays, 3 m) |
| `wallsBetween` | Hearing, catching, reveal line of sight, nav-grid edges, occlusion of every world sound |
| `slideMove` | Every mover: the player (radius 0.3 m) and wraiths (radius 0.35 m) |
| `relativeBearing` | Threat ripple bearing, caption directions |
| `spatialize`, `createTuning`, `Tuning`, `SpatialCue` | Wraith hearing and every world sound cue, with one `GAME_TUNING` |
| `createAudioEngine`, `AudioEngine` | One engine, created in the Begin handler: `setListener`, `playOneShot`, `startLoop`, `updateLoop`, `stopLoop`, `setMasterGain`, `resume`, `dispose` |
| `createSonarRenderer`, `SonarRenderer`, `SonarRendererOptions`, `DirectionCue` | Sonar canvas, clap and stone pulses: `setView`, `pulse`, `start`, `stop`, `dispose`. The renderer draws only between `start()` and `stop()`, so the app calls `start()` right after creating it. The game does not call `setDirectionCues`: the threat ripples are drawn on the overlay canvas, and `DirectionCue` is only the return type of the retained `threatCues` |
| `worldToScreen`, `ScreenPoint`, `revealTime`, `hitOpacity` | Overlay markers in the renderer's view and timing |
| `ParseSceneResult` | The result type of `parseScene`, read by `parseLevel` |

Core behaviors that shape this design, none of which needs a core change:

- `startLoop` starts at the cue's gain at once and `stopLoop` stops at once. Loops are faded as in SonarSight: start at gain 0 and `updateLoop` to the target in the same frame (the engine ramps with a 0.05 s time constant); fade out with `updateLoop` to gain 0 and `stopLoop` 0.3 s later (R13.13).
- `updateLoop` does not change the playback rate, so loop pitch is baked into each loop buffer. The rising hunt tone is a seamless Shepard-Risset loop rather than a pitch ramp.
- `spatialize` gain does not depend on the bearing, only on distance and walls. A wraith therefore hears equally in every direction; its heading only changes the low-pass cutoff, which hearing ignores.
- `wallsBetween` counts every wall the segment crosses, so a solid block drawn with four walls usually costs two walls (in and out; see "Hearing through the core" for corners). Level design accounts for this (see "Hearing through the core").
- The renderer has no "clear pulses" method. On every level start the app disposes the renderer and creates a new one on the same canvas.
- `pulse` starts a ring at the moment it is called. The app calls it in the frame that handles the clap event and records `t0 = performance.now() / 1000` for its own markers and echo scheduling, so markers, outlines, and echoes share one origin time.

## Data Models

### Level file (`echocrypt-level`, version 1)

A level file is JSON. It embeds a complete `.echocore.json` scene and adds the game entities. Example (abridged):

```json
{
  "format": "echocrypt-level",
  "version": 1,
  "id": "antechamber",
  "name": "The Antechamber",
  "floor": "stone",
  "seed": 1001,
  "scene": {
    "format": "echocore-scene",
    "version": 1,
    "bounds": { "width": 18, "height": 12 },
    "walls": [{ "id": "w-north", "a": { "x": 0, "y": 0 }, "b": { "x": 18, "y": 0 } }],
    "emitters": [],
    "meta": { "name": "The Antechamber" }
  },
  "player": { "position": { "x": 3.5, "y": 6 }, "heading": 0 },
  "key": { "position": { "x": 9, "y": 2 } },
  "door": { "wallId": "door" },
  "exit": { "position": { "x": 15.5, "y": 6 }, "radius": 1 },
  "stones": 2,
  "wraiths": [
    { "id": "warden", "activate": "key", "patrol": [{ "x": 8.5, "y": 10 }, { "x": 11.5, "y": 10 }], "hearingThreshold": 0.02, "speedScale": 0.7 }
  ]
}
```

| Field | Type | Rule |
| --- | --- | --- |
| `format` | string | Exactly `"echocrypt-level"` |
| `version` | number | Exactly `1` |
| `id` | string | Lowercase slug, 1 to 32 characters, `^[a-z0-9]+(-[a-z0-9]+)*$` |
| `name` | string | 1 to 60 UTF-16 code units; shown with `textContent` only |
| `floor` | string | `"stone"`, `"bone"`, or `"water"` |
| `seed` | number | Integer in `[0, 4294967295]` |
| `scene` | object | A valid `.echocore.json` scene by `parseScene` |
| `player` | object | `{ position: Vec2, heading: number }`; heading finite, stored normalized |
| `key` | object | `{ position: Vec2 }` |
| `door` | object | `{ wallId: string }` naming a wall of `scene` |
| `exit` | object | `{ position: Vec2, radius: number }`, radius in `[0.5, 3]` m |
| `stones` | number | Integer in `[0, 5]` |
| `wraiths` | array | 0 to 3 wraith objects |
| `wraiths[i].id` | string | 1 to 32 characters, unique among wraiths |
| `wraiths[i].activate` | string | `"start"` or `"key"` |
| `wraiths[i].patrol` | array | 1 to 16 points; `patrol[0]` is the wraith's start |
| `wraiths[i].hearingThreshold` | number | Optional, default `0.02`, in `(0, 1]` |
| `wraiths[i].speedScale` | number | Optional, default `1`, in `[0.5, 1.5]` |

All fields except the two wraith optionals are required. The level's `player` sets the start; `scene.start` and `scene.emitters` are valid scene content but the game ignores them, and shipped levels omit `start` and use `"emitters": []`. A wraith starts at `patrol[0]`, facing `patrol[1]` (or north, `-PI / 2`, with one point).

```ts
type Floor = 'stone' | 'bone' | 'water';

interface WraithSpec {
  readonly id: string;
  readonly activate: 'start' | 'key';
  readonly patrol: readonly Vec2[];      // meters, at least 1 point
  readonly hearingThreshold: number;     // perceived level, (0, 1]
  readonly speedScale: number;           // [0.5, 1.5]
}

interface Level {
  readonly id: string;
  readonly name: string;
  readonly floor: Floor;
  readonly seed: number;                 // uint32
  readonly scene: Scene;                 // from parseScene
  readonly player: Listener;             // heading normalized
  readonly key: Vec2;
  readonly doorWallId: string;
  readonly exit: { readonly position: Vec2; readonly radiusMeters: number };
  readonly stones: number;
  readonly wraiths: readonly WraithSpec[];
}

type LevelError = { readonly path: string; readonly message: string };
type ParseLevelResult = { readonly ok: true; readonly level: Level } | { readonly ok: false; readonly errors: readonly LevelError[] };
```

### Validation

`parseLevel(input: unknown): ParseLevelResult` never throws for JSON data. It checks fields in the table order, collects errors, stops collecting at 50 (R3.12), and returns `ok: false` with no `level` key when there is any error (R3.3). On success it builds every object and array anew from validated values (R3.12). Paths use the core's style: `wraiths[1].patrol[0].x`; a key that is not a plain identifier is written in bracket form (`player["bad key"]`); the root is the empty path, shown as `(file)` in the UI.

| Path | Condition | Message |
| --- | --- | --- |
| (root) | Not a plain object | `a level must be a JSON object` |
| any object path + `.<key>` | Key not defined for that object (R3.6) | `unknown field "<key>"` |
| `<field>` | Required field missing | `<field> is required` |
| `format` | Not exactly `"echocrypt-level"` | `format must be "echocrypt-level"` |
| `version` | Number other than 1 | `unsupported version <v>; this build reads version 1` |
| `version` | Not a number | `version must be the number 1` |
| `id` | Not a slug of 1 to 32 | `id must be 1 to 32 lowercase letters, digits, and single hyphens` |
| `name` | Not a string of 1 to 60 | `name must be text of 1 to 60 characters` |
| `floor` | Other value | `floor must be "stone", "bone", or "water"` |
| `seed` | Not an integer in range | `seed must be a whole number from 0 to 4294967295` |
| `scene` + core path | `parseScene` error (R3.4) | The core message, path prefixed: `scene.walls[3].b.x`, `scene["b.x"]`, or `scene` for a core root error |
| `<pos>.x`, `<pos>.y` | Not a finite number in `[0, width]` or `[0, height]` (R3.7) | `x must be a number between 0 and <width>` (same wording as the core) |
| `player.heading` | Not a finite number | `heading must be a finite number of radians` |
| `player.position`, `key.position`, `exit.position` | Closer than 0.3 m to a wall (R3.8) | `<what> is <d> m from wall "<id>"; it must be at least 0.3 m away` (`d` with 2 decimals) |
| `wraiths[i].patrol[j]` | Closer than 0.35 m to a wall | `patrol point is <d> m from wall "<id>"; it must be at least 0.35 m away` |
| `door.wallId` | Not a string naming a scene wall (R3.9) | `door.wallId "<id>" does not name a wall of the scene` |
| `exit.radius` | Not in `[0.5, 3]` | `exit radius must be a number of meters from 0.5 to 3` |
| `stones` | Not an integer in `[0, 5]` | `stones must be a whole number from 0 to 5` |
| `wraiths` | Not an array, or more than 3 | `wraiths must be a list of at most 3 wraiths` |
| `wraiths[i].id` | Not a string of 1 to 32 | `wraith id must be text of 1 to 32 characters` |
| `wraiths[i].id` | Repeats an earlier id | `wraith id "<id>" is used more than once` |
| `wraiths[i].activate` | Other value | `activate must be "start" or "key"` |
| `wraiths[i].patrol` | Not an array of 1 to 16 | `patrol must be a list of 1 to 16 points` |
| `wraiths[i].hearingThreshold` | Not in `(0, 1]` | `hearingThreshold must be a number above 0 and at most 1` |
| `wraiths[i].speedScale` | Not in `[0.5, 1.5]` | `speedScale must be a number from 0.5 to 1.5` |

When `scene` is invalid, the bounds and wall checks of positions and `door.wallId` are skipped (there are no trusted bounds), and only type checks run for those fields. Ids and names are quoted in messages after removing control and bidirectional characters and truncating to 32 characters, like SonarSight's `cleanText`; the UI shows messages with `textContent`.

`loadShippedLevels(texts)` runs `JSON.parse` inside `try` (a parse failure gives one error at the root: `the level file is not valid JSON`) and then `parseLevel`. A failed level is marked unavailable in the level select with its first error as plain text; the others stay playable (R3.14).

## Levels

All three levels are fictional and hand-drawn on a 0.5 m grid. The sketches are not to scale; the tables are authoritative. Walls are listed with ids; the JSON files list them in this order. Every door gap is 2 m. On the 0.35 m nav grid a 2 m gap holds four lanes of cell centers; the two outer lanes clear the gap's wall endpoints by about 0.354 m, just above the 0.35 m clearance, so the inner two are the comfortable ones. Headings: `0` east, `-1.5707963267948966` north.

### 1. The Antechamber (`antechamber`)

Teaches clap, move, key, door. Floor `stone`, seed 1001, stones 2, bounds 18 m x 12 m.

```text
 x: 0      2.5 4.5   7       11  13          18
 y=0 +-----------------+-----------+-----------+
     |                 |  alcove   |           |
     |                 |   key *   |   vault   |
  4  |                 +-------+   |           |
  5  |    start >      .           D   exit O  |
  7  |    (3.5,6)      .   hall    D           |
  9  |   +---+         |           |           |
 10.5|   +---+ sarc.   |  warden   |           |
 12  +-----------------+-----------+-----------+
```

| Wall id | a | b | Note |
| --- | --- | --- | --- |
| `w-north` | (0, 0) | (18, 0) | perimeter |
| `w-east` | (18, 0) | (18, 12) | perimeter |
| `w-south` | (18, 12) | (0, 12) | perimeter |
| `w-west` | (0, 12) | (0, 0) | perimeter |
| `w-hall-w-n` | (7, 0) | (7, 5) | opening y 5 to 7 |
| `w-hall-w-s` | (7, 7) | (7, 12) | |
| `w-alcove` | (7, 4) | (11, 4) | alcove opening x 11 to 13 |
| `w-vault-n` | (13, 0) | (13, 5) | |
| `door` | (13, 5) | (13, 7) | the door |
| `w-vault-s` | (13, 7) | (13, 12) | |
| `w-sarc-n` | (2.5, 9) | (4.5, 9) | sarcophagus |
| `w-sarc-e` | (4.5, 9) | (4.5, 10.5) | |
| `w-sarc-s` | (4.5, 10.5) | (2.5, 10.5) | |
| `w-sarc-w` | (2.5, 10.5) | (2.5, 9) | |

- Player (3.5, 6), heading `0` (east, facing the opening and, 9.5 m on, the door). Key (9, 2). Exit (15.5, 6), radius 1.
- Wraith `warden`: `activate: "key"`, `speedScale: 0.7`, threshold 0.02, patrol (8.5, 10), (11.5, 10), (11.5, 6.5), (8.5, 6.5). It sleeps in the hall and wakes when the key is taken ("appears halfway").
- Intended play: clap, walk east, bump the locked door (locked thud, flash, "The door is locked"), clap again, find the alcove, take the key. The warden wakes 8 m away behind `w-alcove` (one wall). Listen for its loop around the hall, wait until it is on the west side, then reach the door and the vault.

### 2. The Ossuary (`ossuary`)

Teaches sneaking and listening through walls. Floor `bone`, seed 2002, stones 2, bounds 28 m x 20 m. Four blocks leave a 2 m ring corridor and a 2 m cross; the key chamber and the vault open onto the vertical corridor.

```text
 x: 0 2          13 15         26 28
 y=0 +------------------------------+
  2  | +-----------+ +-----------+  |
     | | bone      | | key   *   |  |
 4.5 | | stack     | .  chamber  |  |
 6.5 | |           | . |     |   |  |
  9  | +-----------+ +-----------+  |
 10  |  rattler <-------------->    |   (keeper walks x = 14, y 1 to 19)
 11  | +-----------+ +-----------+  |
 13.5| | bone      | |           |  |
     | | stack     | D  vault O  |  |
 15.5| |           | D           |  |
 18  | +-----------+ +-----------+  |
 19  | start ^                      |
 20  +------------------------------+
```

| Wall id | a | b | Note |
| --- | --- | --- | --- |
| `w-north`, `w-east`, `w-south`, `w-west` | (0, 0) to (28, 0), (28, 0) to (28, 20), (28, 20) to (0, 20), (0, 20) to (0, 0) | | perimeter |
| `w-nw-n`, `w-nw-e`, `w-nw-s`, `w-nw-w` | (2, 2) to (13, 2), (13, 2) to (13, 9), (13, 9) to (2, 9), (2, 9) to (2, 2) | | solid bone stack |
| `w-sw-n`, `w-sw-e`, `w-sw-s`, `w-sw-w` | (2, 11) to (13, 11), (13, 11) to (13, 18), (13, 18) to (2, 18), (2, 18) to (2, 11) | | solid bone stack |
| `w-ne-n` | (15, 2) | (26, 2) | key chamber |
| `w-ne-e` | (26, 2) | (26, 9) | |
| `w-ne-s` | (26, 9) | (15, 9) | |
| `w-ne-w-s` | (15, 9) | (15, 6.5) | chamber opening y 4.5 to 6.5 |
| `w-ne-w-n` | (15, 4.5) | (15, 2) | |
| `w-rack-w` | (18, 4) | (18, 7) | bone rack |
| `w-rack-e` | (23, 4) | (23, 7) | bone rack |
| `w-se-n` | (15, 11) | (26, 11) | vault |
| `w-se-e` | (26, 11) | (26, 18) | |
| `w-se-s` | (26, 18) | (15, 18) | |
| `w-se-w-s` | (15, 18) | (15, 15.5) | |
| `door` | (15, 15.5) | (15, 13.5) | the door |
| `w-se-w-n` | (15, 13.5) | (15, 11) | |

- Player (1, 19), heading north. Key (20.5, 5.5). Exit (20.5, 14.5), radius 1.2.
- Wraith `rattler`: `activate: "start"`, patrol (3, 10), (25, 10), back and forth along the horizontal corridor.
- Wraith `keeper`: `activate: "start"`, patrol (14, 1), (14, 19), back and forth along the vertical corridor. The two patrols cross at (14, 10).
- Intended play: bone has the same noise rates as stone, but the long open corridors carry sound far; a clap is heard 14 m down an open corridor. The player sneaks the ring, listens to both wraiths through the stacks (two walls each, so their loops are faint and dull), and times the crossings of the cross.

### 3. The Bell Crypt (`bell-crypt`)

Teaches stones as decoys. Floor `water`, seed 3003, stones 3, bounds 32 m x 22 m. A 20 m x 18 m flooded hall with four pillars and a fallen bell. Sneaking in water still adds noise (R7.2), and the guard is sensitive (threshold 0.01), so the key and the door can only be reached after luring it away.

```text
 x: 0      6       11    15 17   21      26     32
 y=0 +------------------------------------------+
  2  |      +-------------------------------+   |
     |      |                         key * |   |
  6  |      |    [ ]            [ ]  bellwarden |
  8  +------+                         |     +---+
 10  |      .        +---+          | D  exit O |
 11  | start>.       |bell|         v D         |
 12  |      .        +---+            |         |
 14  +------+                         |     +---+
 16  |      |    [ ]            [ ]         |   |
 20  |      +-------------------------------+   |
 22  +------------------------------------------+
```

| Wall id | a | b | Note |
| --- | --- | --- | --- |
| `w-north`, `w-east`, `w-south`, `w-west` | (0, 0) to (32, 0), (32, 0) to (32, 22), (32, 22) to (0, 22), (0, 22) to (0, 0) | | perimeter |
| `w-hall-n` | (6, 2) | (26, 2) | |
| `w-hall-s` | (26, 20) | (6, 20) | |
| `w-hall-w-n` | (6, 2) | (6, 10) | hall entrance y 10 to 12 |
| `w-hall-w-s` | (6, 12) | (6, 20) | |
| `w-ante-n` | (0, 8) | (6, 8) | antechamber |
| `w-ante-s` | (6, 14) | (0, 14) | |
| `w-hall-e-n` | (26, 2) | (26, 10) | |
| `door` | (26, 10) | (26, 12) | the door |
| `w-hall-e-s` | (26, 12) | (26, 20) | |
| `w-vault-n` | (26, 8) | (32, 8) | vault |
| `w-vault-s` | (32, 14) | (26, 14) | |
| `w-pillar-<p>-n/e/s/w` | square of side 1 m centered at (11, 6), (11, 16), (21, 6), (21, 16) for `p` = `nw`, `sw`, `ne`, `se` | | 16 walls, listed pillar by pillar in the order `nw`, `sw`, `ne`, `se`, and within each pillar `n`, `e`, `s`, `w` (clockwise from the north side, each wall running clockwise) |
| `w-bell-n/e/s/w` | square (15, 10), (17, 10), (17, 12), (15, 12) | | fallen bell |

- Player (3, 11), heading east. Key (24, 4). Exit (29, 11), radius 1.2.
- Wraith `bellwarden`: `activate: "start"`, threshold 0.01, `speedScale: 1`, patrol (23.5, 11), (23.5, 6.5), (23.5, 11), (23.5, 15.5): a sweep in front of the door that comes within 2.55 m of the key.
- Intended play: from the entrance, a quiet player (meter at 0) throws a stone toward the south-west pillar. The warden hears the impact (loudness 0.4 at about 13 m in the open, perceived about 0.025, above 0.01), walks there, lingers 3 s, and returns. The player crosses on the north side, takes the key, and uses a second stone before the door, because the door's own sound (loudness 0.3) calls the warden back while the door grinds open for 1.2 s. The third stone is a spare.
- Water noise: sneaking in water adds 0.02 per second, and the meter decays at 0.15 per second while the player stands still. A player who sneaks without stopping reaches 0.2 after 10 s (heard 16 m away in the open at threshold 0.01) and about 0.48 on the 19 m walk from the hall entrance (6, 11) to the key (about 0.55 from the start point), which the warden hears from anywhere in the open hall (through a pillar or the bell, 2 walls, about 6 m). The level expects stop-and-go: pausing about one second in every seven brings the meter back to 0 each cycle and keeps it at or below about 0.12 (heard within about 9.6 m in the open). Because the sweep passes 2.55 m from the key, stop-and-go alone does not get the key unheard; the lure is still needed.
- Lure timing: a stone thrown from about (6.5, 11) toward the south-west pillar hits `w-pillar-sw-n` at about 6 m and lands near (10.5, 15.5). The warden hears it from the middle (23.5, 11) and south (23.5, 15.5) points of its sweep (perceived about 0.023 to 0.025, above 0.01), but not from the north point (23.5, 6.5), where two walls lie between (about 0.003). The throw must be timed while the warden is not at its north end. The south-point margin is thin: the line from (23.5, 15.5) to the landing point passes only millimeters north of `w-pillar-se-n` (y = 15.5), so a stone that lands just south of y = 15.5 is behind the south-east pillar from there (2 walls). If playtests find this brittle, move the south patrol point slightly north (for example to (23.5, 15)) in this table first.
- These two expectations are playtest items in the game-feel checklist; the numbers are tuned there, not here.

### Level checks

The `levels` example tests check, for each shipped level, the R17.2 rules with nav grids built from the level scene: a player grid (clearance 0.3 m) flooded from the player start reaches the key cell with the door closed, does not reach the exit cell with the door closed, and reaches it with the door removed; no reachable cell lies in the outermost ring of cells (the player is enclosed); and each wraith's patrol cells are reachable on the wraith grid (0.35 m) from `patrol[0]` with the door closed. The 2 to 4 minute target and "level 1 within three tries" are playtest items (R17.3, game-feel checklist).

## Simulation

### Step contract

```ts
const STEP_SECONDS = 1 / 60;
function createInitialState(level: Level, attempt: number): SimState;
function step(state: SimState, input: InputFrame, dt: number): { readonly state: SimState; readonly events: readonly SimEvent[] };
```

- `step` is pure (R4.2): it builds a new state, never mutates `state` or `input`, and reads no clock, DOM, Web Audio, or `Math.random`. The frame loop always passes `dt = STEP_SECONDS`; timers count steps, and `dt` scales only distances and noise rates.
- `createInitialState` sets the RNG state to `(level.seed + attempt) >>> 0` (R4.3); the first attempt is 0 and each retry adds 1 for the rest of the session.
- When `state.outcome` is not `playing`, `step` returns `{ state, events: [] }` with the same state object (R11.8).
- Determinism (R4.4) follows from purity, fixed iteration orders (wraiths in level order, sounds in collection order, grid neighbors in a fixed order), and integer step timers.

### Random numbers

`nextRandom(s: number): { value: number; state: number }` is mulberry32 written as a pure step: `state = (s + 0x6d2b79f5) >>> 0`, `value` in `[0, 1)` derived from `state`. The RNG state is a field of `SimState`. The audio side uses `createRng` with its own seeds (see "Sound design"), never this state (R13.10).

### State

```ts
type Outcome = 'playing' | 'won' | 'lost';
type DoorState = 'closed' | 'opening' | 'open';

interface PlayerState {
  readonly position: Vec2;
  readonly heading: number;              // radians, (-PI, PI]
  readonly gait: Gait;                   // 'still' | 'sneak' | 'walk' | 'run'
  readonly strideMeters: number;         // distance since the last footstep
  readonly noise: number;                // [0, 1]
  readonly stones: number;
  readonly hasKey: boolean;
  readonly clapCooldownSteps: number;    // 0 when a clap is ready
  readonly lockedCooldownSteps: number;  // throttle of the locked-door feedback
  readonly noStonesAnnounced: boolean;
}

interface StoneInFlight { readonly landing: Vec2; readonly remainingSteps: number }

interface SimState {
  readonly level: Level;
  readonly scene: Scene;                 // the active scene
  readonly nav: NavGrid;                 // built from `scene` with clearance 0.35 m
  readonly tick: number;                 // steps taken
  readonly rng: number;                  // uint32 RNG state
  readonly player: PlayerState;
  readonly door: { readonly state: DoorState; readonly remainingSteps: number };
  readonly stones: readonly StoneInFlight[];
  readonly wraiths: readonly WraithState[];
  readonly lastHearing: readonly HearingRecord[];  // read by the hearing overlay only
  readonly outcome: Outcome;
  readonly endedAtTick: number | null;
}
```

### Order of one step

1. If `outcome !== 'playing'`, return the state unchanged with no events.
2. Count down `clapCooldownSteps` and `lockedCooldownSteps` (not below 0).
3. **Player.** Turn, move with `slideMove`, update the stride and emit footsteps (with the wall-scrape layer when sneaking along a wall). See "Player movement".
4. **Clap.** If `input.clap` and the cooldown is 0: probe, emit `clap`, set the cooldown to 120 steps (2.0 s), and add 0.35 noise. Otherwise, if `input.clap`, emit `clapDenied`.
5. **Throw.** If `input.throw`: throw when stones remain, otherwise emit `throwDenied`.
6. **Noise.** Apply the noise rule of this step (see "Noise meter").
7. **Stones.** Count down stones in flight; each that reaches 0 emits `stoneImpact` and adds an impact sound.
8. **Key.** If the player does not hold the key and is within 0.6 m of it: take it, emit `key`, and wake every dormant wraith (`dormant -> patrol`, with a `wraithMode` event).
9. **Door.** Closed door within 0.9 m: with the key, start opening (emit `doorOpening`, add the door sound, `remainingSteps = 72`); without the key and with `lockedCooldownSteps = 0`, emit `doorLocked` and set the throttle to 180 steps (3 s). Opening: count down; at 0 replace the scene with `sceneWithoutWall(scene, doorWallId)`, rebuild `nav`, set the door `open`, and emit `doorOpen` (R11.2, R9.11).
10. **Sounds.** Collect this step's sounds in order: the player's presence, then impacts in landing order, then the door sound.
11. **Wraiths.** For each active wraith in level order: hear, change mode (at most once), plan, move with `slideMove`, emit footsteps. See "Wraith state machine".
12. **Outcome.** If the player holds the key, the door is open, and the player is within the exit radius: `won`. Otherwise, if any active wraith is closer than 0.6 m and `wallsBetween(scene, wraith, player) === 0`: `lost`. Won is checked first, so a step that meets both is won (R11.5). Emit `won` or `lost`, set `endedAtTick`.
13. `tick + 1`.

`sceneWithoutWall(scene, id)` returns `{ ...scene, walls: scene.walls.filter((w) => w.id !== id) }`, a new object; the level's scene is never changed. Removing a wall cannot break a scene limit, so the result is a valid scene for every core call. Until the door is open, the door wall blocks movement, hearing, and probes.

### Events

```ts
type SimEvent =
  | { kind: 'footstep'; gait: Exclude<Gait, 'still'>; position: Vec2; scrape: { wallId: string; point: Vec2 } | null }
  | { kind: 'clap'; listener: Listener; probe: ProbeResult }
  | { kind: 'clapDenied'; remainingSeconds: number }
  | { kind: 'throw'; from: Vec2; landing: Vec2; flightSeconds: number }
  | { kind: 'throwDenied'; first: boolean }
  | { kind: 'stoneImpact'; position: Vec2 }
  | { kind: 'key'; position: Vec2 }
  | { kind: 'doorLocked' } | { kind: 'doorOpening' } | { kind: 'doorOpen' }
  | { kind: 'wraithMode'; id: string; from: WraithMode; to: WraithMode }
  | { kind: 'wraithStep'; id: string; position: Vec2 }
  | { kind: 'won'; seconds: number }
  | { kind: 'lost'; wraithId: string; seconds: number };
```

No event carries a wraith position except `wraithStep`, which only the audio plan and captions read; the clap event carries the probe of the active scene, which contains walls only (R6.5).

### Frame loop and interpolation

`advanceClock(accSeconds, frameSeconds)` clamps `frameSeconds` to `[0, 0.25]` (R4.5), adds it to the accumulator, and returns `steps = min(5, floor(acc / STEP_SECONDS))`, the new accumulator (`acc - steps * STEP_SECONDS`, then reduced below one step if 5 steps were not enough, so no backlog survives), and `alpha = acc / STEP_SECONDS` in `[0, 1)`. While paused or after the level has ended, the loop runs no steps and resets the accumulator (R4.7).

`interpolateListener(prev, next, alpha)` interpolates positions linearly and headings along the shorter arc: `normalizeAngle(h0 + alpha * normalizeAngle(h1 - h0))` (R4.6). The same interpolated player listener goes to `engine.setListener` and `sonar.setView` each frame. Wraith loop positions are interpolated the same way.

## Input mapping

`KEY_BINDINGS` is the single table for input code, the controls screen, and the README (R16.3). Bindings use `KeyboardEvent.code`, so they follow key position on any layout.

| Command | Codes | Kind |
| --- | --- | --- |
| `forward` | `KeyW`, `ArrowUp` | held |
| `back` | `KeyS`, `ArrowDown` | held |
| `left` | `KeyA`, `ArrowLeft` | held (step left) |
| `right` | `KeyD`, `ArrowRight` | held (step right) |
| `turnLeft` | `KeyQ` | held |
| `turnRight` | `KeyE` | held |
| `run` | `ShiftLeft`, `ShiftRight` | held |
| `sneak` | `KeyC` | held |
| `clap` | `Space` | press |
| `throw` | `KeyF` | press |
| `pause` | `Escape` | press |
| `overlay` | `KeyH` | press (presentation only, never reaches `step`) |

- `InputLatch` holds the set of held commands, latched presses, and accumulated mouse turn. `keydown` calls `pressKey` (repeats ignored for press commands), `keyup` calls `releaseKey`, `blur` releases everything. `takeFrame(latch)` returns an `InputFrame` and a latch with presses and mouse turn consumed, so a press between two steps is never lost and is used exactly once.

```ts
interface InputFrame {
  readonly forward: -1 | 0 | 1;      // forward minus back
  readonly strafe: -1 | 0 | 1;       // right minus left
  readonly turnAxis: -1 | 0 | 1;     // turnRight minus turnLeft
  readonly mouseTurnRadians: number; // clamped to [-PI / 2, PI / 2] per step
  readonly run: boolean;
  readonly sneak: boolean;
  readonly clap: boolean;
  readonly throw: boolean;
}
```

- Mouse turning (R5.2): while pointer lock is active, `movementX` adds `MOUSE_RADIANS_PER_PIXEL = 0.0025` per CSS pixel to the latch; positive is a right turn. A click on the canvas during play calls `requestPointerLock()`.
- During play, `keydown` for every bound code calls `preventDefault()` (R5.7), including Ctrl-modified letters such as Ctrl+S and Ctrl+D. Ctrl+W, Ctrl+T, and Ctrl+N cannot be blocked, so a `beforeunload` handler is set while a level is in progress (R5.8), and the controls screen recommends C for sneaking.
- In menus, keys keep their normal meaning; `Escape` closes the open dialog.

## Player movement

- `gaitOf(input)`: `still` when `forward` and `strafe` are both 0; otherwise `sneak` when `sneak` is held (sneak wins over run, R5.4), `run` when `run` is held, else `walk`.
- Turning (R5.5): `heading = normalizeAngle(heading + turnAxis * 2.6 * dt + mouseTurnRadians)`, applied before moving, so the move uses the new facing.
- Direction (R5.3): `v = forward * (cos h, sin h) + strafe * (cos(h + PI/2), sin(h + PI/2))`, normalized to length 1 when not zero, so a diagonal is not faster.
- Move (R5.6): `wanted = position + v * speed * dt` with speeds 0.8, 1.5, 3.0 m/s; `next = slideMove(scene, position, wanted, 0.3)`. The player "moved" when `|next - position| > 1e-6` m; pushing into a wall without sliding is not moving and makes no noise.
- Footsteps (R5.9): `strideMeters += |next - position|`; when it reaches the gait's stride (0.55, 0.75, 1.0 m), emit `footstep` and subtract the stride (at most one footstep per step). Stopping keeps the remainder; changing gait does not reset it.
- Wall scrape (R5.10): when the gait is `sneak` and `nearestWall(scene, next)` is within `0.3 + 0.12 = 0.42` m, the footstep carries `scrape: { wallId, point }` with the closest point on that wall.

## Clap and reveal

Simulation (R6.1, R6.2): `probe(scene, player.position, { rayCount: 360, maxDistance: 30 })` with no bounces, from the position after this step's move. The clap event carries the listener and the probe result. During the cooldown, `clapDenied` carries the remaining time for the HUD.

Presentation, in the frame that handles the event, with `t0 = performance.now() / 1000`:

1. `sonar.pulse(event.probe)`. The renderer was created with `pulseSpeed: 1 / GAME_TUNING.delayPerMeter` (33.3 m/s), `holdSeconds: 0.3`, and `fadeSeconds: 1.2`, so each hit appears when the ring reaches it and stays about 1.5 s (R6.3).
2. `planClapReveal(scene, level, event, hasKey)` returns:
   - **Echoes (R6.6):** group first hits by `wallId`, keep each wall's nearest hit, sort by distance (ties by wall order in the scene), keep the first 6. Each echo cue is `spatialize(event.listener, hit.point, 0, GAME_TUNING)` with its `delaySeconds` kept, so the echo arrives at `d * 0.03` s, the moment its wall lights up.
   - **Markers (R6.4):** the key (only while not taken) and the exit, each when within 30 m of the clap origin, with `revealAt = revealTime(t0, d, pulseSpeed)` and a factor of 1 when `wallsBetween(scene, origin, marker) === 0`, else 0.35. The overlay draws them at `factor * hitOpacity(now, revealAt, 0.3, fade)`.
   - **Door outline:** when any ray's first hit is on the door wall, the full door segment in the door color, revealed at the nearest door hit.
3. Snapshot `clapReveal` starts; the clap layers play head-locked; the echoes are handed to the engine at once with their delays (at most 6 per clap; the engine is created with `maxVoices: 24`, so with up to 8 loops at least 16 one-shot voices remain and pending echoes are not stolen in normal play, R13.12).

A clap never reveals a wraith (R6.5, R12.5): wraiths are not part of the scene, so no ray can hit one; `planClapReveal` takes no wraith input; and the overlay draws wraiths only in the hearing overlay. An example test checks that the plan has the same value with and without wraiths in the state.

The view is centered on the player with the heading up (R6.7), as the renderer draws it. Under reduced motion the renderer drops the ring and halves the fade; the overlay passes the halved fade (0.6 s) to `hitOpacity`.

## Noise meter

Per step (R7.1 to R7.4, R7.6), with `rate(floor, gait)` per second:

| Gait | `stone`, `bone` | `water` |
| --- | --- | --- |
| `still` | 0 | 0 |
| `sneak` | 0 | 0.02 |
| `walk` | 0.05 | 0.08 |
| `run` | 0.25 | 0.30 |

```text
added = (moved ? rate(floor, gait) * dt : 0) + (clapAccepted ? 0.35 : 0)
noise = added > 0 ? min(1, noise + added) : max(0, noise - 0.15 * dt)
```

Stone impacts and the door are separate sounds and never change `noise`. The HUD shows `noise` as a thin bar (R7.5).

## Hearing through the core

```ts
interface Sound { readonly kind: 'presence' | 'impact' | 'door'; readonly position: Vec2; readonly loudness: number }
interface HearingRecord {
  readonly wraithId: string; readonly sound: Sound;
  readonly walls: number; readonly perceived: number; readonly threshold: number; readonly heard: boolean;
}
function perceivedLevel(listener: Listener, sound: Sound, walls: number, tuning: Tuning): number;
/** The part of a wraith that hearing reads. `WraithState` plus its spec's threshold satisfies it. */
interface Hearer { readonly id: string; readonly position: Vec2; readonly heading: number; readonly threshold: number }
function hearSounds(hearer: Hearer, sounds: readonly Sound[], scene: Scene, tuning: Tuning): readonly HearingRecord[];
```

`hearSounds` takes a `Hearer` rather than a `WraithState`, so `hearing.ts` does not depend on `wraith.ts` and its tests can be written before the wraith state exists.

Sounds of a step (R8.2): `presence` at the player position with loudness `noise` (after this step's noise rule); `impact` at each landing point with loudness 0.4; `door` at the door wall's midpoint with loudness 0.3, in the step the door starts to open.

For each active wraith `w` and sound `s` (R8.1, R8.3, R8.4):

```text
walls     = wallsBetween(activeScene, w.position, s.position)
perceived = spatialize({ position: w.position, heading: w.heading }, s.position, walls, GAME_TUNING).gain * s.loudness
heard     = perceived > w.threshold
```

There is no other rule: no line of sight, no range limit, no extra attenuation (R8.5). `GAME_TUNING` is the one `Tuning` object passed to every `spatialize` call in the app, for hearing and for the player's audio.

```ts
export const GAME_TUNING = createTuning({ rearLowpassFactor: 0.35 });
```

Only the rear low-pass changes from `DEFAULT_TUNING`, to make "behind" duller for the player (turn to resolve, concept review F4); hearing uses only the gain fields, so hearing numbers follow the core defaults: `gain = 0.8 * (1 / max(d, 1)) * 0.4 ^ walls`. A sound is heard closer than `dMax = 0.8 * loudness * 0.4 ^ walls / threshold` (for `dMax >= 1`):

| Sound (threshold 0.02) | Loudness | Open | 1 wall | 2 walls (through a solid block) |
| --- | --- | --- | --- | --- |
| A clap from silence | 0.35 | 14 m | 5.6 m | 2.2 m |
| Walking 4 s on stone | 0.2 | 8 m | 3.2 m | 1.3 m |
| Running 2 s | 0.5 | 20 m | 8 m | 3.2 m |
| Stone impact | 0.4 | 16 m | 6.4 m | 2.6 m |
| Door starting to open | 0.3 | 12 m | 4.8 m | 1.9 m |
| Sneaking on stone or bone, meter at 0 | 0 | never | never | never |
| Sneaking 10 s in water without stopping | 0.2 | 8 m (16 m at threshold 0.01) | 3.2 m | 1.3 m |

The Bell Crypt's threshold of 0.01 doubles every distance. `wallsBetween` counts every wall the segment crosses, so a path through a solid block usually costs 2 walls, but a path through a block's corner can cost 3 (both walls at the corner plus the far side), and one that grazes a corner can cost 2 with no interior crossing; captions and the hearing overlay report the counted number. Changing a gain field of `GAME_TUNING` changes both hearing and the mix, by design.

## Wraith state machine

```ts
type WraithMode = 'dormant' | 'patrol' | 'investigate' | 'hunt';
interface WraithState {
  readonly id: string;
  readonly position: Vec2;
  readonly heading: number;             // direction of the last move
  readonly mode: WraithMode;
  readonly patrolIndex: number;         // point being walked to
  readonly pauseSteps: number;          // remaining pause at a patrol point
  readonly target: Vec2 | null;         // investigate target, or the player while hunting
  readonly path: readonly number[];     // remaining nav cells
  readonly replanSteps: number;
  readonly heardPlayerSteps: number;    // consecutive steps hearing the presence
  readonly unheardPlayerSteps: number;  // consecutive steps without it, while hunting
  readonly lingerSteps: number;         // steps at the target hearing nothing
  readonly lastHeardPlayer: Vec2 | null;
  readonly strideMeters: number;
  readonly stuckSteps: number;
}
```

Allowed transitions (R9.1), at most one per wraith per step:

| From | To | When |
| --- | --- | --- |
| `dormant` | `patrol` | In the step the player takes the key (R9.2) |
| `patrol` | `investigate` | It hears any sound; target = the loudest heard sound (R9.4) |
| `investigate` | `hunt` | `heardPlayerSteps >= 45` (0.75 s of presence in every step) (R9.5) |
| `investigate` | `patrol` | At the target and `lingerSteps >= 180` (3.0 s hearing nothing); `patrolIndex` = nearest patrol point (R9.5) |
| `hunt` | `investigate` | The loudest heard sound is not the presence (target = that sound), or `unheardPlayerSteps >= 60` (target = `lastHeardPlayer`) (R9.6) |

`ALLOWED_TRANSITIONS` holds exactly these five edges. Each change emits one `wraithMode` event. Ties for the loudest sound go to the earlier sound in collection order (the presence first).

Per mode, with speeds multiplied by `speedScale` (R9.7):

- **Dormant:** no hearing, no movement, no sound events; not drawn, not cued, no loops (R9.2).
- **Patrol (1.0 m/s, R9.3):** walk to `patrol[patrolIndex]`. Arrival within 0.05 m sets `pauseSteps = Math.floor((1.5 + r) * 60)` with `r` from `nextRandom`, so the pause is in `[90, 150)` steps (`floor`, not `round`, keeps 150 out); when the pause ends, `patrolIndex = (patrolIndex + 1) % patrol.length`. A one-point patrol stands guard.
- **Investigate (1.6 m/s):** retarget to the loudest heard sound each step it hears one, and reset `lingerSteps`. `heardPlayerSteps` counts consecutive steps in which the presence was heard and resets to 0 otherwise. "At the target" means within 0.3 m, or the path is used up and the last move was blocked. `lingerSteps` counts steps at the target hearing nothing.
- **Hunt (2.5 m/s):** while the presence is heard and is the loudest, target the player's current position and record `lastHeardPlayer`. Without the presence, keep moving toward `lastHeardPlayer` and count `unheardPlayerSteps`. On leaving hunt, `heardPlayerSteps = 0`.

A decoy works because a stone impact is louder than a quiet player's presence for one step, and after that step a player with the meter near 0 is not heard at all. A noisy player is retargeted at once, by the same rule, which is the lesson of the Bell Crypt.

Movement: the next waypoint is the center of the first cell of `path`; after the path, the target point itself. `wanted = position + dir * min(speed * dt, distance to waypoint)`, `next = slideMove(scene, position, wanted, 0.35)` (R9.10). A waypoint is popped within 0.1 m. Footsteps every 0.8 m emit `wraithStep`. A safety valve: when a wraith makes less than 1e-4 m of progress for 120 steps, it drops its path and replans; on patrol it also advances `patrolIndex`.

Catching (R9.12) is checked in the outcome phase: distance below 0.6 m between centers and no wall between them. Wraiths do not block the player and do not collide with each other.

## Navigation grid and A*

`buildNavGrid(scene, clearanceMeters)` with `CELL_METERS = 0.5`:

- `cols = ceil(width / 0.5)`, `rows = ceil(height / 0.5)`; cell `(c, r)` has index `r * cols + c` and center `((c + 0.5) * 0.5, (r + 0.5) * 0.5)`.
- A cell is walkable exactly when its center lies inside the bounds and `pointSegmentDistance(center, wall) >= clearanceMeters` for every wall (R9.8). The simulation uses 0.35 m; level checks also build a 0.3 m player grid.
- `isConnected(grid, i, j)`: `j` is one of the 8 neighbors of `i`; both are walkable; a diagonal also needs both orthogonal cells it passes walkable (no corner cutting); and `wallsBetween(scene, center(i), center(j)) === 0`. Edges are computed once per grid build into a bitmask per cell (8 bits, stored in a plain `number[]`, not a typed array, because states are deep-frozen in tests and `Object.freeze` throws on a non-empty typed array), so path finding does no geometry.
- Cost 1 per orthogonal step and `SQRT2` per diagonal (in cells); octile heuristic, which is consistent, so A* returns a shortest path (R9.9). The open set is a binary heap ordered by `(f, h, index)`, and neighbors are expanded in a fixed order (E, SE, S, SW, W, NW, N, NE), so results are deterministic.
- `findPath(grid, start, goal)` returns the cell chain from `start` to `goal` inclusive, or `null` when `goal` is unreachable. `nearestReachableCell(grid, start, point)` returns the reachable cell whose center is nearest the point (ties by lower index), from the closed set of the failed search. An unreachable target sends the wraith to that cell (R9.9).
- The start cell is the wraith's own cell when walkable, else the nearest walkable cell with no wall between it and the wraith.
- Accepted limit: edges are checked only with `wallsBetween === 0`, not for clearance along the segment, so the outer lanes through a 2 m gap pass about 0.25 m from the gap's wall endpoints, closer than the 0.35 m wraith radius. `slideMove` deflects the wraith around the endpoint without crossing the wall, and the 120-step safety valve (see "Wraith state machine") handles a snag. This is accepted for simplicity; the level checks and Property 5 still hold.
- Replanning: when the target's cell changes, when the path is empty and the target is not reached, on `doorOpen` (the grid is rebuilt, R9.11), and while hunting at most every 15 steps (0.25 s).

Sizes: the Bell Crypt grid is 64 x 44 = 2816 cells; building it is 2816 x 35 distance checks plus about 22,000 `wallsBetween` calls, done at level start and once when the door opens.

## Stones

- Throw (R10.1): `probe(scene, player.position, { rayCount: 1, maxDistance: 8, fan: { heading: player.heading, spread: 1e-3 } })`. A single fan ray points exactly at the heading. With a hit at distance `d`, `landing = origin + dir * max(0, d - 0.05)`; with no hit, `origin + dir * 8`.
- Flight (R10.2): `remainingSteps = max(1, round(distance / 12 * 60))`. Emit `throw`; at landing emit `stoneImpact` and add the impact sound (loudness 0.4) to that step's sounds. A throw adds no noise.
- Presentation (R10.3): the throw whoosh is head-locked; the impact plays the floor's impact pool at the landing point with `spatialize(listener, landing, wallsBetween(scene, listener.position, landing), GAME_TUNING)` and delay 0; `sonar.pulse(planStonePulse(scene, landing))`, a probe with 90 rays and 3 m from the landing point.
- Count (R10.4): `stones` starts at the level value; the HUD shows it.
- Empty (R10.5): `throwDenied` with `first: !noStonesAnnounced`; the game plays `uiDenied` and, when `first`, the live region says "No stones left".

## Key, door, exit, win, lose

- Key (R11.1): within 0.6 m. The game plays `keyChime` with the `keyPickup` snapshot, draws a glint at the key, sets the HUD to "Key: taken", and announces "Key taken". Dormant wraiths wake in the same step.
- Door: "within 0.9 m of the door wall" is `pointSegmentDistance(player, door) <= 0.9`.
  - Locked (R11.3): `doorLocked` at most once every 3 s; the game plays `doorLocked` at the door midpoint, flashes the door outline (opacity 1 to 0 over 0.6 s, drawn even when not revealed, because the player touched it), and announces "The door is locked".
  - Opening (R11.2): `doorOpening` starts the door grind (enter, loop, exit) at the midpoint and announces "The door is opening"; the outline shrinks toward its `a` end over 1.2 s. After 72 steps the scene is replaced, `doorOpen` plays the grind exit and announces "The door is open".
- Win (R11.4, R11.6): key, door open, and the player within `exit.radius` of the exit. The game fades wraith loops, plays the hunt exit if hunting, plays `escape`, shows the win screen with the level name and the time (`seconds` as `m:ss`), stores the level as cleared, unlocks the next level, and announces "Level cleared".
- Lose (R11.7): the game plays `deathSting` (or `deathStingSoft`) with the `death` snapshot, fades wraith loops, shows the red flash (or the slow fade under reduced intensity) and the lose screen, and announces "Caught". `R` or `Enter` retries with `attempt + 1`.
- After the end (R11.8), `step` returns the same state; the frame loop runs no steps anyway.

## Threat cues

The game draws each wraith's sound as ripples at the screen edge (R12.2, R12.6). `threatWaves(listener, wraiths)` returns one `ThreatWave` for every non-dormant wraith closer than 10 m to the player, whether or not walls are between. Distance alone sets the wave's `closeness` and its `color`; the wraith's mode only sets the `hunting` flag:

```text
d         = distance(player, wraith)                       meters, interpolated positions
proximity = 1 - d / 10                                     in [0, 1] for d <= 10
fadeIn    = clamp((10 - d) / 1.5, 0, 1)                    0 at 10 m, 1 from 8.5 m inward
closeness = (0.45 + 0.55 * proximity) * fadeIn             = threatStrength(d); 0 at 10 m, 1 at 0 m
color     = linear per-channel blend of the stops below by d   = threatColor(d)
wave      = { bearing: relativeBearing(listener, wraith.position), closeness, color, hunting: mode === 'hunt' }
```

A wraith whose closeness is 0 (exactly 10 m or farther) gives no wave. At 0 m the bearing is undefined, so it is 0 (ahead).

| Distance | Color | Role |
| --- | --- | --- |
| 10 m | `#7d1228` | Deep red, barely there |
| 5 m | `#b3122e` | `--blood` |
| 0 m | `#ff4a3a` | Bright scarlet |

No channel of a stop is lower than the same channel of the stop before it toward the near end, so the rounded blend never gets darker as a wraith nears (Property 10). The stops, the 0.45 floor, and the 1.5 m fade-in are starting values in `config.ts`, tuned on screen. `threatStrength(d)` and `threatColor(d)` are pure exported helpers, and `threatWaves` composes them. Positions are the interpolated ones of the frame.

`drawThreatWaves` in `view.ts` draws the waves on the overlay canvas, after the player triangle and before the hearing overlay. The game does not call the core renderer's `setDirectionCues`. The look is the owner's to tune through the `WAVE_*` constants at the top of `view.ts`; sizes are CSS pixels times the device pixel ratio, so the ripples keep their size on any display scaling.

- **Source.** A point on the screen edge in the wraith's direction: the ray from the screen center at the wave's `bearing` (the view is heading-up, so the top of the screen is ahead and a positive bearing is to the right), cut by a rectangle inset 40 px from the canvas edge (`WAVE_EDGE_MARGIN_PX`).
- **Ripples.** Three per wraith (`WAVE_RINGS`), each a nested arc of a circle around the source, on the side that faces the player. A ripple starts at a radius of 10 px (`WAVE_START_RADIUS_PX`) and grows to the wave's reach on a strong ease-out, `1 - (1 - phase)^4`, so it leaves the edge fast and settles. It fades in over the first 12 % of its life (`WAVE_FADE_IN_SHARE`) and fades out as it goes, by `(1 - phase)^1.5`. The crest is a gradient along the arc: clearest facing the player and transparent at both tips. A soft glow (4 to 12 px of `shadowBlur`, by closeness) surrounds it. The source also shows a small dot (2 to 4.5 px in radius) that beats with each new lead ripple, so the eye finds where the sound comes from.
- **Timing.** A ripple takes 1.8 s from birth to gone (`WAVE_PERIOD_SECONDS`); a hunting wraith's takes 0.9 s (`WAVE_HUNT_PERIOD_SECONDS`), so its ripples come twice as fast. The three ripples of a wraith are a third of a life apart, and each further wraith is offset by `WAVE_PHASE_SPREAD` (0.37 of a life) so that two wraiths do not beat in lockstep.
- **Closeness `c` sets four things.** Clarity, the opacity of the clearest part, from 0.22 to 1 (`WAVE_MIN_CLARITY`): `0.22 + 0.78 c`. Thickness from 1.2 to 6.7 px (`WAVE_MIN_WIDTH_PX`, `WAVE_WIDTH_RANGE_PX`), tapering to half as a ripple spreads. Reach from 70 to 260 px (`WAVE_MIN_REACH_PX`, `WAVE_MAX_REACH_PX`), at most 60 % of the way from the source to the player (`WAVE_MAX_REACH_SHARE`). Spread, half the angle of the arc, from 0.5 to 0.85 rad (`WAVE_MIN_HALF_ANGLE`, `WAVE_MAX_HALF_ANGLE`). The color is `threatColor(d)`.
- **Reduced motion.** The ripples stand still in a fixed pose (`WAVE_STATIC_PHASES`: 0.18, 0.5, and 0.82 of a life), so direction and distance still read but the hunting rhythm does not (open question 20).

Distance reads from clarity, thickness, reach, and spread as well as from the hue (the edge of the view is poor at telling hues apart, and a red-green color-blind player still sees brightness and size); the color shift only reinforces it. Closeness fades in over the outermost 1.5 m, so a wraith crossing 10 m shows its faintest, thinnest, shortest ripples first and does not appear at full strength.

`threatCues(listener, wraiths, nowSeconds)`, `huntPulse(nowSeconds)`, and the `HUNT_PULSE_MID` (0.8), `HUNT_PULSE_SWING` (0.2), and `HUNT_PULSE_HZ` (1.5) constants are the first version of the cue: one core `DirectionCue` per wraith whose strength was `threatStrength(d)` times `huntPulse(now)` (0.6 to 1) while hunting. They stay in `threat.ts` and `config.ts` and are still covered by tests (the `threat` example tests, Properties 7 and 10), but the game no longer calls them.

Audio cues (R12.1): every active wraith has its moan loop, footsteps, and whispers at its position through `spatialize` with its wall count, so walls muffle them; while any wraith hunts, the head-locked hunt tone plays.

Sound-off counterparts (R12.3):

| Audio event | Visual counterpart |
| --- | --- |
| Clap echoes | Walls light up as the ring reaches them |
| Wraith moan, steps, whispers | Red sound ripples leaving the screen edge toward the player in the wraith's direction, clearer, thicker, longer, and hotter the closer it is |
| Hunt tone | The wraith's ripples come twice as fast (0.9 s per ripple instead of 1.8 s); not under reduced motion (open question 20) |
| Stone impact | A small sonar pulse at the landing point |
| Key chime | Glint, HUD "Key: taken" |
| Locked thud | Door outline flash, HUD hint "Needs the key" for 2 s |
| Door grind | Door outline shrinking; HUD text "Door opening" |
| Footsteps and running | The noise bar |
| Wall scrape | Short outline of the touched wall |
| Denied tick | HUD clap ring or stone count flashes |
| Death sting | Red flash or slow fade, lose screen |
| Escape | Win screen |

Captions (R12.4), when on: `captionFor(kind, bearing, walls)` gives text such as `Wraith moaning, ahead left, through a wall`. Directions use SonarSight's bands so both apps speak alike, with `a = |b|` and the side from the sign of `b` (positive is right): `ahead` when `a <= PI/12`; `ahead left/right` when `a < 3PI/8`; `left/right` when `a <= 5PI/8`; `behind left/right` when `a < 11PI/12`; `behind` otherwise. Captioned sources: wraith (moan and whispers, at most once per wraith per 4 s, only within 10 m), `Wraith hunting` on entering hunt, `Stone landed`, `Door grinding`, `Locked door`, `Key`. At most 3 captions show at once, each for 2.5 s, in a bottom-center strip in bone-white on 60 % black.

## Rendering layers

From back to front:

1. Page background `--void`.
2. **Sonar canvas:** `createSonarRenderer(canvas, { pixelsPerMeter: 28 * dpr, pulseSpeed: 1 / GAME_TUNING.delayPerMeter, holdSeconds: 0.3, fadeSeconds: 1.2, color: '#00e5ff', reducedMotion })`, followed at once by `sonar.start()` (the renderer draws only between `start()` and `stop()`). `reducedMotion` is read once at startup from `matchMedia('(prefers-reduced-motion: reduce)')` and passed explicitly, so the overlay's halved fade always matches the renderer. Rings, wall hits, and outlines; it no longer draws any threat cue. Leaving a level and `pagehide` call `sonar.dispose()`.
3. **Overlay canvas**, cleared and redrawn each frame (R15.3): revealed key (a bone-white key glyph, 10 px) and exit (an arch glyph, 12 px) markers, the door outline in `--door`, the key glint, touched-wall outlines, the player as a 10 px bone-white triangle at the center at 0.6 opacity, the wraiths' sound ripples (`drawThreatWaves`, see "Threat cues"), and the hearing overlay when on. World positions come from `worldToScreen(listener, point, width, height, 28 * dpr)` (the ripples use the wave's bearing instead); glow is a CSS `filter: drop-shadow` on this canvas.
4. Fog vignette (CSS, decorative, `pointer-events: none`).
5. **DOM HUD** (`aria-hidden="true"`, R15.4): bottom-center noise bar (4 px high, 40 % of the width, bone fill that turns `--blood` above 0.6), "Stones N" at the bottom left, "Key: none" or "Key: taken" at the bottom right, and a clap ring icon that fills during the cooldown with the text "Clap ready" when ready. The H state shows as "Hearing overlay (H)" at the top right while on.
6. Caption strip.
7. Screens and dialogs (native `<dialog>`, top layer).
8. **Live region** (`aria-live="polite"`, visually hidden, R15.5): "Key taken", "The door is locked", "The door is opening", "The door is open", "No stones left", "Level cleared", "Caught", "Paused".

Canvas sizing (R15.7): a `ResizeObserver` sets both canvases to `Math.round(clientSize * devicePixelRatio)`; a device pixel ratio change disposes and recreates the renderer with the new `pixelsPerMeter`.

### Hearing overlay

`hearingOverlayModel(state)` reads `state.wraiths`, `state.nav`, and `state.lastHearing` and returns primitives; `view.ts` draws them (R18.2). It never writes simulation state; `H` toggles a flag in `main.ts` only.

- Each active wraith: a 0.35 m ring in `--blood`, its id and mode in 12 px monospace, and its remaining path as a dashed `--ash` polyline through cell centers.
- Each record of the last step: a line from the wraith to the sound (solid `--blood` when heard, dotted `--ash` when not), labeled at its midpoint, for example `presence 0.031 > 0.020 · 1 wall · heard` or `impact 0.004 ≤ 0.010 · 2 walls`.
- A legend at the top left: "What the wraiths hear (H)".

## Visual design

The look is gothic Kiroween: candlelit black, bone, and one cold cyan sense. Implementation tasks for screens, transitions, and motion load the `jl-emil-design-eng` and `jl-animate` skills before writing code.

| Token | Value | Use |
| --- | --- | --- |
| `--void` | `#030305` | Play screen and page background |
| `--crypt` | `#0d0b10` | Menu panels and dialogs |
| `--bone` | `#e8dfc8` | Titles, text, markers, focus ring (about 16:1 on `--void`) |
| `--ash` | `#9c9484` | Secondary text, hints (about 6.9:1 on `--void`) |
| `--sonar` | `#00e5ff` | Sonar reveal (the core default, shared with SonarSight) |
| `--blood` | `#b3122e` | The 5 m color stop of the threat ripples, high noise, death flash (non-text) |
| `--door` | `#c8b68e` | Door outline (a dim bone) |
| `--ember` | `#d9a441` | Candle afterglow on menu titles only |

- The play screen uses only `--sonar`, `--blood`, and `--bone` prominently (R15.1); `--door` is a dim variant of bone.
- Type: titles in a serif stack `"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif`, bone-white, letter-spaced 0.08 em; body `system-ui`, 16 px or more; HUD numbers in `ui-monospace, "Cascadia Mono", Consolas, monospace`.
- Candle-flicker afterglow (R15.2): menu titles have a two-layer `text-shadow` in `--ember` and `--bone`, whose opacity follows a CSS keyframe track with irregular stops (2.7 s, values 0.55 to 0.85), so it never looks periodic.
- Fog vignette: a radial gradient darkening the edges to `--void`, plus two large blurred fog layers at 6 % opacity drifting by `transform` over 60 s and 85 s loops. On the play screen the vignette is static and the fog stays below 4 % so it never hides a reveal.
- Screens: title, level select, controls, settings, level card, play, pause, win, lose. Transitions fade through black in 400 ms (`opacity` only, ease-out); the level card holds 1.6 s unless a key skips it (R16.5). Win: the bone title fades up with a candle glow. Lose: a `--blood` flash to 0.35 opacity over 120 ms, a fade to black over 600 ms, and a 6 px screen shake decaying over 250 ms.
- Focus (R15.8): `outline: 2px solid var(--bone); outline-offset: 3px` on every focusable control.
- Reduced motion (R15.6): no fog drift, no candle flicker (a static glow), no shake, and transitions become a 150 ms crossfade. The sonar ring is dropped by the renderer; every reveal, marker, outline, threat ripple (standing still), and the door shrinking stay, because they carry information.
- Reduced intensity (R14.4): no red flash (a 900 ms fade to black instead) and no shake.

## Sound design

The rules are the shared Celeste-derived ones (variant pools with shuffle, parameter-driven material, state layers, enter/loop/exit, snapshots, roundness, the murmur machine). The mood is close, damp, and quiet: soft transients, low drones, and one bright sense (the clap and its echoes).

### Key

Pitched sounds are in D minor (R13.8): D, E, F, G, A, B-flat, C. `D_MINOR_HZ` lists the notes used: D2 73.5 (rounded so loops hold whole cycles), A2 110, D3 146.83, F3 174.61, A3 220, D4 293.66, F4 349.23, A4 440, D5 587.33, F5 698.46, A5 880. Deliberate exceptions: `escape` ends on F-sharp (a Picardy third, the relief of escaping); `deathSting` adds E-flat (a minor second against D, the only harsh interval in the game); the hunt loop's Shepard glide passes between notes; whisper bends glide between notes. Unpitched sounds (clap, echoes, steps, impacts, grinds) have no key.

### Buses, levels, snapshots

```ts
export const BUS = { player: 0.9, threat: 1, ambience: 0.5, ui: 0.6, stinger: 0.8 } as const;
export const DUCK_3DB = 0.708;
```

`composeGain(...factors)` clamps each factor to `[0, 1]` (`NaN` becomes 0) and multiplies, exactly as in SonarSight. Every cue gain sent to the engine is (R14.1):

```text
gain = composeGain(spatialGain, LEVEL[sound], BUS[bus], intensity(bus, sound), snapshotFactor(bus, now, active), layerFactor, levelFactor)
```

`spatialGain` is `spatialize(...).gain` for world sounds or 1 for head-locked sounds; `intensity` is 0.5 for the `stinger` bus and the hunt sounds when reduced intensity is on, else 1; `layerFactor` is a per-use factor in `[0, 1]` (the moan's mode factor); `levelFactor` comes from the variant picker.

A snapshot is `{ factors: Partial<Record<BusId, number>>, lowpassHz?: Partial<Record<BusId, number>>, inSeconds: 0.08, outSeconds: 0.3 }` (R13.6). `snapshotFactor(bus, now, active)` is the product over the active snapshots `active` (each `{ id, startSeconds, releaseSeconds }`) of each one's ramped factor (a linear ramp from 1 to the factor over `inSeconds`, hold, a linear ramp back over `outSeconds`), so it stays in `[0, 1]`. A low-pass cap lowers the cue's `lowpassHz` to `min(cue.lowpassHz, cap)` for loops via `updateLoop` and for one-shots started while it holds.

| Snapshot | Trigger and hold | Factors | Low-pass |
| --- | --- | --- | --- |
| `clapReveal` | Clap, held 0.6 s | ambience 0.708, ui 0.708 | none |
| `keyPickup` | Key, held 1.0 s | player 0.708, threat 0.708, ambience 0.708 | none |
| `death` | Lost, held until the lose screen closes | player 0.708, threat 0.708, ambience 0.708 | 800 Hz on those buses |
| `pause` | Pause menu open | player 0.708, threat 0.5, ambience 0.5 | 600 Hz on threat and ambience |

The clap snapshot leaves the threat bus alone, so a clap never masks a wraith. The 3 dB depth and the ramps are the shared defaults, replaced by the owner's FMOD screenshot values when provided (R13.14).

### Cues

- `headLockedCue(gain, pitch)`, played at `aheadOf(listener)`, 1 m ahead of the listener: `{ distance: 1, bearing: 0, pan: 0, gain, lowpassHz: 20000, delaySeconds: 0, pitchRatio: pitch }` (as SonarSight's `headLockedSound`). For the clap, footsteps, throw, hunt tone, stingers, UI, and the ambience bed.
- `worldCue(listener, point, walls, soundId, mix, layerFactor, pitchFactor, levelFactor)`, with `walls = wallsBetween(scene, listener.position, point)` counted by the caller: `s = spatialize(listener, point, walls, GAME_TUNING)`; the cue is `{ ...s, gain: composeGain(...), delaySeconds: 0, pitchRatio: pitchFactor }`. For world one-shots and wraith loops. The distance pitch of `spatialize` is not used here: it would pull pitched sounds (whispers on D3/F3/A3, moans) off the D minor key (R13.8), and `updateLoop` never changes a loop's playback rate, so a loop would keep the pitch of its start distance. Only echoes use the distance pitch: they keep `s.delaySeconds` and `s.pitchRatio * pitchFactor`, and use 0 walls.
- `VariantPicker.next(pool)` returns `{ variant, pitchFactor, levelFactor }` with the SonarSight contract: shuffle order without an immediate repeat, `pitchFactor` uniform within the pool's percent, `levelFactor = 10 ** (-u * 1.5 / 20)` (R13.2). Its RNG is `createRng(0xec40)`; the murmur scheduler uses `createRng(0xec41)`; synthesis uses `hashSeed(soundId) + variantIndex`. None of them is the simulation RNG (R13.10).

### Sound table

All sounds are mono, 48 kHz, synthesized at startup. Every one-shot has an attack of at least 2 ms and ends at silence (R13.9); every tonal body has a gentle low-pass (2-pole, at the stated cutoff); every buffer is peak-normalized to 0.5 (-6 dBFS, below the -1 dBFS bound of R13.10 and R14.2). Pitch offsets are +/-1 % for pitched sounds and +/-3 % for unpitched ones; level offsets are 0 to -1.5 dB for every pool with more than one variant.

| Sound id | Trigger | Recipe | Variants | Position | Bus | Level |
| --- | --- | --- | --- | --- | --- | --- |
| `clapSnap` | Clap (layer 1) | White noise, 2 ms attack, decay constant 6 ms, band-pass 2.6 kHz (Q 1.2, +/-15 % by seed) | 4 | head-locked | player | 0.6 |
| `clapBody` | Clap (layer 2) | Noise through two band-passes at 0.9 to 1.3 kHz (seeded), 3 ms attack, decay constant 25 ms, low-pass 4 kHz | 4 | head-locked | player | 0.5 |
| `clapTail` | Clap (layer 3) | Noise low-passed at 1.8 kHz, 10 ms attack, decay constant 180 ms, 500 ms (the crypt's short room tail) | 3 | head-locked | player | 0.2 |
| `echo` | Each of up to 6 echo walls | Noise burst band-passed at 1.2 kHz, low-pass 3 kHz, 3 ms attack, decay constant 30 ms, 150 ms | 4 | hit point, `GAME_TUNING`, cue delay kept, pitch = cue pitch | player | 0.6 |
| `step.<floor>.<gait>` | Footstep, 3 floors x 3 gaits | stone: low thump (noise 200 to 900 Hz, decay 20 ms) plus a 3 kHz heel tick at -14 dB; bone: 3 to 5 brittle clicks (2 to 4 kHz, 2 ms each) within 30 ms over a soft thud; water: a 15 ms swell of noise 600 to 2500 Hz plus 1 or 2 sine blips gliding 900 to 400 Hz. Gaits: sneak shorter and darker (low-pass 1.5 kHz), walk as stated, run longer with an extra scuff | 4 per pool | head-locked | player | sneak 0.15, walk 0.3, run 0.45 |
| `wallScrape` | Sneaking footstep near a wall (layer on the step, same frame) | Noise band-passed 1.5 to 4 kHz with 40 ms attack and 30 Hz grain modulation, 250 ms | 4 | touch point, 0 walls | player | 0.25 |
| `stoneThrow` | Throw | Noise band-pass sweeping 600 to 1800 Hz over 180 ms, 20 ms attack | 3 | head-locked | player | 0.2 |
| `impact.<floor>` | Stone lands | stone: two resonant pings (2.8 and 1.1 kHz, decay 25 ms) plus a bounce 120 ms later at -8 dB; bone: a rattle of 6 clicks over 150 ms; water: a plop (sine 900 to 300 Hz in 60 ms) plus a splash of noise | 4 per floor | landing, with walls | player | 0.6 |
| `keyChime` | Key taken | Bell arpeggio D5, F5, A5 at 0, 90, 180 ms; partials 1, 2.0, 3.0 at 1, 0.3, 0.1; 5 ms attack, decay constant 0.6 s; low-pass 6 kHz | 2 | head-locked | stinger | 0.45 |
| `doorLocked` | Locked door | Sine 60 Hz thump (decay 80 ms) plus noise low-passed at 400 Hz, a latch rattle at -12 dB | 3 | door midpoint, with walls | player | 0.5 |
| `doorGrindEnter` | Door starts opening | Latch clunk then the grind onset, 300 ms, 5 ms attack | 3 | door midpoint | player | 0.5 |
| `doorGrindLoop` | While opening | Noise band-passed 120 to 300 Hz with stick-slip amplitude at 13 Hz, 1.0 s seamless loop | 1 | door midpoint | player | 0.45 |
| `doorGrindExit` | Door open | Heavy stone thud (sine 55 Hz, decay 150 ms) plus dust (noise low-passed at 900 Hz, decay 350 ms) | 3 | door midpoint | player | 0.5 |
| `escape` | Won | D3 and A3 swell (300 ms attack), then a bell on F-sharp 5 at 0.8 s, 2.2 s total | 2 | head-locked | stinger | 0.5 |
| `levelToll` | Level card | Low bell D3, inharmonic partials 1, 2.4, 3.9 at 1, 0.35, 0.12; 5 ms attack, decay constant 1.2 s, low-pass 2 kHz | 2 | head-locked | stinger | 0.3 |
| `wraithMoan` | Active wraith | Sawtooth D2 (73.5 Hz) with 0.5 Hz vibrato of 15 cents, through formants at 300 and 700 Hz sweeping over the 6.0 s loop, low-pass 1.2 kHz | 2 (one per wraith index) | wraith, with walls | threat | 0.55 x mode factor (patrol 0.7, investigate 0.85, hunt 1) |
| `wraithStep` | Wraith footstep | Dragging shuffle: noise low-passed at 700 Hz, 30 ms attack, 180 ms, plus a soft knock at -10 dB | 4 | wraith, with walls | threat | 0.4 |
| `whisperA.<mood>`, `whisperB.<mood>`, `whisperC.<mood>` | Murmur machine | See "Murmur machine" | 4, 4, 3 per mood | wraith, with walls | threat | 0.35 |
| `huntEnter` | First wraith enters hunt | D2 and A2 swell, low-pass opening 300 to 1500 Hz over 600 ms | 3 | head-locked | threat | 0.35 |
| `huntLoop` | While any wraith hunts | Shepard-Risset glide: 6 sine octaves from D2, each rising one octave per 8.0 s loop under a raised-cosine spectral window centered at 220 Hz; seamless by construction | 1 | head-locked | threat | 0.3 |
| `huntExit` | Last wraith leaves hunt | Falling sigh D3 to A2 over 800 ms, low-pass closing 1500 to 300 Hz | 3 | head-locked | threat | 0.3 |
| `deathSting` | Lost | Cluster D3, F3, A3, E-flat 4, 30 ms attack, decay constant 0.9 s, plus a low noise boom at -6 dB, low-pass 3 kHz | 2 | head-locked | stinger | 0.6 |
| `deathStingSoft` | Lost, reduced intensity | Single tone D3 gliding to A2, 80 ms attack, 1.2 s | 2 | head-locked | stinger | 0.4 |
| `ambience.<floor>` | Level playing | stone: brown noise low-passed at 250 Hz plus a wind band 400 to 800 Hz breathing over 12 s; bone: the same plus two faint creaks at fixed times; water: brown noise plus drips (sine blips 1.2 to 2.4 kHz falling) at fixed times; 12 s seamless loop | 1 per floor | head-locked | ambience | 0.35 |
| `uiMove` | Focus moves in a menu, volume steps | Sine A5, 20 ms, 2 ms attack, decay constant 6 ms | 3 | head-locked | ui | 0.2 |
| `uiSelect` | Activate | D5 then A5, 40 ms each | 3 | head-locked | ui | 0.25 |
| `uiBack` | Close, back, resume | A5 then D5 | 3 | head-locked | ui | 0.25 |
| `uiDenied` | Clap on cooldown, no stones | Dull unpitched tok: noise band-passed at 400 Hz, decay 15 ms | 3 | head-locked | ui | 0.25 |

Notes:

- **Layers (R13.4):** the clap is three layers from independent pools, so its combinations vary widely; a sneaking footstep near a wall plays its `step` and `wallScrape` in the same frame.
- **Material (R13.3):** steps and impacts take the floor (and, for steps, the gait) as parameters and use one pool per combination.
- **Enter, loop, exit (R13.5):** the door grind (enter at 0 s, loop from 0.15 s faded in, exit at 1.2 s with the loop faded out) and the hunt tone (enter on the first hunt, loop while any wraith hunts, exit when none does).
- **Loop fades (R13.13):** `updateLoop` ramps with a fixed 0.05 s time constant, so a target is about 95 % reached after 0.15 s. That is the right ramp for starting a loop from gain 0 and for the 0.3 s release before `stopLoop`. A fade longer than about 0.15 s (the ambience's 2 s fade-in, the door grind loop's 0.3 s fade-in from 0.15 s) is an app-side ramp: `planLoops` takes `now` and each loop's start time, computes the target gain as `targetGain * clamp01((now - startSeconds) / fadeSeconds)`, and `audio.ts` sends that target with `updateLoop` every frame.
- **Seamless loops:** loop frequencies hold whole cycles per loop (73.5 Hz x 6 s = 441 cycles; the vibrato 0.5 Hz x 6 s = 3); noise loops get a 50 ms crossfade from their end into their start; the Shepard loop is periodic by construction.
- **Loop budget (R13.12):** ambience 1, wraith moans up to 3, hunt 1, door grind 1, so at most 6 loops plus loops in their 0.3 s fade, within the cap of 8 loops; the engine is created with `maxVoices: 24` (a CPU cap, not a loudness control), leaving at least 16 one-shot voices for clap layers, echoes, steps, and whispers. Echoes are at most 6 per clap.
- **Hearing safety (R14.2):** buffer peaks 0.5, levels at most 0.6, buses at most 1, the master gain at most 1, then the core limiter. The death sting has a 30 ms attack. The first sound after Begin is the quiet `levelToll`.
- **CC0 (R13.11):** none is planned. If the listening pass (task) finds a sound that synthesis cannot make well (candidates: water steps and splashes, bone rattles), a CC0 recording from Freesound or OpenGameArt is trimmed, normalized to the same peak, and registered in `THIRD_PARTY_NOTICES.md` with its URL, author, and license, with the CC0 deed in `licenses/CC0-1.0.txt`. The app's audio files stay under 2 MB.
- **Owner screenshots (R13.14):** when the Celeste FMOD screenshots arrive, the variant counts, pitch and level offsets, duck depth, and ramps read from them replace the defaults in this table and in `config.ts`.

### Murmur machine

`tickMurmur(state, nowSeconds, mood | null, rng)` is a pure scheduler per wraith; `audio.ts` calls it each frame and plays the syllables it returns as world one-shots at the wraith's interpolated position (R13.7).

| Mood (wraith mode) | Base pitch | Bend | Syllable rate | Phrase pattern | Gap between phrases | Voicing |
| --- | --- | --- | --- | --- | --- | --- |
| `patrol` | D3 | 1 semitone | 2.5 per s | A, A, B, A | 2 to 4 s | 30 % voiced, 70 % breath |
| `investigate` | F3 | 2 semitones | 3.5 per s | A, B, A, B | 1 to 2 s | 45 % voiced |
| `hunt` | A3 | 4 semitones | 5 per s | B, A, B, B | 0.3 to 0.6 s | 60 % voiced |

- Syllable recipe: a sawtooth at the mood's base pitch mixed with noise (the voicing ratio), through a low-pass at 3 kHz and three band-pass formants (Q 8 to 12) that sweep between two vowel targets chosen by seed (F1 300 to 800 Hz, F2 900 to 2200 Hz, F3 2400 to 2800 Hz). Pool A: 90 to 140 ms, steady pitch. Pool B: 180 to 260 ms, a bend up and back by the mood's bend. Pool C: 220 to 320 ms, an ending that falls by twice the bend (rising in `investigate`, like a question). 10 ms attack and release.
- Scheduling: while the mood is set, the scheduler plays the pattern in a loop with the syllable interval, then waits a gap from the audio RNG; picks within a pool use the variant picker. When the mood becomes `null` (dormant, level ended) or changes, it plays one C syllable of the old mood and goes silent (or starts the new mood after it).
- Only the threat bus carries whispers, so the threat ripples cover them visually.

### Synthesis adapter

As in SonarSight: `synth/recipes.ts` holds each recipe as data; `synth/render.ts` renders every `(soundId, variant)` with `new OfflineAudioContext(1, Math.ceil(seconds * 48000), 48000)` from oscillator, seeded noise buffer-source, biquad filter, and gain nodes with scheduled envelopes, then scales to a peak of 0.5. The moans are sums of oscillators with scheduled frequency and gain curves; the Shepard loop is summed in JS by phase accumulation, each voice starting at the phase the voice below reaches at the loop end, so its wrap is exact. Variants differ by seed in every layer: noise, filter centers, and timing, and for tonal layers partial levels, decay, onset, formant targets, and vibrato depth (never pitch). Loop layers have no attack or release (the engine fades loops); the seam crossfade is equal-power when the loop has noise and equal-gain for periodic tones. Loop ids name one sound each (`ambience:<floor>`, `moan:<wraith id>`, `hunt`, `doorGrind`). About 140 buffers are rendered (about 70 s of audio in total, under 15 MB of memory); nothing is fetched. Rendering starts on page load while the title is shown (R2.3) and reports progress for R2.4.

## Sound sets

Sound sets (R21) let the owner compare whole palettes by ear while testing locally. They are pure transformations of the recipe table, so the recipes stay the single source of sound data.

`synth/sets.ts` exports `SOUND_SET_IDS = ['crypt', 'hollow', 'glass', 'close']`, `DEFAULT_SOUND_SET = 'crypt'` (the one constant R21.5 promotes), `applySoundSet(recipes, id): readonly Recipe[]`, and `parseSoundSet(raw: string | null): SoundSetId` (an exact, lowercase, known id, otherwise `DEFAULT_SOUND_SET`). A set is data, a `Voicing`:

| Field | Effect | Never touches |
| --- | --- | --- |
| `brightness` | Multiplies the filter centers and cutoffs of noise layers and the low-pass of tone layers (`hz` of a noise layer, `lowpassHz`, `lowpassToHz`, `sweepToHz`), capped at 9000 Hz | `hz`, `glideToHz`, and `baseHz` of tonal and syllable layers (pitch, R13.8), formants |
| `decay` | Multiplies a non-null `decaySeconds`; when the base layer had `decaySeconds <= durationSeconds / 2`, the result keeps it so (no clipped tails) | Loops (their seams and whole cycles) |
| `attack` | Multiplies `attackSeconds`, floored at 0.002 s (0.03 s for `deathSting`) | Loops |
| `partials` | Multiplies each partial's gain, clamped to `[0, 1]` | |
| `q` | Multiplies the `q` of band-pass noise layers | |

Starting values, tuned by ear:

| Set | Character | `brightness` | `decay` | `attack` | `partials` | `q` |
| --- | --- | --- | --- | --- | --- | --- |
| `crypt` | The shipped sound; the identity | 1 | 1 | 1 | 1 | 1 |
| `hollow` | Darker, roomier, softer | 0.7 | 1.4 | 1.5 | 0.7 | 0.8 |
| `glass` | Brighter, shorter, shimmering | 1.4 | 0.8 | 0.8 | 1.5 | 1 |
| `close` | Dry, near, tight | 1.1 | 0.6 | 0.7 | 1 | 1.3 |

Every set keeps each recipe's `id`, `bus`, `level`, `variants`, `pitchPercent`, `seconds`, `loop`, `pitchedHz`, and layer count, so `POOLS`, `audio-plan`, the picker, and the loop cycle lengths are unchanged. Levels are untouched, and the renderer's peak normalization still applies, so R13.10, R14.1, and R14.2 hold for every set.

Selection happens once at startup: the sound bank renders `applySoundSet(RECIPE_LIST, id)`, where `id` is `DEFAULT_SOUND_SET` in a production build and, in a development build (`import.meta.env.DEV`), `?sounds=<id>` over the stored `echo-crypt.dev.soundSet` over the default (R21.2, R21.3). The sets are a few numbers, so they stay in the bundle; only the choosing is development-only, and `ui.ts` removes the select in a production build. The "Sound set" select only holds the choice; an "Apply and reload" button next to it writes the key (and updates `?sounds=` when the URL has it), drops the `beforeunload` prompt, and calls `location.reload()`, which re-renders the bank (the title's "Preparing sounds" progress covers it). When the owner has picked a favorite, `DEFAULT_SOUND_SET` becomes its id (R21.5) and the development select can stay.

## Settings and progress

Storage keys and parsing are pure (`settings.ts`, `progress.ts`); reading and writing `localStorage` happens in `ui.ts` inside `try`/`catch` (R14.5).

| Key | Value | Default | Invalid value |
| --- | --- | --- | --- |
| `echo-crypt.volume` | A trimmed, non-empty decimal string (`/^\d+(\.\d+)?$/`) whose number is in `[0, 1]`, rounded to 0.05 | `0.8` | Default (so `""` and `"  "` give 0.8, not 0) |
| `echo-crypt.reducedIntensity` | `"true"` or `"false"` | `false` | Default |
| `echo-crypt.captions` | `"true"` or `"false"` | `false` | Default |
| `echo-crypt.progress` | JSON `{ "cleared": ["antechamber", ...] }` | `{ "cleared": [] }` | `[]`; unknown ids are dropped |
| `echo-crypt.guideDone` | `"true"` or `"false"` (R20.1) | `false` | Default |
| `echo-crypt.dev.soundSet` | A sound set id (R21.2); read and written in development builds only | `DEFAULT_SOUND_SET` | `DEFAULT_SOUND_SET` |

- Each field falls back on its own, so one bad value does not reset the others.
- When storage throws (blocked, private mode, quota), settings live for the session and the settings screen and pause menu say "Settings will not be saved in this browser."
- Volume (R14.3): `<input type="range" min="0" max="100" step="5">` labeled "Volume" with `aria-valuetext="<n> percent"`, on the title's settings screen and in the pause menu. On `input` it stores `String(value / 100)` (the gain, not the 0 to 100 slider value, so `parseVolume` reads it back) and calls `engine.setMasterGain(value / 100)` when the engine exists. `createAudioEngine({ masterGain: storedVolume })` uses the stored value from the first sound (R2.2).
- Reduced intensity (R14.4) and sound captions are checkboxes in the same places. So is "First-time guide" (R20.7): checked while `guideDone` is false; unchecking writes `true`, checking writes `false`. In a development build both places also show a "Sound set" select (R21.2), labeled with each set's id and character; in a production build `ui.ts` removes it.
- Progress (R16.1): `isUnlocked(index, orderedIds, cleared)` is true for index 0 and for a level whose predecessor is cleared. `markCleared` adds the id once.
- No login, no server, no analytics (R14.6).

## Menus

- Title (R2.1, R2.7): "EchoCrypt", the line "Headphones strongly recommended", and the buttons Begin (focused), Level select, Controls, Settings. Begin starts the first unlocked level not yet cleared (level 1 on a first visit).
- Level select (R16.1, R3.14): the three levels in order, each a button with its name and "Cleared", "Locked", or "Unavailable: <first error>". Locked and unavailable levels are disabled buttons that stay focusable (with `aria-disabled="true"`) so their state can be read.
- Controls (R16.3): rows from `controlsModel()`, built from `KEY_BINDINGS`, plus "Mouse: turn (click the game to capture the pointer)" and the recommendation to sneak with C.
- Pause (R16.2): Escape opens a `<dialog>` with Resume, Restart, Volume, Reduced intensity, Sound captions, Controls, Quit to title. Escape or Resume closes it. Opening it exits pointer lock.
- Win and lose (R16.4): Next level (when there is one) and Level select; Retry and Level select. `R` and `Enter` retry on the lose screen (R11.7). While the guide is not done, the lose screen adds the tip line of R20.6 under its text, and clearing level 1 marks the guide done (R20.7).
- Level card (R16.5): the level name in the title serif for 1.6 s; any key skips it.
- Menus move focus with Tab and Shift+Tab, and with Up and Down inside the level list; Enter and Space activate. Menu sounds are `uiMove`, `uiSelect`, `uiBack`.

## First-time guide

The guide (R20) is a pure state machine in `guide.ts` plus thin wiring in `main.ts` and `ui.ts`. It replaces the two inline hint lines that `main.ts` had for level 1.

**UX rule.** The game stops only where reading could cost the player: the wake card (a wraith is coming). Everything else is a light hint. A light hint never pauses the game, never takes focus, never blocks a key, sits next to the thing it explains (or on the centered line), and hides itself. So a first clap never freezes the screen: its reveal plays in full, a line above the noise bar says what the bar means, and the first time a wraith's sound waves appear, a line on the centered line says what they are.

`guideStep(state, obs)` returns `{ state, card: CardId | null, hint: string, noiseHint: string }` and never mutates its arguments. `CardId` is `'wake'`. `state` is `{ shown: ReadonlySet<CardId>; noiseHintDone: boolean; waveHintDone: boolean }` and lives for one page load. `obs` is:

| Field | Meaning |
| --- | --- |
| `done` | The stored `guideDone` flag |
| `levelIndex` | 0 for The Antechamber |
| `outcome` | `playing`, `won`, or `lost` |
| `playSeconds` | Play time of this attempt, excluding the time a card or the pause menu was open |
| `movedMeters` | Meters the player has moved this attempt |
| `clapped` | True once the player has clapped in this attempt |
| `noiseRaisedSeconds` | Seconds of play since the noise meter first reached `GUIDE_NOISE_HINT_AT` (0.15) in this attempt, or `null` before it |
| `waveSeenSeconds` | Seconds of play since the first sound wave of a wraith was drawn (`threatWaves` returned at least one wave) in this attempt, or `null` before it |
| `keyTakenNow` | True in the step the key was taken |

- When `done` is true, `levelIndex` is not 0, or `outcome` is not `playing`: no card, empty hints, and the state is returned unchanged.
- Card: `wake` when `keyTakenNow`, at most once (`shown`). The card is returned in the same call as the hints of that frame.
- Controls hint (the centered line, `hint`): `CONTROLS_HINT` from `playSeconds >= 2` until the player has clapped and moved 3 m; otherwise empty.
- Wave hint (the centered line, `hint`): `WAVE_HINT` while `waveSeenSeconds` is in `[0, 8)` and `waveHintDone` is false. It takes the place of the controls hint while it shows, because by then the player has long since stopped needing the controls line.
- Noise hint (the line above the noise bar, `noiseHint`): `NOISE_HINT` while `noiseRaisedSeconds` is in `[0, 8)` and `noiseHintDone` is false.
- A timed hint (noise or wave) that ran its full time is recorded: when its seconds reach 8, the returned state sets `noiseHintDone` or `waveHintDone`, so the hint ends and does not return on a retry. A retry after a loss before the 8 s are up shows it again.
- Texts live in `guide.ts`: `CONTROLS_HINT` ("W A S D to move. Q and E or the mouse to turn. Space to clap."), `NOISE_HINT` ("This bar is your noise. Clapping and running fill it. Wraiths hear it. Stand still and it falls."), `WAVE_HINT` ("Sound waves at the screen edge point to a wraith. Clearer and thicker means closer."), and `CARD_TEXT` for `wake` (a wraith woke, it cannot see and only hears, hold C to sneak or Shift to run). Sneaking is explained on the wake card, where the player needs it.

Wiring:

- **Light hints.** `#hud-hint` carries the controls hint or the wave hint (`hint`). `#hud-noise-hint` sits directly above the noise bar (bottom center, below the door text and the captions), up to 40 em wide, and carries the noise hint. While it shows, the noise bar (`.hud-noise`) gets the class `guided`, the mark that the bar is the subject. Both lines are part of the `aria-hidden` HUD, so each is also sent to the polite live region once when its text changes to a non-empty string. `main.ts` records the play time at which `noise` first reached 0.15 (`GUIDE_NOISE_HINT_AT`) in the attempt and passes `noiseRaisedSeconds`, and records the play time of the first frame in which `threatWaves` returned a wave and passes `waveSeenSeconds`; a wraith at exactly 10 m draws nothing, so it does not start the wave hint. The visual treatment (type, color, plate, glow, motion) is the owner's: the markup and classes are `.hud-hint.shown`, `.hud-noise-hint.shown`, and `.hud-noise.guided`, and the default styling is a plain placeholder from existing tokens. Under `prefers-reduced-motion` the lines appear and hide without a transition.
- **Freeze.** When the wake card opens, the frame loop does what pause does, without the pause menu: `s.paused` is set with `s.card = id`, held input is released, pointer lock is exited (and remembered), the `pause` snapshot is applied, and `<dialog id="dlg-guide">` opens with `showModal()`, focus on its Continue button. The sonar and overlay canvases keep drawing. Continue (button, Enter, Space) and Escape (`cancel`) close it, release the snapshot, clear `s.card`, and resume as `resume()` does. "Skip the guide" does the same and also writes `guideDone = true`. The pause triggers of R4.8 return at once while `s.card` is set. The card buttons ignore clicks for the first 0.3 s after the card opens, so a key still held from play (for example Space from a clap) cannot dismiss it. A hint announced in the frame the card opened is never read, because the modal makes the live region inert; so when the card closes after such a frame, the remembered hints are cleared and the next frame announces the one still showing.
- **Queue.** `guideStep` runs on every unpaused frame, and the card it returns is queued in the session (`waitingCards`) instead of opening at once. The queued card opens only when the last clap is older than `GUIDE_CARD_AFTER_CLAP_SECONDS` (the ring's travel time to the farthest hit, `CLAP_MAX_DISTANCE_METERS * delayPerMeter` = 0.9 s, plus the 0.3 s hold and the 1.2 s fade, 2.4 s in all), the game is not paused, and the guide is not done. So a clap's reveal is never covered by the card, and a one-frame trigger such as taking the key is never lost. A queued card that did not open when the attempt ends or is left is un-marked as shown (`dropWaitingCards`), so a retry can still show it; restarting the guide (R20.5) clears the queue.
- **Done and restart.** Checking the "First-time guide" checkbox also resets the page-load guide state to `INITIAL_GUIDE_STATE`, so the wake card and the timed hints show again. The flag is written when level 1 is won, when the card's skip button is pressed, and when the settings checkbox is unchecked. `ui.ts` reads and writes it inside `try`/`catch` with the other settings, so with blocked storage the guide still works for the page load.
- **Lose tip.** The lose dialog has a hidden `<p id="lose-tip">`, shown while the guide is not done: "Tip: press H while playing to see what the wraith hears, then try again."
- **Card and assistive technology.** The wake card is a labeled dialog (`aria-labelledby` on the title, `aria-describedby` on the text), so a screen reader reads it on opening.
- **Reduced motion.** The card appears without animation under `prefers-reduced-motion` and with a 150 ms fade otherwise.
## Startup, frame loop, and teardown

1. **Load:** render the title (no wait on audio, R2.6); validate the shipped levels; start rendering the sound bank with `OfflineAudioContext` (R2.3). No `AudioContext` exists yet.
2. **Begin**, or a level-select button when no engine exists yet: both are the gesture that starts play after the title's headphones notice, and only these handlers call `createAudioEngine({ masterGain, maxVoices: 24 })` (R2.2). Later level starts reuse the engine. If it throws, say "Audio could not start. You can play without sound." and continue silently (R2.8). If the bank is not ready, show "Preparing sounds" with a progress bar and continue when it completes (R2.4); a failed render is treated like a failed engine.
3. If `engine.context.state` is still `suspended`, show "Press any key to turn on sound" and call `engine.resume()` from that key press (R2.5).
4. **Level start:** create the initial state for `attempt`; dispose any old renderer, create a new one with the startup `reducedMotion` flag, and call `sonar.start()`; start the ambience loop (faded in over 2 s by the app-side ramp, see "Loop fades"), the moans of active wraiths, and the murmur schedulers; show the level card with `levelToll`; set the `beforeunload` handler; start the frame loop when the card ends.
5. **Frame** (`requestAnimationFrame`, `now = performance.now() / 1000`): `advanceClock`; for each step, `takeFrame` and `step`, then dispatch the step's events to `audio-plan`, `reveal`, the HUD, captions, and the live region in order; interpolate the listener; `setListener` and `setView`; update loops (`planLoops`), murmurs, and threat waves (`threatWaves`); draw the overlay; update the HUD.
6. **Pause** (Escape, `visibilitychange` to hidden, window `blur`, or `pointerlockchange` losing the lock during play, R4.8): stop stepping, apply the `pause` snapshot, release held input, open the pause dialog, announce "Paused". Resume removes the snapshot; the next frame's interval is clamped, so no catch-up happens.
7. **Level end:** stop stepping; play the ending; fade every wraith loop and the hunt loop; remove `beforeunload`; after the ending sound starts, show the win or lose screen.
8. **Leave a level** (quit, next, retry, level select): fade and stop every loop, cancel murmurs, `sonar.dispose()`, cancel the frame loop.
9. **`pagehide`:** cancel the frame loop, `sonar.dispose()`, `engine.dispose()`.

## Error handling

| Situation | Behavior |
| --- | --- |
| A shipped level fails `JSON.parse` or `parseLevel` | That level is "Unavailable" with its first error; the others play (R3.14); the `levels` tests prevent it |
| `createAudioEngine` throws, or the sound bank fails | Plain message (R2.8); the game runs silently; audio calls become no-ops; captions turn on for the session so spatial sounds still have text |
| Context stays suspended | A key prompt calls `resume()` (R2.5) |
| `startLoop` returns `false` | The loop is retried next frame; with at most 8 loops it does not happen |
| `playOneShot` returns `false` | Ignored |
| Pointer lock refused or unavailable | Q and E still turn; no message beyond the controls screen |
| `localStorage` throws | Session-only settings and the "will not be saved" note (R14.5) |
| Engine, renderer, or `slideMove` `RangeError` | Not caught: a programmer error that Properties 5 and 7 guard against, surfaced in the console during development |
| Device pixel ratio change | Canvases resized; renderer recreated |

## Correctness properties

Each property gets exactly one property test, tagged `// echo-crypt Property N: <name>`, with the fast-check default of 100 runs. The app writes its own generators in `test/arbitraries.ts`; it does not import the core's test files.

### Shared generator rules

- **Levels:** the three shipped levels, and mutated levels built from them: the player start, the key, and every patrol point moved to random walkable cell centers (player grid for the player and key, wraith grid for patrol points), random `stones` in `[0, 5]`, `floor`, `activate`, `hearingThreshold` in `(0, 1]` (with 0.01 and 0.02 often), `speedScale` in `[0.5, 1.5]`, and `seed` in `[0, 2^32 - 1]`. Each candidate goes through `parseLevel(JSON.parse(JSON.stringify(candidate)))` and only `ok` results are kept.
- **Input sequences:** 1 to 900 frames, generated as runs of 1 to 90 identical held-input frames (so movement and gaits persist), with presses spread through the run: `clap` with probability 0.03 per frame, `throw` 0.02, `mouseTurnRadians` 0 in 80 % of frames and uniform in `[-0.05, 0.05]` otherwise. A bias option raises run and clap rates, so hunts happen.
- **Attempts:** integers in `[0, 20]`.
- **Small scenes** (Properties 3 and 4): bounds width and height in `[2, 30]` m, up to 15 walls with endpoints inside the bounds and length at least 0.001 m, built through `parseScene`.
- Simulations call `step` with `dt = STEP_SECONDS`. No `fc.pre` unless a property says so.

### Property 1: the noise level is bounded and never rises without a noise source

For every level, attempt, and input sequence, after every step `0 <= next.player.noise <= 1`. Let `moved = |next.player.position - prev.player.position| > 1e-6` and `added = (moved ? rate(floor, next.player.gait) * dt : 0) + (the step emitted a clap event ? 0.35 : 0)`. When `added === 0`, `next.noise === max(0, prev.noise - 0.15 * dt)`, so in particular `next.noise <= prev.noise`; when `added > 0`, `next.noise === min(1, prev.noise + added)`. Steps with `stoneImpact` or `doorOpening` events follow the same rule, so neither changes the noise (R7.6). Comparisons are exact, using the same arithmetic as the module.

_Requirements: R7.1, R7.2, R7.3, R7.4, R7.6_

### Property 2: the same seed and the same inputs give the same run

For every level, attempt, and input sequence: two runs from `createInitialState(level, attempt)` produce deep-equal states and deep-equal event lists at every step. Every state given to `step` is deep-frozen first (strict-mode ESM, so a write throws), and every input frame too, so `step` provably does not mutate its arguments. In addition, restarting a run from the state of any step `k` and feeding the remaining inputs reproduces the rest of the run, and, after an outcome, `step` returns the same state object (`===`) with no events.

_Requirements: R4.2, R4.3, R4.4, R11.8_

### Property 3: hearing is monotonic in distance and walls

For every wraith listener (position in `[0, 100]^2`, normalized heading), every direction, distances `0 <= d1 <= d2 <= 500` m along that direction, wall counts `0 <= w1 <= w2 <= 20`, loudness `0 <= l2 <= l1 <= 1`, and threshold `t` in `(0, 1]`: `p1 = perceivedLevel(listener, sound(d1, l1), w1, GAME_TUNING)` and `p2` likewise satisfy `p1 >= p2 * (1 - 1e-12)`, both lie in `[0, GAME_TUNING.maxGain]`, and `p2 > t` implies `p1 > t * (1 - 1e-12)`. For every small scene, hearer (a generated `Hearer` standing in for a wraith), and sound inside the bounds: each `hearSounds` record equals `spatialize(hearer, s.position, wallsBetween(scene, hearer.position, s.position), GAME_TUNING).gain * s.loudness` exactly, with `heard === perceived > threshold`; and adding one more generated wall to the scene never increases `perceived` and never turns an unheard sound into a heard one.

_Requirements: R8.1, R8.3, R8.4, R8.5_

### Property 4: A* paths are shortest connected walkable chains, and none only when unreachable

For every small scene, clearance in `{0.3, 0.35}`, walkable start cell, and any goal cell: the test builds an oracle graph from first principles (its own point-to-segment distance for walkability; 8-neighbors, the no-corner-cutting rule, and the core `wallsBetween` for edges) and runs Dijkstra on it. Then `findPath(grid, start, goal)` is `null` exactly when the oracle cannot reach `goal`; otherwise the path starts at `start`, ends at `goal`, every cell is walkable, every consecutive pair is an oracle edge, and its cost equals the oracle's shortest cost within `1e-9`. For an unreachable goal, `nearestReachableCell(grid, start, center(goal))` is oracle-reachable and no oracle-reachable cell is strictly closer to `center(goal)` (ties to the lower index).

_Requirements: R9.8, R9.9_

### Property 5: no mover ends a step across a wall

For every level, attempt, and input sequence (with the noise bias in half of the runs, so wraiths hunt), for every step: `wallsBetween(prev.scene, prev.player.position, next.player.position) === 0` (the player moves before the door can open in the step), and for every wraith `wallsBetween(next.scene, prevWraith.position, nextWraith.position) === 0` (wraiths move after the door update). Every position is finite.

_Requirements: R5.6, R9.10, R11.2_

### Property 6: the level validator rejects every single injected violation at its path

For every valid base level (shipped and mutated, as JSON values) and every violation from the catalog below, applied once to a deep copy: `parseLevel` returns `ok: false`, the result has no `level` key, `errors.length` is in `[1, 50]`, some error has exactly the expected path, and the input is deep-equal to a copy taken before the call. The catalog, with expected paths: an unknown key at the root, in `player`, in `key`, in `exit`, and in a wraith (`<object path>.<key>`); `format` `"echocore-scene"`; `version` 2; `id` `"Bad_Id"` or 33 characters; `name` `""` or 61 characters; `floor` `"lava"`; `seed` `-1`, `4294967296`, or `1.5`; `player.position.x` set to `width + 1` or the string `"1"`; `key.position` moved 0.1 m from a wall (`key.position`); `exit.radius` 0.4 or 3.1; `door.wallId` `"no-such-wall"`; `stones` 6 or 1.5; a fourth wraith (`wraiths`); a repeated wraith id (`wraiths[1].id`); `patrol` with 0 or 17 points; `activate` `"dawn"`; `hearingThreshold` 0 or 1.1; `speedScale` 0.4 or 1.6; a scene wall endpoint outside the bounds (`scene.walls[k].a.x`); scene `version` 2 (`scene.version`). For every valid base, `parseLevel` returns `ok: true`, the level shares no object or array with the input (checked by walking both), and headings are in `(-PI, PI]`.

_Requirements: R3.2 to R3.12_

### Property 7: every gain sent to the engine is in `[0, 1]`

For every level, input sequence, attempt, picker seed, presentation time, set of active snapshots with start and end times, reduced-intensity flag, and interpolation `alpha` in `[0, 1)`: every cue in the requests of `planEventSounds` for every step's events, of `planLoops` for every state, and of the murmur scheduler passes the engine's cue rule: `gain` is a number in `[0, 1]`, `lowpassHz` and `pitchRatio` are finite and greater than 0, `delaySeconds` is finite and at least 0, and each is finite as a 32-bit float. In addition, `composeGain` of up to 8 arbitrary doubles (including `NaN`, `+/-Infinity`, negatives, and values above 1) is in `[0, 1]` and equals the plain product when every factor is in `[0, 1]`; `snapshotFactor` is in `[0, 1]` for every bus and time; every `threatCues` strength is in `[0, 1]`; and `parseVolume` of any string or `null` is in `[0, 1]`.

_Requirements: R13.1, R14.1, R14.3, R12.2_

### Property 8: the variant picker never plays a variant twice in a row

For every picker seed, map of pools to variant counts (1 to 4, including the counts of `RECIPES`), and sequence of up to 500 picks from random pools: for every pool with at least 2 variants, a pick never equals the previous pick from that pool; every variant is an integer in `[0, count)`; `pitchFactor` is within the pool's percent of 1; `levelFactor` is in `[10 ** (-1.5 / 20), 1]`; and the same seed with the same pick sequence gives the same results.

_Requirements: R13.2_

### Property 9: wraiths change mode only along allowed edges

For every level, attempt, and input sequence (noise bias in half of the runs), for every step and wraith: either the mode is unchanged and the step has no `wraithMode` event for it, or `(prev.mode, next.mode)` is one of the five edges of `ALLOWED_TRANSITIONS` and the step has exactly one `wraithMode` event for it with those `from` and `to`. A `dormant -> patrol` change happens only in a step with a `key` event, and a dormant wraith's position, heading, and timers are unchanged by the step.

_Requirements: R9.1, R9.2_

### Property 10: a closer wraith never gives a dimmer or cooler threat cue

For every listener position and heading, every wraith position, every mode, and every time `now >= 0`:

- `threatCues` returns no cue for a dormant wraith or for a wraith farther than 10 m, and exactly one cue per active wraith within 10 m.
- With `d1 < d2 <= 10` along any direction, `threatStrength(d1) >= threatStrength(d2)`, and `luminance(threatColor(d1)) >= luminance(threatColor(d2))` (relative luminance of the `#rrggbb` color).
- `threatStrength(10) = 0`, `threatStrength(0) = 1`, and every strength is in `[0, 1]`; every color matches `/^#[0-9a-f]{6}$/`.
- A non-hunting cue's strength equals `threatStrength(d)` and its color is `threatColor(d)`, whatever the mode; a hunting cue's strength is in `[0.6, 1]` times `threatStrength(d)`, and `huntPulse(now)` is in `[0.6, 1]` and repeats every 2/3 s.
- The bearing is `relativeBearing(listener, wraith)` and is positive for a wraith on the right.

What the tests cover: the shared helpers `threatStrength`, `threatColor`, and `huntPulse`, and `threatCues`, which composes them. The screen draws `threatWaves` instead, whose `closeness` and `color` are `threatStrength(d)` and `threatColor(d)` of the same distance, so the monotonic bounds above hold for the ripples too. `threatWaves` itself (one wave per non-dormant wraith closer than 10 m, the `hunting` flag, the bearing) and `drawThreatWaves` have no automated test; the "Visual, sound off" checklist covers the drawing.

_Requirements: R12.2, R12.6_

### Property 11: the guide shows each card once, in level 1 only, and only when its trigger holds

For every sequence of up to 200 observations with a non-decreasing `playSeconds` and `movedMeters`, a random `levelIndex` in 0 to 2, a random `outcome`, a `done` flag that is fixed for the run or flips to `true` at a random point, a random `clapped`, a `noiseRaisedSeconds` and a `waveSeenSeconds` that are each `null` or a time of 0 to 20 s (with 0, 7.99, and 8 over-represented), and a random `keyTakenNow`, fed one by one through `guideStep` with the state it returns:

- The card is only ever `wake`, it is returned exactly in the first call where the guide applies (not `done`, level 1, outcome `playing`) and `keyTakenNow` holds, and it never repeats within the run; the returned `shown` set lists the cards returned so far.
- A call returns no card and empty hints (`hint` and `noiseHint`), and leaves the state unchanged, when `done` is true, `levelIndex` is not 0, or the outcome is not `playing`.
- `noiseHint` is `NOISE_HINT` exactly while `noiseRaisedSeconds` is in `[0, 8)` and `noiseHintDone` is false; `hint` is `WAVE_HINT` exactly while `waveSeenSeconds` is in `[0, 8)` and `waveHintDone` is false. Each flag becomes true once its seconds reach 8 and is never cleared.
- The call never mutates its arguments (frozen input), and the same state and observation give the same result.

The controls line and its end are covered by the `guide` example tests.

_Requirements: R20.2, R20.3, R20.4, R20.5_

## Example tests

| Module | Cases |
| --- | --- |
| `level` | The README example parses; `version: 2` gives `unsupported version 2; this build reads version 1`; a scene error path is prefixed (`scene.walls[3].b.x`) and a bracket path keeps its form (`scene["b.x"]`); 60 errors are capped at 50; a missing optional threshold gives 0.02; a heading of `3 * PI` is stored as `PI`; a wall-clearance message names the wall and the distance with 2 decimals; HTML in `name` stays literal text |
| `levels` (shipped) | All three parse `ok`; ids, names, floors, seeds, stones, wall counts (14, 25, 35), and wraith settings match this design; the R17.2 reachability and enclosure checks under "Level checks"; a corrupted copy is reported "Unavailable" while the others stay playable |
| `input` | Every `KEY_BINDINGS` row resolves to its command; sneak and run held gives `sneak`; a press between steps is used once; key repeat does not re-press; `blur` releases all; mouse turn is clamped per step |
| `clock` | 0.25 s cap; at most 5 steps; `alpha` in `[0, 1)`; heading interpolation across `PI` takes the short arc |
| `player` | Diagonal input moves `speed * dt` (not `sqrt 2` times more); turning 2.6 rad/s; strides 0.55, 0.75, 1.0 m give footsteps; pushing straight into a wall makes no noise; a sneak 0.4 m from a wall carries a scrape and 0.45 m does not |
| `sim` clap | Clap probes 360 rays at 30 m; a second clap within 119 steps is denied with the remaining time, and at 120 steps is accepted; the clap adds 0.35 |
| `sim` noise | Rates per floor and gait after 60 steps (walk on stone 0.05, run on water 0.30, sneak on water 0.02); decay to 0 |
| `sim` stones | Landing pulled back 0.05 m from a wall 5 m ahead; no wall gives 8 m; flight 5 m lands after 25 steps; an impact adds no noise; no stones gives `throwDenied` with `first` once |
| `sim` key, door, end | Key at 0.6 m; locked feedback at most every 180 steps; door opening 72 steps, then the active scene is a new object without the door wall, the level scene is unchanged, and the nav grid is rebuilt; won when key, open door, and exit radius; a step that is both won and lost is won; `lastHearing` lists every active wraith and sound of the step; caught at 0.59 m with no wall, not caught at 0.59 m through a wall (a hand-built state with a thin test wall between the two centers: valid movers on opposite sides of a wall are never closer than 0.65 m, so no simulated run reaches it) |
| `hearing` | The distance table rows (clap heard at 13.9 m and not at 14.1 m open; 5.5 and 5.7 m through one wall); a threshold of 0.01 doubles them; a presence with noise 0 is never heard |
| `wraith` | Dormant does nothing until the key; patrol pause in `[90, 150)` steps from the RNG; patrol to investigate on a stone; investigate to hunt after 45 consecutive steps of presence and not after 44 with one gap; linger 180 steps then patrol from the nearest point; hunt to investigate on a louder stone, and after 60 unheard steps toward the last heard position; the stuck valve replans after 120 steps |
| `nav` | Grid size for 10.2 m x 4 m is 21 x 8 with the last column unwalkable; a diagonal past a wall corner is not connected; a thin wall between two walkable cells cuts the edge; an unreachable target gives the nearest reachable cell |
| `reveal` | 6 echoes from the 6 nearest walls with delay `d * 0.03`; a key behind a wall reveals at factor 0.35; a taken key is not revealed; the door outline needs a ray hitting the door; the plan is equal with and without wraiths in the state |
| `threat` | `threatStrength` is 0 at 10 m, 0.5325 at 8.5 m (the end of the fade-in), 0.725 at 5 m, and 1 at 0 m; `threatColor` returns exactly `#7d1228` at 10 m, `#b3122e` at 5 m, and `#ff4a3a` at 0 m, and `#98122b` (the midpoint) at 7.5 m; a patrolling and a hunting wraith at 3 m share the steady strength, the hunting one is multiplied by `huntPulse`; `huntPulse` is 1 at `now = 1/6` s (the sine peak), 0.8 at `now = 0`, and 0.6 at `now = 0.5` s; none at 10.01 m, and a strength-0 cue at exactly 10 m; dormant wraiths give no cue; bearing positive on the right; a wraith on top of the listener gives bearing 0, strength 1, and `#ff4a3a`. These test the retained `threatCues` and the helpers; `threatWaves` has no example test (see Property 10) |
| `guide` | Nothing before 2 s; the controls line at 2 s; it ends once the player has clapped and moved 3 m, and not before; the noise hint shows from `noiseRaisedSeconds` 0 up to but not including 8 s and is empty before `null` and from 8 s; the wave hint shows while `waveSeenSeconds` is under 8 s, wins over the controls line, and gives the line back at 8 s; at 8 s the state is `noiseHintDone` and `waveHintDone`, and a later call with the seconds at 0 (a retry) shows nothing; a retry after a loss before 8 s shows the noise hint again; `wake` on `keyTakenNow`, once, also when the attempt clock restarts; the card and the hint of one frame come out of the same call; no card for a noisy frame or a visible wave; nothing for `done`, levels 2 and 3, or a finished attempt, and a card skipped there is still available later; a fresh state shows the card and the hints again; the wake text is one to three sentences |
| `captions` | Direction words at the band edges; "through a wall" and "through 2 walls"; per-wraith throttle 4 s; at most 3 visible |
| `hearing-overlay` | Labels for heard and unheard records; the model leaves the state deep-equal (frozen input) |
| `mixer` | `composeGain(0.5, NaN)` is 0; snapshot ramp start, mid, hold, recovery; two snapshots multiply; low-pass cap takes the minimum |
| `variants` | Over 1000 picks per pool no repeats and every variant appears; same seed same sequence |
| `murmur` | Patrol plays A, A, B, A then a gap of 2 to 4 s; a mood change plays one C of the old mood; `null` ends with C then silence |
| `audio-plan` | A moan or whisper cue has the same `pitchRatio` at 1 m and at 15 m (only echoes take the distance pitch); a sneaking step near a wall gives two requests in one frame (step and scrape); a step on water while running uses `step.water.run`; door opening gives enter, loop start at gain 0, and exit 1.2 s later; the ambience loop's target gain is 0 at its start, half its full gain 1 s later, and full from 2 s (the app-side long fade); at most 8 loops in the worst case of 3 hunting wraiths and an opening door; the first hunt starts `huntEnter`, the last ends with `huntExit` |
| `settings`, `progress` | `parseVolume` of `null`, `""`, `"  "`, `"abc"`, `"-0.1"`, `"1.2"` (each 0.8), and `"0.73"` (0.75); flags (including `guideDone`: `"true"`, `"false"`, `null`, `"yes"`); progress with unknown ids and invalid JSON; level 2 locked until level 1 cleared |
| `synth/recipes` | For the shipped recipes and again for every sound set: every attack at least 0.002 s; `deathSting` attack at least 0.03 s; every level at most 0.8; variant counts match the table (rare sounds at least 2, frequent 3 or 4); pitched frequencies are in `D_MINOR_HZ` except the named exceptions; loops hold whole cycles; every number is finite and every duration, decay, and `hz` is positive |
| `sound-sets` | `crypt` deep-equals the input recipes; every set keeps `id`, `bus`, `level`, `variants`, `pitchPercent`, `seconds`, `loop`, `pitchedHz`, and the layer count; no `hz`, `glideToHz`, or `baseHz` changes; a loop's layers keep their attack, decay, and `am`; every non-crypt set differs from `crypt` and from the other sets in at least one layer parameter; an unfinished decay constant stays within `durationSeconds / 2` where the base did; `parseSoundSet` of `null`, `""`, `"GLASS"`, `"unknown"` gives `DEFAULT_SOUND_SET` and of `"glass"` gives `glass`; the input recipes are not mutated (frozen input) |
| `controls` | `controlsModel()` lists every binding and the mouse row |

## Manual checklists

Run in the latest Chrome, Edge, and Firefox on Windows unless an item names one browser, with headphones. Record results in the task report.

### Core Audio (deferred from `core-sdk`)

- [ ] No audio and no `AudioContext` warning before the first click or key press.
- [ ] Facing north, an emitter to the east is heard on the right; after turning 180 degrees it is on the left.
- [ ] An emitter behind one wall sounds quieter and duller than with a clear path.
- [ ] Twenty one-shots fired at once play without glitches, and a level meter on the destination shows peaks below -1 dBFS and a steady level near -7 dBFS or lower.
- [ ] Sixteen loops plus one one-shot: the one-shot is refused, loops keep playing. Run this item on the core demo page (`pnpm --filter @jltnoorg/echocore demo`, 16 voices); the game's engine has `maxVoices: 24`, so the game never reaches this case.
- [ ] A cue or position outside the 32-bit float range (for example `lowpassHz: 1e39`) throws `RangeError`, and the sounds already playing keep playing.
- [ ] Dragging the master volume slider (`setMasterGain`) while sounds play changes the level smoothly, with no clicks, and `0` silences the output.
- [ ] `dispose` silences everything; the browser's media indicator turns off when the engine created the context.

### Core Canvas (deferred from `core-sdk`, run with the game's renderer)

- [ ] A pulse ring expands from the listener; each hit point appears when the ring reaches it, then fades.
- [ ] A wall hit by several adjacent rays shows a connected outline.
- [ ] Turning the listener rotates the view so the heading stays up; a wall on the right stays on the right.
- [ ] The game's threat ripples for a wraith at bearing `PI / 2` (on the player's right) appear on the right edge. The game no longer calls the core's `setDirectionCues`, so the core cue itself is not exercised by this checklist.
- [ ] With reduced motion enabled in the OS, no ring is drawn but hit points still appear.
- [ ] After `stop`, the performance profiler shows no animation frames from the renderer.

### Audio (game)

- [ ] Nothing plays on the title screen; the first sound after Begin is the quiet toll.
- [ ] Each clap echo is heard as its wall lights up; near walls sound higher and earlier.
- [ ] A wraith behind a wall is muffled and becomes clear when the wall is no longer between; turning 180 degrees moves it to the other ear.
- [ ] Footsteps sound different on stone, bone, and water, and for sneak, walk, and run; repeated steps never sound like one sample.
- [ ] Sneaking along a wall adds the scrape on top of the step.
- [ ] The door grind starts, holds, and ends without a gap or click; the hunt tone rises seamlessly while hunted and resolves when the hunt ends.
- [ ] Whispers sound like a voice murmuring, change with the wraith's mode, and end with a falling (or rising) syllable.
- [ ] The clap and key snapshots duck the bed gently and recover; the pause mix is quieter and duller.
- [ ] A level meter on the system output stays below -1 dBFS through a death at volume 100 with three wraiths hunting; reduced intensity is audibly softer.

### Visual, sound off

- [ ] With the system muted, each level can be finished: walls and door from claps, the key and exit markers, the sound ripples at the screen edge, the noise bar, the stone pulse, the door outline, and the captions (when on) carry every spatial event (R12.3).
- [ ] A clap never shows a wraith; only the sound ripples and the hearing overlay (H) do.
- [ ] A wraith's sound ripples are visible on a dark display at 8 m, and at 3 m they are clearly clearer, thicker, longer, and hotter in color. The player can say "far", "medium", or "near" from them alone, and where the wraith is (ahead, left, right, behind) from where they leave the screen edge. A hunting wraith's ripples come twice as fast and the rhythm reads without strobing (R12.6). Their size in CSS pixels is the same at 100 %, 150 %, and 200 % display scaling.
- [ ] With reduced motion on, the ripples stand still in their fixed pose, and direction and distance still read from them (the faster hunting rhythm is not shown, open question 20).
- [ ] Markers behind a wall appear dimmer than markers in the open.

### Game feel

- [ ] A first-time player clears level 1 within three tries (R17.3); record the tries.
- [ ] A first clear of each level takes about 2 to 4 minutes; record the times.
- [ ] Losses feel explained: in a replay with H on, the wraith's hearing line shows why it came.
- [ ] Moving and turning feel responsive at 60 Hz and 144 Hz displays alike (interpolation, no jitter).
- [ ] A stone lure works in the Bell Crypt when the meter is empty and fails when the player is noisy.
- [ ] Bell Crypt water noise: after a lure, a tester who sneaks with stop-and-go reaches the key unheard, and one who sneaks without stopping is heard; record whether the stop-and-go expectation was discovered without help.
- [ ] Bell Crypt lure timing: a lure thrown while the warden is at the north end of its sweep is not heard, and testers learn to time the throw; tune the sweep or the stone loudness if it frustrates.

### First-time guide

- [ ] With a fresh profile (or "First-time guide" checked), level 1 shows the controls line after 2 s. The first clap plays its full reveal with no freeze, and a line directly above the noise bar says what the bar is for while the bar is marked; it hides itself after about 8 s of play. With the guide done, none of this shows.
- [ ] When the first wraith's sound waves appear (after the key is taken), a line on the centered line says what they are for about 8 s of play, in place of the controls line, and the game does not stop. A hint that ran its full 8 s does not come back after a loss and a retry; one that the loss cut short shows again.
- [ ] The wake card appears on taking the key; it freezes the game and continues with Enter, Space, the button, or Escape (Escape does not open the pause menu). It is the only card: no card ever appears for a clap, the noise bar, or the waves.
- [ ] After a card, held keys do not stay "stuck", the pointer lock returns if the mouse was in use, and the clock does not jump. A held Space does not dismiss a card the moment it opens.
- [ ] A card never covers a clap reveal: take the key right after a clap and the wake card waits until the reveal has faded.
- [ ] Focus lands on Continue, a screen reader reads the card, and with reduced motion the card appears without animation.
- [ ] "Skip the guide" ends it; clearing level 1 ends it; unchecking "First-time guide" ends it; checking it brings the whole guide back at once, the card and the hints (the checkbox resets the page's guide state). A reload keeps the checkbox state.
- [ ] A loss with the guide not done shows the H tip; with the guide done it does not.
- [ ] Levels 2 and 3 never show the card or a hint.

### Sound sets (development build)

- [ ] The "Sound set" select shows in the settings screen and the pause menu, and `?sounds=glass` selects `glass`; the page reloads and the title shows "Preparing sounds" again.
- [ ] `crypt` sounds exactly as before; `hollow`, `glass`, and `close` are each clearly different and none clips, clicks, or sounds louder than `crypt`.
- [ ] A production build (`pnpm --filter echo-crypt build`, then serve `dist/`) shows no select and ignores `?sounds=` and the stored key: it always sounds like the default set.

### Keyboard and pointer

- [ ] From page load to clearing a level and changing settings, everything works without a mouse; Q and E turn.
- [ ] Every control shows the bone focus ring; Tab order follows the visual order; focus never gets stuck; dialogs return focus on close.
- [ ] During play, Space does not scroll and Ctrl+S or Ctrl+D do not open browser dialogs; closing the tab asks for confirmation.
- [ ] A click captures the pointer; Escape releases it and pauses; switching tabs pauses.

### Reduced motion and intensity

- [ ] With reduced motion: no fog drift, flicker, shake, or sliding; reveals, markers, outlines, threat ripples (standing still), and the door shrinking remain.
- [ ] With reduced intensity: the soft death sting, no red flash (a slow fade), no shake, quieter hunt tone and stingers.

### Deployment

- [ ] After the Pages workflow, `https://hufaei.github.io/EchoCore/echo-crypt/` loads with no console errors and no failed requests in Chrome, Edge, and Firefox (R19.4); `https://hufaei.github.io/EchoCore/` links it and the repository, and shows SonarSight as "coming soon" until it exists (R19.2).

## Showcase checklist

- [ ] **0:00 to 0:15.** A fresh profile, volume at 0.8. Black title with "Headphones strongly recommended" (caption "Put on headphones." in the edit). Begin, skip the card, clap once facing the opening in the Antechamber: the cyan ring reveals the start room, the sarcophagus, and the hall opening, with the echoes heard in step.
- [ ] **0:15 to 1:15.** The Ossuary or the Bell Crypt with captions on: sneak along a wall (scrape and outline), hear a wraith through a wall (the caption reads, for example, "Wraith moaning, behind left, through 2 walls", and the sound ripples at the screen edge point there), throw a stone and watch the ripples move away as the wraith investigates, take the key (chime, glint), open the door (grind, outline), escape (win screen). Rehearse with the seeds as shipped so the run repeats.
- [ ] **2:05 to 2:30.** A 960 x 1080 window: press H in EchoCrypt to show the hearing overlay next to SonarSight. The overlay's lines and labels (perceived level, threshold, walls) are readable at that size; the voice-over line is "the wraith is a listener too".
- [ ] The recording captures browser audio directly, so the stereo image survives.

### First 30 seconds

| Moment | Target |
| --- | --- |
| Page load to readable title | At most 1 s, without waiting on sound rendering (R2.6) |
| Begin to the level card and toll | At most 0.3 s when the bank is ready |
| Level card | 1.6 s, any key skips; ambience fades in over 2 s |
| First hint | While the guide is not done, "W A S D to move. Q and E or the mouse to turn. Space to clap." fades in after 2 s of play in level 1, until the player has clapped once and moved 3 m; the first clap (it adds 0.35 to the noise meter, past 0.15) then shows the noise hint above the noise bar for 8 s of play without stopping the game, and the first wraith waves show the wave hint on the centered line (R20.3). With the guide done, no hint shows |
| Clap response | The clap layers start in the frame after the step that handled the key (at most about 33 ms at 60 Hz); the nearest echo follows its wall's reveal |
| Calm opening | No active wraith and nothing louder than the clap before the key is taken |
| By 30 s | A first-time tester has clapped at least twice and found the opening or the locked door (observed in the playtest) |

## Testing strategy

- Pure modules: one property test per property above (`test/*.property.test.ts`) and the example tests (`test/*.test.ts`), with Vitest `--run` in Node.
- Adapters (`audio.ts`, `view.ts`, `ui.ts`, `synth/render.ts`, `main.ts`): no browser mocks; covered by the manual checklists.
- A failing property records its seed and counterexample in the task report, and the counterexample becomes a fixed example test once fixed. A property that looks wrong goes to the owner; it is never weakened to pass.
- Simulation property runs are bounded to 900 steps per run, so the suite stays fast; the shipped levels keep A* work small.

## Traceability

| Requirement | Covered by |
| --- | --- |
| R1 | Review of `package.json`, `tsconfig.json`, `vite.config.ts`, root scripts; `pnpm typecheck`, `pnpm test`, `pnpm build`; deployment checklist |
| R2 | Startup sequence; audio checklist; core Audio checklist; first-30-seconds targets |
| R3 | Property 6; `level` and `levels` example tests |
| R4 | Properties 2 and 1; `clock` and `sim` example tests; game-feel checklist; review of `config.ts` (R4.9) |
| R5 | Property 5; `input` and `player` example tests; keyboard checklist |
| R6 | `sim` clap and `reveal` example tests; audio and visual checklists; core Canvas checklist |
| R7 | Property 1; `sim` noise example tests |
| R8 | Property 3; `hearing` example tests |
| R9 | Properties 4, 5, and 9; `wraith` and `nav` example tests |
| R10 | `sim` stones example tests; game-feel checklist |
| R11 | Property 2 (R11.8); `sim` key, door, end example tests |
| R12 | Properties 7 (cue bounds of the retained `threatCues`) and 10 (the shared helpers and `threatCues` never dim or cool as a wraith nears); `threat` and `captions` example tests; visual, sound-off checklist (the ripples and the hunting rhythm, which no automated test covers); audio checklist (R12.1) |
| R13 | Properties 7 and 8; `mixer`, `variants`, `murmur`, `audio-plan`, and `synth/recipes` example tests; audio checklist |
| R14 | Property 7; `settings` example tests; audio and reduced-intensity checklists |
| R15 | Visual design section; reduced-motion and keyboard checklists |
| R16 | `progress` and `controls` example tests; keyboard checklist |
| R17 | `levels` example tests; game-feel checklist |
| R18 | `hearing-overlay` example tests; showcase checklist and first-30-seconds targets |
| R19 | Deployment checklist; review of `pages.yml`, `site/index.html`, and the app README |
| R20 | Property 11; `guide` and `settings` example tests; first-time guide checklist; first-30-seconds targets |
| R21 | `sound-sets` and `synth/recipes` example tests; sound sets checklist (including the production build check) |

## Open questions

These are decisions this design made beyond the requirements. Each has a default; the owner can change it.

1. **Wraith start.** A wraith starts at `patrol[0]`; the format has no separate start field (R3.1 lists none).
2. **Ignored scene content.** `scene.start` and `scene.emitters` are accepted and ignored. Rejecting them would be stricter but is not in R3.
3. **Solid blocks cost two walls.** `wallsBetween` counts both sides of a four-wall block, so the Ossuary's stacks muffle by `0.4 ^ 2`. This is the core's model and is kept; level tuning accounts for it.
4. **Reading of R9.5 "reached its target and heard nothing for 3.0 s".** The 3 s count starts at the target and resets on any heard sound (`lingerSteps`).
5. **Decoys and the player's presence.** Because the presence is a sound every step, a stone lures a wraith only while the player is quiet enough not to be heard. This follows R8.2 and R9.5 and is the Bell Crypt's lesson; it should be confirmed in the playtest.
6. **Clap snapshot does not duck the threat bus**, for fairness; R13.6's "duck other buses" is applied to ambience and UI only for the clap.
7. **Echo source.** Echoes are a filtered clap-like burst, unpitched, with the cue's pitch ratio; they are not quantized to the key (SonarSight quantizes its tonal echoes).
8. **Key exceptions.** The escape's F-sharp, the death sting's E-flat, and the Shepard glide are the named exceptions to D minor (R13.8).
9. **Sneak on Ctrl (resolved).** Sneak is bound to C only, because sneaking forward with Ctrl would be Ctrl+W, which closes the tab and cannot be blocked. An optional fullscreen mode with the Keyboard Lock API (Chromium only) could allow Ctrl later, at the cost of a fullscreen prompt.
10. **Mouse sensitivity** is a fixed 0.0025 rad per pixel with no setting.
11. **Serif font.** A system serif stack is used. A bundled OFL font (for example Cinzel or IM Fell English) would look more gothic; it needs a notice entry and adds about 50 to 100 KB.
12. **Door color** `--door` is a dim bone, so R15.1's three-color rule holds; a brass color would read more clearly as a door.
13. **Captions default off**, and they turn on for the session when audio fails. The showcase recording turns them on.
14. **Core gaps (no core change requested):** no point-to-segment distance export (the app has `geometry.ts`); no way to clear pulses (the renderer is recreated per level); `updateLoop` cannot change pitch (the hunt tone's rise is baked into a Shepard loop); pulses all use the renderer's one color (the stone pulse is cyan like the clap).
15. **Attempt numbering** starts at 0 and is per session; it is not stored.
16. **Bell Crypt has one wraith**, as R17.1 says; a second, key-activated wraith would raise the climax but changes the level's lesson.
17. **Celeste screenshots.** When provided, their values replace the shared defaults in the sound table, the snapshot table, and `config.ts` (R13.14).
18. **Threat cue size (resolved).** The core renderer draws every direction cue as a half circle of radius 28 and width 4 canvas pixels, which do not scale with the device pixel ratio, so the cue was too small on a 150 % or 200 % display. The game no longer uses it: the ripples are drawn by `drawThreatWaves` on the overlay canvas, which knows the device pixel ratio, so they keep their size in CSS pixels and no core API change is needed. The look (`WAVE_*` in `view.ts`) is the owner's to tune. `threatCues`, `huntPulse`, and the `HUNT_PULSE_*` constants are kept and tested but unused by the game; if the owner keeps the ripples, they can be removed together with their tests.
19. **Guide order and scope.** The guide runs in level 1 only. The controls line shows first (after 2 s), which keeps the storyboard's first clap early (R18); the noise hint and the wave hint show when their trigger happens, and the wake card when the key is taken. It ends on clearing level 1, on a skip, or through the settings checkbox, and a loss alone does not end it. The card and the hints repeat after a page reload if the guide was not finished.
20. **Hunting under reduced motion.** With `prefers-reduced-motion` the ripples stand still in a fixed pose, so a hunting wraith's faster ripples are not shown, and a sound-off player with reduced motion on cannot tell a hunter from a patroller at the same distance by the ripples (R12.6). Direction and distance still read, and the hunt tone and the hearing overlay (H) still tell a hunter apart. The earlier pulse stayed under reduced motion because it carried this information (R15.6). If the owner wants that back, a slow, small ripple motion for hunting wraiths only is the smallest change; the owner judges it in the reduced-motion checklist.
21. **Sound sets in production.** Choosing a set is a development aid; a production build always plays `DEFAULT_SOUND_SET`, which is `crypt` until the owner's listening pass picks a favorite. The other sets stay in the bundle as a few numbers, so promoting one is a one-constant change.
