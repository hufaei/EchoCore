# EchoCore v2 product brief

- **Status:** Accepted on 2026-11-16, with the decisions in [concept-review.md](concept-review.md#decisions). Specs in `.kiro/specs/` become the source of truth once written; this brief is their input.
- **Date:** 2026-11-16

## 1. One-line pitch

Hear the shape of a room: one small browser SDK turns walls, sound sources, and a listener into binaural audio and sonar visuals, and powers both an accessibility tool and a horror game.

## 2. Audiences

| Audience | What they need | Where they meet EchoCore |
| --- | --- | --- |
| Hackathon judges | Understand the idea in seconds, often with the sound off | Demo video, README, live apps |
| Blind and low-vision people | Get familiar with a building's layout before a visit | SonarSight |
| Players who like tense, short games | A fresh stealth mechanic built on sound | EchoCrypt |
| Developers | A lean template for their own spatial-audio app | `@jltnoorg/echocore` README |
| Kiro Crew users | Turn a floor plan into a playable scene | `echocore-map-scout` |

## 3. Product principles

1. **True geometry, stylized sound.** The core computes real distances, bearings, and occlusion. The mapping from geometry to sound is perceptual and tunable, not physically accurate.
2. **Sound off still works.** Every audio event that carries spatial meaning has a visual counterpart.
3. **Turn to resolve.** Turning is a first-class action, because generic HRTF confuses front and back.
4. **Hearing safety.** Every sound passes one master limiter. No full-scale sounds.
5. **Lean skeleton.** The core knows walls, emitters, and listeners only. Everything else is app code.

## 4. The skeleton: `@jltnoorg/echocore`

### 4.1 Concept model

| Concept | Meaning |
| --- | --- |
| Wall | A line segment that reflects rays and occludes sound |
| Emitter | A positioned sound source with opaque `tags` |
| Listener | A position and a heading. The player, a SonarSight user, and an EchoCrypt wraith are all listeners. |
| Scene | Bounds, walls, emitters, an optional start listener, and metadata |
| Probe | A set of rays cast from a point, with hits and optional bounces |
| Pulse | A visual ring expanding from a point at a given speed |

### 4.2 Capabilities

**Ray probing (pure).** Cast rays from a point (a full circle, or a fan in front of the listener). Each ray returns its first hit (wall id, point, distance, normal) and, optionally, reflected segments up to a bounce limit. A separate query counts walls crossed between any two points (occlusion).

**Spatial mapping (pure).** For a listener and a point, compute the distance, the relative bearing, the stereo pan, the occlusion gain, and the low-pass cutoff. All gains are clamped to `[0, maxGain]`.

**Audio adapter (Web Audio).** Owns the `AudioContext`, a master chain ending in a limiter, and a voice pool of `PannerNode` (HRTF) voices. It offers short one-shot sounds (pings, claps, alerts) and looping beacons attached to emitters. Each voice's gain and filter come from the spatial mapping.

**Sonar renderer (Canvas 2D).** On a pulse, the renderer takes the probe's hit points and reveals each one when the expanding ring reaches it (reveal time = distance / pulse speed), then fades it out. Wall outlines appear as a trail of hit points along each wall. A direction cue (a faint arc on the screen edge) can be drawn for any bearing.

**Scene format.** `parseScene` validates untrusted JSON and returns either a scene or a list of errors with paths. `serializeScene` writes the canonical form.

### 4.3 API sketch

> **Superseded:** this sketch is kept for history. The public API is defined by the [`core-sdk` design](../.kiro/specs/core-sdk/design.md) and documented in [`packages/core/README.md`](../packages/core/README.md).

```ts
type Vec2 = { x: number; y: number };                  // meters
type Wall = { id: string; a: Vec2; b: Vec2; tags?: string[] };
type Emitter = { id: string; position: Vec2; tags?: string[] };
type Listener = { position: Vec2; heading: number };   // radians
type Scene = { version: 1; bounds: { width: number; height: number };
               walls: Wall[]; emitters: Emitter[]; start?: Listener; meta?: SceneMeta };

probe(scene: Scene, origin: Vec2, options: ProbeOptions): ProbeResult;
wallsBetween(scene: Scene, from: Vec2, to: Vec2): number;
spatialize(listener: Listener, point: Vec2, occludingWalls: number, tuning: Tuning): SpatialCue;

parseScene(input: unknown): { ok: true; scene: Scene } | { ok: false; errors: SceneError[] };
serializeScene(scene: Scene): string;

createAudioEngine(options?: AudioOptions): AudioEngine;      // call from a user gesture
createSonarRenderer(canvas: HTMLCanvasElement, options?: RenderOptions): SonarRenderer;
```

### 4.4 `.echocore.json` sketch

```json
{
  "format": "echocore-scene",
  "version": 1,
  "bounds": { "width": 40, "height": 30 },
  "walls": [
    { "id": "w-north", "a": { "x": 0, "y": 0 }, "b": { "x": 40, "y": 0 } }
  ],
  "emitters": [
    { "id": "exit-main", "position": { "x": 20, "y": 1 }, "tags": ["exit"] }
  ],
  "start": { "position": { "x": 5, "y": 25 }, "heading": -1.5708 },
  "meta": { "name": "Fictional hospital lobby", "source": "hand-drawn" }
}
```

Units are meters. Validation limits (wall count, coordinate range, string length) are set in the spec.

### 4.5 Correctness properties (input to the `core-sdk` design)

Oracle agreement for first hits; hits lie on walls; reflection law; bounded termination; finite output; occlusion symmetry; gain bounds; gain monotonicity in distance and walls crossed; pan sign by bearing; rigid-motion invariance; scene round trip. Definitions are in [concept-review.md, F5](concept-review.md#f5-the-invariants-need-sharper-wording-to-be-worth-testing).

## 5. SonarSight

### 5.1 Positioning

A tool to get familiar with a building's layout before a visit, by ear. It is not a navigation aid.

### 5.2 MVP: building preview (Mode B)

**Flow:** open the app, read the headphones notice, pick a sample building or import a `.echocore.json` file, then work through three steps (ADR-0006):

1. **Learn.** From where you stand, `+` plays the next place clockwise and `-` the previous one, each from its true direction through walls (exit chime, escalator hum, hazard pulse, a soft knock for a place without a kind). The place is announced, highlighted in the places list, and pinned on the sonar scope. `F` turns you to face the chosen place.
2. **Walk.** Move, ping, sweep, and listen to the beacons, as in the table below.
3. **Test.** `P` starts a pointing practice. The app names a place (five questions, random order, no sound for the question). You turn to face it from memory, using the turn keys only, and press Enter. The app says how far off you were (correct within 45 degrees) and plays the place from where it really is. No timer, no hint, nothing stored.

| Key | Action |
| --- | --- |
| Up / Down | Step forward / back (0.5 m) |
| Left / Right | Turn 5 degrees (hold to keep turning); with Shift, 90 degrees |
| Space | Ping: a fan of rays ahead returns one echo per hit, panned by bearing, with delay and pitch mapped to distance. Not available during practice |
| Enter | Sweep: a full-circle ping, played clockwise from the front. During a practice: submit your answer |
| W | "Where am I": announces the nearest landmarks, for example "Exit, 6 meters, ahead left" |
| `-` / `+` | Hear the previous / next place, counterclockwise / clockwise from where you stand |
| F | Turn to face the chosen place |
| P | Start or stop the pointing practice |
| B | Toggle blackout |
| M | Toggle the beacons (exits, escalators, hazards) |
| ? | Help panel with all keys and the audio mapping |
| Esc | Close panels |

**Audio:**

- Beacons are quiet loops attached to tagged emitters. Each tag has its own timbre (exit: soft chime, escalator: low hum, hazard: slow pulse). Beacons are occluded by walls through the core.
- Walking into a wall plays a soft bump and blocks the move.
- Sources behind the listener sound slightly duller.

**Screen:**

- A light signage board with one dark sonar scope and amber pulses (EchoCrypt stays near-black with cyan). The scope shows the listener at the center, facing up. The view rotates with the listener.
- Pings draw sonar pulses that briefly outline the walls they hit. Beacons show a faint marker only after a ping reveals them. A place played in Learn or as practice feedback is pinned on the scope.
- A stage strip lists Learn, Walk, and Test with their keys. A side panel shows the building name, the places list with kind badges, position, heading as a compass direction, and the volume. A caption bar shows the latest announcement. Blackout covers all of it.

**Sample content:** two fictional buildings, a clinic lobby and a two-exit subway concourse.

### 5.3 Stretch: hear a chart (Mode A)

Load a CSV or a bundled synthetic series (a stock-like random walk, an ECG-like waveform). Left and Right move a cursor through the points: pitch follows the value on a log scale from 220 to 880 Hz, and the cursor's x position becomes the emitter's bearing, from far left to far right. A threshold line set by the user plays an alert from the crossing's direction and fires a pulse on the canvas. Home and End jump to the ends; S announces a summary (min, max, trend).

### 5.4 Wireframe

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

While a practice runs, a Practice card replaces the places list. In blackout the whole window is black except a small "Blackout on (B)" label for sighted helpers. A live region announces the change.

## 6. EchoCrypt

### 6.1 Core loop

See nothing, clap to see for a moment, and stay quiet enough that the wraiths do not find you. Find the key, open the door, escape. Each level takes two to four minutes.

### 6.2 Mechanics and starting values

All values live in one tuning module and will change during playtesting.

| Mechanic | Starting value |
| --- | --- |
| Sneak / walk / run speed | 0.8 / 1.5 / 3.0 m/s |
| Clap reveal duration | 1.5 s; cooldown 2.0 s |
| Noise added | sneak 0, walk 0.05 per second, run 0.25 per second, clap 0.35, stone impact 0.4 at the impact point |
| Noise decay | 0.15 per second |
| Wraith states | patrol, investigate (walks to the last sound heard), hunt (chases the player while it keeps hearing them) |
| Wraith hearing | A sound is heard when its loudness after core attenuation (distance and walls between) is above the wraith's threshold |
| Wraith speed | patrol 1.0, investigate 1.6, hunt 2.6 m/s |
| Stones | 2 to 3 per level; thrown toward the facing direction, landing up to 8 m away or at the first wall |
| Lose | A wraith touches the player |
| Win | Reach the open exit holding the key |

Wraiths move by A* on a coarse grid derived from the walls (0.5 m cells). The simulation runs on a fixed 60 Hz step with a seeded random source.

### 6.3 Senses

- **Hearing (primary):** wraiths emit a low moan loop and footsteps, occluded through walls by the core. A hunting wraith adds a rising tone.
- **Sight (limited):** a clap reveals walls, the key, and doors for 1.5 s. Wraiths are never revealed by claps; only a faint red arc on the screen edge points toward a nearby wraith.
- **Feedback:** the noise meter fills a thin bar at the bottom. Picking up the key plays a chime and shows a brief glint.

### 6.4 Levels

| Level | Teaches | Content |
| --- | --- | --- |
| 1. The Antechamber | Clap, move, key, door | Small rooms, one slow wraith that appears halfway |
| 2. The Ossuary | Sneak, listen through walls | Corridors, two wraiths with crossing patrols |
| 3. The Bell Crypt | Stones as decoys | A wide hall that must be crossed while a wraith guards it; stones are required |

### 6.5 Controls

| Key | Action |
| --- | --- |
| W A S D or arrows | Move (relative to facing) |
| Mouse or Q / E | Turn |
| Shift | Run |
| Ctrl or C | Sneak |
| Space | Clap |
| F | Throw a stone |
| Esc | Pause (volume, intensity, restart) |

### 6.6 Wireframe

```text
+--------------------------------------------------------------+
|                                                              |
|                       (black)                                |
|            . : cyan pulse revealing walls : .                |
|          |                                   |               |
|   )      |            key *                  |               |
|   ) red  |                                   |               |
|   ) arc  +------------  door  ---------------+               |
|                                                              |
|  Stones 2                                     Key: none      |
|  [noise ===========-----------------]                        |
+--------------------------------------------------------------+
```

Title screen: name, "Headphones strongly recommended", level select (locked until cleared), controls.

## 7. Companion Crew App: `echocore-map-scout`

**Repository:** separate and public. **Priority:** P1 for the SVG path, P2 for CSV.

**Shape as a Crew app (`app.json`):**

- An agent, `map-scout`, that runs the conversion and asks the user about anything it is unsure of.
- A skill describing the `.echocore.json` format, tag vocabulary, and labeling rules.
- An MCP server with deterministic tools: `svg_to_segments` (geometry extraction with transforms and scale), `validate_scene` (wraps `parseScene` from `@jltnoorg/echocore`), and `write_scene`.
- A file action on `.svg` files: "Convert to EchoCore scene".
- Optional: a UI page that previews the result with the core's sonar renderer.

**Flow:** the user picks an SVG and gives the scale (or one known distance). The tool extracts segments; the agent labels exits, escalators, and hazards from ids, text, and colors, asks about unclear elements, validates, and writes `<name>.echocore.json`, ready to import into SonarSight.

**Supported SVG:** `line`, `polyline`, `polygon`, `rect`, and `path` with straight commands (M, L, H, V, Z). Curves are flattened or reported. Anything else is listed as skipped.

## 8. Demo video storyboard (about 3 minutes)

| Time | Shot |
| --- | --- |
| 0:00 to 0:15 | Black screen, caption "Put on headphones." A clap, a cyan pulse reveals a crypt. |
| 0:15 to 1:15 | EchoCrypt: sneak, hear a wraith through a wall (caption shows its direction), throw a stone, escape. |
| 1:15 to 2:05 | SonarSight: load the clinic lobby, blackout on, `+` twice to hear two places, `F` to face the main entrance, a few steps and a wall bump, `P` and two practice answers (the app says how far off each was), then "Where am I". |
| 2:05 to 2:30 | The same core: split screen of both apps, then the core concepts (walls, emitters, listener) and "the wraith is a listener too". |
| 2:30 to 2:50 | Kiro: specs, property tests catching a real bug, agents, hooks. Then the Crew App converting an SVG. |
| 2:50 to 3:00 | Links. |

## 9. Non-goals

- Physically accurate room acoustics or reverb simulation.
- Real-time navigation or GPS.
- Mobile and touch support.
- Accounts, servers, analytics, or multiplayer.
- A level editor for EchoCrypt (levels are hand-written data).

## 10. Success criteria

- A first-time player clears EchoCrypt level 1 within three tries.
- With the screen in blackout, a tester can point to the exit's direction in the clinic lobby after one minute of exploring. SonarSight's in-app practice runs the same 45 degree check, but its scores are not the recorded blind-test result.
- Every core correctness property has a passing property test.
- Both apps load as static sites in the latest Chrome, Edge, and Firefox with no console errors.
- The demo video makes sense with the sound off.
