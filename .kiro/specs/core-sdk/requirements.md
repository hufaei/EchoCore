# Requirements: core-sdk

## Introduction

`@jltnoorg/echocore` is the shared skeleton of EchoCore: a zero-dependency TypeScript SDK that models walls, emitters, and listeners in a 2D scene, probes the scene with rays, maps geometry to stylized spatial-audio cues, drives Web Audio HRTF voices, and draws sonar pulses on a canvas. Both apps (SonarSight and EchoCrypt) and the separate `echocore-map-scout` Crew App build on it.

Inputs to this spec:

- Scope and API sketch: [product brief, section 4](../../../docs/product-brief.md#4-the-skeleton-echocorecore).
- Correctness properties: [concept review, F5](../../../docs/concept-review.md#f5-the-invariants-need-sharper-wording-to-be-worth-testing) and `.kiro/steering/core-sdk.md`.
- Decisions: [ADR-0001](../../../docs/adr/0001-stylized-acoustics-on-true-geometry.md) (true geometry, stylized sound), [ADR-0003](../../../docs/adr/0003-publish-core-to-npm.md) (publishable package), and [ADR-0005](../../../docs/adr/0005-publish-under-jltnoorg-scope.md) (package name `@jltnoorg/echocore`).

Requirements use EARS wording. "THE core" means the `@jltnoorg/echocore` package.

## Glossary

| Term | Meaning |
| --- | --- |
| Wall | A line segment with an id that reflects rays and occludes sound |
| Emitter | A positioned sound source with an id |
| Listener | A position and a heading. Any entity that hears is a listener. |
| Scene | Bounds, walls, emitters, an optional start listener, and optional metadata |
| Probe | A set of rays cast from one origin, each with a first hit and optional reflected segments |
| Pulse | A visual ring that expands from a probe origin at a given speed |
| Tags | An optional list of strings on a wall or emitter. The core stores and returns tags but never interprets them. |
| World angle | Radians measured from `+x` toward `+y` (clockwise on screen), normalized to `(-PI, PI]` |
| Relative bearing | The world angle of a point as seen from the listener, minus the listener heading, normalized. Positive means right. |
| Tuning | The parameter object for the mapping from geometry to sound cues |
| Cue | The result of the spatial mapping for one point: distance, bearing, pan, gain, low-pass cutoff, delay, and pitch ratio |

## Out of scope

- Choosing release versions and running the first publish. The owner sets the version, publishes the first version by hand (npm trusted publishing needs an existing package), and triggers later releases by pushing a tag (R1.9).
- Physics beyond keeping a circular mover out of walls: no velocity, mass, friction, or collisions between movers (R11).
- App rules and app vocabulary. They belong to the apps.
- Physically accurate acoustics, reverb, or impulse responses (ADR-0001).
- Mobile, touch, and server-side rendering.

## Requirements

### R1. Workspace and publishable package

**User story:** As a developer, I want a lean, publishable package, so that apps in this repository and outside it can depend on the same core.

1. THE repository SHALL be a pnpm workspace whose package globs are `packages/*` and `apps/*`.
2. THE repository SHALL provide root scripts `test`, `typecheck`, `build`, and `check` that run across the workspace on Windows PowerShell, macOS, and Linux.
3. THE core SHALL compile with TypeScript `strict: true` as ESM only.
4. THE core SHALL have zero runtime dependencies.
5. THE core `package.json` SHALL declare `exports` with types (including an `./package.json` entry), a top-level `types` field, a `files` allowlist, `license: "MIT"`, `sideEffects: false`, a semantic version, public publish access, and a `prepack` script that runs the build, and SHALL NOT reference workspace-only paths.
6. WHEN the core is built, THE build SHALL first clear `dist/` with a cross-platform command, SHALL then emit JavaScript and declaration files into `dist/`, and the packed package SHALL contain only `dist/`, `package.json`, `LICENSE`, and `README.md`.
7. THE core tests SHALL run under Vitest in Node without a browser, and property tests SHALL use fast-check.
8. WHEN a pull request is opened or updated, THE CI workflow SHALL run `pnpm typecheck`, `pnpm test`, `pnpm build`, and `pnpm --filter @jltnoorg/echocore pack --dry-run`.
9. WHEN a tag `core-v<version>` is pushed, THE publish workflow SHALL run the same checks, SHALL fail without publishing when `<version>` differs from the `version` in the core `package.json`, and SHALL otherwise publish the core to the public npm registry with npm trusted publishing (OIDC), which attaches provenance, and without a stored npm token.

### R2. Scene model and coordinate convention

**User story:** As an app developer, I want one small scene model with a fixed coordinate convention, so that geometry, audio, and visuals agree on directions.

1. THE core SHALL model a scene as bounds (`width`, `height` in meters), walls, emitters, an optional start listener, and optional metadata (`name`, `source`).
2. THE core SHALL measure positions in meters with `x` growing to the right (east) and `y` growing downward (south).
3. THE core SHALL express every angle in radians as a world angle, and SHALL normalize angles it returns to `(-PI, PI]`.
4. THE core SHALL define the listener forward vector as `(cos heading, sin heading)`.
5. THE core SHALL compute the relative bearing of a point as its world angle from the listener minus the listener heading, normalized, so that a positive bearing means the point is on the listener's right.
6. WHEN a wall or emitter carries tags, THE core SHALL store and return them unchanged and SHALL NOT branch on their values.
7. THE core public API SHALL use only the vocabulary of walls, emitters, listeners, rays, probes, pulses, scenes, and cues.

### R3. Scene parsing and validation

**User story:** As an app developer, I want untrusted `.echocore.json` content validated in one place, so that a bad file never half-loads and the user learns what is wrong.

1. THE core SHALL provide `parseScene(input: unknown)` that returns either `{ ok: true, scene }` or `{ ok: false, errors }`, where each error has a `path` (for example `walls[3].b.x`) and a plain-language `message`.
2. WHEN the input is invalid in any way, THE parser SHALL return `ok: false` and SHALL NOT return a partial scene.
3. WHEN `format` is not exactly `"echocore-scene"`, THE parser SHALL report an error at `format`.
4. WHEN `version` is not exactly `1`, THE parser SHALL report an error at `version` that names the unsupported version.
5. WHEN `bounds.width` or `bounds.height` is not a finite number in `(0, 1000]`, THE parser SHALL report an error at that path.
6. WHEN any wall endpoint, emitter position, or start position lies outside `[0, width] x [0, height]`, or any coordinate is not a finite number, THE parser SHALL report an error at that coordinate's path.
7. WHEN there are more than 2000 walls or more than 500 emitters, THE parser SHALL report one error at `walls` or `emitters` and SHALL NOT validate the items of that list.
8. WHEN a wall is shorter than 1 mm, THE parser SHALL report it as degenerate at that wall's path.
9. WHEN an id is not a string of 1 to 64 characters, or repeats another id in the same list, THE parser SHALL report an error at that id's path.
10. WHEN an entity has more than 16 tags, or a tag is not a string of 1 to 32 characters, THE parser SHALL report an error at that path.
11. WHEN `meta` contains a key other than `name` and `source`, or either value is not a string of at most 200 characters, THE parser SHALL report an error at that path.
12. WHEN any object in the input contains a key that the format does not define, THE parser SHALL report an error at that key's path.
13. WHEN `start.heading` is a finite number, THE parser SHALL accept it and store it normalized to `(-PI, PI]`. WHEN it is not finite, THE parser SHALL report an error.
14. THE parser SHALL return at most 50 errors.
15. THE parser SHALL build a new scene from validated values and SHALL NOT return objects or arrays from the input.
16. THE core SHALL export the validation limits as a read-only `SCENE_LIMITS` object.

### R4. Canonical serialization

**User story:** As a tool author, I want a canonical text form, so that files diff cleanly and round-trip exactly.

1. THE core SHALL provide `serializeScene(scene)` that returns JSON text with `format` and `version` first and a fixed key order for every object.
2. THE serializer SHALL omit optional keys that are absent from the scene.
3. WHEN a valid scene is serialized and the text is parsed with `JSON.parse` and `parseScene`, THE result SHALL be `ok: true` with a scene equal to the original.

### R5. Ray probing

**User story:** As an app developer, I want to cast rays from a point and get exact hits and reflections, so that echoes and sonar outlines follow the real walls.

1. THE core SHALL provide `probe(scene, origin, options)` that casts `options.rayCount` rays either evenly around a full circle or evenly across a fan defined by a heading and a spread.
2. THE probe SHALL return, for each ray, its world angle, its first hit or `null`, and its path as a list of segments.
3. EACH hit SHALL report the wall id, the hit point, the path distance from the origin, and the unit wall normal facing the incoming ray.
4. THE first hit of a ray SHALL be the nearest intersection of the ray with any wall within `maxDistance`, ignoring intersections closer than `1e-9` m to the ray's start, so that a wall passing through the probe origin is ignored at the start of the ray, as the occlusion query ignores a wall whose line holds an endpoint (R6.3).
5. WHEN `maxBounces` is greater than zero, THE probe SHALL reflect each ray about the hit wall's normal and continue, up to `maxBounces` reflections.
6. THE probe SHALL stop every ray within `maxBounces + 1` segments and a total path length of at most `maxDistance`, for every valid scene, including parallel walls, rays through wall endpoints or corners, and origins on a wall.
7. THE ray count, bounce limit, and maximum distance SHALL be parameters, not constants.
8. WHEN options are invalid (non-integer or out-of-range ray count or bounce limit, non-finite or non-positive maximum distance, invalid fan), THE probe SHALL throw a `RangeError`.
9. FOR valid input, THE probe output SHALL contain no `NaN` or `Infinity`.

### R6. Occlusion query

**User story:** As an app developer, I want to know how many walls lie between two points, so that sound can be muffled through walls and any listener can use the same rule.

1. THE core SHALL provide `wallsBetween(scene, from, to)` that returns the number of walls crossed by the segment from `from` to `to`.
2. THE result SHALL be the same when `from` and `to` are swapped.
3. WHEN `from` or `to` lies exactly on a wall's line, THE query SHALL NOT count that wall.

### R7. Spatial mapping

**User story:** As an app developer, I want one tunable mapping from geometry to sound cues, so that sounds are clear and safe without touching geometry code (ADR-0001).

1. THE core SHALL provide `spatialize(listener, point, occludingWalls, tuning?)` that returns the distance, relative bearing, stereo pan, gain, low-pass cutoff, echo delay, and pitch ratio for the point.
2. THE core SHALL export `DEFAULT_TUNING` and `createTuning(overrides)`, which validates overrides and throws a `RangeError` for out-of-range values.
3. EVERY gain THE mapping returns SHALL lie in `[0, maxGain]`, and `maxGain` SHALL be at most `1`.
4. WITH everything else fixed, more distance or more occluding walls SHALL never increase gain, low-pass cutoff, or pitch ratio, and SHALL never decrease echo delay.
5. THE pan SHALL be positive for relative bearings in `(0, PI)`, negative for `(-PI, 0)`, and exactly `0` at `0` and `PI`. This is a geometric guarantee only: whether a listener can tell front from back depends on the browser's HRTF and is not promised; the rear low-pass dulling (R7.6) and turning are the aids for front/back.
6. WHEN the point is behind the listener (absolute bearing greater than `PI / 2`), THE mapping SHALL lower the low-pass cutoff by the tuning's rear factor.
7. WHEN the whole scene and the listener are translated or rotated together, distances, relative bearings, and gains SHALL stay equal within a stated tolerance.
8. FOR valid input, THE mapping output SHALL contain no `NaN` or `Infinity`.
9. THE core SHALL NOT claim physical accuracy in names, docs, or comments.

### R8. Audio adapter

**User story:** As an app developer, I want a small Web Audio engine, so that spatial sounds are safe, bounded in CPU, and correctly lateralized.

1. THE core SHALL provide `createAudioEngine(options?)`, documented as callable only from a user gesture, which creates or resumes the `AudioContext`.
2. THE engine SHALL route every voice through one master gain, a `DynamicsCompressorNode` configured as a limiter, and a fixed output trim that cancels the limiter's automatic makeup gain, before the destination.
3. THE engine SHALL render each voice with a `PannerNode` using `panningModel: "HRTF"`, a low-pass `BiquadFilterNode`, and a gain node driven by the cue.
4. THE engine SHALL map world `(x, y)` to audio `(x, 0, y)` with listener up vector `(0, 1, 0)` and forward vector `(cos heading, 0, sin heading)`.
5. THE engine SHALL cap simultaneous voices with a voice pool of 16 by default.
6. WHEN the pool is full, THE engine SHALL steal the oldest one-shot voice, SHALL never steal a loop, and SHALL refuse the request when every voice is a loop.
7. THE engine SHALL offer one-shot sounds and looping sounds attached to emitter ids, with updates for position and cue.
8. WHEN the engine is disposed, THE engine SHALL stop all sources and disconnect all nodes, and SHALL close the context if it created it.
9. WHEN an engine method receives a position or heading that is not finite or not finite as a 32-bit float (`Number.isFinite(Math.fround(v))`), or a cue whose `gain` is not of type number or not in `[0, 1]`, whose `pitchRatio` or `lowpassHz` is not finite and positive, whose `delaySeconds` is not finite and non-negative, or any of whose fields the engine uses (`gain`, `pitchRatio`, `lowpassHz`, `delaySeconds`; not `distance`, `bearing`, or `pan`) is not finite as a 32-bit float, THE engine SHALL throw a `RangeError` naming the argument before changing any audio state or stealing or claiming a voice.
10. THE engine SHALL provide `setMasterGain(gain)`, which ramps the master gain to `gain` (linear, in `[0, 1]`) without an audible click. WHEN `gain` is not of type number or not in `[0, 1]`, THE engine SHALL throw a `RangeError` and SHALL NOT change the master gain. After dispose, the call SHALL be a no-op.

### R9. Sonar renderer

**User story:** As a viewer with the sound off, I want sonar pulses that reveal walls, so that the spatial layout is readable without audio.

1. THE core SHALL provide `createSonarRenderer(canvas, options?)` that draws on a Canvas 2D context.
2. WHEN a pulse starts from a probe, THE renderer SHALL reveal each hit point when the ring reaches it (reveal time = hit distance / pulse speed) and SHALL then fade it out.
3. THE renderer SHALL draw hit points of adjacent rays on the same wall as a connected trail, so that wall outlines appear.
4. THE renderer SHALL draw a direction cue (an arc at the canvas edge) for any relative bearing and strength.
5. THE renderer SHALL center the view on a listener and rotate it so that the listener heading points up, with relative bearing right drawn on the right.
6. WHEN `prefers-reduced-motion` is set, THE renderer SHALL keep information-carrying reveals and MAY shorten or omit decorative ring motion.
7. THE renderer SHALL drive frames with `requestAnimationFrame`, SHALL drop finished pulses, and SHALL cancel its frame loop on stop and dispose.
8. THE core SHALL export the world-to-screen transform and the reveal timing functions used by the renderer, so that apps can place their own revealed markers consistently.

### R10. Public API and documentation

**User story:** As a developer starting a third app, I want a small, documented entry point, so that I can learn the core in one sitting.

1. THE core SHALL export its public API only from `src/index.ts`.
2. EVERY public export SHALL have TSDoc that states units (meters, seconds, radians, linear gain, hertz).
3. THE core SHALL ship a README with a short "hello echo" example that parses a scene, probes it, and spatializes an emitter.
4. WHEN the public API or the scene format changes incompatibly, THE change SHALL update this spec and bump the version.

### R11. Movement against walls

**User story:** As an app developer, I want to move a listener or any other mover without passing through walls, so that players, wraiths, and building visitors slide along walls instead of tunneling through them, with one rule shared by every app.

1. THE core SHALL provide `slideMove(scene, from, to, radius)` that treats the mover as a circle of `radius` meters centered on its position, moves it from `from` toward `to`, and returns the position where it ends.
2. WHEN the circle would touch a wall on the way, THE move SHALL stop at the contact and SHALL continue with the rest of the displacement projected along the wall (sliding), for a bounded number of contacts.
3. THE straight segment from `from` to the returned position SHALL cross no wall (`wallsBetween(scene, from, result) === 0`).
4. WHEN `from` is at least `radius` from every wall, THE returned position SHALL be at least `radius` from every wall, within `1e-6` m.
5. WHEN `from` is closer than `radius` to a wall, THE move SHALL NOT bring the mover closer to that wall beyond the rounding tolerance stated in the design, and it MAY move along or away from it.
6. THE distance from `from` to the returned position SHALL NOT exceed the distance from `from` to `to`, within rounding.
7. WHEN no wall comes within `radius` of the straight segment from `from` to `to`, THE result SHALL equal `to` exactly.
8. WHEN `from` or `to` is not finite, or `radius` is not a finite number of at least `0.001` m, THE core SHALL throw a `RangeError`.
9. FOR valid input, THE result SHALL be finite.
