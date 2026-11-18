# Design: core-sdk

## Overview

`@jltnoorg/echocore` is split into a pure layer and two thin adapters, as `structure.md` requires.

- **Pure modules** (angles, scene model, scene format, geometry, probing, occlusion, spatial mapping, voice pool, audio coordinate mapping, sonar schedule, view transform) use no DOM or Web Audio types and run in Node under Vitest.
- **Adapters** (`audio-engine.ts`, `sonar-renderer.ts`) translate pure results into browser calls. They contain no math beyond unit conversion.

Geometry is exact within stated tolerances. The mapping from geometry to sound is stylized: perceptual, monotonic, and tunable (ADR-0001). The package is named `@jltnoorg/echocore` (ADR-0003, ADR-0005) and is published by a workflow when the owner pushes a release tag (see "Releasing").

## Architecture

```mermaid
graph TD
  index[index.ts public entry] --> angle[angle.ts]
  index --> scene[scene.ts types]
  index --> fmt[scene-format.ts parse/serialize]
  index --> probe[probe.ts]
  index --> occ[occlusion.ts]
  index --> spatial[spatial.ts]
  index --> audio[audio-engine.ts adapter]
  index --> sonar[sonar-renderer.ts adapter]
  index --> sched
  index --> view
  fmt --> scene
  fmt --> angle
  probe --> geo[geometry.ts]
  probe --> angle
  occ --> geo
  index --> move[movement.ts]
  move --> geo
  move --> occ
  spatial --> angle
  audio --> pool[voice-pool.ts]
  audio --> amap[audio-space.ts]
  sonar --> sched[sonar-schedule.ts]
  sonar --> view[view.ts]
```

| Module | Layer | Contents |
| --- | --- | --- |
| `angle.ts` | pure | `normalizeAngle` |
| `scene.ts` | pure | `Vec2`, `Wall`, `Emitter`, `Listener`, `SceneMeta`, `Scene` types |
| `scene-format.ts` | pure | `parseScene`, `serializeScene`, `SCENE_LIMITS`, `SceneError` |
| `geometry.ts` | pure, internal | vector helpers, ray/segment intersection, orientation test, the shared point and listener argument checks |
| `probe.ts` | pure | `probe` and its option and result types |
| `occlusion.ts` | pure | `wallsBetween` |
| `movement.ts` | pure | `slideMove` |
| `spatial.ts` | pure | `relativeBearing`, `spatialize`, `Tuning`, `DEFAULT_TUNING`, `createTuning`, `SpatialCue` |
| `voice-pool.ts` | pure, internal | voice allocation policy |
| `audio-space.ts` | pure, internal | world-to-audio coordinate mapping |
| `audio-engine.ts` | adapter | `createAudioEngine`, `AudioEngine` |
| `sonar-schedule.ts` | pure, public helpers | public: `revealTime`, `hitOpacity`; internal: ring radius and opacity, pulse lifetime, `trailPairs` |
| `view.ts` | pure, public helpers | public: `worldToScreen`, `ScreenPoint`; internal: edge cue position |
| `sonar-renderer.ts` | adapter | `createSonarRenderer`, `SonarRenderer` |

Internal modules and internal names are tested directly from `test/`, but only `index.ts` exports are public. `view.ts` and `sonar-schedule.ts` are pure, public helpers for the names listed as public above; their other names stay internal.

## Coordinate convention

This restates `core-sdk.md`; the code must follow it exactly.

- World space is 2D, in meters. `x` grows east (right), `y` grows south (down), matching canvas space.
- A world angle is measured from `+x` toward `+y`, so `Math.atan2(dy, dx)` is a world angle. Every returned angle is normalized to `(-PI, PI]`.
- Listener forward is `(cos h, sin h)`. Listener right is `(-sin h, cos h)`.
- Relative bearing of a point `p` from listener `L` is `normalizeAngle(atan2(p.y - L.y, p.x - L.x) - L.heading)`. When `p` equals `L.position`, the bearing is `0`.
- Web Audio boundary: world `(x, y)` maps to audio `(x, 0, y)`. Listener up is `(0, 1, 0)` and forward is `(cos h, 0, sin h)`. Audio right is `forward x up = (-sin h, 0, cos h)`, which is world right mapped to audio space. No other mapping is allowed.

## Components and Interfaces

Names below are final for v1. TSDoc in code repeats the units.

### Angles

```ts
/** Normalizes an angle in radians to (-PI, PI]. Throws RangeError for non-finite input. Never returns -0. */
export function normalizeAngle(radians: number): number;
```

Algorithm: `a = radians % TWO_PI` (exact), then add `TWO_PI` if `a <= -PI` or subtract it if `a > PI` (both exact by Sterbenz's lemma), then map `-0` to `0`. `TWO_PI` is `2 * Math.PI`.

### Scene model

```ts
export type Vec2 = { readonly x: number; readonly y: number };                 // meters
export interface Wall { readonly id: string; readonly a: Vec2; readonly b: Vec2; readonly tags?: readonly string[] }
export interface Emitter { readonly id: string; readonly position: Vec2; readonly tags?: readonly string[] }
export interface Listener { readonly position: Vec2; readonly heading: number }  // heading: world angle, radians
export interface SceneMeta { readonly name?: string; readonly source?: string }
export interface Scene {
  readonly version: 1;
  readonly bounds: { readonly width: number; readonly height: number };      // meters
  readonly walls: readonly Wall[];
  readonly emitters: readonly Emitter[];
  readonly start?: Listener;
  readonly meta?: SceneMeta;
}
```

### Scene format

```ts
export interface SceneError { readonly path: string; readonly message: string }
export type ParseSceneResult =
  | { readonly ok: true; readonly scene: Scene }
  | { readonly ok: false; readonly errors: readonly SceneError[] };

export const SCENE_LIMITS: {
  readonly maxBoundsSize: 1000;   // meters, applies to width and height
  readonly maxWalls: 2000;
  readonly maxEmitters: 500;
  readonly minWallLength: 0.001;  // meters
  readonly maxIdLength: 64;
  readonly maxTags: 16;
  readonly maxTagLength: 32;
  readonly maxMetaLength: 200;
  readonly maxErrors: 50;
};

export function parseScene(input: unknown): ParseSceneResult;
export function serializeScene(scene: Scene): string;
```

### Probing and occlusion

```ts
export interface ProbeOptions {
  readonly rayCount: number;      // integer in [1, 4096]
  readonly maxDistance: number;   // meters, finite, > 0; total path length per ray
  readonly maxBounces?: number;   // integer in [0, 16], default 0
  readonly fan?: { readonly heading: number; readonly spread: number }; // radians; spread in (0, 2 * PI)
}
export interface RayHit {
  readonly wallId: string;
  readonly point: Vec2;
  readonly distance: number;      // meters along the path from the probe origin
  readonly normal: Vec2;          // unit length, facing the incoming ray
}
export interface RaySegment {
  readonly start: Vec2;
  readonly end: Vec2;
  readonly length: number;        // meters
  readonly hit: RayHit | null;    // null when the segment ends at the distance limit
}
export interface ProbeRay {
  readonly angle: number;         // world angle of the first segment, radians
  readonly hit: RayHit | null;    // same object as segments[0].hit
  readonly segments: readonly RaySegment[];
}
export interface ProbeResult { readonly origin: Vec2; readonly rays: readonly ProbeRay[] }

export function probe(scene: Scene, origin: Vec2, options: ProbeOptions): ProbeResult;
export function wallsBetween(scene: Scene, from: Vec2, to: Vec2): number;
```

`probe` and `wallsBetween` accept any finite origin and endpoints; they do not require the points to be inside the bounds. They throw `RangeError` for non-finite points, because that is a programmer error.

### Movement

```ts
/** Moves a circle of `radius` meters from `from` toward `to`, sliding along walls. Returns a new point. */
export function slideMove(scene: Scene, from: Vec2, to: Vec2, radius: number): Vec2;
```

`slideMove` throws `RangeError` when `from` or `to` is not finite, or `radius` is not a finite number `>= 0.001` m (the same value as `SCENE_LIMITS.minWallLength`, kept as a constant in `movement.ts`; a millimeter is the smallest length the core treats as meaningful). Like `probe`, it accepts points outside the bounds. The algorithm is under "Movement" below.

### Spatial mapping

```ts
export interface Tuning {
  readonly maxGain: number;            // linear gain in [0, 1]
  readonly refDistance: number;        // meters, > 0; gain is maxGain up to this distance
  readonly rolloff: number;            // >= 0; exponent of the inverse-distance law
  readonly wallGain: number;           // linear factor per occluding wall, in [0, 1]
  readonly maxLowpassHz: number;       // hertz, > 0
  readonly minLowpassHz: number;       // hertz, in (0, maxLowpassHz]
  readonly wallLowpassFactor: number;  // factor per occluding wall, in (0, 1]
  readonly rearLowpassFactor: number;  // factor behind the listener, in (0, 1]
  readonly delayPerMeter: number;      // seconds per meter, >= 0
  readonly maxDelaySeconds: number;    // seconds, >= 0
  readonly pitchNear: number;          // playback-rate ratio at distance 0, > 0
  readonly pitchFar: number;           // ratio at and beyond pitchDistance, in (0, pitchNear]
  readonly pitchDistance: number;      // meters, > 0
}
export interface SpatialCue {
  readonly distance: number;      // meters
  readonly bearing: number;       // relative bearing, radians, (-PI, PI]
  readonly pan: number;           // [-1, 1], positive = right
  readonly gain: number;          // linear, [0, maxGain]
  readonly lowpassHz: number;     // hertz
  readonly delaySeconds: number;  // seconds
  readonly pitchRatio: number;    // playback-rate ratio
}

export const DEFAULT_TUNING: Tuning;
export function createTuning(overrides?: Partial<Tuning>): Tuning; // validates, throws RangeError
export function relativeBearing(listener: Listener, point: Vec2): number;
export function spatialize(listener: Listener, point: Vec2, occludingWalls: number, tuning?: Tuning): SpatialCue;
```

`spatialize` throws `RangeError` when `occludingWalls` is not a non-negative integer or a point is not finite. `spatialize` and `relativeBearing` throw `RangeError` when `listener.heading` or `listener.position` is not finite, wherever the point is, including at the listener position. They use the shared listener check described under "Error handling". `spatialize` assumes `tuning` came from `DEFAULT_TUNING` or `createTuning`, and does not revalidate it on every call.

### Audio adapter

```ts
export interface AudioEngineOptions {
  readonly context?: AudioContext;  // reuse a context; otherwise the engine creates one
  readonly maxVoices?: number;      // integer >= 1, default 16
  readonly masterGain?: number;     // linear gain in [0, 1], default 0.8
}
export interface AudioEngine {
  readonly context: AudioContext;
  resume(): Promise<void>;
  setListener(listener: Listener): void;
  playOneShot(buffer: AudioBuffer, position: Vec2, cue: SpatialCue): boolean; // false when refused
  startLoop(id: string, buffer: AudioBuffer, position: Vec2, cue: SpatialCue): boolean;
  updateLoop(id: string, position: Vec2, cue: SpatialCue): void;
  stopLoop(id: string): void;
  setMasterGain(gain: number): void;   // linear gain in [0, 1]; ramps, throws RangeError otherwise
  dispose(): Promise<void>;
}
/** Call from a user gesture (autoplay policy). */
export function createAudioEngine(options?: AudioEngineOptions): AudioEngine;
```

TSDoc notes the engine must carry:

- `playOneShot` while the context is suspended schedules the sound; sounds scheduled this way start together when the context resumes.
- `cue.delaySeconds` is the stylized echo delay. A direct sound (not an echo) passes `{ ...cue, delaySeconds: 0 }`.
- Before the first `setListener` call, the Web Audio default listener applies: it sits at the world origin facing north (audio forward `(0, 0, -1)`, which is world heading `-PI / 2`).
- `maxVoices` is a CPU cap, not a loudness control.
- `setMasterGain` is the app's volume control. It scales the input to the limiter, so it can only lower the levels analysed under "Graph".

### Sonar renderer

```ts
export interface SonarRendererOptions {
  readonly pixelsPerMeter?: number;     // default 20
  readonly pulseSpeed?: number;         // meters per second, default 1 / DEFAULT_TUNING.delayPerMeter (about 33.3)
  readonly holdSeconds?: number;        // full opacity after reveal, default 0.3
  readonly fadeSeconds?: number;        // fade to zero after hold, default 1.2
  readonly color?: string;              // CSS color, default "#00e5ff"
  readonly reducedMotion?: boolean;     // default: matchMedia("(prefers-reduced-motion: reduce)")
}
export interface DirectionCue { readonly bearing: number; readonly strength: number; readonly color?: string } // strength in [0, 1]
export interface SonarRenderer {
  setView(listener: Listener): void;
  pulse(result: ProbeResult): void;
  setDirectionCues(cues: readonly DirectionCue[]): void;
  start(): void;
  stop(): void;
  dispose(): void;
}
export function createSonarRenderer(canvas: HTMLCanvasElement, options?: SonarRendererOptions): SonarRenderer;

// Public view and reveal helpers, the same functions the renderer uses.
export type ScreenPoint = { readonly x: number; readonly y: number };  // pixels, y down
export function worldToScreen(listener: Listener, point: Vec2, width: number, height: number, pixelsPerMeter: number): ScreenPoint;
export function revealTime(t0Seconds: number, distanceMeters: number, pulseSpeed: number): number;   // seconds
export function hitOpacity(tSeconds: number, revealAtSeconds: number, holdSeconds: number, fadeSeconds: number): number; // [0, 1]
```

The app owns canvas sizing (`width`, `height`, device pixel ratio). The renderer draws in the canvas's current pixel size.

The default `pulseSpeed` is `1 / DEFAULT_TUNING.delayPerMeter` meters per second, which is `1 / 0.03`, about 33.3 m/s. A hit at distance `d` is then revealed after `d * delayPerMeter` seconds, the same delay `spatialize` gives its echo, so the reveal is in step with the echo. An app with a custom tuning passes `pulseSpeed: 1 / tuning.delayPerMeter` (when `delayPerMeter > 0`) to stay in step. Echo delay is capped at `maxDelaySeconds` (1.2 s by default, so 40 m), and the reveal is not, so echoes from hits beyond the cap distance (`maxDelaySeconds / delayPerMeter`) no longer line up with their reveals.

`worldToScreen`, `revealTime`, and `hitOpacity` are exported so that apps can draw their own revealed markers (emitters, for example) in the same listener-centred, heading-up view and with the same timing as the renderer. They are pure math and do not validate their inputs, which is an exception to the `RangeError` rule in "Error handling". Their TSDoc states the units and preconditions:

- `worldToScreen`: finite listener position and heading, finite point, finite canvas `width` and `height` in pixels, and finite `pixelsPerMeter > 0`. Returns canvas pixels with `y` down; the listener sits at the canvas center.
- `revealTime`: finite `t0Seconds`, finite `distanceMeters >= 0`, and finite `pulseSpeed > 0` in meters per second. Returns seconds, `t0 + distance / pulseSpeed`.
- `hitOpacity`: finite times in seconds, and finite `holdSeconds >= 0` and `fadeSeconds >= 0`. Returns opacity in `[0, 1]`.

Outside these preconditions the result is unspecified (it may be `NaN`).

## Data Models

The scene types are listed under "Components and Interfaces" (Scene model). This section defines their `.echocore.json` file format.

### File shape

```json
{
  "format": "echocore-scene",
  "version": 1,
  "bounds": { "width": 40, "height": 30 },
  "walls": [{ "id": "w-north", "a": { "x": 0, "y": 0 }, "b": { "x": 40, "y": 0 }, "tags": ["outer"] }],
  "emitters": [{ "id": "e-1", "position": { "x": 20, "y": 1 }, "tags": ["beacon"] }],
  "start": { "position": { "x": 5, "y": 25 }, "heading": -1.5708 },
  "meta": { "name": "Fictional lobby", "source": "hand-drawn" }
}
```

Required keys: `format`, `version`, `bounds`, `walls`, `emitters`. Optional keys: `start`, `meta`, `tags` on walls and emitters, and `name` and `source` in `meta`. Empty `walls`, `emitters`, and `tags` arrays are valid.

### Validation rules

The parser walks the input once and collects errors until it reaches `SCENE_LIMITS.maxErrors`.

| Path | Rule |
| --- | --- |
| root | A plain object (not `null`, not an array) |
| any object | Only the keys listed above; others are reported as `unknown key` at their own path |
| `format` | Exactly `"echocore-scene"` |
| `version` | Exactly `1`; any other value reports `unsupported version <value>; this build reads version 1` |
| `bounds.width`, `bounds.height` | Finite number in `(0, 1000]` |
| `walls` | Array of at most 2000 items; when longer, one error and the items are skipped |
| `emitters` | Array of at most 500 items; same rule |
| `*.id` | String of 1 to 64 characters, unique within its list |
| `walls[i].a`, `walls[i].b`, `emitters[i].position`, `start.position` | Objects with finite `x` in `[0, width]` and `y` in `[0, height]` |
| `walls[i]` | Length `|b - a| >= 0.001`; otherwise `degenerate wall` at `walls[i]` |
| `*.tags` | Array of at most 16 strings, each 1 to 32 characters |
| `start.heading` | Finite number; stored as `normalizeAngle(heading)` |
| `meta.name`, `meta.source` | String of at most 200 characters |

Additional rules:

- `version` is a single integer, not a major/minor pair. Any change to the key set, including a new optional key, needs a new version. Readers accept exactly the versions they know and reject every other value.
- Bounds are not walls. A ray or a sound path can leave the bounds freely; a producer that wants a closed perimeter adds perimeter walls itself.
- Coordinates must lie in `[0, width] x [0, height]` exactly, with no tolerance. A producer clamps float noise (for example `-1e-12` or `width + 1e-12`) before writing.
- Ids are unique per list: two walls may not share an id, and two emitters may not share an id, but a wall and an emitter may.
- Paths use dot and bracket notation without a root prefix (`walls[3].b.x`). An error about the root object uses the empty path `""`. A key that does not match `/^[A-Za-z_$][\w$]*$/` is written in bracket form, `path["key"]`, with the key quoted by `JSON.stringify` and truncated by the same rule that error messages use to describe string values (a key longer than 20 UTF-16 code units keeps its first 20 UTF-16 code units followed by `...`, inside the quotes). For example, an unknown key `a b` on the root gives the path `["a b"]`, and on `walls[0]` it gives `walls[0]["a b"]`.
- When either `bounds.width` or `bounds.height` is invalid, coordinate range checks on both axes are skipped (finiteness is still checked), so that one bad bound does not produce hundreds of errors.
- When an id is duplicated, the error is reported at the later occurrence.
- Numbers equal to `-0` are stored as `0`, so that serialization (which writes `0`) round-trips.
- The parser reads own enumerable keys only and builds fresh objects and arrays. A `__proto__` key from `JSON.parse` is an own key and is reported as unknown.
- `parseScene` never throws for JSON data, meaning any value that `JSON.parse` can produce. Objects with accessors, proxies, and other non-JSON objects are outside this contract.
- The parser accepts already-parsed JSON. Reading and size-limiting the file is the app's job; apps should refuse files above 5 MB before calling `JSON.parse`.
- Error messages are plain English sentences that name the expected value, for example `x must be a number between 0 and 40`.
- String lengths (ids, tags, `meta.name`, `meta.source`) are counted in UTF-16 code units, as `String.prototype.length` reports them.
- A missing required value is reported at the path where the value belongs (for example `format`, `bounds.height`, `walls[0].id`), with the same message as a value of the wrong type at that path. The exception is a missing `version`, which reports `version is missing; this build reads version 1`. Only an absent key counts as missing: an optional key that is present is checked like a required one, and `null` is a wrong value.
- A value of the wrong type is reported once at its own path, and its children are not checked. For example, `walls` given as an object gives one error at `walls`, and a `null` point gives one error at `walls[0].a`. Sibling values are still checked.
- More than 16 `tags` gives one error at `walls[i].tags` or `emitters[i].tags`, and the tag items are not checked, as with the `walls` and `emitters` length limits.
- A check that depends on other values runs only when those values are valid. The degenerate-wall check needs both endpoints valid (finite and, when both bounds are valid, in range). Unknown keys are reported but do not make their object invalid for these checks. An invalid id does not take part in the duplicate-id check. A valid id does take part even when other fields of its wall or emitter are invalid, so a later entity reusing it is still reported as a duplicate.

### Canonical serialization

`serializeScene` writes `JSON.stringify(canonical, null, 2) + "\n"`, where `canonical` is built in this key order:

- root: `format`, `version`, `bounds`, `walls`, `emitters`, `start`, `meta`
- `bounds`: `width`, `height`
- wall: `id`, `a`, `b`, `tags`
- emitter: `id`, `position`, `tags`
- point: `x`, `y`
- `start`: `position`, `heading`
- `meta`: `name`, `source`

Absent optional keys are omitted. The serializer does not validate; serializing an invalid scene yields text that `parseScene` rejects.

## Ray probing

### Ray angles

- Without `fan`: ray `i` has angle `normalizeAngle(i * 2 * PI / rayCount)` for `i = 0 .. rayCount - 1`.
- With `fan` and `rayCount = 1`: the single ray points at `normalizeAngle(fan.heading)`.
- With `fan` and `rayCount > 1`: ray `i` has angle `normalizeAngle(fan.heading - spread / 2 + i * spread / (rayCount - 1))`.

### Ray/segment intersection

For ray origin `P`, unit direction `D`, and wall `A`, `B` with `E = B - A`:

- `denom = cross(D, E)`. `PARALLEL_TOLERANCE` is `1e-6`, a bound on `|sin|` of the angle between the ray and the wall (the same threshold Property 4 uses for exclusion). When `|denom| <= PARALLEL_TOLERANCE * |E|`, the ray is parallel to the wall and there is no hit. Collinear overlap is also no hit. The code compares squares (`denom * denom <= PARALLEL_TOLERANCE ** 2 * dot(E, E)`) instead of calling `Math.hypot` per wall; this changes nothing beyond last-bit rounding.
- `t = cross(A - P, E) / denom` (distance along the ray, because `|D| = 1`) and `u = cross(A - P, D) / denom` (position along the wall).
- The endpoint slack is `1e-9` m along the wall, measured in meters rather than in `u`. The wall is hit when `u` is in `[-1e-9 / |E|, 1 + 1e-9 / |E|]`, where `|E|` is the wall length in meters, and `t` is in `[tMin, remaining]`. Wall endpoints therefore count as hits.
- `tMin` is `1e-9` m for every segment, the first one included. A ray never hits a wall through its own origin: a wall that passes through the probe origin is ignored at the start of the ray, as `wallsBetween` ignores a wall whose line holds an endpoint (R6.3). The ray can still hit that wall later, for example after a reflection.
- The hit point is `P + t * D`. The slack and the parallel threshold together keep the reported point within `1e-6` m of the wall segment, for walls up to the longest a valid scene allows (about 1414 m, the bounds diagonal) and for hits up to about 2000 m along the ray (the error grows with distance along the ray).

Among all hit walls the smallest `t` wins. On an exact tie in `t` (for example two walls sharing the endpoint the ray hits; see the exact-tie example below), the wall that appears first in `scene.walls` wins, so results are deterministic.

### Normals and reflection

- The wall normal is `perp(E) / |E|`, flipped when needed so that `dot(normal, D) < 0` (it faces the incoming ray).
- The reflected direction is `R = D - 2 * dot(D, n) * n`, renormalized to unit length.
- A reflected segment ignores the wall it just left. At a corner it may hit the adjacent wall at a tiny `t`, which uses up one bounce; this is bounded by `maxBounces`.

### Bounce loop and termination

```text
remaining = maxDistance; start = origin; dir = ray direction; travelled = 0; skip = none
repeat at most maxBounces + 1 times:
  find nearest hit with t in [tMin, remaining], ignoring `skip`   (tMin = 1e-9 m on every segment)
  if none: push segment (start -> start + remaining * dir, length remaining, hit null); stop
  travelled = min(maxDistance, travelled + t)
  push segment (start -> hit point, length t, hit with distance = travelled)
  remaining = maxDistance - travelled
  if remaining <= 0 or bounces exhausted: stop
  start = hit point; dir = reflect(dir, normal); skip = hit wall
```

Each iteration either stops or consumes one bounce, so the loop runs at most `maxBounces + 1` times. Each segment is at most `remaining`, so the exact total is at most `maxDistance`.

Floating-point notes:

- `travelled + (maxDistance - travelled)` can exceed `maxDistance` by one ulp (measured: about 1.6 % of random pairs). Clamping `travelled` with `min` makes every reported hit distance satisfy `distance <= maxDistance` exactly, which is a public contract.
- A segment's `length` is the ray parameter `t` (or `remaining` for the last segment), not a value recomputed from its endpoints. Summing the lengths of up to 17 segments can still exceed `maxDistance` by a few ulps, so tests compare the sum with a relative tolerance (Property 7).

Worked example (a ray through a corner): walls `w1` from `(0, 0)` to `(10, 0)` and `w2` from `(0, 0)` to `(0, 10)`, origin `(5, 5)`, angle `-3 * PI / 4`. In exact arithmetic the ray meets both walls at `(0, 0)` with the same `t`. In floating point, `Math.sin` and `Math.cos` of this angle differ by one ulp, so `w1` wins by a last-bit smaller `t`. The first hit is `w1` at a point within `1e-6` m of `(0, 0)`, distance `5 * sqrt(2)` (within `1e-6` m), normal `(0, 1)`. With `maxBounces = 0` that is the whole result: one segment. With `maxBounces >= 1` the reflected direction is `(-1, 1) / sqrt(2)` within one ulp (angle `3 * PI / 4`). The reflected segment skips `w1`, and it touches `w2` only at a `t` of about `1e-15` (exactly `0` in exact arithmetic), which is below `tMin`, so `w2` is not hit. The second segment runs to the distance limit with `hit: null`. An exact-corner hit can therefore let a reflected ray leave a closed box. That is acceptable for stylized echoes, is rare with real coordinates, and keeps the result bounded.

Worked example (an exact tie): walls `w1` from `(10, 0)` to `(10, 5)` and `w2` from `(10, 5)` to `(10, 10)`, origin `(0, 5)`, no fan, `rayCount = 1` (angle `0`). Both walls give `t = 10` exactly (`u = 1` on `w1`, `u = 0` on `w2`), so the first hit is `w1` at `(10, 5)`, distance `10`. With the walls listed in the opposite order, the first hit is `w2`. This is the case that exercises the tie rule.

### Options validation

`probe` throws `RangeError` when `rayCount` is not an integer in `[1, 4096]`, `maxDistance` is not finite or not positive, `maxBounces` is not an integer in `[0, 16]`, `fan.heading` is not finite, or `fan.spread` is not in `(0, 2 * PI)`.

### Performance

`probe` is a straight loop over rays and walls, `O(rayCount * walls * (maxBounces + 1))`, with no per-wall allocation. A spatial index is out of scope until a measurement shows a need.

## Occlusion

`wallsBetween` counts walls that the segment `from -> to` crosses.

- The endpoints are first put in a canonical order (lexicographic by `x`, then `y`). Every computation then sees the same operands whichever order the caller used, so the result is exactly symmetric. This matters because `orient(p, q, a)` and `orient(q, p, a)` are not exact negations in floating point.
- With `o1 = orient(p, q, a)`, `o2 = orient(p, q, b)`, `o3 = orient(a, b, p)`, `o4 = orient(a, b, q)`, where `orient(u, v, w) = cross(v - u, w - u)`, a wall counts when `o3` and `o4` have strictly opposite signs (the endpoints are strictly on opposite sides of the wall's line), and `o1` and `o2` do not have the same strict sign and are not both zero (the wall touches or crosses the path's line, and is not collinear with it). The code compares signs (`Math.sign`) instead of multiplying the values, because the product of two tiny orientations can underflow to `0`.
- Consequences: an endpoint lying on a wall's line does not count that wall (R6.3). A path through a corner shared by two walls counts both, so closed rooms do not leak sound through exact corners. Collinear walls do not count.
- When `from` equals `to`, the result is `0`.

## Movement

`slideMove(scene, from, to, radius)` moves a circle of radius `r` along the displacement `d = to - from`. Each wall is treated as a capsule: the set of points within `r` of the segment, made of the segment interior band and two endpoint discs.

### Contact test

For the current position `p`, the remaining displacement `d`, and a wall `A`, `B`, let `q` be the closest point of the segment to `p` and `c = |p - q|` the clearance. When `q` is inside the segment, `c` is the perpendicular distance `s0` (below) and `p - q` is `s0` times the unit perpendicular, computed directly rather than as `p - q`: subtracting the closest point carries rounding along the wall that can swamp a clearance near `1e-9` m and flip the approach test. A wall is approached when the move goes against the outward direction: `dot(d, p - q) < -APPROACH_EPS * |d| * c`, with `APPROACH_EPS = 1e-12`. A move that is tangent within that epsilon counts as not approaching, so sliding along a wall the mover already touches does not stop on every iteration.

- **Overlap** (`c < r`): if the wall is approached, contact happens at `t = 0` with normal `(p - q) / c`. A wall that is not approached is ignored for this leg: moving along or away from it cannot cross it or reduce the clearance (moving away from an end disc with a non-negative dot product cannot reach the segment interior).
- **On the wall line** (`c < 1e-12` m): the approach test above degenerates (`c = 0`), so it is replaced: the wall is approached when `|dot(d, m)| > APPROACH_EPS * |d|`, where `m` is the wall's unit perpendicular, and the contact normal is `m` oriented against `d`. A mover on the line can slide along the wall but not cross it.
- **Interior band** (`c >= r`): with the wall's unit perpendicular `n` oriented so that `s0 = dot(p - A, n) >= 0`, and `sd = dot(d, n)`, the band is reached when `sd < -APPROACH_EPS * |d|`, at `t = max(0, (r - s0) / sd)`. The contact counts only when `t <= 1` and the contact point projects onto the segment (`u` in `[0, 1]`). Normal: `n`. The `max` matters beside a segment's end, where `c >= r` (the clearance is to the endpoint) while `s0 < r`: without the clamp `t` would be negative and still pass `t <= 1`; with it the case is a contact at `0`, which the projection test rejects, leaving the end discs to decide. The band-rounding counterexample under "Example tests" (at coordinates near 1000 m, `c` from the closest point just above `r` while `s0` was just below) is fixed by computing `c` as `s0` in the interior, as stated above.
- **End discs** (`c >= r`): for each endpoint `E`, solve `|p + t d - E| = r` for the smaller root (`a = dot(d, d)`, `b = 2 dot(p - E, d)`, `k = |p - E|^2 - r^2`; contact when `dot(d, p - E) < -APPROACH_EPS * |d| * |p - E|` and `b^2 - 4ak >= 0`, `t = max(0, 2k / (-b + sqrt(b^2 - 4ak)))`, the stable form of the smaller root, which never divides by `a`: `a` underflows to `0` for moves below about `1e-160` m), kept when `t <= 1`. Normal: `p + t d - E`, normalized. The clamp covers `k` rounding to a tiny negative value.

In the band and disc cases the approach threshold has the same purpose as in the overlap case: after a glancing contact the slide is tangent, and rounding must not turn it into a new contact at `t = 0` on every iteration, which would stall the slide.

A circle whose center passes through the segment must touch the interior band or an end disc first (the capsule is convex), so these cases find every contact. The earliest `t` over all walls wins; on a tie, the first wall in `scene.walls` wins.

### Slide loop

```text
p = from; d = to - from; waypoints = [from]
repeat at most MAX_CONTACTS (4) times:
  if d is the zero vector: stop
  find the earliest contact (t, n) over all walls
  if none: p = p + d; stop          (on the first leg, p = `to` exactly)
  t' = max(0, t - SKIN / |d|)       (SKIN = 1e-6 m; stop just short of the contact)
  p = p + t' d; waypoints.push(p)
  d = (1 - t') d
  if dot(d, n) < 0: d = d - dot(d, n) n   (drop the part of the move into the wall; keep the slide)
when the loop ends by running out of contacts, the remaining displacement is dropped
if wallsBetween(scene, from, p) > 0:
  p = the latest waypoint w with wallsBetween(scene, from, w) === 0   (from itself always qualifies)
return a new point { x: p.x, y: p.y }
```

Notes:

- Each leg is no longer than the remaining displacement, and the projection never lengthens it, so the path length, and therefore `|result - from|`, is at most `|d|` up to rounding (R11.6).
- A move that meets no wall returns `to` exactly, not `from + (to - from)`, which can differ from `to` in the last bit (R11.7).
- Every leg keeps the clearance of each wall at least `r - SKIN` once the wall is reached, so a mover that starts clear stays clear within `1e-6` m (R11.4). In a concave corner the slide bounces between the two walls; each bounce shortens the displacement, and after `MAX_CONTACTS` contacts the rest is dropped, so the mover stops in the corner.
- In exact arithmetic single legs never cross a wall. Two cases still need the final check. A slide path of several legs can bend around a wall's end so that the straight chord from `from` to the end point crosses that wall. And a mover within rounding of a wall line (clearance near `1e-12` m, or subnormal coordinates) moving almost along the wall can drift across the line within the approach epsilon. The final `wallsBetween` check catches both and steps back to the latest waypoint whose chord is clear, which keeps R11.3 true by construction; with no contact the only waypoint is `from`. It costs one `wallsBetween` call per move, plus at most `MAX_CONTACTS` more in those rare cases. When no wall comes within `radius` of the straight path, the check passes and the result is `to` exactly (R11.7).
- Rounding tolerance for R11.5: the approach epsilon lets a tangent move reduce the clearance of an overlapped wall by at most `APPROACH_EPS * |d|`, which is below `1e-9` m for any move within the bounds (`|d|` up to about 1414 m).
- Cost: `O(MAX_CONTACTS * walls)` plus one `wallsBetween`, with no per-wall allocation. Apps call it once per mover per simulation step.

## Spatial mapping

All formulas are stylized and tunable (ADR-0001). Let `d` be the distance, `b` the relative bearing, and `w` the number of occluding walls.

| Output | Formula |
| --- | --- |
| `distance` | `hypot(point - listener.position)` |
| `bearing` | `relativeBearing(listener, point)`; `0` when `d = 0` |
| `pan` | `0` when `b` is `0` or `PI`; otherwise `sin(b)` |
| `gain` | `maxGain * (refDistance / max(d, refDistance)) ^ rolloff * wallGain ^ w` |
| `lowpassHz` | `max(minLowpassHz, maxLowpassHz * wallLowpassFactor ^ w * (abs(b) > PI / 2 ? rearLowpassFactor : 1))` |
| `delaySeconds` | `min(maxDelaySeconds, d * delayPerMeter)` |
| `pitchRatio` | `max(pitchFar, pitchNear + (pitchFar - pitchNear) * min(1, d / pitchDistance))` |

`pan` is set to exactly `0` at `0` and `PI` because `Math.sin(Math.PI)` is about `1.2e-16`. For every other normalized bearing, `Math.sin` has the correct sign.

The `max` keeps `pitchRatio` in `[pitchFar, pitchNear]`, because for extreme ratios such as `pitchNear = 1e17, pitchFar = 1` rounding can push the interpolation below `pitchFar` (to `0` in that case).

`DEFAULT_TUNING`:

| Field | Value | Why |
| --- | --- | --- |
| `maxGain` | `0.8` | Headroom below full scale |
| `refDistance` | `1` | Full gain within arm's reach |
| `rolloff` | `1` | Inverse-distance loudness |
| `wallGain` | `0.4` | Each wall about -8 dB, clearly audible |
| `maxLowpassHz` | `20000` | Open path is unfiltered |
| `minLowpassHz` | `300` | Muffled but still audible |
| `wallLowpassFactor` | `0.2` | One wall drops the cutoff to 4 kHz |
| `rearLowpassFactor` | `0.6` | Behind sounds slightly duller (concept review F4) |
| `delayPerMeter` | `0.03` | About five times the physical round trip, so echoes are heard as echoes (F3) |
| `maxDelaySeconds` | `1.2` | Caps delay for far hits |
| `pitchNear` | `1.5` | Near hits sound higher, like a parking sensor |
| `pitchFar` | `0.75` | |
| `pitchDistance` | `20` | Pitch stops falling beyond 20 m |

`createTuning(overrides)` merges overrides into `DEFAULT_TUNING`, checks each field against the ranges in the `Tuning` TSDoc (all finite), checks `minLowpassHz <= maxLowpassHz` and `pitchFar <= pitchNear`, and returns a frozen object. It throws `RangeError` naming the field.

An override key that is not a `Tuning` field also throws `RangeError` naming the key, as `parseScene` reports unknown keys, so that a typo such as `maxgain` on a hearing-safety field is never silently ignored. Only own enumerable string keys of `overrides` are checked; inherited keys are ignored. A known key given as `undefined` is not treated as absent: it replaces the default and fails the finiteness check (`got undefined`).

## Audio adapter

### Graph

```text
voice: AudioBufferSourceNode -> BiquadFilterNode (lowpass) -> GainNode -> PannerNode (HRTF) -> master
master: GainNode (masterGain) -> DynamicsCompressorNode (limiter) -> GainNode (output trim, 0.5) -> destination
```

- Panner: `panningModel = "HRTF"`, `distanceModel = "linear"`, `rolloffFactor = 0`. Distance loudness comes from the cue gain only, so the browser does not attenuate a second time.
- Limiter: `threshold = -6 dB`, `knee = 0`, `ratio = 20`, `attack = 0.003 s`, `release = 0.25 s`.
- Makeup gain: the Web Audio specification makes `DynamicsCompressorNode` apply an automatic makeup gain of `(1 / curve(1.0)) ^ 0.6`. With the settings above, `curve(0 dBFS) = -6 + 6 / 20 = -5.7 dB`, so the makeup is `0.6 * 5.7 = +3.42 dB`. Above the threshold the curve is `-6 + (input + 6) / 20` dB. Sixteen full-scale voices in phase sum to `20 * log10(16)`, about +24.1 dBFS, and to about +22.1 dBFS after the default `masterGain` of 0.8. The compressor alone would therefore output about -2.3 dBFS for a 0 dBFS input and about -1.1 dBFS for the +24.1 dBFS worst case (`-6 + 30.1 / 20 + 3.42`), and transients inside the 3 ms attack window pass with the +3.4 dB boost.
- Output trim: a fixed `GainNode` of `0.5` (-6.02 dB) after the limiter cancels the makeup and adds headroom. The steady-state level becomes about -8.3 dBFS for a 0 dBFS input, about -7.2 dBFS for +22.1 dBFS (16 voices at the default `masterGain`), and about -7.1 dBFS for +24.1 dBFS (16 voices at `masterGain = 1`). The steady-state ceiling is therefore about -7.1 dBFS, which leaves about 7 dB of headroom below full scale for transients. The trim is a constant, not an option. `masterGain` (at most 1) scales the input to the limiter and can only lower these levels.
- The bound holds per engine. Two engines on one context sum after their own limiters, so apps use one engine per context. The bound also assumes buffer sample values in `[-1, 1]`; sample values above 1.0 in an `AudioBuffer` are the app's responsibility. The limiter is not a brick wall: a very loud sum can still overshoot inside the attack window, so the level is checked with a meter (manual checklist).
- One-shot: start time `currentTime + cue.delaySeconds`, `playbackRate = cue.pitchRatio`, gain `cue.gain`, filter frequency `cue.lowpassHz`. The voice is released on the source's `ended` event.
- Loop: `loop = true`, started immediately. `updateLoop` ramps gain and filter with `setTargetAtTime` (time constant 0.05 s) to avoid clicks, and moves the panner.
- Master gain: `options.masterGain` and `setMasterGain` share one internal check (`assertMasterGain`): the value is of type number and in `[0, 1]`, otherwise `RangeError` naming the argument. `setMasterGain` checks first, then calls `master.gain.setTargetAtTime(gain, currentTime, 0.05)`, the same ramp as loop updates, so a volume change does not click. It is a no-op after dispose. A stream of calls (a slider being dragged) just retargets the ramp.
- `setListener` writes `positionX/Y/Z` and `forwardX/Y/Z`, `upX/Y/Z` from `audio-space.ts`, using `setValueAtTime` when `AudioParam`s are available and the legacy `setPosition` and `setOrientation` otherwise (Firefox).
- `createAudioEngine` creates a context (unless one is passed) and calls `resume()`. The TSDoc states that it must run inside a user gesture handler.

### Voice pool policy (`voice-pool.ts`)

The pool holds `maxVoices` slots. Each busy slot records its kind (`oneShot` or `loop`) and a monotonically increasing start sequence number.

1. A request takes a free slot when one exists.
2. Otherwise it steals the busy one-shot with the lowest sequence number (the oldest). The stolen source is stopped and disconnected.
3. Loops are never stolen. When every slot is a loop, the request is refused: `playOneShot` and `startLoop` return `false`.

Example: with 16 slots, 10 loops, and 6 one-shots playing, a 17th sound steals the oldest of the 6 one-shots. With 16 loops playing, a one-shot is refused.

`startLoop` with an id that is already playing updates it instead of starting a second voice.

### Coordinate mapping (`audio-space.ts`)

```ts
toAudioPosition(p: Vec2): { x: number; y: number; z: number }   // (p.x, 0, p.y)
listenerOrientation(heading: number): { forward: Vec3; up: Vec3 } // ((cos h, 0, sin h), (0, 1, 0))
```

### Input validation

Every engine method validates its arguments before it writes an `AudioParam`, calls the legacy listener API, creates a node, or asks the pool for a slot, so a bad call never changes audio state and never steals or claims a voice. A failure throws `RangeError` naming the argument and its unit.

- `setListener`: the shared listener check (see "Error handling"): `listener.position` has finite `x` and `y`, and `listener.heading` is finite.
- `playOneShot`, `startLoop`, `updateLoop`: `position` has finite `x` and `y`, and the cue passes one shared rule: `gain` is of type number and in `[0, 1]`, `lowpassHz` and `pitchRatio` are finite and `> 0`, and `delaySeconds` is finite and `>= 0`. `startLoop` and `updateLoop` check `delaySeconds` too, even though loops ignore it, so one cue rule applies everywhere.
- Float32 range: Web Audio params are 32-bit floats, so every position coordinate, heading, and cue field the engine writes must also satisfy `Number.isFinite(Math.fround(v))`. A value such as `1e39` is a finite double but becomes `Infinity` as a float32; it throws `RangeError` naming the field.

Order: a call that fails validation never steals or claims a voice. When a valid call steals a voice, the engine builds the new voice's nodes first and only then silences the stolen voice, so the stolen voice stops only once its replacement is ready.

Why: `SpatialCue` is a public type, so an app can build a cue by hand instead of calling `spatialize`. The level analysis under "Graph" assumes every voice gain is at most 1; an unbounded gain would void the limiter headroom (hearing safety). A `gain` that is not a number (for example the string `"0.5"`) could pass a numeric range comparison through coercion, so its type is checked. Non-finite values would otherwise surface as an unnamed `TypeError` from Web Audio, possibly after a partial write. Per the error table, these are programmer errors. Calls after `dispose` stay no-ops and are not validated.

### Dispose

`dispose` stops every source, disconnects every node it created, and closes the context only if the engine created it. When the engine's own context is already closed, `dispose` resolves and does not reject. Calls after dispose are no-ops.

## Sonar renderer

### Timing model (`sonar-schedule.ts`)

For a pulse started at time `t0` (seconds, from `performance.now() / 1000`):

- ring radius at time `t`: `pulseSpeed * (t - t0)` meters, clamped at `0` for `t < t0`.
- reveal time of a hit at distance `d`: `t0 + d / pulseSpeed`.
- opacity at time `t`: `0` before reveal, `1` for `holdSeconds` after reveal, then a linear fade to `0` over `fadeSeconds`. Always in `[0, 1]`. With `fadeSeconds = 0`, opacity drops to `0` right after the hold.
- pulse end: `t0 + maxHitDistance / pulseSpeed + holdSeconds + fadeSeconds`, where `maxHitDistance` is the largest first-hit distance (or the ring's maximum visible radius when no ray hit). Finished pulses are removed in the next frame, so memory stays bounded.

Only first hits are drawn. Bounced segments are for audio echoes, not visuals.

### Drawing

- Background: the canvas is cleared to transparent each frame; the app styles the page background.
- Ring: a thin circle stroked at the current radius, fading as it grows.
- Hit points: small dots at their reveal opacity.
- Wall trails: for rays `i` and `i + 1` (and the last and first ray in a full circle) whose first hits are on the same wall, a line joins the two points at the lower of their two opacities. The rule for which hits join is the pure internal helper `trailPairs` in `sonar-schedule.ts`, which the renderer uses: adjacent rays whose first hits are on the same wall join; a ray with no hit breaks the trail; a hit on a different wall breaks it; in a closed circle (`raysCloseCircle`) the last and first rays join; in a fan they do not.
- Direction cues: an arc on the canvas edge centered on the screen direction of the bearing, with alpha equal to `strength`.

### View transform (`view.ts`)

For a listener `L` with heading `h`, a point `p`, and `v = p - L.position`:

- forward component `f = dot(v, (cos h, sin h))`; right component `r = dot(v, (-sin h, cos h))`.
- screen point: `(cx + r * pixelsPerMeter, cy - f * pixelsPerMeter)`, where `(cx, cy)` is the canvas center.
- edge cue: the screen direction of relative bearing `b` is `(sin b, -cos b)`; the arc is placed where that direction from the center meets the canvas border.

So "ahead" is up and "right" (positive bearing, positive pan) is right on screen.

### Reduced motion

When `reducedMotion` is true, the ring is not drawn and `fadeSeconds` is halved. Hit points still appear at their reveal time, because the reveal carries the information.

### Pulse validation

`pulse(result)` throws `RangeError` when `result.origin` is not finite, or when any hit distance is not a finite number `>= 0` meters. A non-finite distance would give a non-finite pulse end time, so the pulse would never finish; the check keeps the pulse list bounded (R9.7). `setView` uses the shared listener check (see "Error handling").

### Lifecycle

`start` requests animation frames until `stop`. `stop` cancels the pending frame and keeps the last drawn frame visible on the canvas. `dispose` stops, clears pulses and cues, clears the canvas, and ignores later calls.

## Error handling

| Situation | Behavior |
| --- | --- |
| Invalid scene data (untrusted) | `parseScene` returns `ok: false` with errors; never throws for JSON data (values `JSON.parse` can produce). Accessors, proxies, and other non-JSON objects are outside the contract. |
| Invalid arguments from app code (programmer error) | `RangeError` with a message naming the argument |
| Arguments to `worldToScreen`, `revealTime`, `hitOpacity` | Not validated (pure math helpers). TSDoc states the preconditions; outside them the result is unspecified. |
| Audio refused by the pool | `playOneShot` and `startLoop` return `false` |
| Calls after `dispose` | No-ops |

Listener arguments are checked by one shared internal check in `geometry.ts`, used by `spatialize` and `relativeBearing`, the audio engine's `setListener`, and the renderer's `setView`. It checks that `listener.position` has finite `x` and `y` and that `listener.heading` is finite, with one message style: `listener.position must have finite x and y in meters, got (<x>, <y>)` and `listener.heading must be a finite angle in radians, got <value>`. The audio engine applies the float32 rule on top of it.

## Correctness properties

Each property gets exactly one property test, tagged `// core-sdk Property N: <name>`. Runs use the fast-check default (100) unless stated.

### Shared generator rules

- Scenes: bounds in `[1, 1000]`; coordinates finite and inside bounds; walls at least `SCENE_LIMITS.minWallLength` (0.001 m) long; up to 20 walls and 10 emitters per scene (enough for coverage, fast to run). The edge-case scene generator includes short walls, `[0.001, 0.01]` m long, at large coordinates (near 1000 m).
- Angles: any finite double for normalization tests; `[-PI, PI]` and a few multiples of `2 * PI` elsewhere. This includes listener headings: Properties 10 to 13 draw headings from `[-PI, PI]` mixed with a few multiples of `2 * PI` added to such headings.
- Probe options: `maxDistance` in `[0.1, 2000]` m, `rayCount` in `[1, 64]`, `maxBounces` in `[0, 16]`.
- Probe edge cases: the probe edge-case generator includes grazing rays (`|sin|` of the angle between ray and wall just above `1e-6`) and rays aimed just past the endpoints of long walls (up to about 1414 m, the bounds diagonal). Grazing rays cross the wall line anywhere along the wall, and also, in a large share of cases, exactly at a wall end or within about `1e-9` m past it (the endpoint slack), where the tolerances matter most. Grazing-ray origins may lie up to about 1500 m outside the scene bounds, because `probe` accepts any finite origin; Property 4 still uses origins inside bounds. The review counterexamples are fixed regression examples (see "Example tests").
- Near-degenerate cases are filtered with `fc.pre` only where a property says so, and the filter tolerance is stated.
- Generators never produce `-0` for coordinates unless the property is about it.

### Property 1: angle normalization

For every finite `x`, `r = normalizeAngle(x)` satisfies `-PI < r <= PI`, `r` is not `-0`, and `x - r` is an integer multiple of `TWO_PI` within `8 * Number.EPSILON * (|x| + PI)`. The generator mixes all finite doubles, values in `[-100, 100]`, and the constants `0`, `PI`, `-PI`, `3 * PI`, and `-3 * PI`.

_Requirements: R2.3_

### Property 2: scene round trip

For every valid scene `s` (built by the scene generator, with normalized heading), `parseScene(JSON.parse(serializeScene(s)))` is `ok` and its scene deep-equals `s`.

_Requirements: R3.1, R3.15, R4.1, R4.2, R4.3_

### Property 3: invalid scenes are rejected

For every valid scene with exactly one injected violation (chosen from: unknown key, wrong format, wrong version, out-of-range coordinate, non-finite number, degenerate wall, duplicate id, over-long id, over-long tag, too many tags, bad meta key), `parseScene` returns `ok: false`, the result has no `scene` field, and some error's path equals the injected path.

_Requirements: R3.2 to R3.14_

### Property 4: oracle agreement for first hits

For every scene, origin inside bounds, and ray, the first hit equals the brute-force nearest intersection with `t >= 1e-9` m (R5.4) over all walls, computed by an independent oracle in the test file. The oracle solves the 2x2 system `P + tD = A + u(B - A)` with Cramer's rule written separately from `geometry.ts`. Both are `null`, or both report the same wall (or walls tied within `1e-9` m) and distances within `1e-6` m. A ray whose oracle nearest candidate has `u` within `1e-6` of `0` or `1`, or is within `1e-6` of parallel (`|sin|` of the angle between the ray and the wall), is excluded individually; the other rays of the same case are still checked. A case whose rays are all excluded makes no assertion and is skipped.

_Requirements: R5.2, R5.3, R5.4_

### Property 5: hits lie on walls

For every probe of a valid scene, every hit point is within `1e-6` m of its wall segment, and every hit distance is in `[0, maxDistance]` exactly, with no tolerance (the implementation clamps, see "Bounce loop and termination").

_Requirements: R5.3, R5.6_

### Property 6: reflection law

For every probe with `maxBounces >= 1`, at each hit followed by another segment, the outgoing direction equals `D - 2 * dot(D, n) * n` within `1e-6`, where `D` is the incoming unit direction and `n` the hit normal. Equivalently, the angles of incidence and reflection are equal. Segments shorter than `1e-6` m are skipped when deriving directions. In addition, for every segment after the first that is at least that minimum direction length, the normal of the hit that ends the segment faces the incoming ray: `dot(n, D) < 0`, where `D` is the segment's own unit direction.

_Requirements: R5.5_

### Property 7: bounded termination

For every valid scene, origin, and options with `maxBounces` in `[0, 16]`, every ray has at most `maxBounces + 1` segments, and the sum of its segment lengths is at most `maxDistance * (1 + 1e-12)`. So that the sum describes the real path, the segments must also connect (the first starts at the origin, and each later one starts exactly where the previous one ended) and each `length` equals `|end - start|` within `1e-9` m. The tolerance is relative because the summation error grows with `maxDistance`; `1e-12` covers 17 additions with a large margin. The generator deliberately includes parallel walls, closed boxes, rays aimed at wall endpoints and shared corners, and origins on a wall.

_Requirements: R5.6_

### Property 8: finite output

For every valid input, every number in the results of `probe`, `wallsBetween`, and `spatialize` is finite. The test is created with probing (group 3) and extended to `spatialize` (group 4).

_Requirements: R5.9, R7.8_

### Property 9: occlusion symmetry

For every scene and points `a`, `b`, `wallsBetween(scene, a, b) === wallsBetween(scene, b, a)`. No tolerance and no filtering.

_Requirements: R6.2_

### Property 10: gain bounds

For every tuning from `createTuning` with generated valid overrides, listener, point, and wall count in `[0, 50]`, the gain is in `[0, tuning.maxGain]` and `tuning.maxGain <= 1`.

_Requirements: R7.3_

### Property 11: mapping monotonicity

For every tuning, listener, bearing, distances `d1 <= d2`, and wall counts `w1 <= w2`, the cue at `(d2, w2)` has gain, low-pass cutoff, and pitch ratio no greater than the cue at `(d1, w1)`, and delay no smaller. Points are placed along one bearing from the listener so that only distance changes.

Floating-point rules, so that the property holds exactly rather than by luck:

- The generated bearing keeps `abs(abs(bearing) - PI / 2) >= 1e-6`. Placing a point and recomputing `p - L` adds rounding of about `1e-13` m at 1000 m coordinates, which could move a bearing generated exactly at `PI / 2` to the other side of the rear-dulling boundary.
- Generated distances are at least `1e-3` m, so that rounding cannot move the recomputed bearing by more than about `1e-10` rad.
- The two cues are ordered by the `distance` that `spatialize` returns, not by the generated `d1` and `d2`, because `hypot` can swap two distances that differ by a few ulps. Gain, delay, and pitch are functions of that returned distance, and the cutoff depends only on the side of the boundary and on `w`.

_Requirements: R7.4_

### Property 12: no channel inversion

For every listener heading and point, the pan is positive when the relative bearing is in `(0, PI)`, negative when it is in `(-PI, 0)`, and exactly `0` when it is `0` or `PI`. The generator includes points exactly ahead and exactly behind (`bearing` `0` and `PI` after normalization).

_Requirements: R7.5_

### Property 13: rigid-motion invariance

For every scene, listener, and rigid motion (rotation in `[-PI, PI]`, translation up to 1000 m), distances from `spatialize` are unchanged within `1e-6` m, relative bearings within `1e-6` rad (compared as angles, modulo `2 * PI`), gains within `1e-9`, and first-hit distances from a fan probe whose heading rotates with the scene within `1e-6` m. Points closer than 1 mm to the listener are filtered (their bearing is ill-conditioned), and near-endpoint and near-parallel rays are filtered as in Property 4, judged in both the original and the moved configuration. A ray whose oracle nearest candidate has `t` below `1e-6` m in either configuration (the ray starts on, or within rounding of, a wall) is also excluded. Transformed scenes are used directly, without `parseScene`, because they may leave the original bounds.

_Requirements: R7.7, R5.4_

### Property 14: audio boundary keeps sides

For every heading `h` and point `p` with relative bearing not `0` or `PI`, the dot product of the audio-space vector `toAudioPosition(p) - toAudioPosition(L)` with the audio right vector `forward x up` has the same sign as the pan. This guards against a left/right inversion at the Web Audio boundary. Points closer than `1e-150` m to the listener are excluded, because a subnormal offset can underflow the dot product to `0` while `pan` stays nonzero; this is a floating-point limit, not a side inversion. Cases with `|sin(bearing)| < 1e-9` are also filtered: near `0` and `PI`, rounding in the audio-space vectors can give a zero dot product while `pan` is a tiny nonzero value. The filter keeps only bearings where the sign of the dot product is well defined.

_Requirements: R8.4, R7.5_

### Property 15: movement never tunnels

For every valid scene, `from` and `to` inside the bounds, and radius in `[0.05, 2]` m, `r = slideMove(scene, from, to, radius)` satisfies `wallsBetween(scene, from, r) === 0`. In addition, when `from` is at least `radius` from every wall segment, `r` is at least `radius - 1e-6` m from every wall segment. Clearance is measured by a point-to-segment distance written in the test file, independently of `movement.ts`. The generator mixes free targets, targets aimed straight at, diagonally into, and just past the ends of walls, targets beyond a wall (so that the straight path crosses it), and `from` points inside a closed box and in concave corners, with displacements from `0` to the bounds diagonal. The property uses no `fc.pre`; the generator only rejects walls that clamping into the bounds made shorter than the minimum length.

_Requirements: R11.2, R11.3, R11.4, R11.9_

### Property 16: movement is bounded and exact when free

For every case of the Property 15 generator, `|r - from| <= |to - from| * (1 + 1e-12) + 1e-12` m. When the segment from `from` to `to` keeps a distance of at least `radius + 1e-6` m from every wall segment (segment-to-segment distance, computed in the test file), `r` equals `to` exactly (`r.x === to.x && r.y === to.y`).

_Requirements: R11.6, R11.7_

## Example tests

| Module | Cases |
| --- | --- |
| scene format | The product brief sample parses; each error message is readable; a missing `version` gives `version is missing; this build reads version 1`; `walls` over the limit gives one error; at most 50 errors; `-0` becomes `0`; `__proto__` key is rejected; an unknown key with a non-identifier name (for example `a b`) is reported at a bracket-form path (`["a b"]`) |
| probe | The corner example above; the exact-tie example in both wall orders; a ray along a wall (parallel, no hit); origin on a wall: the wall through the origin is ignored at the start of the ray and the rays see the other walls; a closed box with `maxBounces = 16`; fan angles for `rayCount = 1` and `rayCount = 3`; review counterexample 1: a long wall from `(0, 0)` to `(1000, 1000)` and a ray from `(1000, 0)` aimed at `u = 1 + 9e-10`, which must miss or hit within `1e-6` m of the segment; review counterexample 2: a grazing ray at about `2.5e-9` rad against a slanted wall, with `t` about 1463 m, which is treated as parallel (no hit) |
| occlusion | Through a shared corner counts 2; endpoint on a wall's line counts 0; `from === to` gives 0 |
| movement | A diagonal move into a long straight wall slides along it (the result is on the starting side, at clearance `radius` within `1e-6` m, and moved along the wall); a move into a concave corner stops in the corner; a move that grazes a wall's end slides around the end disc and continues; `from === to` returns `to`; a mover that starts overlapping a wall can move away from it and along it but not toward it (clearance does not drop by more than `1e-9` m); a mover exactly on a wall line can slide along it but not cross it; a long slide that would wrap around a wall's end returns a waypoint whose chord crosses no wall; the two near-line drift counterexamples from the stress run (seeds `-904564080` and `82195878`) end with `wallsBetween` `0`; a free move of `1e-165` m far from a wall returns `to` exactly (review counterexample for the disc root); the band-rounding counterexample (one wall from `(985.3469512146396, 999.996345490216)` to `(0, 0)`, from `(881.5656138343135, 894.6008273139703)` to `(985.362011423349, 999.9999999999987)`, radius `0.05`, bounds `985.362011423349 x 999.9999999999987`) keeps clearance `>= 0.05 - 1e-6`; `RangeError` for a non-finite point and for `radius` `0`, `0.0009`, `NaN`, and `Infinity`; `radius` `0.001` is accepted |
| spatial | `createTuning` rejects each out-of-range field; behind the listener lowers the cutoff |
| voice pool | 17th sound steals the oldest one-shot; all loops refuses; a released slot is reused |
| audio space | Heading north: an emitter to the east has positive audio `x` relative to the listener |
| audio engine | Invalid options (`masterGain` outside `[0, 1]` or `NaN`, `maxVoices` not an integer >= 1) throw `RangeError`; `assertMasterGain` accepts `0` and `1` and rejects `-0.0001`, `1.0001`, `NaN`, and the string `"0.5"`; a cue from `spatialize` passes the cue check, and each invalid cue field throws `RangeError` naming the field; cue fields that are finite doubles but out of float32 range (for example `1e39`) and a `gain` that is not of type number throw `RangeError` |
| sonar schedule | Reveal time equals distance / speed; opacity stays in `[0, 1]`; the pulse end time; trail pairs: adjacent hits on the same wall join, a missed ray breaks the trail, a different wall breaks it, a closed circle joins the last and first rays, a fan does not |
| view | Ahead maps up; positive bearing maps right; the edge cue for bearing `PI / 2` is on the right border |

## Manual checklists

Browser behavior is checked by hand, per `testing.md`, in the latest Chrome, Edge, and Firefox.

The Audio checklist can be run on the manual check page in `packages/core/demo/`, which the owner starts with `pnpm --filter @jltnoorg/echocore demo`. The page is dev-only and never published. It imports the core only through `src/index.ts`, synthesizes its sounds, and starts audio only from a user gesture. Both checklists are run during the EchoCrypt integration, where the Canvas checklist uses the app's renderer.

### Audio

- [ ] No audio and no `AudioContext` warning before the first click or key press.
- [ ] Facing north, an emitter to the east is heard on the right; after turning 180 degrees it is on the left.
- [ ] An emitter behind one wall sounds quieter and duller than with a clear path.
- [ ] Twenty one-shots fired at once play without glitches, and a level meter on the destination shows peaks below -1 dBFS and a steady level near -7 dBFS or lower (the steady-state ceiling is about -7.1 dBFS, see "Graph").
- [ ] Sixteen loops plus one one-shot: the one-shot is refused, loops keep playing.
- [ ] A cue or position outside the 32-bit float range (for example `lowpassHz: 1e39`) throws `RangeError`, and the sounds already playing keep playing.
- [ ] Dragging the master volume slider (`setMasterGain`) while sounds play changes the level smoothly, with no clicks, and `0` silences the output.
- [ ] `dispose` silences everything; the browser's media indicator turns off when the engine created the context.

### Canvas

- [ ] A pulse ring expands from the listener; each hit point appears when the ring reaches it, then fades.
- [ ] A wall hit by several adjacent rays shows a connected outline.
- [ ] Turning the listener rotates the view so the heading stays up; a wall on the right stays on the right.
- [ ] A direction cue for bearing `PI / 2` appears on the right edge.
- [ ] With reduced motion enabled in the OS, no ring is drawn but hit points still appear.
- [ ] After `stop`, the performance profiler shows no animation frames from the renderer.

## Testing strategy

- Pure modules: one property test per property above (`*.property.test.ts`) and the example tests (`*.test.ts`) in `packages/core/test/`.
- Adapters: no large browser mocks. Their pure helpers (`voice-pool.ts`, `audio-space.ts`, `sonar-schedule.ts`, `view.ts`) are tested; the adapters themselves are covered by the manual checklists.
- The manual check page in `packages/core/demo/` has no automated tests. It exists so the manual checklists can be run.
- A failing property records its seed and counterexample in the task report, and the counterexample becomes a fixed example test after the fix.

## Releasing

`.github/workflows/publish.yml` runs on a pushed tag `core-v<version>` (R1.9).

- Permissions: `contents: read` and `id-token: write` (OIDC for npm trusted publishing). The job runs in a GitHub environment named `npm`, which the owner can protect with required reviewers.
- Steps: checkout, pnpm, Node 24 with `check-latest`, a step that fails when npm is older than 11.5.1 (the minimum for trusted publishing), `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm --filter @jltnoorg/echocore pack --dry-run`, a version check, then `npm publish` in `packages/core`. Prerelease versions are not supported: they would be published under the `latest` dist-tag.
- Version check: the tag without its `core-v` prefix must equal `packages/core/package.json` `version`; otherwise the job fails before publishing.
- `npm publish` runs `prepack`, which rebuilds `dist`. The core has no dependencies, so no `workspace:` protocol needs rewriting. Provenance is attached automatically for a public package published from a public repository through trusted publishing.
- One-time setup and the release steps for the owner are in [`docs/releasing.md`](../../../docs/releasing.md): the first version is published by hand, because a trusted publisher can only be added to an existing package, and the first CI publish must follow within 2 days of adding the trusted publisher.

CI (`ci.yml`) cancels an in-progress run when a newer commit arrives on the same ref (`concurrency`) and has a job timeout.

## Traceability

| Requirement | Covered by |
| --- | --- |
| R1 | CI on every pull request: `pnpm typecheck`, `pnpm test`, `pnpm build`, and `pnpm --filter @jltnoorg/echocore pack --dry-run`; review of `package.json` (`exports`, top-level `types`, `files`, `prepack`); review of `publish.yml` and the first tag-triggered release for R1.9 |
| R2 | Property 1; Property 12; Property 13; type definitions; review of vocabulary |
| R3 | Properties 2 and 3; scene format example tests |
| R4 | Property 2 |
| R5 | Properties 4, 5, 6, 7, 8, 13; probe example tests |
| R6 | Property 9; occlusion example tests |
| R7 | Properties 8, 10, 11, 12, 13; spatial example tests |
| R8 | Property 14; voice pool, audio space, and audio engine example tests (including `assertMasterGain` for R8.10); audio checklist |
| R9 | Sonar schedule (including trail pairs) and view example tests; review of the `index.ts` exports for R9.8; canvas checklist |
| R10 | Review: exports, TSDoc, README "hello echo" example |
| R11 | Properties 15 and 16; movement example tests |
