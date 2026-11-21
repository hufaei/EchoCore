# Design: sonar-sight

## Overview

SonarSight Mode B is a static Vite app in `apps/sonar-sight`. It follows the [shared app conventions](../shared-app-conventions.md) for the workspace, Pages deployment, audio start, sound craft, visuals, and testing. Where this design gives more detail, the detail applies to SonarSight only; nothing here overrides the shared file.

The app has two layers, like the core:

- **Pure modules** hold every app rule: tag reading, building model, import validation, stepping and turning, ping and sweep planning, beacon selection and the loop budget, words for directions and distances, "where am I", the announcement throttle, the key map, gains, and sound recipes as data. They use no DOM or Web Audio types and are tested in Node.
- **Adapters** wire those rules to the DOM, the core audio engine, the core sonar renderer, the overlay canvas, and `OfflineAudioContext`. They contain no rules. They are checked by hand with the checklists below.

Geometry comes from the core (`probe`, `wallsBetween`, `slideMove`, `relativeBearing`, `spatialize`). The mapping to sound is stylized and tunable (ADR-0001); the app picks its own tunings through `createTuning`.

SonarSight has one job: help someone get to know a building before a visit. It does this in three steps, and the screen, the keys, and the help follow them. **Learn**: hear each place once, from where you stand, and turn to face it (see "Study"). **Walk**: move, ping, sweep, and hear beacons through walls. **Test**: a pointing practice that asks you to face a place from memory and tells you how far off you were (see "Practice"). Learn and Test have no counterpart in EchoCrypt; the decision and the alternatives are in ADR-0006.

## Architecture

```mermaid
graph TD
  main[main.ts wiring] --> ui[ui.ts DOM adapter]
  main --> audio[audio.ts engine adapter]
  main --> overlay[overlay.ts canvas adapter]
  main --> synth[synth/render.ts OfflineAudioContext]
  main --> keymap[keymap.ts]
  main --> motion[motion.ts]
  main --> sonar[sonar-plan.ts]
  main --> beacons[beacons.ts]
  main --> where[where-am-i.ts]
  main --> study[study.ts]
  main --> practice[practice.ts]
  study --> where
  study --> beacons
  practice --> study
  practice --> where
  main --> ann[announcer.ts]
  main --> imp[import.ts]
  imp --> building[building.ts]
  building --> tags[tags.ts]
  tags --> text[text.ts]
  imp --> text
  where --> words[words.ts]
  sonar --> cues[cues.ts]
  beacons --> cues
  motion --> cues
  cues --> mixer[mixer.ts]
  cues --> scale[scale.ts]
  cues --> variants[variants.ts]
  variants --> rng[rng.ts]
  synth --> recipes[synth/recipes.ts]
  synth --> rng
  config[config.ts constants and tunings]
  core[(@jltnoorg/echocore)]
  motion --> core
  sonar --> core
  beacons --> core
  where --> core
  imp --> core
  audio --> core
  overlay --> core
```

Every module may import `config.ts`; those edges are left out of the graph.

| Module | Layer | Contents |
| --- | --- | --- |
| `config.ts` | pure | All numeric constants, the two app tunings, bus gains, sound levels, variant counts |
| `text.ts` | pure | `cleanText`, `plural` |
| `tags.ts` | pure | `Kind`, `KIND_PRIORITY`, `readKind`, `readLabel`, `landmarkName` |
| `building.ts` | pure | `Building`, `Landmark`, `createBuilding`, `DEFAULT_START_HEADING` |
| `import.ts` | pure | `MAX_IMPORT_BYTES`, `sizeProblem`, `parseBuildingText`, `importSceneText`, `failedImport`, `importSummary`, `ImportOutcome` |
| `motion.ts` | pure | `Explorer`, `createExplorer`, `headingOf`, `listenerOf`, `step`, `turn` |
| `keymap.ts` | pure | `Command`, `KeyInput`, `KeyContext`, `KEY_BINDINGS`, `resolveKey`, `acceptRepeat` |
| `words.ts` | pure | `describeBearing`, `formatDistance`, `compassName`, `compassDegrees`, `formatHeading`, `formatPosition`, `occlusionWords` |
| `where-am-i.ts` | pure | `nearestLandmarks`, `landmarkWords`, `landmarkPhrase`, `whereAmI` |
| `announcer.ts` | pure | `ThrottleState`, `createThrottle`, `submit`, `tick` |
| `study.ts` | pure | `compassAngle`, `placesClockwise`, `stepCursor`, `faceSteps`, `landmarkSound`, `placeRows` |
| `practice.ts` | pure | `startPractice`, `currentTarget`, `isFinished`, `answerPractice`, `practiceScore`, `startText`, `answerText` |
| `rng.ts` | pure | `createRng` (mulberry32), `hashSeed` |
| `variants.ts` | pure | `VariantPicker`, `createVariantPicker` |
| `scale.ts` | pure | `SCALE_SEMITONES`, `quantizeToScale` |
| `mixer.ts` | pure | `composeGain`, `duckFactor`, `Snapshot` |
| `cues.ts` | pure | `SoundRequest`, `headLockedSound`, `directSound`, `echoSound`, `stepSounds` |
| `sonar-plan.ts` | pure | `planPing`, `planSweep`, `clockwiseOffset`, `Reveal`, `PingPlan`, `SweepPlan`, `SweepSector` |
| `beacons.ts` | pure | `selectBeacons`, `BeaconDriver`, `createBeaconDriver`, `updateBeacons`, `forgetBeacon`, `beaconCue`, `loopId` |
| `settings.ts` | pure | `VOLUME_KEY`, `parseStoredVolume`, `stepVolume` |
| `help.ts` | pure | `helpModel` (key rows and audio mapping text, from `KEY_BINDINGS`), `stageModel` (the stage strip, from the same table) |
| `synth/recipes.ts` | pure | `SoundId`, `SOUNDS` (variants, pitch offset, bus, level), `recipeFor(sound, variant)` (parameters of every sound as data) |
| `synth/render.ts` | adapter | Renders recipes with `OfflineAudioContext` into a sound bank of `AudioBuffer`s |
| `audio.ts` | adapter | Owns the `AudioEngine`; plays `SoundRequest`s; applies beacon actions; volume |
| `overlay.ts` | adapter | Canvas sizing (device pixel ratio), the overlay canvas: landmark markers, listener, north indicator |
| `ui.ts` | adapter | Shell DOM, dialogs, side panel, live regions, blackout, import button and drop, volume slider |
| `main.ts` | adapter | Startup, the frame loop, key handling, and wiring between the modules |

Layout:

```text
apps/sonar-sight/
├── index.html
├── package.json
├── tsconfig.json
├── vite.config.ts
├── README.md                  # written in task 7.2
├── src/
│   ├── main.ts
│   ├── style.css
│   ├── buildings/
│   │   ├── clinic-lobby.echocore.json
│   │   └── subway-concourse.echocore.json
│   ├── synth/
│   │   ├── recipes.ts
│   │   └── render.ts
│   └── (the modules in the table above)
└── test/
    ├── arbitraries.ts
    ├── *.test.ts
    └── *.property.test.ts
```

Sample files are imported with Vite's `?raw` suffix (`import clinicText from './buildings/clinic-lobby.echocore.json?raw'`), so they are bundled (no runtime fetch, R1.4) and go through the same text pipeline as imports (R3.2). Tests import them the same way; Vitest supports `?raw`, so no Node types are needed.

`tsconfig.json` extends `../../tsconfig.base.json` with `module: "ESNext"`, `moduleResolution: "Bundler"`, `types: ["vite/client"]`, `noEmit: true`, and includes `src`, `test`, and `vite.config.ts`. If the EchoCrypt app already exists, match its tsconfig and Vite config instead, so the two apps stay alike.

## Conventions

- Coordinates, angles, and bearings follow the core convention exactly (`core-sdk.md`): meters, `x` east, `y` south, radians from `+x` toward `+y`, headings normalized to `(-PI, PI]`, positive relative bearing on the right. Compass bearings exist only in words (`words.ts`): `c = normalizeAngle(heading + PI / 2)`, so north is `0` and east is `PI / 2`.
- App time is in seconds from `performance.now() / 1000`, the renderer's clock. Names carry units (`...Seconds`, `...Meters`, `...Radians`).
- Gains are linear in `[0, 1]`. Levels in dB appear only in comments and in this design.

## Components and Interfaces

### Core API used

Only these exports of `@jltnoorg/echocore` are used.

| Export | Use |
| --- | --- |
| `serializeScene` | Writing the two sample buildings in canonical form (task 2.4) |
| `parseScene`, `SCENE_LIMITS`, `Scene`, `Emitter`, `Wall`, `Listener`, `Vec2`, `SceneError` | Validate samples and imports; types |
| `normalizeAngle` | Headings, sector bearings |
| `probe` | Ping fan, sweep sectors, "wall ahead" in "where am I" |
| `wallsBetween` | Beacon occlusion, reveal line of sight, "through a wall" |
| `slideMove` | Every step (R6.3) |
| `relativeBearing` | Reveal fan test, bearing words |
| `spatialize`, `createTuning`, `Tuning`, `SpatialCue`, `DEFAULT_TUNING` | Echo, bump, and beacon cues; app tunings |
| `createAudioEngine`, `AudioEngine` | One engine, created in the Start handler; `setListener`, `playOneShot`, `startLoop`, `updateLoop`, `stopLoop`, `setMasterGain`, `resume`, `dispose` |
| `createSonarRenderer`, `SonarRenderer`, `DirectionCue` | Sonar canvas, pulses, edge cues |
| `worldToScreen`, `revealTime`, `hitOpacity` | Overlay markers in the same view and timing |

Behaviors of the core that shape this design, none of which needs a core change:

- `startLoop` starts at the cue's gain at once, and `stopLoop` stops at once. The app fades in by starting a loop with gain `0` and calling `updateLoop` with the target gain in the same frame (the engine ramps with a 0.05 s time constant), and fades out by calling `updateLoop` with gain `0` and calling `stopLoop` 0.3 s later (six time constants).
- `updateLoop` does not change the playback rate, so beacon tunings fix `pitchNear = pitchFar = 1`.
- A renderer pulse starts when `pulse` is called, so sweep sectors are pulsed from the frame loop at their start time. The renderer always draws a full-circle ring, even for a fan probe, so a sweep shows one ring per sector (16 overlapping rings over the sweep); this is accepted and is not clipped.
- The renderer has no "clear pulses" method; on a building change the app disposes the renderer and creates a new one on the same canvas.
- `playOneShot` steals the oldest one-shot when the pool is full. Sweep echoes are therefore handed to the engine just before they are due, never all at once (see "Sweep").

## Data Models

```ts
type Kind = 'exit' | 'escalator' | 'hazard';

interface Landmark {
  readonly emitterId: string;
  readonly index: number;        // position in scene.emitters, used to break ties
  readonly kind: Kind | null;    // null: silent landmark
  readonly name: string;         // display name, already cleaned (R5.4, R5.5)
  readonly position: Vec2;       // meters
}

interface Building {
  readonly serial: number;       // increases with every load; namespaces loop ids
  readonly name: string;         // cleaned, at most 60 characters
  readonly scene: Scene;
  readonly landmarks: readonly Landmark[];   // one per emitter, in file order
  readonly start: Listener;      // scene.start, or the center of the bounds facing north
}

interface Explorer {
  readonly building: Building;
  readonly position: Vec2;       // meters
  readonly headingSteps: number; // integer in [0, 72): 5-degree steps from building.start.heading
}
```

- `createBuilding(scene, fallbackName, serial)` builds the landmarks with `tags.ts`, takes `meta.name` (cleaned) or the cleaned fallback name, or `"Imported building"` when both are empty, and sets `start` to `scene.start` or `{ position: { x: width / 2, y: height / 2 }, heading: DEFAULT_START_HEADING }` with `DEFAULT_START_HEADING = -PI / 2` (north).
- `createExplorer(building)` returns `{ building, position: building.start.position, headingSteps: 0 }`.
- `headingOf(explorer) = normalizeAngle(explorer.building.start.heading + explorer.headingSteps * TURN_STEP_RADIANS)`, and `listenerOf(explorer) = { position, heading: headingOf(explorer) }`. Because `start.heading` is already normalized (the parser normalizes it), `headingSteps = 0` returns it unchanged.

## Scene tag vocabulary (contract with `echocore-map-scout`)

The core treats tags as opaque strings. This section is SonarSight's reading of them, **SonarSight scene tags v1**, and it is the contract the separate `echocore-map-scout` Crew App writes to. A change here updates this spec, the app README (task 7.2), and is noted for map-scout.

| Tag on an emitter | Meaning |
| --- | --- |
| `exit` | Beacon of kind exit (soft chime) |
| `escalator` | Beacon of kind escalator (low hum) |
| `hazard` | Beacon of kind hazard (slow pulse) |
| `label:<text>` | Display name `<text>`, for any emitter |
| anything else | Ignored, and kept in the file untouched |

Rules:

1. Matching is exact and case-sensitive. `Exit`, ` exit`, and `exits` are not kinds; they are ignored like any unknown tag.
2. When an emitter carries several kind tags, the kind is the first of `hazard`, `exit`, `escalator` that it carries (`KIND_PRIORITY`). Safety information wins, then the way out.
3. An emitter without a kind tag is a **silent landmark**: no sound, but it is announced by "where am I" and drawn when a ping reveals it. This is how map-scout marks a reception desk, a help point, or restrooms.
4. **Label tags.** The core `Emitter` has only `id`, `position`, and `tags`, and `SceneMeta` belongs to the whole scene, so names travel in a tag. A tag that starts with exactly `label:` gives the display name: the text after the prefix, passed through `cleanText` (below). The first label tag whose cleaned text is not empty wins. Because a tag holds at most 32 characters (`SCENE_LIMITS.maxTagLength`), a label holds at most 26. Producers should write short names ("Main entrance", "Escalator to platform 1").
5. Without a usable label, the name is the kind's name (`Exit`, `Escalator`, `Hazard`); for a silent landmark it is the id with `-`, `_`, and `.` replaced by spaces and cleaned to 60 characters (`info-desk` becomes `info desk`), or `Landmark` if that is empty.
6. Wall tags have no meaning in v1 and are ignored. Candidates for a later version (for example glass or doors) need a spec change first.
7. SonarSight never rewrites a file, so unknown tags written by other tools (for example EchoCrypt level tags) survive.

`cleanText(raw, maxLength)` first turns tab, line feed, and carriage return (U+0009, U+000A, U+000D) into spaces, so `Main\nentrance` reads `Main entrance`; it then removes the other C0 and C1 control characters (U+0000 to U+001F, U+007F to U+009F) and bidirectional controls (U+200E, U+200F, U+202A to U+202E, U+2066 to U+2069), collapses every run of whitespace to one space, trims, and, when the result is longer than `maxLength`, keeps the first `maxLength - 1` UTF-16 code units and appends `…`. Lengths: building name 60, file name 60, landmark name from an id 60, label 26, JSON error detail 160, one problem line 200.

## Sample buildings

Both files are fictional, written in the canonical form of `serializeScene` (2-space indentation, canonical key order), `"format": "echocore-scene"`, `"version": 1`. Every wall and emitter below is listed with its id. Headings are radians (`-1.5707963267948966` is north, `0` is east).

### Clinic lobby (`clinic-lobby.echocore.json`)

`meta`: `{ "name": "Clinic lobby", "source": "Fictional floor plan drawn for SonarSight" }`. Bounds 24 m x 18 m.

```text
 x: 0         5         9  12  15  17       24
 y=0  +---------+-----------------+---------+
      | Rest-   |                 |  Consul-|
      | rooms   |                 |  ting   |
  3.5 |         .                 |  rooms  |
  5   +---------+   [ desk  ]     |         |
  6             :   [ 9..15 ]     |         |
  7             :                 .         |
  9   :  start ^      []    []    .  door   |
 10   :  (4.5,9)  pillars         .         |
 13   : waiting                   |  rail   |
 14   :  area                     | ------- |
 15.5 :                           | stairs  |
 18   +------------ main entrance-+---------+
```

| Wall id | a | b | Note |
| --- | --- | --- | --- |
| `w-north` | (0, 0) | (24, 0) | perimeter |
| `w-east` | (24, 0) | (24, 18) | perimeter |
| `w-south` | (24, 18) | (0, 18) | perimeter (the entrance is a glass door, modeled as wall) |
| `w-west` | (0, 18) | (0, 0) | perimeter |
| `w-rest-east` | (5, 0) | (5, 3.5) | restroom wall; door gap from y 3.5 to 5 |
| `w-rest-south` | (0, 5) | (5, 5) | restroom wall |
| `w-desk-n` | (9, 5) | (15, 5) | reception desk |
| `w-desk-e` | (15, 5) | (15, 6) | reception desk |
| `w-desk-s` | (15, 6) | (9, 6) | reception desk |
| `w-desk-w` | (9, 6) | (9, 5) | reception desk |
| `w-corr-north` | (17, 0) | (17, 7) | corridor wall; doorway from y 7 to 10 |
| `w-corr-south` | (17, 10) | (17, 18) | corridor wall |
| `w-rail` | (19.5, 14) | (22.5, 14) | railing north of the stairs |
| `w-pillar1-n` | (8.2, 9.2) | (8.8, 9.2) | pillar |
| `w-pillar1-e` | (8.8, 9.2) | (8.8, 9.8) | pillar |
| `w-pillar1-s` | (8.8, 9.8) | (8.2, 9.8) | pillar |
| `w-pillar1-w` | (8.2, 9.8) | (8.2, 9.2) | pillar |
| `w-pillar2-n` | (15.2, 9.2) | (15.8, 9.2) | pillar |
| `w-pillar2-e` | (15.8, 9.2) | (15.8, 9.8) | pillar |
| `w-pillar2-s` | (15.8, 9.8) | (15.2, 9.8) | pillar |
| `w-pillar2-w` | (15.2, 9.8) | (15.2, 9.2) | pillar |

| Emitter id | Position | Tags |
| --- | --- | --- |
| `exit-main` | (12, 17.5) | `exit`, `label:Main entrance` |
| `stairs` | (21, 15.5) | `hazard`, `label:Stairs down` |
| `reception` | (12, 6.6) | `label:Reception desk` |
| `waiting` | (3, 13) | `label:Waiting area` |
| `restrooms` | (2.5, 2.5) | `label:Restrooms` |
| `consulting` | (20.5, 4) | `label:Consulting rooms` |

Start: position (4.5, 9), heading north. The main entrance is behind on the right (bearing about 139 degrees) with a clear line, so the blind-test task needs turning; the stairs are heard through the corridor wall.

### Subway concourse (`subway-concourse.echocore.json`)

`meta`: `{ "name": "Subway concourse", "source": "Fictional floor plan drawn for SonarSight" }`. Bounds 40 m x 20 m. The west half is the unpaid area with both exits and the ticket machines; a line of ticket gates at x = 20 has three 2 m gaps; the east half holds two escalator wells (open on their west side) and an open stairwell.

```text
 x: 0  3    10  14     20     25 28 30        38 40
 y=0 +--A----[tkt]------+--------------------------+
 2.5 |                  |          +-------------+  |
 4   |                  |          | esc 1 <     |  |
 5.5 |                  |          +-------------+  |
 6   |                  :  gap                      |
 8   |                  |                           |
 9   |                  :  gap   +----+             |
10   |    start >       :        | st |  stairwell  |
11   |                  |        +----+             |
12   |                  :  gap                      |
14   |                  |          +-------------+  |
16   |                  |          | esc 2 <     |  |
17.5 |                  |          +-------------+  |
20   +--B------[help]---+--------------------------+
```

| Wall id | a | b | Note |
| --- | --- | --- | --- |
| `w-north` | (0, 0) | (40, 0) | perimeter |
| `w-east` | (40, 0) | (40, 20) | perimeter |
| `w-south` | (40, 20) | (0, 20) | perimeter |
| `w-west` | (0, 20) | (0, 0) | perimeter |
| `w-gate-1` | (20, 0) | (20, 6) | gate line; gap from y 6 to 8 |
| `w-gate-2` | (20, 8) | (20, 9) | gap from y 9 to 11 |
| `w-gate-3` | (20, 11) | (20, 12) | gap from y 12 to 14 |
| `w-gate-4` | (20, 14) | (20, 20) | gate line |
| `w-esc1-n` | (30, 2.5) | (38, 2.5) | escalator 1 well |
| `w-esc1-e` | (38, 2.5) | (38, 5.5) | escalator 1 well |
| `w-esc1-s` | (38, 5.5) | (30, 5.5) | escalator 1 well |
| `w-esc2-n` | (30, 14.5) | (38, 14.5) | escalator 2 well |
| `w-esc2-e` | (38, 14.5) | (38, 17.5) | escalator 2 well |
| `w-esc2-s` | (38, 17.5) | (30, 17.5) | escalator 2 well |
| `w-stair-n` | (25, 9) | (28, 9) | stairwell, open on the west |
| `w-stair-e` | (28, 9) | (28, 11) | stairwell |
| `w-stair-s` | (28, 11) | (25, 11) | stairwell |
| `w-tickets-w` | (10, 0) | (10, 1) | ticket machine block |
| `w-tickets-s` | (10, 1) | (14, 1) | ticket machine block |
| `w-tickets-e` | (14, 1) | (14, 0) | ticket machine block |

| Emitter id | Position | Tags |
| --- | --- | --- |
| `exit-a` | (3, 0.5) | `exit`, `label:Exit A` |
| `exit-b` | (3, 19.5) | `exit`, `label:Exit B` |
| `escalator-1` | (31, 4) | `escalator`, `label:Escalator to platform 1` |
| `escalator-2` | (31, 16) | `escalator`, `label:Escalator to platform 2` |
| `stairwell` | (25.5, 10) | `hazard`, `label:Open stairwell` |
| `tickets` | (12, 1.5) | `label:Ticket machines` |
| `gates` | (19.5, 10) | `label:Ticket gates` |
| `help-point` | (12, 18.5) | `label:Help point` |

Start: position (9, 10), heading east (`0`). Exit A is behind on the left and Exit B behind on the right, which shows left/right separation in the demo; all five beacons are within 30 m and in line of sight through the gate gaps.

## Import pipeline

```text
file chosen or dropped
  -> sizeProblem(name, file.size)            refuse before reading when > 5,242,880 bytes
  -> text = await file.text()
  -> importSceneText(current, name, text, serial)
       JSON.parse (try/catch)                 refuse with the parser's message, cleaned to 160 chars
       parseScene(value)                      refuse with up to 10 problem lines + "and N more problems"
       createBuilding(scene, baseName, serial)
  -> ok: load the building (R3.4)    failed: keep everything, show problems, announce assertively
```

```ts
type ImportOutcome =
  | { readonly ok: true; readonly building: Building; readonly fileName: string }
  | {
      readonly ok: false; readonly building: Building; readonly fileName: string;
      readonly problems: readonly string[];   // the lines to show, at most 11
      readonly problemCount: number;          // the number of problems found, for the summary
    };

function sizeProblem(fileName: string, byteLength: number): string | null;
function parseBuildingText(text: string, fallbackName: string, serial: number):
  | { readonly ok: true; readonly building: Building }
  | { readonly ok: false; readonly problems: readonly string[]; readonly problemCount: number };
function importSummary(outcome: ImportOutcome & { readonly ok: false }): string; // the assertive summary
function importSceneText(current: Building, fileName: string, text: string, serial: number): ImportOutcome;
function failedImport(current: Building, fileName: string, problems: readonly string[]): ImportOutcome;
```

- A failed outcome's `building` is `current` itself (the same object), so the caller has nothing to roll back (Property 5). `failedImport` sets `problemCount` to `problems.length`.
- `<file>` in messages is `cleanText(fileName, 60)`. `baseName` is the raw file name with a trailing `.echocore.json` or `.json` removed (case-insensitive), then `cleanText(..., 60)`, so a long name keeps no extension fragment.
- `parseBuildingText` uses `fallbackName` as `<file>` in its messages; `importSceneText` reports the same messages with the cleaned file name as `<file>` and passes `baseName` as the fallback name.
- Messages (all cleaned text):
  - Size: `<file> is <size> MB. SonarSight opens scene files up to 5 MB.`, with `<size> = (byteLength / 1048576).toFixed(1)` (1 MB is 1,048,576 bytes, so the limit is exactly 5 MB).
  - Read failure (`file.text()` rejects, for example a dropped folder or a file removed meanwhile): `<file> could not be read.`
  - Empty text, including text of only whitespace (`text.trim() === ''`): `<file> is empty.`
  - Not JSON: `<file> is not valid JSON: <detail>.`
  - Scene errors: one line per error, `<path>: <message>`, with `(file)` for the empty root path; at most `MAX_LISTED_PROBLEMS = 10` lines, then, when more were found, one more element `and <plural(m, 'more problem')>.` with `m` the number not listed (`and 1 more problem.`, `and 40 more problems.`). `parseScene` returns at most 50.
  - Summary for the assertive announcement: `Could not open <file>: <plural(n, 'problem')>. The current building is still loaded.`, where `n` is the number of problems found: the number of scene errors (all of them, not the listed lines), or 1 for a size, read, empty, or JSON problem.
- Drop handling: `dragover` and `drop` call `preventDefault` on the window. Only the first `File` of the drop is used; with more than one, the success or failure announcement ends with `Only the first file was opened.`. A drop with no file is ignored.
- The file input has `accept=".json,application/json"`; the content is validated anyway.
- The "Import problems" panel is a `<section>` with heading "Import problems", the summary, a `<ul>` of problem lines (each set with `textContent`), and a Dismiss button. It stays until dismissed (Dismiss or Esc) or until the next successful load.
- Sample buildings use `parseBuildingText` with their own name; a failure there is a build bug, caught by the sample tests, and at runtime is announced assertively as `The sample building could not be loaded.` with the previous building kept.

## Movement and turning

Constants (`config.ts`): `STEP_METERS = 0.5`, `BODY_RADIUS_METERS = 0.25`, `TURN_STEP_RADIANS = PI / 36` (5 degrees), `TURN_STEPS_PER_CIRCLE = 72`, `SHIFT_TURN_STEPS = 18` (90 degrees), `STEP_REPEAT_SECONDS = 0.25`, `TURN_REPEAT_SECONDS = 0.05`.

```ts
type StepOutcome = 'moved' | 'wall' | 'edge';
function step(explorer: Explorer, direction: 1 | -1): { readonly explorer: Explorer; readonly outcome: StepOutcome; readonly target: Vec2 };
function turn(explorer: Explorer, steps: number): Explorer; // steps is an integer, typically -18, -1, 1, 18
```

`step`:

1. `h = headingOf(explorer)`, `p = explorer.position`, `target = { x: p.x + direction * STEP_METERS * cos h, y: p.y + direction * STEP_METERS * sin h }`.
2. If `target.x < r`, `target.x > width - r`, `target.y < r`, or `target.y > height - r` (with `r = BODY_RADIUS_METERS`), the outcome is `edge`. Bounds are not walls in the core, so this keeps the listener on the plan.
3. Otherwise `next = slideMove(scene, p, target, r)`. When `next.x === target.x && next.y === target.y`, the outcome is `moved` and the new explorer has `position: target`. Otherwise the outcome is `wall`. A slide along a wall is cancelled on purpose: the user always knows the step was exactly 0.5 m straight ahead or behind, or nothing.
4. For `wall` and `edge`, the returned explorer is the input object itself.

`turn` returns a new explorer with `headingSteps = ((explorer.headingSteps + steps) % 72 + 72) % 72`. Left is `-1` (counterclockwise on screen, toward negative bearings), Right is `+1`, and Shift multiplies by 18 (90 degrees). One step is 5 degrees, fine enough to aim by ear; holding the key keeps turning (see key repeat below).

Key repeat: `acceptRepeat(lastAcceptedSeconds, nowSeconds, minIntervalSeconds, repeat)` returns `true` for a press that is not an auto-repeat, and for an auto-repeat only when `nowSeconds - lastAcceptedSeconds >= minIntervalSeconds`. Holding Up walks at 2 m/s at most. The adapter does not rely on the OS key repeat, which repeats only the last key pressed (pressing Space during a walk would stop the walk): it keeps the set of arrow keys that are down and the frame loop dispatches each of them with `repeat` set, so walking, turning, and pinging can overlap, and `blur` and `pagehide` clear the set. Holding Left or Right turns at 100 degrees per second at most (one 5-degree step per `TURN_REPEAT_SECONDS`, once the system's key repeat has started), so a full circle takes about 3.6 s. The turn is still made of whole steps, so every heading stays exact (Property 4); a smooth analog turn was rejected (open question 18).

After every accepted step or turn, the frame that follows calls `engine.setListener(listener)` and `sonar.setView(listener)` with the same object (R6.9). A cancelled step does not change the listener; it plays the bump (see "Sound design") from `target`, sets the bump flash (see "Visual design"), and submits the blocked announcement:

| Outcome | Direction | Announcement |
| --- | --- | --- |
| `wall` | forward | `Wall ahead, step blocked.` |
| `wall` | back | `Wall behind, step blocked.` |
| `edge` | forward | `Edge of the plan ahead, step blocked.` |
| `edge` | back | `Edge of the plan behind, step blocked.` |

A turn submits `Facing <formatHeading(heading)>.` (for example `Facing North-east, 45 degrees.`). Moving or turning cancels a sweep's remaining sectors (R8.3).

## Ping and sweep

Constants: `SONAR_RANGE_METERS = 20`, `PING_SPREAD_RADIANS = PI / 2`, `PING_RAY_COUNT = 91`, `PING_AUDIO_RAY_STRIDE = 15`, `SWEEP_SECTORS = 16`, `SWEEP_SECTOR_RADIANS = 2 * PI / 16`, `SWEEP_SECTOR_RAYS = 23`, `SWEEP_LEAD_SECONDS = 0.2`, `SWEEP_SPACING_SECONDS = 0.125`, `SONAR_TAIL_SECONDS = 0.15`, `PULSE_SPEED = 1 / ECHO_TUNING.delayPerMeter` (about 33.3 m/s).

```ts
interface SoundRequest { readonly sound: SoundId; readonly variant: number; readonly position: Vec2; readonly cue: SpatialCue }
interface Reveal {
  readonly landmarkIndex: number;
  readonly sectorIndex: number | null;        // null for a ping; the revealing sweep sector otherwise
  readonly distance: number;                  // meters
}
interface PingPlan {
  readonly probe: ProbeResult;
  readonly sounds: readonly SoundRequest[];   // the ping sound, then one echo per audio-ray hit
  readonly reveals: readonly Reveal[];
  readonly endsAfterSeconds: number;          // relative to the key press
}
interface SweepSector {
  readonly index: number;                     // 0 .. 15
  readonly bearing: number;                   // relative, radians, normalizeAngle(index * SWEEP_SECTOR_RADIANS)
  readonly startOffsetSeconds: number;        // SWEEP_LEAD_SECONDS + index * SWEEP_SPACING_SECONDS
  readonly probe: ProbeResult;
  readonly echo: SoundRequest | null;         // null when the center ray hits nothing
}
interface SweepPlan {
  readonly start: SoundRequest;
  readonly sectors: readonly SweepSector[];   // in index order
  readonly reveals: readonly Reveal[];
  readonly endsAfterSeconds: number;
}
function planPing(building: Building, listener: Listener, picker: VariantPicker): PingPlan;
function planSweep(building: Building, listener: Listener, picker: VariantPicker): SweepPlan;
function clockwiseOffset(bearing: number): number; // bearing >= 0 ? bearing : bearing + 2 * PI, in [0, 2 * PI)
```

### Ping

- One probe: `probe(scene, listener.position, { rayCount: 91, maxDistance: 20, maxBounces: 0, fan: { heading: listener.heading, spread: PI / 2 } })`. Rays are about 1 degree apart, enough for continuous wall outlines.
- Audio rays are `rays[0], rays[15], ..., rays[90]`: 7 rays at -45, -30, -15, 0, 15, 30, 45 degrees. They are a subset of the drawn rays, so every echo has a drawn hit.
- For each audio ray with a hit: `echoSound(listener, hit.point, picker)` (see "Sound design"), using `spatialize(listener, hit.point, 0, ECHO_TUNING)` and keeping its `delaySeconds`. Echoes are never occluded: the hit is the first wall on the ray.
- The adapter calls `sonar.pulse(plan.probe)` and plays all sounds in the same frame. With the default pulse speed, a hit at distance `d` lights up after `d * 0.03` s, the same moment its echo starts.
- `endsAfterSeconds = max(echo delays, 0) + SONAR_TAIL_SECONDS`, at most `0.6 + 0.15 = 0.75` s.
- Voices: 1 ping sound plus at most 7 echoes, with at most 6 beacon loops, is 14 of the 16 voices.

### Sweep

- Sector `j` (0 to 15) is centered on relative bearing `j * 22.5` degrees. Its probe is `probe(scene, listener.position, { rayCount: 23, maxDistance: 20, maxBounces: 0, fan: { heading: normalizeAngle(listener.heading + bearing_j), spread: 2 * PI / 16 } })`, and its echo comes from the center ray `rays[11]`.
- All 16 probes are computed when Enter is pressed, from the listener at that moment.
- The sweep start sound plays at once. Sector `j` starts at `t0 + 0.2 + j * 0.125` s, so the sweep takes 2.075 s and `endsAfterSeconds = 0.2 + 15 * 0.125 + 0.15 = 2.225`.
- Echo timing: a sweep echo has `delaySeconds = 0` in the plan, so distance is carried by pitch and level only. Adding the distance delay could reorder sectors (a near hit in sector `j + 1` could sound before a far hit in sector `j`), which would break "clockwise from the front".
- Scheduling: the echo and the pulse of a sector are handed over separately, because the core renderer starts a pulse's clock when `pulse` is called and has no scheduled start.
  - Echo: each frame, every sector with an echo whose start time is within 0.05 s is handed to the engine once, with `engine.playOneShot(buffer, position, { ...cue, delaySeconds: max(0, start - now) })`, so the audio clock places it at its start time. At most two sweep echoes wait in the engine at any time, so the voice pool never steals a pending echo.
  - Pulse: `sonar.pulse(sector.probe)` is called once, in the first frame with `now >= start`. That frame's `now` is the sector's actual pulse time, and the sector's reveals use it as their start (see "Reveals and markers"). The visual therefore lags its echo by at most one frame and never precedes it, except on a cancel (below); pulsing early would light walls up to 50 ms before the echo.
- Visual timing: a sector's hits light up `d / PULSE_SPEED` after its pulse, so at most one frame plus `d / PULSE_SPEED` after its echo (at most 0.6 s at 20 m). This lag is accepted: the order of sectors on screen equals the order of echoes, and farther walls still light up later, as in a ping.
- Late sectors: a sector that has not been handed over by `start + 0.05` s (the frame loop stalled, for example in a hidden tab) is dropped with its echo, pulse, and reveals, so a resumed sweep never releases its echoes together and out of order.
- Cancel: a sector counts as started once it is handed over, that is from the first frame with `now >= start - 0.05`, whether or not it has an echo (a queued echo cannot be recalled from the engine). A move or a turn pulses at once every started sector that has not pulsed yet, with its reveals (the only case where a pulse comes up to 0.05 s early, so that no queued echo is left without its visual), drops every sector that has not started together with its reveals, and ends the ducking snapshot at that moment. A building load drops every remaining sector, because the old renderer and markers are cleared anyway.

### Busy rule and ducking

A ping or sweep in progress (until `t0 + endsAfterSeconds`) makes the app ignore Space and Enter (R7.4, R8.4). Its interval is also the ducking snapshot for the beacon bus (see "Sound design").

## Reveals and markers

A landmark is revealed by a ping or a sweep when:

- its distance `d` from the listener is at most `SONAR_RANGE_METERS`,
- for a ping, `|relativeBearing(listener, position)| <= PI / 4`; for a sweep, always, in the sector `j = floor((clockwiseOffset(bearing) + PI / 16) / (PI / 8)) mod 16`,
- and `wallsBetween(scene, listener.position, position) === 0`.

The plan records `Reveal { landmarkIndex, sectorIndex, distance }` (`sectorIndex` is `null` for a ping, and the revealing sector's index for a sweep). The adapter hands a reveal to the overlay when its pulse is called. The overlay computes `revealAt = revealTime(pulseAt, distance, PULSE_SPEED)`, where `pulseAt` is the time `sonar.pulse` was actually called for that reveal (`t0` for a ping; for a sweep, the sector's actual pulse time from "Sweep", normally at or just after `t0 + sectors[sectorIndex].startOffsetSeconds`), so the marker lights up together with the renderer's hit, and draws the marker with alpha `max(hitOpacity(now, revealAt, 0.3, fade), remembered ? 0.35 : 0)`, (when a landmark is revealed again while its previous reveal is still fading, the overlay takes the larger of the two `hitOpacity` values, so a lit marker does not dip to the remembered level until the new pulse reaches it), where `fade` is 1.2 s, or 0.6 s under reduced motion (the renderer's own rule, decided by the same `reducedMotion` value the app passes to the renderer; see "Visual design"), and `remembered` becomes true once `now >= revealAt`. Remembered markers are cleared when a building loads.

Landmarks are not revealed through walls. An occluded beacon is still heard, and its direction shows as an edge cue (see "Visual design").

## Beacons

Constants: `BEACON_BUDGET = 6`, `BEACON_RANGE_METERS = 30`, `BEACON_RELEASE_SECONDS = 0.3`.

```ts
function loopId(building: Building, landmark: Landmark): string;   // `${building.serial}:${landmark.emitterId}`
function selectBeacons(building: Building, listener: Listener, enabled: boolean): readonly string[];

type BeaconPhase = { readonly phase: 'playing' } | { readonly phase: 'releasing'; readonly stopAtSeconds: number };
interface BeaconDriver { readonly held: ReadonlyMap<string, BeaconPhase> }
type BeaconAction =
  | { readonly type: 'start'; readonly id: string }
  | { readonly type: 'resume'; readonly id: string }
  | { readonly type: 'release'; readonly id: string }
  | { readonly type: 'stop'; readonly id: string };

function createBeaconDriver(): BeaconDriver;
function updateBeacons(driver: BeaconDriver, nowSeconds: number, desired: readonly string[]): { readonly driver: BeaconDriver; readonly actions: readonly BeaconAction[] };
function forgetBeacon(driver: BeaconDriver, id: string): BeaconDriver;
function beaconCue(building: Building, landmark: Landmark, listener: Listener, duck: number):
  { readonly position: Vec2; readonly cue: SpatialCue; readonly spatialGain: number };
```

`selectBeacons`: when `enabled` is false, `[]`. Otherwise the landmarks with a kind whose Euclidean distance from the listener is at most 30 m, sorted by distance and then by `index`, cut to the first 6, as loop ids. Loop ids include the building serial, so a new building's `exit-main` never resumes the old building's fading loop.

`updateBeacons`, in this order:

1. Every held id in phase `releasing` with `stopAtSeconds <= now`: action `stop`, removed.
2. Every held id in phase `playing` that is not desired: action `release`, phase `releasing` with `stopAtSeconds = now + 0.3`.
3. Every held id in phase `releasing` that is desired again: action `resume`, phase `playing`.
4. Every desired id that is not held, in desired order, while the number of held ids (playing and releasing) is below 6: action `start`, phase `playing`. The others wait for a later frame.

The driver enforces the budget on its own, whatever list it is given (Property 7).

The adapter applies actions:

- `start`: `engine.startLoop(id, loopBuffer(kind), position, { ...cue, gain: 0 })`, then `engine.updateLoop(id, position, cue)` with the target cue in the same frame, and the `beaconEnter` sound at the beacon. When `startLoop` returns `false`, the adapter calls `forgetBeacon` so the id is retried next frame.
- `release`: `engine.updateLoop(id, position, { ...cue, gain: 0 })` and the `beaconExit` sound at the beacon. A loop of a previous building (after a load) fades from its last cue without `beaconExit`, because its position means nothing relative to the new listener.
- `stop`: `engine.stopLoop(id)`.
- Every frame, every `playing` id gets `engine.updateLoop(id, position, beaconCue(...).cue)`.

`beaconCue`: `s = spatialize(listener, position, wallsBetween(scene, listener.position, position), BEACON_LOOP_TUNING)`, which is `BEACON_TUNING` with `rearLowpassFactor: 1`, because the core dulls a source behind the listener with a hard step at 90 degrees and a sustained loop turns that step into an audible jump while the user turns; instead `lowpassHz = max(minLowpassHz, s.lowpassHz * rearCutoffFactor(s.bearing))`, where `rearCutoffFactor` is 1 up to 60 degrees from straight ahead, falls along a smoothstep to 0.3 (6 kHz from 20 kHz) at 150 degrees, and stays there; `cue = { ...s, lowpassHz, gain: composeGain(s.gain, SOUNDS[loop sound of the kind].level, BUS.beacon, duck) }`; `spatialGain = s.gain`, the gain from distance and walls alone, before the sound level, the bus, and the duck. The edge cue strength uses `spatialGain` (see "Visual design"), so it reaches its full range and does not dip while beacons duck. `BEACON_TUNING` fixes the pitch at 1, so the loop stays in key.

M toggles `beaconsOn` (default on, and on again after every building load). Turning beacons off releases every loop through the same driver, so each one plays its exit sound and fades.

## Words and "where am I"

```ts
type BearingWord = 'ahead' | 'ahead left' | 'ahead right' | 'left' | 'right' | 'behind left' | 'behind right' | 'behind';
function describeBearing(bearing: number): BearingWord;     // radians; RangeError when not finite
function formatDistance(meters: number): string;           // RangeError when not finite or negative
function compassName(heading: number): string;             // one of 8 names
function compassDegrees(heading: number): number;          // integer in [0, 360)
function formatHeading(heading: number): string;           // "North-east, 45 degrees"
function formatPosition(p: Vec2): string;                  // "12.0, 8.5"
function occlusionWords(walls: number): string;            // "", "through a wall", "through 3 walls"
```

`describeBearing(b)`, with `a = |b|`:

| Condition | Word |
| --- | --- |
| `a <= PI / 12` (15 degrees) | `ahead` |
| `a >= 11 * PI / 12` (165 degrees) | `behind` |
| `a < 3 * PI / 8` (67.5 degrees) | `ahead <side>` |
| `a <= 5 * PI / 8` (112.5 degrees) | `<side>` |
| otherwise | `behind <side>` |

`<side>` is `right` when `b > 0` and `left` when `b < 0`. The ahead band is 15 degrees on each side and does not depend on the turn size: any landmark can be brought into "ahead" by turning, because with 5-degree turns the remaining bearing is at most 2.5 degrees. Outside the ahead and behind bands, `b` is in `(-PI, 0)` or `(0, PI)`, where the core pan `sin b` has the same sign (Property 1).

`formatDistance(d)`: `d < 1` gives `less than 1 meter`; `d < 20` gives `n = Math.round(d)` as `1 meter` or `<n> meters`; otherwise `about <5 * Math.round(d / 5)> meters`.

`compassName(h)`: `c = normalizeAngle(h + PI / 2)`; index `((Math.round(c / (PI / 4)) % 8) + 8) % 8` into `North, North-east, East, South-east, South, South-west, West, North-west`. `compassDegrees(h)`: `Math.round(deg(c >= 0 ? c : c + 2 * PI)) % 360`. The panel shows `North-east 045°`; announcements use `North-east, 45 degrees`.

`nearestLandmarks(building, listener, count = 3)`: landmarks sorted by Euclidean distance, then by `index`; take `count`; when none of them is an exit and the building has one, replace the last with the nearest exit; sort the result by distance, then `index`.

`whereAmI(building, listener)` returns one string:

```text
Facing <formatHeading(heading)>. <wall ahead> <landmark phrase> <landmark phrase> <landmark phrase>
```

- Wall ahead: `probe(scene, listener.position, { rayCount: 1, maxDistance: 20, fan: { heading, spread: 0.01 } })`; with a hit, `Wall ahead, <formatDistance(d)>.`; without, `No wall ahead within 20 meters.`
- Landmark phrase: `<name>, <formatDistance(d)>, <describeBearing(b)>` plus `, <occlusionWords(w)>` when `w = wallsBetween(...) > 0`, then `.`. The bearing comes from `spatialize(listener, position, w).bearing`, the same value whose pan the audio uses.
- A building without landmarks gives `No landmarks in this building.` in place of the phrases.

Expected results at the sample starts (example tests):

- Clinic lobby: `Facing North, 0 degrees. Wall ahead, 4 meters. Waiting area, 4 meters, behind left. Restrooms, 7 meters, ahead left, through a wall. Main entrance, 11 meters, behind right.`
- Subway concourse: `Facing East, 90 degrees. Wall ahead, 19 meters. Ticket machines, 9 meters, left. Help point, 9 meters, right. Exit A, 11 meters, behind left.`

## Study: browsing and facing places

Learn is the first of the three steps. From where the user stands, `+` (or `=`) plays the next place clockwise and `-` the previous one, each from its true direction, and `F` turns to face the chosen place. Nothing here moves the listener, and every rule is pure so it can be tested in Node.

Constants (in `config.ts`): `AT_PLACE_METERS = 0.01`, `PIN_HOLD_SECONDS = 1.5`, `PIN_FADE_SECONDS = 0.5` (0.25 under reduced motion), `PIN_CUE_SECONDS = 2.0`, `PIN_CUE_STRENGTH = 0.9`.

```ts
// study.ts (pure)
function compassAngle(from: Vec2, to: Vec2): number;      // radians in [0, 2 * PI): 0 north, PI / 2 east, clockwise
function placesClockwise(building: Building, position: Vec2): readonly Landmark[];
function stepCursor(building: Building, listener: Listener, cursor: string | null, direction: 1 | -1): Landmark | null;
function faceSteps(listener: Listener, point: Vec2): number;   // integer in [-36, 36]
function isAtPlace(listener: Listener, point: Vec2): boolean;   // the listener stands on the point
function landmarkSound(building: Building, listener: Listener, landmark: Landmark, picker: VariantPicker): SoundRequest;
type KindLabel = 'EXIT' | 'ESCALATOR' | 'HAZARD' | 'PLACE';
interface PlaceRow { readonly landmark: Landmark; readonly kindLabel: KindLabel; readonly words: string; readonly current: boolean }
function placeRows(building: Building, listener: Listener, cursor: string | null): readonly PlaceRow[];
```

- `compassAngle(from, to)`: `a = Math.atan2(to.y - from.y, to.x - from.x) + PI / 2`, mapped into `[0, 2 * PI)` (add `2 * PI` while negative; a result that equals `2 * PI` becomes `0`). North is `0` and the angle grows clockwise, as on a compass (`y` grows south). It depends on the two positions only, never on the heading.
- `placesClockwise` sorts every landmark by `compassAngle(position, landmark.position)`, then by distance, then by `index`.
- `stepCursor`: `cursor` is an `emitterId`. When `cursor` is `null` or not in the building: for `direction` `1`, the landmark with the smallest `clockwiseOffset(relativeBearing(listener, landmark.position))`, and for `-1` the one with the largest (the first counterclockwise from the front); ties by distance, then `index`. With a cursor: its neighbor in `placesClockwise`, `+1` or `-1`, wrapping around. `null` when the building has no landmarks. The cycle depends on the position only, so turning in place never changes what `.` and `,` visit (Property 10).
- `isAtPlace(listener, point)`: the distance is below `AT_PLACE_METERS`. The adapter uses it to say "You are at <name>" and `faceSteps` uses it for its `0` case, so the threshold exists once.
- `faceSteps(listener, point)`: `0` when `isAtPlace`; otherwise `Math.round(relativeBearing(listener, point) / TURN_STEP_RADIANS)`, an integer in `[-36, 36]` (with `-0` turned into `0`). Applied with `turn(explorer, steps)`, the remaining bearing is at most `PI / 72` (2.5 degrees), so `describeBearing` says `ahead` (Property 9).
- `landmarkSound`: `directSound(listener, landmark.position, wallsBetween(scene, listener.position, landmark.position), sound, BEACON_TUNING, picker, transpose)`, with `sound = 'landmark'` and `transpose = 1` for a silent landmark, and `sound = 'beaconEnter'` and `transpose = beaconTranspose(kind)` for a beacon. The place sounds like its beacon and is muffled through walls like one.
- `placeRows`: `placesClockwise(building, listener.position)` as rows. `kindLabel` is `PLACE` for a silent landmark. `words` is `landmarkWords` (below). `current` is true for the landmark whose `emitterId` equals `cursor`.

`where-am-i.ts` exports two more functions: `landmarkWords(building, listener, landmark)`, the text after the name (`<formatDistance(d)>, <describeBearing(b)>`, plus `, <occlusionWords(w)>` when walls lie between), and `landmarkPhrase(building, listener, landmark)` = `<name>, <landmarkWords>`. `whereAmI` is built from `landmarkPhrase`, and its output does not change (the example texts above still hold).

Adapter behavior. The app keeps `cursor: string | null` (an `emitterId`), cleared by every building load and every practice start.

1. `+`, `=`, or `-` (command `place`): during a practice, refused (see "Practice"). Otherwise, as `ping` and `sweep` do, first hand the current listener to the engine and the renderer when a step or turn is still pending (`syncView`), so the sound is placed from the current facing; then `landmark = stepCursor(...)`. When it is `null`, announce `No places in this building.` Otherwise set the cursor; play the place sound (below); announce `<landmarkPhrase>.`; rewrite the places list; and start a pin on the landmark.
   Place sounds never overlap. Every place sound (browse, the `F` arrival, practice feedback) goes through one function: while one plays (`PLACE_GAP_SECONDS`, 0.5 s) the newest request waits for it and replaces an older waiting one (latest wins), so fast browsing plays the place it stops on and not a stack; and while it plays, the beacon loops duck by `PLACE_DUCK_FACTOR` (0.25, about -12 dB) through a second duck snapshot, so a continuous loop cannot mask a one-shot of the same timbre. A building load or a practice start drops the waiting sound.
2. `F` (command `face`): during a practice, refused. Without a cursor, announce `Choose a place first: plus for the next, minus for the previous.` When `faceSteps` is `0` because the listener stands on the place, announce `You are at <name>.` Otherwise, when `steps` is not `0`, the turn runs over time instead of snapping: one 5-degree step per `TURN_REPEAT_SECONDS` (the speed of a held turn key, so a half turn takes about 1.8 s), each step through the same routine as every accepted turn (the first one cancels a sweep, R8.3). The place stays pinned the whole time (the ring, the name, and the edge cue are refreshed every frame), so the user sees which place the turn aligns to and the edge cue slides to the top of the scope as the place comes ahead. Any step, turn, ping, sweep, place key, or practice start cancels the turn where it is, and so does a building load. When the last step is done, the app plays the place's sound (now straight ahead) and announces `Facing <name>, <formatHeading(heading)>.` in place of the plain turn announcement; the steps in between are not announced.
3. A pin starts by calling the overlay's `reveal(landmarkIndex, now, 0)` (so the marker lights at once and stays as a remembered marker) and by recording `{ landmarkIndex, startSeconds }` for the pin ring, the name chip, and the pin cue (see "Visual design").
4. The places list is rewritten at most once per animation frame (a held turn key changes its words about 20 times a second), and the current row is scrolled into view only when the cursor changes, not on every rewrite.

## Practice: the pointing test

Test is the third step. The app names a place, the user turns to face it from memory, presses Enter, and hears how far off the answer was. It is the in-app form of the success criterion in the product brief (point to the main entrance within 45 degrees). There is no timer, no failure state, no hint, and nothing is stored.

Constants: `PRACTICE_ROUNDS = 5`, `PRACTICE_PASS_RADIANS = PI / 4`, `PRACTICE_MIN_DISTANCE_METERS = 1`.

```ts
// practice.ts (pure)
interface Answer { readonly landmarkIndex: number; readonly errorRadians: number; readonly correct: boolean }
interface Practice { readonly targets: readonly number[]; readonly answers: readonly Answer[] }
function startPractice(building: Building, listener: Listener, seed: number): Practice | null;
function currentTarget(practice: Practice): number | null;
function isFinished(practice: Practice): boolean;
function answerPractice(practice: Practice, building: Building, listener: Listener): { readonly practice: Practice; readonly answer: Answer };
function practiceScore(practice: Practice): { readonly correct: number; readonly total: number };
function startText(practice: Practice, building: Building): string;
function answerText(result: { readonly practice: Practice; readonly answer: Answer }, building: Building, listener: Listener): string;
function practiceView(practice: Practice, building: Building): { readonly progress: string; readonly question: string; readonly lines: readonly string[]; readonly summary: string };
function isRefusedInPractice(command: Command): boolean;   // Command is the keymap type
```

- `startPractice`: the eligible landmarks are those at least 1 m from `listener.position`. With fewer than 2, `null`. Otherwise the targets are the eligible landmark indexes in a Fisher-Yates shuffle driven by `createRng(seed)` (the app's `rng.ts`), cut to `min(5, eligible)`. The adapter passes a fresh seed (`Math.random() * 2 ** 32 >>> 0`) so every practice differs; tests pass fixed seeds.
- `currentTarget`: `targets[answers.length]`, or `null` when finished. `isFinished`: `answers.length === targets.length`. `practiceScore`: `correct` counts the correct answers so far, and `total` is `targets.length`.
- `answerPractice`: `errorRadians = |relativeBearing(listener, landmark.position)|`, in `[0, PI]`; `correct = errorRadians <= PRACTICE_PASS_RADIANS`; the answer is appended. It throws `RangeError` when the practice is finished. The position does not change during a practice (steps are off), so only the heading differs between questions.
- Texts (using `plural`, `formatDistance`, and `landmarkPhrase`):
  - `startText`: `Practice started. <n> questions. Turn with the arrow keys and press Enter to answer. Press P to stop. Question 1 of <n>: face the <name>.`
  - `answerText` joins, with single spaces: the verdict, `<landmarkPhrase>.` (read at the listener's current heading, so the direction words say where the place really is), and either the next question `Question <k> of <n>: face the <name>.` or the finish text. Verdict: `Spot on.` when `Math.round(degrees) === 0`, `Correct, off by <d>.` when correct, `Off by <d>.` otherwise, with `<d>` = `plural(Math.round(errorRadians * 180 / PI), 'degree')`. Finish text: `Practice finished. <c> of <n> within 45 degrees.`, then ` Missed: <names>.` (comma separated, in question order) when any answer was wrong, then ` Press P to practice again.`

- `isRefusedInPractice(command)` is the refusal list of R18.3 as a pure rule: true for `step`, `ping`, `whereAmI`, `beacons`, `place`, and `face`; false for every other command (`turn`, `sweep` (it answers), `blackout`, `volume`, `help`, `close`, and `practice`).
- `practiceView` gives the text of the Practice card, so that the adapter holds no wording. `lines` has one entry per answer, in order: `<name>: spot on` when `Math.round(degrees) === 0`, `<name>: correct, off by <d>` when correct, and `<name>: missed, off by <d>` otherwise (`<d>` as in the verdict). While the practice is open (`!isFinished`), `progress` is `Question <k> of <n>` with `k = answers.length + 1`, `question` is `Face the <name>` for the current target, and `summary` is `""`. When it is finished, `progress` and `question` are `""` and `summary` is `<c> of <n> within 45 degrees. Press P to practice again.`

Adapter behavior. The app keeps `practice: Practice | null` (a practice in progress) and `lastResult: Practice | null` (the last finished one, shown until the next practice or building load).

1. `P` (command `practice`), no practice running: `startPractice`. With `null`, announce `Practice needs at least 2 places that are 1 meter or more away.` Otherwise cancel a sweep like a move, clear the cursor, clear `lastResult`, clear every pin and the pin cue (a pin from before the practice must not mark a place; the overlay's `clearPins()` drops pins but keeps remembered markers), remember `beaconsOn` and set it off (the next frame releases the beacon loops with their usual exit sounds, the same as pressing M), hide the Places card and show the Practice card, hide every marker and name on the overlay (pins still draw), mark the Test stage active, and announce `startText`. No sound plays for the target.
2. `P` during a practice: stop it. Restore `beaconsOn`, show the Places card again, announce `Practice stopped.`; `lastResult` stays empty.
3. Enter during a practice (the `sweep` command; see "Keyboard"): hand the current listener to the engine first (`syncView`, as in "Study"), then `answerPractice`, play the place sound for the target (the feedback: the place heard from where it really is), start a pin on it, update the Practice card, and announce `answerText`. When the practice is finished, move it to `lastResult`, end the practice mode as in step 2 (beacons restored, markers visible, Walk keys work), and keep showing the Practice card with the final list until the next practice or building load.
4. During a practice the commands for which `isRefusedInPractice` is true are refused with the polite announcement `Not available during practice. Press P to stop.` and no other effect, once per key press (an auto-repeating arrow does not repeat it). Turns, blackout, volume, help, and close keep working.
5. The practice texts (the start, answer, and finish texts) carry the question, so they must not be replaced by a later polite message while they wait for the throttle. For `PRACTICE_TEXT_HOLD_SECONDS = 1.0` after one is submitted, the adapter skips the plain turn announcement (`Facing <heading>.`) and the refusal announcement; the panel and the caption already show the question. Another answer, a stop, or a new start submits at once and replaces as usual.
6. A building load or import ends a practice silently, clears `lastResult`, and restores the beacons to on, as every load does (R3.4).

## Announcements

Two visually hidden live regions sit at the end of `<body>`: `<div role="status" aria-live="polite" aria-atomic="true">` and `<div role="alert" aria-live="assertive" aria-atomic="true">`. They are outside the blackout overlay, so blackout never hides them.

```ts
type Priority = 'polite' | 'assertive';
interface Announcement { readonly text: string; readonly priority: Priority; readonly atSeconds: number }
interface ThrottleState {
  readonly channels: Readonly<Record<Priority, { readonly lastEmitSeconds: number | null; readonly pending: string | null }>>;
}
function createThrottle(): ThrottleState;
function submit(state: ThrottleState, nowSeconds: number, text: string, priority: Priority): { readonly state: ThrottleState; readonly emitted: readonly Announcement[] };
function tick(state: ThrottleState, nowSeconds: number): { readonly state: ThrottleState; readonly emitted: readonly Announcement[] };
```

Constants: `POLITE_INTERVAL_SECONDS = 0.8`, `ASSERTIVE_INTERVAL_SECONDS = 1.0`.

- Each priority is a separate channel with its own interval. Assertive messages never wait for polite ones.
- `submit` sets the channel's `pending` to `text` (replacing an older pending text: latest wins), then runs the channel's emit rule.
- Emit rule: when `pending` is not `null` and (`lastEmitSeconds` is `null` or `now - lastEmitSeconds >= interval`), emit `pending` at `now`, set `lastEmitSeconds = now`, and clear `pending`.
- `tick` runs the emit rule on both channels. The frame loop calls it every frame.
- The adapter writes an emitted text to its region. To make a screen reader repeat identical text (R11.5), it first sets the region's `textContent` to `""` and sets the text 50 ms later with `setTimeout` (not the next animation frame, because a browser may update its accessibility tree only after animation-frame callbacks, so the empty state would be skipped). The throttle intervals (0.8 s and 1.0 s) are far longer than this gap, so two writes to one region never overlap.
- The side panel's "Last" line is set at `submit` time, so it shows the latest message at once (R11.6).

What is announced:

| Event | Priority | Text |
| --- | --- | --- |
| Building loaded | polite | `<name> loaded. Facing <heading>. <n> landmarks, <b> beacons. Press plus to hear the places, W for where am I, or question mark for help.` (with `plural`) |
| Import succeeded | polite | Same, with `<name> loaded from <file>.` as the first sentence |
| Import failed | assertive | The summary in "Import pipeline" |
| Audio unavailable | assertive | `Audio could not start in this browser. Visual sonar and announcements still work.` |
| Sample failed | assertive | `The sample building could not be loaded.` |
| Turn | polite | `Facing <heading>.` |
| Cancelled step | polite | The table in "Movement and turning" |
| W | polite | The `whereAmI` text |
| B | polite | `Blackout on. Sound and keys still work. Press B to turn it off.` or `Blackout off.` |
| M | polite | `Beacons on.` or `Beacons off.` |
| `Page Up`, `Page Down` | polite | `Volume <n> percent.` |
| `+`, `=`, or `-` | polite | `<name>, <distance>, <direction>[, through walls].` or `No places in this building.` |
| F | polite | `Facing <name>, <heading>.`, `You are at <name>.`, or the choose-a-place hint |
| P | polite | The `startText`, `Practice stopped.`, or the not-enough-places text |
| Enter during a practice | polite | The `answerText` |
| A refused key during a practice | polite | `Not available during practice. Press P to stop.` |

Accepted steps, pings, and sweep sectors are not announced (R11.7).

## Keyboard

```ts
type Command =
  | { readonly type: 'step'; readonly direction: 1 | -1 }
  | { readonly type: 'turn'; readonly steps: -18 | -1 | 1 | 18 }
  | { readonly type: 'ping' } | { readonly type: 'sweep' } | { readonly type: 'whereAmI' }
  | { readonly type: 'blackout' } | { readonly type: 'beacons' } | { readonly type: 'help' }
  | { readonly type: 'volume'; readonly delta: -0.1 | 0.1 } | { readonly type: 'close' }
  | { readonly type: 'place'; readonly direction: 1 | -1 } | { readonly type: 'face' } | { readonly type: 'practice' };
interface KeyInput { readonly key: string; readonly shiftKey: boolean; readonly ctrlKey: boolean; readonly altKey: boolean; readonly metaKey: boolean; readonly repeat: boolean }
type KeyContext = 'explorer' | 'page' | 'dialog';
function resolveKey(input: KeyInput, context: KeyContext): Command | null;
```

`KEY_BINDINGS` is the single table that drives both `resolveKey` and the help panel. Each entry holds one command, so the Shift row below is two entries (`Shift + Left arrow`, turn -6, "Turn left 90 degrees"; `Shift + Right arrow`, turn +6, "Turn right 90 degrees"):

| Keys | Scope | Command | Stage | Cap, short label | Help text |
| --- | --- | --- | --- | --- | --- |
| Up arrow | explorer | step forward | walk | `↑`, step | Step forward 0.5 meters |
| Down arrow | explorer | step back | walk | `↓`, step | Step back 0.5 meters |
| Left arrow | explorer | turn -1 | walk | `←`, turn | Turn left 5 degrees |
| Right arrow | explorer | turn +1 | walk | `→`, turn | Turn right 5 degrees |
| Shift + Left or Right arrow | explorer | turn -18 or +18 | none | | Turn 90 degrees |
| Space | explorer | ping | walk | `Space`, ping | Ping the space ahead. Not available during practice |
| Enter | explorer | sweep | walk | `Enter`, sweep | Sweep all around, clockwise from the front. During practice: submit your answer |
| W | global | whereAmI | walk | `W`, where am I | Where am I: facing, wall ahead, nearest landmarks |
| Minus | global | place -1 | learn | `-`, previous place | Hear the previous place, counterclockwise |
| Equals or Plus | global | place +1 | learn | `+`, next place | Hear the next place, clockwise |
| F | global | face | learn | `F`, face it | Turn to face the chosen place |
| P | global | practice | test | `P`, practice | Start or stop the pointing practice |
| B | global | blackout | anytime | `B`, blackout | Blackout on or off |
| M | global | beacons | anytime | `M`, beacons | Beacons on or off |
| ? | global | help | anytime | `?`, help | Open this help |
| Page Down | global | volume -0.1 | none | | Volume down |
| Page Up | global | volume +0.1 | none | | Volume up |
| Escape | global | close | none | | Close the help or the import problems panel |

Each entry also carries `stage` (`learn`, `walk`, `test`, `anytime`, or `null`), a short key `cap`, and a `short` label, which `stageModel()` uses for the stage strip. In the strip, adjacent rows with the same `short` merge into one entry (`↑ ↓ step`).

Rules:

- `context` is `dialog` while the start notice or the help dialog is open (the adapter checks `dialog.open`); `explorer` when `document.activeElement` is the explorer or `document.body`; otherwise `page`. In `dialog` context `resolveKey` returns `null`; the native `<dialog>` handles Esc and Tab. In `page` context only global keys resolve, so arrows, Space, and Enter keep working on the slider and buttons.
- Any key with `ctrlKey`, `altKey`, or `metaKey` returns `null` (R12.3). Letters match case-insensitively (`w` or `W`). `?` matches `key === '?'`, whatever the layout needs to type it (a layout that types `?` with AltGr reports Ctrl and Alt, so it falls under the modifier rule; the Help button covers it). Space is `key === ' '`. Shift matters only for Left and Right: Shift with Up or Down steps like Up or Down, and Shift with any other bound key gives that key's command.
- Auto-repeat (`repeat: true`) resolves only for the arrows; the adapter then applies `acceptRepeat` with the step or turn interval. Every other key ignores repeats.
- The adapter calls `preventDefault` for every resolved command, so Space and the arrows never scroll the page.
- `-`, `=`, `+`, Page Up, Page Down, F, and P resolve like W: in the `explorer` and `page` contexts, letters case-insensitively, with repeats ignored. `-` matches `key === '-'`, and `=` and `+` both match the next-place command (`+` needs Shift on some layouts, `=` does not, and the numeric keypad keys report `+` and `-`); Page Up and Page Down match `key === 'PageUp'` and `key === 'PageDown'`. Brackets, comma, and period were not chosen: many layouts need AltGr for brackets, which the modifier rule rejects.
- Whether a command is available in the current mode (for example, no steps during a practice) is the adapter's decision, not `resolveKey`'s. The table and the help are the same in every mode.
- Tab and Shift+Tab are never handled; the browser moves focus. The help table adds one row for them: "Tab, Shift + Tab: move between controls".

## Help panel content

A modal `<dialog>` titled "SonarSight help", opened with `showModal()`, with a Close button. Focus moves to the dialog heading (`tabindex="-1"`); Esc or Close closes it and focus returns to the element that opened it. It is generated by `helpModel()`. The stage strip is generated the same way by `stageModel()`. Both read the one table, so the strip, the help, and the key handler cannot drift apart.

```ts
interface StageKey { readonly cap: string; readonly short: string }
interface Stage { readonly id: 'learn' | 'walk' | 'test'; readonly title: string; readonly purpose: string; readonly keys: readonly StageKey[] }
function stageModel(): { readonly stages: readonly Stage[]; readonly anytime: readonly StageKey[] }
```

`stages` is Learn ("Hear each place once"), Walk ("Move around and listen"), and Test ("Check what you remember"), in that order, with `title` `Learn`, `Walk`, `Test`. Each stage's `keys` come from the `KEY_BINDINGS` rows with that stage, in table order; adjacent rows with the same `short` merge into one key whose `cap` joins the caps with a space (`{ cap: '↑ ↓', short: 'step' }`). So Learn is `-` previous place, `+` next place, `F` face it; Walk is `↑ ↓` step, `← →` turn, `Space` ping, `Enter` sweep, `W` where am I; Test is `P` practice. `anytime` is the same for the rows with stage `anytime`: `B` blackout, `M` beacons, `?` help.

Sections of the help:

1. **Keys**: a table built from `KEY_BINDINGS`, plus the Tab row.
2. **What you hear**:
   - Echoes come from the wall that returned them. A higher note means a closer wall: the top note means within about 3 meters, the lowest about 19 meters or more. Closer walls also sound louder and answer sooner.
   - A sweep plays 16 echoes clockwise, starting straight ahead and ending just left of ahead. Silence in a direction means open space for at least 20 meters.
   - Beacons: exits ring a soft chime, escalators hum low, hazards pulse slowly. A muffled beacon is behind a wall. Sounds behind you are a little duller.
   - Places: the plus key plays the next place from where it really is, and the minus key the previous one. Exits chime, escalators hum, hazards pulse, and other places knock softly. A muffled sound is behind a wall.
   - A soft thud means the step was blocked and you did not move. A light tap means you took a step.
3. **Study and practice**: Press plus or minus to hear the places one by one, and F to turn and face the one you chose. When you feel ready, press P. The app names a place and plays nothing; turn to face it and press Enter. It tells you how far off you were and plays the place from where it really is. Five questions, no timer. Press P again to stop.
4. **Tips**: If you are not sure whether a sound is ahead or behind, turn 90 degrees and listen again. Use W to check. Headphones work best.
5. **About**: SonarSight helps you get to know a building's layout before a visit. It is not a navigation aid. The buildings are fictional.

## Screen layout and focus order

The screen follows the user's path: choose a building, learn its places, walk it, test yourself. Reference mock: [`ui-mock.html`](ui-mock.html).

```text
+------------------------------------------------------------------------------+
| SonarSight  [Clinic lobby][Subway concourse][Import scene file]      [? Help] |  header
+------------------------------------------------------------------------------+
| 1 Learn               | 2 Walk                                | 3 Test        |  stage strip
| , . browse  F face    | arrows step/turn  Space  Enter  W     | P practice    |
| Anytime: B blackout, M beacons, ? help                                       |
+---------------------------------------------+--------------------------------+
|                                             | [Import problems]  (when shown)|
|        scope: sonar canvas + overlay        | Clinic lobby                   |
|                                             | Places, clockwise from north   |
|                     ^  listener            |  [EXIT]  Main entrance         |
|        N                                    |          11 meters, behind right|
|                                             |  [PLACE] Reception desk ...    |
|                                             |--------------------------------|
|                                             | You are here                   |
|                                             |  Position, Facing, Beacons     |
|                                             | Sound: Volume [=====--] 80     |
+---------------------------------------------+--------------------------------+
| LAST SAID  Main entrance, 11 meters, behind right.                            |  caption bar
+------------------------------------------------------------------------------+
```

- CSS grid with four rows: header (auto), stage strip (auto), main (`1fr`, `min-height: 0`), caption bar (auto). Main has two columns: the scope (`minmax(0, 1fr)`) and the panel (340 px, or 300 px below 1100 px viewport width). The layout fits from 900 px wide (R14.9) and shows without scrolling in a 960 x 1080 window; the panel scrolls inside itself when its content is taller than the space.
- **Header**: the app name, a button group "Building" (`role="group"`) with Clinic lobby and Subway concourse (each `aria-pressed`) and Import scene file, then the Help button.
- **Stage strip**: `<section aria-label="How to use SonarSight">` with an `<ol>` of three cards (Learn, Walk, Test) and the "Anytime" line. Generated by `ui.ts` from `stageModel()`.
- **The explorer** is a `<div tabindex="0" role="application" aria-label="Building explorer. Arrow keys move and turn, Space pings, Enter sweeps, W tells where you are. Plus and minus browse places, F faces the chosen place, P starts a practice. Press question mark for help.">` holding the two stacked canvases (`aria-hidden="true"`). Clicking it focuses it.
- **The panel** (an `<aside aria-label="Places and status">`), top to bottom:
  1. The Import problems `<section>` (hidden unless an import failed), with its Dismiss button.
  2. The Places card: a heading with the building name (cleaned, at most 60 characters), the line "Places, clockwise from north", and the places `<ol>` (`placeRows`). Hidden while a practice runs. Not focusable and not a live region; its words are rewritten once per accepted step or turn and per building load, not per frame.
  3. The Practice card (visible while a practice runs and after one finished, until the next practice or building load).
  4. The "You are here" `<dl>` with Position (m), Facing, and Beacons, values in monospace.
  5. The Sound card with the labeled Volume slider.
- **The caption bar** shows the latest announcement (the old "Last" line).
- Focus order (DOM order): Clinic lobby, Subway concourse, Import scene file, Help, the explorer, then, when shown, the Import problems Dismiss button, and the Volume slider. After Start, focus is on the explorer. The file input is visually hidden and not in the tab order; the Import button calls `input.click()`.
- The start notice is a modal `<dialog>` opened on load with the Start button focused. Its `cancel` event (Esc) is prevented, so Start is the only way on; Tab still cycles within the dialog and to the browser, so it is not a trap.

## Blackout

- The overlay is a `<div aria-hidden="true">` with `position: fixed; inset: 0; background: #000; pointer-events: none;` and a z-index above the page. Native modal dialogs render in the top layer, above it (R13.6).
- Its only content is the label `Blackout on (B)` at the bottom left, 14 px monospace, `--scope-muted` color on black (about 10:1; `--muted` would be only 2.7:1 on black).
- Blackout covers the side panel and canvases, so they are visually hidden; they stay in the accessibility tree (R13.4). Focus can still move under the overlay; the focus ring is not visible during blackout by design, because the screen is meant to be black. Keyboard use and announcements continue.
- B plays `toggleOn` or `toggleOff` and announces the state. The state is not persisted.

## Visual design

SonarSight looks like wayfinding signage in a building lobby: a warm light board with dark ink, large friendly sans-serif type, and one dark instrument window, the scope, for the sonar. EchoCrypt is near-black with fog, candle glow, and serif type. SonarSight is bright, flat, and sans-serif, so the two apps read as different products even though the same core renderer draws in both. The sonar color is amber (`#ffd23f`), passed to the core renderer through its `color` option; EchoCrypt passes cyan. Reference mock: [`ui-mock.html`](ui-mock.html) (a static picture of the layout and tokens, not shipped).

Tokens (`style.css`; the scope tokens are also constants in `config.ts` for the canvas code):

| Token | Value | Use | Contrast (design targets) |
| --- | --- | --- | --- |
| `--paper` | `#f3efe6` | page background | |
| `--card` | `#fffdf8` | header, cards, dialogs | |
| `--ink` | `#11213a` | text, strong borders, selected buttons, caption bar | 14.1:1 on `--paper`, 15.9:1 on `--card` |
| `--muted` | `#4a5568` | labels, secondary text | 6.6:1 on `--paper`, 7.4:1 on `--card`, 5.2:1 on `--hi` |
| `--line` | `#6b7280` | control and key cap borders | 4.2:1 on `--paper`, 4.8:1 on `--card` |
| `--rule` | `#d8d2c4` | decorative hairlines only | not a control boundary, no ratio required |
| `--blue` | `#0b4fd6` | focus ring, Help, slider, primary dialog button | 5.9:1 on `--paper`, 6.7:1 on `--card`; white on it 6.8:1 |
| `--hi` | `#ffd23f` | selected place row, hazard badge, current question | `--ink` on it 11.2:1 |
| `--green` | `#0a6b3d` | exit badge | white on it 6.6:1 |
| `--scope` | `#0b1220` | scope background | |
| `--scope-ink` | `#f3efe6` | scope labels, listener, pins, beacon edge cues | 16.3:1 on `--scope` |
| `--scope-muted` | `#a9b4c6` | scope names, the N indicator | 8.9:1 on `--scope` |
| `--pulse` | `#ffd23f` | renderer color, bump flash, beacon dots | 13:1 on `--scope` |

The ratios are design targets. Task 9.1 adds a test that computes them from `style.css`, so a later edit cannot silently break R14.7.

- **Type.** `system-ui, "Segoe UI", sans-serif` at 17 px, titles at weight 700 to 800. `ui-monospace, "Cascadia Mono", Consolas, monospace` only for numbers, key caps, and canvas labels. No serif and no web font (no network at runtime).
- **Focus.** `outline: 3px solid var(--blue); outline-offset: 3px` on every focusable element, including the explorer, whose outline sits on the paper outside the scope.
- **Buttons.** 2 px `--ink` border, 8 px radius. The loaded building's button is filled `--ink` with white text (`aria-pressed="true"`), so the state shows by lightness and not by hue alone. Help is outlined in `--blue`. Nothing moves on hover.
- **Stage strip.** Three cards, each with a number disc, a title, a one-line purpose, and key caps. The caps and short labels come from `stageModel()` (see "Help panel content"), which reads them from `KEY_BINDINGS`. Below the cards, one line "Anytime" lists the keys with `stage: 'anytime'` (B, M, `?`). While a practice runs, the Test card gets a 3 px `--ink` border and the Learn and Walk cards show their text in `--muted`; the keys stay listed.
- **Scope.** The explorer has `--scope` background, a 2 px `--ink` border, and a 14 px radius.
  - Sonar canvas: `createSonarRenderer(canvas, { pixelsPerMeter: 24 * dpr, pulseSpeed: PULSE_SPEED, color: '#ffd23f', reducedMotion })`, for the first renderer and for every recreation (building load, device pixel ratio change). The app owns sizing: a `ResizeObserver` sets both canvases' `width` and `height` to `Math.round(clientSize * devicePixelRatio)`; when the device pixel ratio changes, the renderer is disposed and created again with the new `pixelsPerMeter`.
  - Overlay canvas, redrawn each frame (cleared to transparent): revealed landmark markers (beacons as a filled 5 px shape with a 1.5 px `--scope-ink` ring, in the light version of the kind's badge color and with a shape that names the kind too: exit a green circle (`#4ade80`), escalator a blue square (`#60a5fa`), hazard a yellow triangle (`#ffd23f`); silent landmarks as a 4 px hollow `--scope-ink` circle, like the outlined PLACE badge; the name in 12 px monospace `--scope-muted`, 8 px to the right), the listener as a 12 px `--scope-ink` triangle at the center pointing up, and a 12 px monospace `N` in `--scope-muted`, 16 px inside the canvas edge toward north (relative bearing `normalizeAngle(-PI / 2 - heading)`). Positions come from `worldToScreen(listener, point, width, height, 24 * dpr)`. There is no glow.
  - **Pin.** The visual counterpart of a place sound (browse, practice feedback): a 12 px ring, 2.5 px `--scope-ink`, around the landmark, and a name chip to its right (`--scope` fill, 1 px `--scope-ink` border, 12 px monospace `--scope-ink` text). Full opacity for `PIN_HOLD_SECONDS` (1.5 s), then fading over `PIN_FADE_SECONDS` (0.5 s, or 0.25 s under reduced motion). A pin is drawn even when walls lie between and even when the landmark is off screen (it then has only its edge cue). It leaves a remembered marker at 0.35 like a reveal. During a practice no marker is drawn, and a pin made then (the answer feedback) leaves its remembered marker, which shows once the practice ends.
- **Direction cues** (`sonar.setDirectionCues`, every frame): one per playing beacon, `{ bearing: cue.bearing, strength: 0.15 + 0.45 * clamp01(spatialGain / BEACON_TUNING.maxGain), color: '#f3efe6' }` with `cue` and `spatialGain` from `beaconCue`, so the strength runs from 0.15 to 0.6 (the composed `cue.gain` already carries the level, the bus, and the duck, and would cap the strength near 0.31); during a bump flash one `--pulse` cue at bearing `0` (forward) or `PI` (back) with strength falling linearly from 1 to 0 over 0.4 s; and while a pin cue runs (`PIN_CUE_SECONDS`, 2.0 s) one `--scope-ink` cue toward the pinned landmark, `bearing = relativeBearing(listener, position)` recomputed every frame so it follows a turn, with strength falling linearly from `PIN_CUE_STRENGTH` (0.9) to 0.
- **Places list.** One row per landmark, in `placesClockwise` order. A kind badge in 11 px bold capitals, 4 px radius: `EXIT` white on `--green`, `ESCALATOR` white on `--blue`, `HAZARD` `--ink` on `--hi` with a 2 px `--ink` inset border, `PLACE` `--ink` on `--card` with a 1.5 px `--line` inset border. The kind is always in the badge text, never in hue alone. Below or beside it, the name in bold and the words (`11 meters, behind right, through a wall`) in 13 px monospace `--muted`. The cursor row has a `--hi` background, a 4 px solid `--ink` left border, `aria-current="true"`, and its words in `--ink`. Only the cursor row has that border (the other rows get the same text offset from padding), so in forced-colors mode, where fills disappear, the border still shows which row is current. The panel scrolls the cursor row into view (`scrollIntoView({ block: 'nearest' })`, which adds no motion).
- **Practice card.** A card in the panel's top slot. The open question is a 20 px bold line on a `--hi` band: `Face the Main entrance`. Above it `Question 2 of 5`; below it the hint `Turn with the arrow keys, then press Enter. P stops.`; then an ordered list of the answers so far (`Main entrance: correct, off by 12 degrees`). After the last answer the card keeps the list and adds `4 of 5 within 45 degrees` and `Press P to practice again.`
- **Caption bar.** `--ink` background, white 19 px text, a 12 px capital label "Last said" in `#c9d3e6` (10.7:1 on `--ink`), at least two lines high so the layout does not jump. It shows the text of the latest announcement at once (R11.6) and is not a live region.
- **Dialogs** (start notice, help): `--card` background, 2 px `--ink` border, 14 px radius, backdrop `rgba(17, 33, 58, 0.55)`, a `--blue` filled primary button with white text.
- **Reduced motion.** Read once at startup, `reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches` (`false` where `matchMedia` is unavailable), and the same value is passed to every renderer the app creates and used for the overlay fade and the pin fade (shared conventions). The renderer omits rings and halves its fade, and the overlay matches. Every reveal, marker, pin, edge cue, and bump flash stays, because each one carries information. The app has no decorative motion of its own: the board has no transitions, and a selected row or an active stage changes at once.
- **High contrast.** Controls keep real borders and the badge text names the kind, so nothing depends on a fill that forced colors would remove. The badge outlines and the current row's left bar are real `border` values, not shadows, because forced colors removes shadows.

## Sound design

The rules are the shared Celeste-derived ones (variant pools, state forks, enter/loop/exit, snapshots, roundness). The mood is calm and clean: short, round, pitched tones in one key.

### Key and echo pitch

The app key is D major pentatonic: D, E, F#, A, B. `SCALE_SEMITONES` is the set of pentatonic offsets from D5 (587.33 Hz) between -12 and +12: `-12, -10, -8, -5, -3, 0, 2, 4, 7, 9, 12`.

`quantizeToScale(ratio)`: `s = 12 * log2(ratio)`; pick the nearest value of `SCALE_SEMITONES` (the lower one on a tie, and clamp to the ends); return `2 ** (degree / 12)`. It is non-decreasing in `ratio`, so the echo pitch stays monotonic in distance. With `ECHO_TUNING` (pitch 1.5 near, 0.75 at 20 m):

| Wall distance | Echo note |
| --- | --- |
| below about 3.4 m | A5 |
| 3.4 to 8.3 m | F#5 |
| 8.3 to 11.7 m | E5 |
| 11.7 to 15.5 m | D5 |
| 15.5 to 18.8 m | B4 |
| 18.8 to 20 m | A4 |

### Tunings, buses, levels, snapshot

```ts
export const ECHO_TUNING = createTuning({ rolloff: 0.5, rearLowpassFactor: 0.1 });
export const BEACON_TUNING = createTuning({
  refDistance: 2, rolloff: 0.5, wallLowpassFactor: 0.1, rearLowpassFactor: 0.1, pitchNear: 1, pitchFar: 1,
});
export const BUS = { sonar: 1, beacon: 0.6, ui: 0.7 } as const;
export const DUCK = { factor: 0.708, inSeconds: 0.08, outSeconds: 0.3 } as const; // -3 dB
```

- A gentler rolloff (0.5) keeps far echoes and beacons audible; a rear factor of 0.1 makes echoes and one-shots behind clearly duller (20 kHz becomes 2 kHz, and with one wall 300 Hz, the tuning's floor), so "behind" has a timbre (R15.6); beacon loops use the smooth rear cutoff of "Beacons" instead of that step. Beacons through one wall fall to a 2 kHz cutoff and 0.4 gain. These are starting values for the listening pass (task 6.1).
- `composeGain(...factors)`: each factor is clamped to `[0, 1]` (`NaN` becomes `0`), and the result is their product, so it is always in `[0, 1]` (R15.5, Property 8).
- `duckFactor(now, snapshot)` with `snapshot = { startSeconds, endSeconds } | null`: `1` without a snapshot, before `startSeconds`, or after `endSeconds + 0.3`; a linear ramp from 1 to 0.708 over `[startSeconds, startSeconds + 0.08]`; `0.708` until `endSeconds`; a linear ramp back to 1 over `[endSeconds, endSeconds + 0.3]`. Formally, `duckFactor = max(down(now), up(now))`, where `down` is 1 until `startSeconds`, falls linearly to 0.708 at `startSeconds + 0.08`, and stays there, and `up` is 0.708 until `endSeconds`, rises linearly to 1 at `endSeconds + 0.3`, and stays there. This equals the description above for snapshots of at least 80 ms, and for a shorter snapshot (a cancelled sweep) it stays continuous and inside `[0.708, 1]`. The busy rule allows one snapshot at a time. The factor multiplies only beacon loop gains.

### Cues

- `headLockedSound(listener, sound, picker)`: position 1 m ahead of the listener; cue `{ distance: 1, bearing: 0, pan: 0, gain: composeGain(SOUNDS[sound].level, BUS[SOUNDS[sound].bus], levelFactor), lowpassHz: 20000, delaySeconds: 0, pitchRatio: pitchFactor }`. For UI sounds, the step, and the ping.
- `directSound(listener, point, walls, sound, tuning, picker)`: `s = spatialize(listener, point, walls, tuning)`, with `walls = 0` for the bump and the beacon's current wall count for beacon enter and exit; cue `{ ...s, gain: composeGain(s.gain, SOUNDS[sound].level, BUS[SOUNDS[sound].bus], levelFactor), delaySeconds: 0, pitchRatio: pitchFactor * transpose }`. For the bump and the beacon enter and exit sounds (`transpose` is the kind's ratio, with the beacon tuning and the beacon's wall count for enter and exit).
- `echoSound(listener, point, picker)`: `s = spatialize(listener, point, 0, ECHO_TUNING)`; cue `{ ...s, gain: composeGain(s.gain, SOUNDS.echo.level, BUS.sonar, levelFactor), pitchRatio: quantizeToScale(s.pitchRatio) * pitchFactor }`, keeping `s.delaySeconds` for a ping; `planSweep` sets it to `0`.
- `landmarkSound` (see "Study") is `directSound` with `BEACON_TUNING`: the `landmark` sound for a silent landmark, and the kind's `beaconEnter` with its transposition for a beacon.
- `VariantPicker.next(sound)` returns `{ variant: 0, pitchFactor: 1, levelFactor: 1 }` for a sound whose randomization is "none" in the sound table (`start`, `error`, and the loops). Otherwise it returns `{ variant, pitchFactor, levelFactor }`: the variant in shuffle order (uniform among the variants other than the previous one), `pitchFactor` uniform in `[1 - p, 1 + p]` with `p` from the table, and `levelFactor = 10 ** (-u * 1.5 / 20)` with `u` uniform in `[0, 1]`, so at most 1.5 dB down and never above 1. The picker's RNG is `createRng(0x50a7)`, separate from the synthesis seeds.

### Sound table

All sounds are mono, 48 kHz, synthesized at startup (R15.1). Every one-shot has an attack of at least 2 ms and ends at silence; every buffer is normalized so its peak sample is 0.5 (R15.4).

| Sound id | Trigger | Recipe | Variants | Randomization | Position and tuning | Bus | Level |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `ping` | Space accepted | Sine glide D6 to A5 over 40 ms, 2 ms attack, exponential decay (time constant 30 ms), 120 ms; seed sets a 2nd harmonic (0 to 15 %) and a 3 ms low-passed noise click (-30 to -24 dB; 7 ms with the renderer's 5 ms end fade to silence, which every struck part ends with) | 3 | pitch +/-1 %, level 0 to -1.5 dB | head-locked | sonar | 0.35 |
| `echo` | Each ping audio-ray hit; each sweep sector hit | Bell-like tone on D5: partials 1, 2, 3 at 1, 0.3, 0.1 (each +/-30 % by seed), 3 ms attack, decay constant 45 ms (+/-15 % by seed), 200 ms, 2-pole low-pass at 5 kHz | 4 | pitch: quantized cue pitch x (1 +/- 1 %), level 0 to -1.5 dB | hit point, `ECHO_TUNING`; ping keeps the cue delay, sweep none | sonar | 0.7 |
| `sweepStart` | Enter accepted | Two soft sines, D5 then A5, 60 ms each, overlapping 20 ms, 5 ms attack | 3 | pitch +/-1 %, level | head-locked | sonar | 0.3 |
| `step` | Accepted step | Noise burst 50 ms band-passed 300 to 1500 Hz, 2 ms attack, decay constant 15 ms, plus a 90 Hz sine thump of 30 ms at -12 dB | 4 | pitch +/-3 %, level | head-locked | ui | 0.25 |
| `bump` | Cancelled step | Sine sweep A2 to D2 (110 to 73.4 Hz) over 90 ms, decay constant 60 ms, plus 20 ms of noise low-passed at 600 Hz at -10 dB; body low-pass 1.2 kHz | 3 | pitch +/-3 %, level | the step target, `ECHO_TUNING` with delay 0 (duller when stepping back) | ui | 0.5 |
| `uiTick` | Help open and close, problems dismissed, volume keys | Sine A6 (1760 Hz), 15 ms, 2 ms attack, decay constant 5 ms; seed sets a soft 2nd partial | 3 | pitch +/-1 %, level | head-locked | ui | 0.2 |
| `toggleOn` | B or M turns its state on | Two sine blips, A5 then D6, 50 ms each, 70 ms apart | 3 | pitch +/-1 %, level | head-locked | ui | 0.3 |
| `toggleOff` | B or M turns its state off | D6 then A5 (a different sound for the other state) | 3 | pitch +/-1 %, level | head-locked | ui | 0.3 |
| `whereAmI` | W | Dyad D5 + F#5, 5 ms attack, decay constant 120 ms, 300 ms | 3 | pitch +/-1 %, level | head-locked | ui | 0.3 |
| `landmark` | `.` or `,` on a silent landmark; practice feedback for one | Soft wooden knock on F#5: partials 1 and 3.9 at 1 and 0.25 (each +/-30 % by seed), 3 ms attack, decay constant 70 ms, 220 ms, 2-pole low-pass at 4 kHz | 3 | pitch +/-1 %, level 0 to -1.5 dB | the landmark, `BEACON_TUNING` with its walls | beacon | 0.45 |
| `start` | Start activated | Arpeggio D5, F#5, A5 at 0, 80, 160 ms, each with decay constant 150 ms, 500 ms | 1 (plays once) | none | head-locked | ui | 0.25 |
| `error` | Import failed | B4 then F#4, 120 ms each, 10 ms attack | 1 (rare) | none | head-locked | ui | 0.3 |
| `beaconEnter` | A beacon loop starts | Rising bell pair D5 to A5, 30 ms attack (the fade-in chime), 250 ms; transposed by kind: exit x1, escalator x0.5, hazard x0.75 | 3 | pitch +/-1 %, level | beacon, `BEACON_TUNING` with its walls | beacon | 0.4 |
| `beaconExit` | A beacon loop is released | Falling bell pair A5 to D5, 250 ms, same transposition | 3 | pitch +/-1 %, level | beacon, `BEACON_TUNING` with its walls | beacon | 0.35 |
| `loopExit` | Exit beacon playing | Soft chime: bell tones D6 at 0 s and A5 at 1.2 s in a 2.4 s loop, partials 1, 2, 3 at 1, 0.25, 0.08, decay constant 0.35 s | 1 | none | beacon, `BEACON_TUNING` | beacon | 0.5 |
| `loopEscalator` | Escalator beacon playing | Hum and ticks: sines at 73.5, 110.25, and 147 Hz (1, 0.5, 0.3) and a 220 Hz hum with a 440 Hz overtone (amplitude 0.4), both with a 0.5 Hz amplitude wobble of 30 %, plus noise low-passed at 400 Hz at -18 dB, plus eight soft A5 ticks (3 ms attack, 40 ms decay, 0.55 and 0.32 in turn, one every 0.5 s); 4.0 s loop. The low hum alone is inaudible on small speakers and earbuds, so the mid-range layers carry the sound | 1 | none | beacon, `BEACON_TUNING` | beacon | 0.6 |
| `loopHazard` | Hazard beacon playing | Slow pulse: sines at 220 and 330 Hz (1, 0.4) under raised-cosine pulses of 0.35 s at 0 s and 1.0 s in a 2.0 s loop | 1 | none | beacon, `BEACON_TUNING` | beacon | 0.45 |

Notes:

- **Variants** are different synthesis seeds (partial weights, decay, noise), never one buffer at different pitches (shared rule 1). Pitched sounds use +/-1 % pitch offsets instead of the shared default of +/-3 %, so they stay in key; unpitched sounds (step, bump) use +/-3 %. Loops, the start chime, and the error sound are not frequent and have one variant.
- **State forks**: on and off are different sounds; a cancelled step is a bump, not a quiet step. No sound in Mode B needs a state layer on top of a base sound.
- **Enter, loop, exit**: each beacon has `beaconEnter`, its kind's loop, and `beaconExit`, with the loop faded in and out by the adapter (see "Beacons").
- **Snapshot**: during a ping or sweep, the beacon bus ducks by 3 dB (80 ms in, 300 ms out) so echoes stay clear.
- **Seamless loops**: sustained partials use frequencies with a whole number of cycles per loop (73.5 x 4 = 294, 110.25 x 4 = 441, 147 x 4 = 588, 220 x 2 = 440, 330 x 2 = 660); decaying strikes are rendered over two loop lengths and the second length is kept, so their tails wrap; noise gets a 50 ms crossfade from its end into its start.
- **Seeds**: `hashSeed(soundId) + variantIndex` feeds `createRng` for synthesis noise and parameter jitter, so every load renders the same buffers.
- **Hearing safety**: buffer peaks are 0.5, levels are at most 0.7, buses at most 1, the master gain at most 1, and the core limiter follows. The first sound after Start is the quiet start chime.

### Synthesis adapter

`synth/recipes.ts` holds each recipe as data (oscillator frequencies and glides, partial amplitudes, envelope times, filter settings, noise settings, loop length, variant count, randomization). `synth/render.ts` renders each `(soundId, variant)` with `new OfflineAudioContext(1, Math.ceil(seconds * 48000), 48000)` using oscillator, buffer-source (seeded noise), biquad filter, and gain nodes with scheduled envelopes, then scales the result to a peak of 0.5. Rendering starts when the page loads, while the start notice is shown (an `OfflineAudioContext` needs no user gesture). If Start is pressed before rendering finishes, the Start handler creates the engine at once (inside the gesture) and waits for the sound bank before continuing.

## Volume and settings

- `VOLUME_KEY = 'sonar-sight.volume'`. `parseStoredVolume(raw: string | null): number` returns `0.8` when `raw` is `null` or `raw.trim() === ''` (`Number` turns both into `0`, which would mute a first visit; `trim` strips exactly the characters `Number` ignores); otherwise `Number(raw)` rounded to the nearest 0.05 when it is a finite number in `[0, 1]`, and `0.8` otherwise. Reading and writing `localStorage` is wrapped in `try`/`catch`; when storage is unavailable, the app uses 0.8 and does not persist.
- The slider is `<input type="range" min="0" max="100" step="5">` labeled "Volume", with `aria-valuetext="<n> percent"`. On `input` it stores the value and, when the engine exists, calls `engine.setMasterGain(value / 100)` (the engine ramps, so dragging does not click).
- `stepVolume(current, delta)` returns `clamp01(Math.round((current + delta) * 20) / 20)`. The Page Up and Page Down keys use it, move the slider, store the value, call `setMasterGain`, play `uiTick`, and announce `Volume <n> percent.`
- `createAudioEngine({ masterGain: storedVolume })` uses the stored value from the first sound on.

## Startup, frame loop, and teardown

1. On load: render the shell, open the start notice, start rendering the sound bank.
2. Start (click or key on the button): create the engine in the handler (on failure, announce "audio unavailable" and continue silently); close the notice; await the sound bank (a failed render is treated as audio unavailable); load the Clinic lobby; create the sonar renderer; start the renderer and the frame loop; focus the explorer; play `start`; announce the building.
3. If `engine.context.state` is still `suspended` after Start, the next handled key calls `engine.resume()`.
4. Frame loop (`requestAnimationFrame`), with `now = performance.now() / 1000`: hand sweep echoes due within 0.05 s to the engine, and pulse the sectors with `now >= start` (see "Sweep"); `updateBeacons` with `selectBeacons` and apply the actions; update playing loops with `beaconCue` and `duckFactor(now)`; set direction cues; `tick` the throttle and write emitted texts; draw the overlay.
5. Building load: cancel the sweep, release every loop of the old building through the driver (the next `updateBeacons` call desires only the new building's ids, which carry the new serial, so it releases the old loops and starts new ones within the budget), dispose and recreate the sonar renderer, clear remembered markers, the place cursor, any practice, and the last practice result, create the explorer, set beacons on, `setListener` and `setView`, update the panel and the sample buttons' `aria-pressed`, announce.
6. `pagehide`: cancel the frame loop, `sonar.dispose()`, `engine.dispose()`. A `pageshow` with `persisted: true` (a page restored from the back/forward cache after that teardown) reloads the page, so it starts again from the notice.

## Error handling

| Situation | Behavior |
| --- | --- |
| Imported file too large, empty, not JSON, or not a valid scene | Refused as in "Import pipeline"; the current building stays; assertive summary; problems panel; `error` sound |
| `createAudioEngine` throws, or the sound bank fails to render | Assertive "audio unavailable"; the app runs without sound (audio adapter calls become no-ops) |
| Context stays suspended | The next handled key calls `resume()` |
| `startLoop` returns `false` | `forgetBeacon`; retried next frame |
| `playOneShot` returns `false` | Ignored; with at most 6 loops it cannot happen |
| Engine or renderer `RangeError` | Not caught. It is a programmer error that Property 8 and the example tests guard against, and it should surface in the console during development |
| `localStorage` throws | Defaults, no persistence, no message |
| Sample building fails to parse | Assertive `The sample building could not be loaded.`; the previous building stays (prevented by the sample tests) |
| Device pixel ratio changes | Canvases resized; renderer recreated |
| `.` or `,` in a building without landmarks | Polite `No places in this building.` |
| P with fewer than 2 places at least 1 m away | Polite `Practice needs at least 2 places that are 1 meter or more away.`; nothing starts |
| A refused key during a practice | Polite `Not available during practice. Press P to stop.`; nothing else changes |

## Correctness properties

Each property gets exactly one property test, tagged `// sonar-sight Property N: <name>`, with the fast-check default of 100 runs. The app writes its own generators in `test/arbitraries.ts`; it does not import the core's test files.

### Shared generator rules

- Scenes: bounds width and height in `[2, 200]` m; up to 20 walls with endpoints inside the bounds and length at least 0.001 m; up to 40 emitters inside the bounds with tags drawn from `exit`, `escalator`, `hazard`, unknown tags (`door`, `Exit`, `exits`, `beacon`), and `label:` tags with arbitrary text (including control and bidirectional characters, and empty text). Every generated scene passes `parseScene` (the generator builds it through `parseScene(JSON.parse(JSON.stringify(candidate)))` and keeps only `ok` results). Buildings come from `createBuilding`.
- Listeners: position inside the bounds; heading a normalized angle in `(-PI, PI]`, mixed with exact values `0`, `PI`, `PI / 2`, `-PI / 2`.
- Times: non-decreasing sequences in seconds with gaps from `0` (bursts) to 3 s.
- No `fc.pre` unless a property says so, with its tolerance stated.

### Property 1: bearing words agree with the pan

For every listener and every point placed at distance `d` in `[1e-3, 500]` m and generated bearing `beta` from the listener (`point = position + d * (cos(heading + beta), sin(heading + beta))`), with `beta` drawn uniformly from `(-PI, PI]` and also from the band edges `0, +/-PI/12, +/-3PI/8, +/-5PI/8, +/-11PI/12, PI` plus or minus `1e-12`: let `cue = spatialize(listener, point, 0)` and `w = describeBearing(cue.bearing)`. Then a word containing `left` implies `cue.pan < 0`; a word containing `right` implies `cue.pan > 0`; `w === 'ahead'` exactly when `|cue.bearing| <= PI / 12`; and `w === 'behind'` exactly when `|cue.bearing| >= 11 * PI / 12`. The property uses the bearing `spatialize` returns, so no tolerance is needed.

_Requirements: R10.4, R10.5_

### Property 2: the announcement throttle respects its bounds

For every sequence of up to 200 operations at non-decreasing times, each a `submit` (random text from a small pool, so repeats occur, and a random priority) or a `tick`: any two consecutive polite emissions satisfy `t2 - t1 >= 0.8`, and any two consecutive assertive emissions satisfy `t2 - t1 >= 1.0` (exact comparisons, the same arithmetic the module uses); every emitted text is the latest text submitted on its channel before the emission; and after the sequence, a `tick` at `last time + 1.0` leaves no pending text on either channel and emits each channel's latest text if it was not yet emitted. Times are generated on a grid of 2^-10 s, so `last time + 1.0` is exact; with arbitrary doubles, `(t + 1.0) - t` can round to just below 1.0, and a correct throttle would then wait one more frame. Together with the minimum spacing, this bounds any window of length `W` to at most `floor(W / interval) + 1` emissions per channel.

_Requirements: R11.3, R11.4_

### Property 3: a step moves exactly 0.5 m or not at all

For every scene, explorer (position inside the bounds, `headingSteps` an integer in `[0, 71]`, start heading normalized), and direction `+1` or `-1`, `r = step(explorer, direction)` satisfies:

- when `r.outcome` is `wall` or `edge`, `r.explorer` is the input explorer (`===`), so the position and heading are unchanged;
- when `r.outcome` is `moved`, `|r.explorer.position - explorer.position|` is within `1e-9` m of `0.5`, the displacement's cross product with the facing vector `(cos h, sin h)` is within `1e-9` of `0`, its dot product has the sign of `direction`, and `r.explorer.headingSteps === explorer.headingSteps`;
- `r.outcome === 'moved'` exactly when `r.target` lies inside the bounds inset by 0.25 m and `slideMove(scene, explorer.position, r.target, 0.25)` equals `r.target` in both coordinates.

The scene generator for this property also places walls within 1 m of the explorer in half of the cases, so that blocked steps and slides are common.

_Requirements: R6.1, R6.2, R6.3, R6.4, R6.5_

### Property 4: turns stay normalized and compose exactly

For every start heading in `(-PI, PI]` and every sequence of up to 60 turns from `{-18, -1, 1, 18}` applied to `createExplorer(building)`: `headingOf` of the result is in `(-PI, PI]`, `headingSteps` is an integer in `[0, 72)`, and `headingOf(result) === normalizeAngle(start + k * TURN_STEP_RADIANS)` with `k` the sum of the turns modulo 72 in `[0, 72)` and `TURN_STEP_RADIANS = PI / 36` (written as a product with the constant, as `headingOf` computes it, because `k * PI / 36` rounds differently in floating point for some `k`). In addition, applying 72 turns of `+1` (or 4 turns of `+18`) to any explorer in the sequence returns a heading `===` to its heading before those turns.

_Requirements: R6.6, R6.7_

### Property 5: an invalid import never changes the loaded building

For every current building (each sample building, and buildings from the scene generator) and every invalid input, the import reports at least one problem and keeps the current building:

- for every byte length in `[5,242,881, 1e12]`, `sizeProblem` returns a non-empty string, and for every length in `[0, 5,242,880]` it returns `null`;
- for every text that `JSON.parse` rejects (arbitrary strings, filtered), every JSON text of an arbitrary JSON value that `parseScene` rejects (filtered), and every valid serialized scene with one injected violation (an unknown key, `version` 2, a coordinate outside the bounds, a duplicate wall id), `importSceneText(current, name, text, serial)` has `ok: false`, `problems.length >= 1`, and `building === current`.

For every valid serialized scene, `importSceneText` has `ok: true` and its `building.scene` deep-equals `parseScene(JSON.parse(text))`'s scene.

_Requirements: R4.2, R4.3, R4.4, R4.5_

### Property 6: the sweep runs clockwise from the front

For every scene and listener, `planSweep(building, listener, picker)` has 16 sectors with `sectors[j].index === j`; `clockwiseOffset(sectors[j].bearing)` is strictly increasing in `j`, lies in `[0, 2 * PI)`, and is `0` for `j = 0`; `startOffsetSeconds` is strictly increasing with every gap within `1e-12` s of `0.125`, and `sectors[0].startOffsetSeconds` is `0.2` within `1e-12`; every echo's `cue.delaySeconds` is `0`; and for every sector whose echo comes from a hit at distance at least `1e-3` m, the echo's `cue.bearing` equals the sector bearing within `1e-6` rad (compared modulo `2 * PI`). Hits closer than `1e-3` m are excluded from the last check only, because their bearing is ill-conditioned.

_Requirements: R8.1, R8.2_

### Property 7: the beacon manager never exceeds its budget

For every sequence of up to 100 calls to `updateBeacons` at non-decreasing times (gaps `0` to 1 s), each with a desired list of 0 to 40 distinct ids from a pool of 50 (including lists from `selectBeacons` on generated buildings and listeners, with beacons on or off), occasionally followed by `forgetBeacon` of a started id, a fake engine that applies the actions satisfies after every call: the number of live loops is at most 6; a `start` names an id that is not live; `release`, `resume`, and `stop` name a live id; and every `stop` comes at least 0.3 s after the `release` that began it.

_Requirements: R9.1, R9.4, R9.5_

### Property 8: every gain sent to the engine is in `[0, 1]`

For every scene, listener, picker seed, time, and snapshot, every cue in the sound requests of `planPing`, `planSweep` (start sound and echoes), the step and bump sounds of `step` outcomes, `headLockedSound` for every UI sound id, `directSound` for `beaconEnter` and `beaconExit`, `landmarkSound` for every landmark of the generated building, and `beaconCue` for every beacon with `duck = duckFactor(time, snapshot)` passes the engine's cue rule: `gain` is a number in `[0, 1]`, `lowpassHz` and `pitchRatio` are finite and greater than `0`, `delaySeconds` is finite and at least `0`, and each of these is finite as a 32-bit float. In addition, `composeGain` of up to 6 arbitrary doubles (including `NaN`, `+/-Infinity`, negatives, and values above 1) is in `[0, 1]` and equals the plain product when every factor is in `[0, 1]`; and `parseStoredVolume` of any string or `null` is in `[0, 1]`. The test is created with the sonar plans (group 3) and extended to beacons and UI sounds (group 4).

_Requirements: R15.5, R15.8, R9.3, R17.4_

### Property 9: facing a place brings it ahead

For every building, explorer (position inside the bounds, `headingSteps` an integer in `[0, 71]`, start heading normalized), and landmark at distance at least `0.01` m from the explorer: `steps = faceSteps(listenerOf(explorer), landmark.position)` is an integer in `[-36, 36]`, and for `faced = turn(explorer, steps)`, `|relativeBearing(listenerOf(faced), landmark.position)| <= PI / 72 + 1e-9` and `describeBearing(relativeBearing(listenerOf(faced), landmark.position)) === 'ahead'`. For a landmark closer than `0.01` m, `faceSteps` is `0`.

_Requirements: R17.5, R17.6_

### Property 10: browsing visits every place in one cycle

For every building with `n >= 1` landmarks and every listener: starting from a `null` cursor and applying `stepCursor(..., 1)` `n` times visits every landmark exactly once, and one more step returns to the first; the same holds for `-1`; for every non-null cursor, `stepCursor(stepCursor(c, 1), -1)` returns `c`; and for a fixed position, the sequence of ids visited from a given non-null cursor is the same for every heading of the listener (the generator draws several headings at one position).

_Requirements: R17.2, R17.3_

### Property 11: practice questions are fair and reproducible

For every building, listener, and seed: `startPractice` is `null` exactly when fewer than 2 landmarks lie at least 1 m from the listener; otherwise `targets` holds `min(5, eligible)` distinct landmark indexes, each of an eligible landmark; the same building, listener, and seed give equal targets; `answers` is empty; and `currentTarget` is `targets[0]`.

_Requirements: R18.1, R18.2_

### Property 12: a practice answer is correct exactly within 45 degrees

For every practice and listener: answering the open question gives `errorRadians` equal to `|relativeBearing(listener, target.position)|` (exactly, the same call), in `[0, PI]`, and `correct === (errorRadians <= PI / 4)`; the practice gains exactly one answer; `practiceScore(...).correct` equals the number of correct answers; after `targets.length` answers `isFinished` is true and `currentTarget` is `null`; and one more `answerPractice` throws `RangeError`. The generator places the target at relative bearings from `(-PI, PI]` and from `0`, `PI`, and `PI / 4` plus or minus `1e-12`.

_Requirements: R18.5_

## Example tests

| Module | Cases |
| --- | --- |
| `text` | Tab, line feed, and carriage return become spaces; other control characters, U+202E, and U+2066 are removed; whitespace runs collapse; truncation at 26 keeps 25 code units plus `…`; `plural(1, 'landmark')` and `plural(2, ...)` |
| `tags` | `exit` gives exit; `Exit` and `exits` give no kind; `["escalator", "hazard"]` gives hazard; `["exit", "escalator"]` gives exit; `label:Main entrance` names it; `label:` and `label:   ` are skipped for the next label tag; a label with HTML such as `<img src=x>` stays literal text; no label gives `Exit`, or `info desk` for id `info-desk`, or `Landmark` for id `---` |
| `building` | No `start` gives the bounds center facing north; `meta.name` wins over the file name; an empty name falls back to `Imported building`; landmarks keep file order and indexes |
| `import` | A file of 5,242,881 bytes is refused with the size message and 5,242,880 is not; empty text; truncated JSON; `version: 2` gives `version: unsupported version 2; this build reads version 1`; a root error uses `(file)`; 50 errors list 10 lines plus `and 40 more problems.`; a file name with `.echocore.json` and `.JSON` endings gives the right base name |
| `buildings` (samples) | Both samples parse `ok`; ids, landmark names, kinds, and starts match the design tables; each start is at least 0.25 m from every wall; every landmark has a point within 1.5 m that is reachable from the start with `step` and `turn` along the four axis headings (a breadth-first search on the 0.5 m lattice) |
| `motion` | A step into a wall 0.4 m ahead is `wall`; a step back from that wall is `moved`; a diagonal step that `slideMove` would slide is `wall`; a step past the inset bounds is `edge`; Shift turns of 18 steps; `headingSteps` wraps from 71 to 0 |
| `keymap` | Every row of `KEY_BINDINGS` resolves to its command in its scope; arrows resolve only in `explorer`; letters are case-insensitive; Ctrl, Alt, or Meta give `null`; repeats give `null` except arrows; `dialog` gives `null`; `acceptRepeat` at 0.24 s rejects and 0.25 s accepts |
| `words` | `describeBearing` at `0`, `PI / 12`, just above it, `3 * PI / 8`, `5 * PI / 8`, just above it, `11 * PI / 12`, `PI`, and the negative mirrors; `formatDistance` at 0.4, 0.999, 1, 1.49, 6.2, 19.4, 19.6, 20, 22.4, 23 m; `compassName` and `compassDegrees` for the four axis headings and `-PI / 4` (North-east, 45); `formatPosition` |
| `where-am-i` | The two expected texts at the sample starts (see "Words and where am I"); the nearest-exit replacement; `through 2 walls`; a building without landmarks; ties broken by file order |
| `announcer` | A polite message during the interval is emitted by the tick at the interval's end; the latest of three pending texts wins; assertive is emitted at once while polite waits; identical texts are both emitted |
| `scale` | `quantizeToScale` at 1.5 gives `2 ** (7 / 12)`; at 0.75 gives `2 ** (-5 / 12)`; at 1 gives 1; the distance bands in the table (3.3 m gives A5, 3.5 m gives F#5) |
| `mixer` | `composeGain(0.5, NaN)` is `0`; `composeGain(2, 0.5)` is `0.5`; `duckFactor` at the start, mid-ramp, hold, mid-recovery, and after |
| `variants` | Over 1000 picks per pool, no variant repeats back to back and every variant appears; `levelFactor` is in `[10 ** (-1.5 / 20), 1]`; `pitchFactor` is within the pool's percent; the same seed gives the same sequence |
| `sonar-plan` | A wall 5 m ahead gives 7 echoes, all with the F#5 ratio, the center echo with delay 0.15 s (off-axis rays hit at `5 / cos(theta)`, so later); no walls gives only the ping sound; a landmark 30 degrees off center is revealed and one 50 degrees off is not; a landmark behind a wall is not revealed; a ping reveal has `sectorIndex: null`; a sweep reveals a landmark at relative bearing 90 degrees with `sectorIndex` 4 and one at -22.5 degrees with `sectorIndex` 15; `endsAfterSeconds` for a ping and a sweep |
| `beacons` | The 7th-nearest beacon is not selected; a beacon at 30.5 m is not selected; beacons off gives `[]`; a releasing beacon desired again gives `resume`, not `start`; the full budget defers a start until a release has stopped; loop ids differ between two loads of the same file |
| `settings` | `parseStoredVolume` of `null`, `""`, and `"  "` gives 0.8; `"abc"`, `"-0.1"`, and `"1.2"` give 0.8; `"0.73"` gives 0.75; `"0"` gives 0; `"1"` gives 1; `stepVolume(0.95, 0.1)` is 1 and `stepVolume(0.05, -0.1)` is 0 |
| `synth/recipes` | Every recipe has an attack of at least 0.002 s, a variant count matching the sound table, a level and bus; loop frequencies give whole cycles per loop length |
| `help` | `helpModel()` lists every `KEY_BINDINGS` row and the Tab row; the audio mapping section mentions every beacon kind, places, and the practice |
| `help` (stages) | `stageModel()` returns Learn, Walk, and Test with the keys of their rows, merges `↑ ↓ step`, lists B, M, and `?` as anytime, and every row with a stage appears exactly once |
| `keymap` (study) | `-`, `=`, `+`, F, and P resolve to `place -1`, `place +1` (both `=` and `+`), `face`, and `practice`, and Page Up and Page Down to `volume +0.1` and `volume -0.1`, in the `explorer` and `page` contexts, and give `null` in `dialog`, with Ctrl held, and on repeat; every row with a `stage` has a `cap` and a `short` label |
| `study` | At the Clinic lobby start (4.5, 9, facing north), `placesClockwise` gives Reception desk, Consulting rooms, Stairs down, Main entrance, Waiting area, Restrooms (compass angles about 72.3, 72.6, 111.5, 138.6, 200.6, and 342.9 degrees); with no cursor `+` gives Reception desk and `-` gives Restrooms; from Restrooms `+` wraps to Reception desk, and `-` from Reception desk wraps to Restrooms; turning 90 degrees does not change the cycle; an unknown cursor id acts like `null`; a building without landmarks gives `null`; `isAtPlace` is true at the listener's position and 0.005 m away and false at 0.01 m and 0.02 m, and whenever it is true `faceSteps` is `0`; `faceSteps` is 36 for a point straight behind, 2 for a point 8 degrees right of ahead, 1 for a point 7 degrees right of ahead, 0 for a point 2 degrees right of ahead, and 0 for a point at the listener's position; `placeRows` marks exactly one row current, labels silent landmarks `PLACE`, and its `words` equal what `whereAmI` says after the name; `landmarkSound` is `beaconEnter` with the kind's transposition for a beacon and `landmark` for a silent landmark, and has a lower cutoff through a wall |
| `practice` (refusals) | `isRefusedInPractice` is true for exactly the commands `step` (both directions), `ping`, `whereAmI`, `beacons`, `place` (both directions), and `face`, checked over every command that `KEY_BINDINGS` can produce, and false for `turn`, `sweep`, `blackout`, `volume`, `help`, `close`, and `practice` |
| `practice` (view) | `practiceView` at the Clinic lobby start with a fixed seed: before any answer, `Question 1 of 5` and `Face the <first target>` with no lines; after two answers, `Question 3 of 5`, two lines in order (one correct, one missed, with the singular `1 degree` where it applies, and `spot on` at 0.2 degrees); when finished, empty `progress` and `question` and the summary text |
| `practice` | One eligible landmark gives `null`; landmarks closer than 1 m are skipped; six landmarks give five different questions; one seed gives one order, and another seed can give another; an answer 44 degrees off is correct and 46 degrees off is not; `Spot on.` at 0.2 degrees; `Correct, off by 1 degree.` in the singular (a 1 degree error is always correct); the finish text lists the missed names in question order and has no `Missed:` part when every answer is correct; the start text and a mid-practice answer text for the Clinic lobby with a fixed seed; `answerPractice` after the last question throws |
| `contrast` | Every text and control pair of the "Visual design" table meets WCAG 2.2 AA (4.5:1 for text, 3:1 for control borders and the focus ring), computed from the tokens in `style.css` (task 9.1); and the `--pulse` token equals the `SONAR_COLOR` constant, so the stylesheet and the canvas code cannot drift |

## Manual checklists

Run in the latest Chrome, Edge, and Firefox on Windows unless an item names one browser. Record results in the task report.

### Keyboard-only pass

- [ ] From page load to exploring the Subway concourse and importing a file, everything works without a mouse.
- [ ] Tab order is Clinic lobby, Subway concourse, Import scene file, Help, explorer, then Dismiss (when the problems panel shows) and Volume; Shift+Tab reverses it; focus never gets stuck.
- [ ] Every focusable element shows the accent focus ring.
- [ ] Arrows, Space, and Enter on the volume slider and buttons operate those controls and do not move the listener.
- [ ] `?` opens help with focus inside; Esc closes it and focus returns to where it was.
- [ ] Holding Up walks at about 4 steps per second; holding Left turns smoothly at about 100 degrees per second (a full circle in under 4 seconds), and a single tap turns exactly 5 degrees.
- [ ] Ctrl+R, Alt+Left, and other browser shortcuts still work.

### Screen reader pass

- [ ] NVDA with Firefox and with Chrome: the explorer is announced with its name and enters focus mode, so arrows and Space reach the app.
- [ ] Narrator with Edge: the same.
- [ ] Turning quickly produces one "Facing ..." after a pause, not a backlog.
- [ ] W reads the full summary; pressing W twice reads it twice.
- [ ] Blocked steps, B, M, and volume keys are announced; a failed import is announced at once (assertive), even while turning.
- [ ] The start notice and help dialog are read as dialogs; the side panel values can be read with the virtual cursor.

### Blackout

- [ ] B turns the whole window black except `Blackout on (B)`; B turns it off; each change is announced and has its sound.
- [ ] In blackout, every key still works, beacons and echoes keep playing, and the help dialog shows above the overlay.
- [ ] Reloading the page starts with blackout off.

### Contrast

- [ ] Spot-check the "Visual design" token pairs with the browser's contrast checker (the contrast test already computes them from `style.css`): text at least 4.5:1, borders and focus at least 3:1, including the badges, the selected place row, and the caption bar.
- [ ] Windows high contrast mode leaves controls usable.

### Audio (headphones)

- [ ] No sound and no `AudioContext` warning before Start.
- [ ] The start chime is quiet; the volume slider and `-`/`=` change the level smoothly without clicks; the value survives a reload.
- [ ] A ping facing a wall gives echoes spread left to right; walls closer give higher notes.
- [ ] A sweep goes around clockwise starting in front; sources behind sound duller.
- [ ] In the Subway concourse at the start, Exit A is behind left and Exit B behind right; turning 180 degrees swaps them.
- [ ] The Clinic lobby stairs beacon sounds muffled through the corridor wall and clear through the doorway.
- [ ] Beacons fade in with their chime and fade out with their exit sound, without clicks; M off and on works.
- [ ] Beacons duck audibly but gently during a ping or sweep.
- [ ] Repeated echoes and steps do not sound like one sample repeated.
- [ ] Walking into a wall gives a soft thud; stepping back into a wall sounds duller than forward.
- [ ] A level meter on the system output shows peaks below -1 dBFS during a sweep with five beacons playing at volume 100.

### Study and practice

- [ ] `+` and `-` walk the places clockwise and counterclockwise from the Clinic lobby start. Each plays its own sound from its true side (a chime for the exit, a hum for escalators, a soft knock for silent places), muffled through walls, and the same place is highlighted in the list, pinned on the scope, and announced with its distance and direction.
- [ ] `F` turns to face the chosen place; a ping then shows it straight ahead, and the announcement says `Facing <name>`.
- [ ] Turning in place does not change which place `+` visits next.
- [ ] P starts a practice: beacons fade out, the Places card gives way to the Practice card, markers and names disappear from the scope, the Test stage is marked, and the question is announced. Steps, Space, W, M, `+`, `-`, and F answer with "Not available during practice."; turns, B, volume, and help work.
- [ ] Facing the named place and pressing Enter says `Correct` or `Spot on`; facing away says how far off it was, plays the place from where it really is, and pins it. After the last question the score and the missed places are announced, beacons and markers come back, and the card keeps the list.
- [ ] A practice in blackout works by ear alone, and the Practice card can be read with a screen reader.
- [ ] Loading another building during a practice ends it.

### Visual, sound off

- [ ] Every ping and sweep sector lights up the walls it hits.
- [ ] Landmarks appear when the pulse reaches them, then stay as faint markers; landmarks behind walls do not appear.
- [ ] Each playing beacon shows an edge cue toward it; a bump flashes the edge on its side.
- [ ] The N indicator and the listener marker are always visible; the view rotates with the listener.
- [ ] With reduced motion enabled in Windows (reload the page after changing the setting, because the app reads it once at startup), rings disappear but every reveal, marker, and cue remains.

### Import errors

- [ ] A 6 MB file is refused at once with the size message, without a pause for parsing.
- [ ] A text file that is not JSON, a scene with `version: 2`, and a scene with a coordinate outside its bounds each show their problems with paths; the current building keeps playing.
- [ ] A scene whose label and `meta.name` contain `<b>bold</b><img src=x onerror=alert(1)>` shows the text literally; no alert runs.
- [ ] Dropping two files opens the first and says so; dropping a file onto the help dialog does nothing harmful.
- [ ] A valid scene made by hand (or by map-scout) imports, and its beacons play.

### Deployment

- [ ] After the Pages workflow, `https://hufaei.github.io/EchoCore/sonar-sight/` loads with no console errors and no failed requests; the landing page links to it.

## Showcase checklist

- [ ] **1:15 to 2:05 (50 s).** Load the Clinic lobby; press B; press `+` twice to hear two places; press F to face the Main entrance; take a few steps and bump a wall; press P and answer two questions (the app says how far off each answer was); press W. The sequence fits in 50 s and the Last said text is readable when blackout is turned off at the end of the shot (or captioned in the edit).
- [ ] **2:05 to 2:30 split screen.** A 960 x 1080 window shows the scope, the panel, the stage strip, and the caption bar without scrolling; a sweep in the Subway concourse reads as a different product next to EchoCrypt (a bright board with amber pulses against near-black and cyan).
- [ ] The recording uses browser audio captured directly, so the stereo image survives.

### Blind-test success criterion (product brief section 10)

- [ ] Procedure: a tester who has not seen the Clinic lobby wears headphones; the operator loads it, presses B, and gives the keyboard to the tester with a 30-second explanation of the keys; the tester explores for one minute without pressing W, then stops and points (relative to their current facing, which the operator notes) toward the main entrance. The operator turns blackout off, presses W, and compares. Pass: within 45 degrees.
- [ ] The 30-second key explanation covers the Walk keys only (arrows, Space, Enter). The tester does not use `+`, `-`, F, W, or P in this test. Practice (R18) runs the same 45-degree check inside the app, but its scores are not part of the recorded blind-test result.
- [ ] Run it with at least two first-time testers. The criterion holds when a majority pass. Record every result, including failures, in `apps/sonar-sight/README.md` (concept review F10: say plainly who tested).

## Testing strategy

- Pure modules: one property test per property above (`test/*.property.test.ts`) and the example tests (`test/*.test.ts`), with Vitest `--run` in Node.
- Adapters (`audio.ts`, `overlay.ts`, `ui.ts`, `synth/render.ts`, `main.ts`): no browser mocks. They are covered by the manual checklists.
- A failing property records its seed and counterexample in the task report, and the counterexample becomes a fixed example test once fixed. A property that looks wrong goes to the owner; it is never weakened to pass.

## Traceability

| Requirement | Covered by |
| --- | --- |
| R1 | Review of `package.json`, `vite.config.ts`, `pages.yml`, `site/index.html`; `pnpm build`; deployment checklist |
| R2 | Audio checklist (no sound before Start); keyboard pass; review of the Start handler |
| R3 | `buildings` and `building` example tests; Property 5 (samples as current buildings); audio and visual checklists |
| R4 | Property 5; `import` and `text` example tests; import errors checklist |
| R5 | `tags` example tests; review of the tag vocabulary section and the README copy (task 7.2) |
| R6 | Properties 3 and 4; `motion` and `keymap` example tests; keyboard pass |
| R7 | `sonar-plan` example tests; Property 8; audio and visual checklists |
| R8 | Property 6; `sonar-plan` example tests; audio checklist |
| R9 | Property 7; Property 8; `beacons` and `mixer` example tests; audio checklist |
| R10 | Property 1; `words` and `where-am-i` example tests; screen reader pass |
| R11 | Property 2; `announcer` example tests; screen reader pass |
| R12 | `keymap`, `help`, and `settings` example tests; keyboard and screen reader passes |
| R13 | Blackout checklist |
| R14 | Visual checklist; contrast checklist; showcase split-screen item |
| R15 | Property 8; `scale`, `mixer`, `variants`, `synth/recipes`, and `settings` example tests; audio checklist |
| R16 | Showcase checklist; blind-test procedure |
| R17 | `study` example tests; Properties 9 and 10; Property 8 (`landmarkSound`); study and practice checklist |
| R18 | `practice` example tests; Properties 11 and 12; study and practice checklist |
| R19 | `help` (stages) and `contrast` example tests; visual, contrast, keyboard-only, and showcase checklists |

## Open questions

These are decisions this design made beyond the brief. Each has a default; the owner can change it.

1. **Kind priority** `hazard`, `exit`, `escalator` for emitters with several kind tags.
2. **Label convention** `label:<text>` (at most 26 characters) instead of a format change. A per-emitter name field would need `.echocore.json` version 2 and a `core-sdk` change.
3. **Exact-case tags.** `Exit` is ignored, not normalized. Map-scout must write lowercase.
4. **Slides cancel steps.** A step that `slideMove` would slide along a wall is cancelled, as the brief says. This makes doorways need alignment; the sample doorways are 1.5 to 3 m wide for that reason.
5. **Beacon edge cues** for playing beacons (needed for sound-off reading) are an addition to the brief's "marker only after a ping".
6. **Step sound and start chime** are additions, for feedback without vision and a quiet first sound.
7. **Echo pitch quantized** to D major pentatonic, which turns distance into six note bands.
8. **Sweep echoes without distance delay**, so the clockwise order holds; sector reveals lag their echoes by up to 0.6 s.
9. **Hazard proximity alert.** Not included. An assertive "Hazard nearby" when within 1.5 m of a hazard would be a small addition if wanted.
10. **Captions in blackout for the video.** Not included; the edit adds captions. A `?captions` URL switch that shows the last announcement in the blackout overlay would help recording but weakens blind testing.
11. **Accent color.** Decided: amber pulses (`#ffd23f`) on a dark scope inside a light board, so the two apps differ at a glance (EchoCrypt is near-black with cyan). The renderer's `color` option makes this a one-line setting.
12. **Celeste screenshots.** If the owner provides them, the shared defaults (variants, offsets, duck depth and times) replace the values in the sound table.
13. **Product shape.** SonarSight is a Learn, Walk, Test tool (ADR-0006). A building audibility audit, a top-down map mode, and chart mode (Mode A) were considered and are not in this spec.
14. **Key choice.** `-` and `+` (and the `=` key) browse places, Page Up and Page Down set the volume, and `F` and `P` are plain letters like `W`, `B`, and `M`. Brackets, comma, and period were tried first: brackets need AltGr on many layouts, which the modifier rule rejects. The owner wanted `+` and `-` for browsing, so the volume moved to Page Up and Page Down; the Volume slider is unchanged.
15. **Practice is deliberately small.** One level, five questions, a spoken question, no hint, no timer, no stored score, turning only. Harder variants (walking between questions, a timer) would be a later spec.
16. **Beacon exit sounds at practice start.** Starting a practice turns beacons off the normal way, so each loop plays its exit sound and briefly tells the listener where up to 6 beacons are. A silent stop was rejected to keep one beacon code path, and the user starts the test while hearing them anyway.
17. **Question never lost.** The throttle keeps only the latest polite text, so a turn announcement right after an answer could replace the next question. The adapter holds back plain turn and refusal announcements for 1 s after a practice text; the alternative, sending practice texts on the assertive channel, was rejected because assertive is for alerts.
18. **Turn size.** One press turns 5 degrees (72 headings) and holding the key keeps turning at about 100 degrees per second. A smooth analog turn (any angle) was rejected: it would give up the exact heading algebra of Property 4 and make the practice scoring and the "ahead" band depend on frame timing. The step and the repeat interval are constants in `config.ts` if the feel needs tuning.
