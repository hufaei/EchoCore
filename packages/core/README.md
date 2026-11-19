# @jltnoorg/echocore

`@jltnoorg/echocore` is a zero-dependency TypeScript SDK for spatial sound in the browser. It models walls, emitters (sound sources), and one listener in a 2D world, and provides three things on top of them: 2D acoustic ray probing, binaural audio through the browser's Web Audio HRTF panner, and echolocation-style sonar rendering on a `<canvas>`. Distances, bearings, and occlusion are computed from true geometry; the mapping from that geometry to sound is stylized and tunable, and does not model real acoustics ([ADR-0001](https://github.com/hufaei/EchoCore/blob/main/docs/adr/0001-stylized-acoustics-on-true-geometry.md)).

## Install

```sh
npm install @jltnoorg/echocore
# or
pnpm add @jltnoorg/echocore
```

The package is ESM only and ships TypeScript declarations. Its runtime is the browser. The pure functions (scene parsing, probing, occlusion, spatial mapping) use no DOM or Web Audio types and also run in Node, which is how the tests run them.

## Concepts

- **Wall**: a static line segment with an `id` and endpoints `a` and `b`. Walls reflect rays and occlude sound.
- **Emitter**: a sound source with an `id` and a `position`.
- **Listener**: a `position` and a `heading`. It is a plain value, not part of the scene; a scene can suggest one as `start`.
- **Scene**: `version`, `bounds`, `walls`, `emitters`, and optional `start` and `meta`. Walls and emitters may carry opaque `tags`, which the core stores and returns but never interprets.
- **`.echocore.json`**: the versioned file format for a scene (`"format": "echocore-scene"`, `"version": 1`). Treat every file as untrusted input. `parseScene` validates already-parsed JSON and never throws for JSON data, meaning any value `JSON.parse` can return (objects with getters or proxies are outside that promise). It returns either a fresh scene or a list of plain-English errors, never a partial scene. Each error has a `path` such as `walls[3].b.x`; a key that is not a plain identifier appears in bracket form, for example `walls[0]["b.x"]`. Refuse files above 5 MB before calling `JSON.parse`. `serializeScene` writes canonical text that `parseScene` reads back for any valid scene.
- **Probe result**: `probe` casts rays from a point and reports, per ray, the first wall hit and the path of optional reflections. A wall that passes through the probe origin is not hit at the start of a ray, the same way `wallsBetween` ignores a wall whose line holds an endpoint; a reflected ray can still hit it later.
- **Spatial cue**: `spatialize` turns a listener, a point, and a count of occluding walls (from `wallsBetween`) into distance, bearing, pan, gain, low-pass cutoff, echo delay, and pitch.
- **Tuning**: the knobs of that mapping. Use `DEFAULT_TUNING`, or `createTuning(overrides)`, which checks every range and throws `RangeError` on an unknown or out-of-range field.

## Coordinate convention

- Lengths are in meters. `x` grows east (right) and `y` grows south (down), matching canvas space.
- Angles are radians measured from `+x` toward `+y` (clockwise on screen), so `Math.atan2(dy, dx)` is a world angle. Every angle the core returns is normalized to `(-PI, PI]`; `normalizeAngle` does the same for your own values.
- A listener's forward vector is `(cos heading, sin heading)`. Facing east is `0`, south is `PI / 2`, and north is `-PI / 2`.
- A relative bearing is the point's world angle minus the listener heading, normalized. Positive means the point is on the listener's right, and a positive pan means right.
- The audio engine and the sonar renderer take these world coordinates directly. The engine converts them to Web Audio space itself, so east stays on the right for a listener facing north.

## Hello echo

This example parses a scene, probes it from the listener, and spatializes one emitter. It uses only the pure functions, so it runs in Node as well as in the browser.

```js
import { parseScene, probe, spatialize, wallsBetween } from '@jltnoorg/echocore';

// A 20 m x 10 m scene. Bounds are not walls, so only w-mid returns an echo.
const text = `{
  "format": "echocore-scene",
  "version": 1,
  "bounds": { "width": 20, "height": 10 },
  "walls": [{ "id": "w-mid", "a": { "x": 6, "y": 2 }, "b": { "x": 6, "y": 8 } }],
  "emitters": [{ "id": "e-1", "position": { "x": 10, "y": 5 } }],
  "start": { "position": { "x": 2, "y": 5 }, "heading": -1.5707963267948966 }
}`;

const result = parseScene(JSON.parse(text)); // never throws for JSON data
if (!result.ok) {
  for (const e of result.errors) console.error(`${e.path || '(root)'}: ${e.message}`);
  throw new Error('invalid scene');
}
const { scene } = result;
const listener = scene.start ?? { position: { x: 2, y: 5 }, heading: -Math.PI / 2 };

const { rays } = probe(scene, listener.position, { rayCount: 4, maxDistance: 30 });
for (const ray of rays) {
  console.log(ray.angle.toFixed(2), ray.hit ? `${ray.hit.wallId} at ${ray.hit.distance} m` : 'no hit');
}

const emitter = scene.emitters[0];
const walls = wallsBetween(scene, listener.position, emitter.position);
const cue = spatialize(listener, emitter.position, walls);
console.log({ walls, bearing: cue.bearing.toFixed(2), pan: cue.pan, gain: cue.gain.toFixed(3), lowpassHz: cue.lowpassHz });
```

Output:

```text
0.00 w-mid at 4 m
1.57 no hit
3.14 no hit
-1.57 no hit
{ walls: 1, bearing: '1.57', pan: 1, gain: '0.040', lowpassHz: 4000 }
```

Ray angles are world angles: ray 0 points east, which is this listener's right. `probe` takes only an origin and ignores the listener's heading unless you pass `fan: { heading, spread }` to aim the rays.

The listener faces north, so the emitter to the east has bearing `PI / 2` and pan `1` (fully right). The wall between them lowers the gain and the cutoff. With `"version": 2` and an emitter at `x = 40`, the same code prints these errors and then throws:

```text
version: unsupported version 2; this build reads version 1
emitters[0].position.x: x must be a number between 0 and 20
```

## Audio engine

`createAudioEngine` builds a Web Audio graph: per voice, source, low-pass filter, gain, and an HRTF `PannerNode`, all routed through one master gain, a limiter, and a fixed output trim. Create it inside a user gesture handler such as a click or key press, because browsers only let an `AudioContext` start from one (autoplay policy). Nothing is created before the call.

```ts
import { createAudioEngine, spatialize, wallsBetween, type AudioEngine } from '@jltnoorg/echocore';

let engine: AudioEngine | undefined;

startButton.addEventListener('click', () => {
  engine ??= createAudioEngine(); // { maxVoices: 16, masterGain: 0.8 } by default
  engine.setListener(listener);
  const cue = spatialize(listener, emitter.position, wallsBetween(scene, listener.position, emitter.position));
  // A direct sound, so no echo delay. buffer: an AudioBuffer your app decoded or synthesized.
  engine.playOneShot(buffer, emitter.position, { ...cue, delaySeconds: 0 });
});

// Stops every source, disconnects every node, and closes the context it created.
// Clearing `engine` lets a later click create a fresh one.
async function teardown() {
  await engine?.dispose();
  engine = undefined;
}
```

- `playOneShot` starts after `cue.delaySeconds` at playback rate `cue.pitchRatio`. `delaySeconds` is the stylized echo delay, so use the cue as is for an echo. For a direct sound, heard straight from its source rather than as an echo, pass `{ ...cue, delaySeconds: 0 }`.
- `startLoop`, `updateLoop`, and `stopLoop` manage continuous sounds by emitter id. Loops start at once and ignore `cue.delaySeconds`.
- Call `engine.setListener(listener)` and `sonar.setView(listener)` with the same listener each frame, so the sound and the picture agree. A `DirectionCue.bearing` is the same relative bearing as `SpatialCue.bearing`, so `cue.bearing` can be passed straight to the renderer.
- When every voice is busy, a new one-shot replaces the oldest one-shot. Loops are never replaced; `playOneShot` and `startLoop` return `false` when every voice holds a loop.
- Methods that take a position or cue check them before changing audio state and throw `RangeError` for a non-finite position or heading, or an invalid cue, for example a `gain` outside `[0, 1]`. Web Audio parameters are 32-bit floats, so positions, the heading, and the cue fields must also be finite as a float32: `1e39` is rejected.
- `engine.setMasterGain(gain)` is the volume control: a linear gain in `[0, 1]`, ramped over about 0.05 s so a slider can call it on every input event without clicks. It only scales the input to the limiter, so it can lower the level but never raise it past the limiter bound. It throws `RangeError` outside `[0, 1]`.
- Use one engine per `AudioContext`. The limiter bounds the level of one engine; two engines on one context add up after their own limiters.
- Calls after `dispose` are no-ops: `playOneShot` and `startLoop` return `false`, and a second `dispose` resolves without doing anything.
- Pass `context` in the options to reuse an existing `AudioContext`. The engine then leaves it open on `dispose`.
- If the browser keeps the context suspended, call `resume()` from a later gesture and check `context.state`.
- Recommend headphones and a moderate volume before audio starts. Default gains stay below full scale (`DEFAULT_TUNING.maxGain` is `0.8`), and the limiter holds down peaks in the mix, but the final level still depends on the user's device. The limiter bound assumes `AudioBuffer` samples in `[-1, 1]`; louder buffers are the app's responsibility.

## Moving without passing through walls

`slideMove(scene, from, to, radius)` moves a circle of `radius` meters (at least `0.001`) from `from` toward `to`. When the circle touches a wall it stops just short of it and slides along it with the rest of the move, so a player pressing diagonally into a wall glides along it. It returns a new point and never ends across a wall: `wallsBetween(scene, from, result)` is always `0`. A free move returns `to` exactly, so comparing the result with `to` tells you whether the move was blocked.

```ts
import { slideMove } from '@jltnoorg/echocore';

const BODY_RADIUS = 0.3; // meters
const next = slideMove(scene, player.position, wanted, BODY_RADIUS);
const blocked = next.x !== wanted.x || next.y !== wanted.y;
player = { ...player, position: next };
```

Use the same call for every mover (a player, an AI listener, a virtual visitor). It costs one pass over the walls per contact, at most four contacts per move, plus one `wallsBetween` check (up to five in the rare fallback below). If a slide would bend around a wall's end so that the straight path crosses that wall, the result is an earlier contact point, so a single long move may stop short; per-frame steps are not affected.

## Sonar renderer

`createSonarRenderer` draws pulses on a canvas, in a view centered on the listener with its heading pointing up. Each pulse is a ring that grows from the probe origin; every first hit lights up when the ring reaches it, neighboring hits on the same wall are joined into a short outline, and then they fade. Direction cues are arcs on the canvas edge.

```ts
import { createSonarRenderer, probe } from '@jltnoorg/echocore';

// The app owns canvas sizing and device pixel ratio; the renderer draws in canvas pixels.
const dpr = window.devicePixelRatio;
canvas.width = Math.round(canvas.clientWidth * dpr);
canvas.height = Math.round(canvas.clientHeight * dpr);

const sonar = createSonarRenderer(canvas, { pixelsPerMeter: 20 * dpr });
sonar.setView(listener); // nothing is drawn before the first call
sonar.start(); // draws on every animation frame until stop()
sonar.pulse(probe(scene, listener.position, { rayCount: 360, maxDistance: 30 }));
sonar.setDirectionCues([{ bearing: Math.PI / 2, strength: 0.5 }]); // an arc on the right edge

// stop() pauses drawing, keeps pulses and cues, and leaves the last frame on the canvas.
// dispose() also clears the pulses, the cues, and the canvas.
sonar.dispose();
```

- Defaults: `pixelsPerMeter` 20, `pulseSpeed` `1 / DEFAULT_TUNING.delayPerMeter` (about 33.3 m/s), `holdSeconds` 0.3, `fadeSeconds` 1.2, `color` `"#00e5ff"`.
- The default `pulseSpeed` keeps reveals in step with echoes: a hit at distance `d` lights up after `d * delayPerMeter` seconds, the echo delay `spatialize` gives it. With a custom tuning, pass `pulseSpeed: 1 / tuning.delayPerMeter` (when `delayPerMeter > 0`). Echo delay is capped at `maxDelaySeconds` and the reveal is not, so hits beyond `maxDelaySeconds / delayPerMeter` (40 m by default) are revealed after their echoes.
- `pulse` checks its input and throws `RangeError`, adding no pulse, when `result.origin` is not finite or a first hit's `distance` is not a finite number `>= 0`. `setView` throws the same way for a non-finite listener, and `setDirectionCues` for a non-finite `bearing` or a `strength` outside `[0, 1]`.
- `reducedMotion` defaults to whether `prefers-reduced-motion: reduce` matches when the renderer is created. When it is on, the ring is not drawn and `fadeSeconds` is halved; hit points still appear at their reveal time, because they carry the layout.
- Each frame clears the canvas to transparent, so style the page background (dark) yourself.

### Drawing your own markers

The renderer draws rings, hits, wall outlines, and edge cues, and nothing else. To draw app markers (an emitter, for example) in the same view and with the same timing, use the helpers it uses:

- `worldToScreen(listener, point, width, height, pixelsPerMeter)` returns a `ScreenPoint`, canvas pixels from the top-left corner with `y` down. Pass the listener given to `setView`, `canvas.width` and `canvas.height`, and the renderer's `pixelsPerMeter`.
- `revealTime(t0Seconds, distanceMeters, pulseSpeed)` returns the time, in seconds, at which a ring started at `t0Seconds` reaches a point `distanceMeters` from the pulse origin. The renderer's clock is `performance.now() / 1000`.
- `hitOpacity(tSeconds, revealAtSeconds, holdSeconds, fadeSeconds)` returns the alpha in `[0, 1]` the renderer uses for a hit: `0` before the reveal, `1` for `holdSeconds`, then a linear fade. Under reduced motion the renderer halves `fadeSeconds`, so pass the halved value to match it.

These are pure math and do not validate their inputs. Pass finite values, a `pixelsPerMeter` and `pulseSpeed` above `0`, and non-negative distances and durations; otherwise the result is unspecified and may be `NaN`.

```ts
import { DEFAULT_TUNING, hitOpacity, revealTime, worldToScreen } from '@jltnoorg/echocore';

// When the app calls sonar.pulse(probe(scene, listener.position, ...)), with the renderer created above (default timing):
const t0 = performance.now() / 1000;
const d = Math.hypot(emitter.position.x - listener.position.x, emitter.position.y - listener.position.y);
const revealAt = revealTime(t0, d, 1 / DEFAULT_TUNING.delayPerMeter);

// Each frame, while the marker should show:
const alpha = hitOpacity(performance.now() / 1000, revealAt, 0.3, 1.2); // 0.6 under reduced motion
const { x, y } = worldToScreen(listener, emitter.position, canvas.width, canvas.height, 20 * dpr);
```

## API overview

| Export | Kind | Summary |
| --- | --- | --- |
| `normalizeAngle(radians)` | function | Any finite angle to `(-PI, PI]`, in radians |
| `Vec2`, `Wall`, `Emitter`, `Listener`, `Scene`, `SceneMeta` | types | Scene model; positions in meters, `heading` in radians |
| `parseScene(input)` | function | Validates the output of `JSON.parse` as a scene; returns `ParseSceneResult`, never throws for JSON data |
| `serializeScene(scene)` | function | Canonical `.echocore.json` text |
| `SCENE_LIMITS` | constant | Format limits, for example bounds up to 1000 m, 2000 walls, 500 emitters, walls at least 0.001 m long |
| `ParseSceneResult`, `SceneError` | types | `{ ok: true, scene }` or `{ ok: false, errors }`; each error has a `path` and a `message` |
| `probe(scene, origin, options)` | function | Casts rays; returns `ProbeResult` with hit points and distances in meters |
| `ProbeOptions` | type | `rayCount` 1 to 4096, `maxDistance` in meters, `maxBounces` 0 to 16 (default 0), optional `fan` in radians |
| `ProbeResult`, `ProbeRay`, `RayHit`, `RaySegment` | types | Per-ray angle (radians), first hit, and path segments (meters) |
| `wallsBetween(scene, from, to)` | function | Number of walls the straight path crosses; symmetric in `from` and `to` |
| `slideMove(scene, from, to, radius)` | function | Moves a circle of `radius` meters toward `to`, sliding along walls; never ends across a wall |
| `relativeBearing(listener, point)` | function | Bearing in radians, `(-PI, PI]`, positive is right |
| `spatialize(listener, point, occludingWalls, tuning?)` | function | Returns a `SpatialCue` |
| `SpatialCue` | type | `distance` (m), `bearing` (rad), `pan` `[-1, 1]`, `gain` (linear), `lowpassHz` (Hz), `delaySeconds` (s), `pitchRatio` |
| `Tuning` | type | Mapping knobs in linear gain, hertz, meters, and seconds |
| `DEFAULT_TUNING` | constant | Frozen default tuning |
| `createTuning(overrides?)` | function | Validated tuning merged over the defaults; throws `RangeError` |
| `createAudioEngine(options?)` | function | Returns an `AudioEngine`; call from a user gesture |
| `AudioEngine`, `AudioEngineOptions` | types | `resume`, `setListener`, `playOneShot`, `startLoop`, `updateLoop`, `stopLoop`, `setMasterGain`, `dispose`; `context`, `maxVoices`, `masterGain` |
| `createSonarRenderer(canvas, options?)` | function | Returns a `SonarRenderer` drawing on a Canvas 2D context |
| `SonarRenderer`, `SonarRendererOptions`, `DirectionCue` | types | `setView`, `pulse`, `setDirectionCues`, `start`, `stop`, `dispose`; speeds in m/s, times in seconds; `DirectionCue.bearing` is a relative bearing in radians, like `SpatialCue.bearing` |
| `worldToScreen(listener, point, width, height, pixelsPerMeter)` | function | World point (m) to canvas pixels in the renderer's view; no validation |
| `ScreenPoint` | type | `{ x, y }` in canvas pixels, `y` down |
| `revealTime(t0Seconds, distanceMeters, pulseSpeed)` | function | Seconds at which a pulse ring reaches a distance; no validation |
| `hitOpacity(tSeconds, revealAtSeconds, holdSeconds, fadeSeconds)` | function | The renderer's hit alpha in `[0, 1]` over time; no validation |

Every export has TSDoc with units and error behavior.

## Releases

Versions follow semantic versioning. Releases are published from GitHub Actions with npm provenance; the steps are in [docs/releasing.md](https://github.com/hufaei/EchoCore/blob/main/docs/releasing.md).

## License

MIT
