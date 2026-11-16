---
inclusion: fileMatch
fileMatchPattern: "packages/core/**"
---

# Core SDK rules

## Vocabulary

The core speaks only of walls, emitters, listeners, rays, probes, pulses, scenes, and cues. App terms (chart, CSV, threshold, key, door, wraith, stone, noise meter, exit, hazard) must not appear in core code or public types. Apps map their concepts onto emitters and walls.

Scene entities may carry an opaque `tags` field. The core stores and returns it but never interprets it. This is how SonarSight marks exits and hazards in a `.echocore.json` file without the core knowing about them.

## Coordinate convention

- The world is 2D and measured in meters. `x` grows to the right (east) and `y` grows downward (south), matching canvas space.
- Angles are radians measured from `+x` toward `+y` (clockwise on screen), so `Math.atan2(dy, dx)` gives a world angle directly. Normalize angles to `(-PI, PI]`.
- Listener heading is a world angle; the forward vector is `(cos h, sin h)`.
- Relative bearing of an emitter is its world angle minus the listener heading, normalized. Positive bearing means the emitter is on the listener's right.
- At the Web Audio boundary, world `(x, y)` maps to audio `(x, 0, y)` with listener up vector `(0, 1, 0)`. This mapping keeps east on the right for a listener facing north. Do not introduce any other mapping.

## Baseline invariants

The `core-sdk` design formalizes these. Each one gets a property test.

- **Oracle agreement:** the first hit of every ray equals the nearest intersection found by brute force over all walls.
- **Hits lie on walls:** every hit point lies on its wall segment within tolerance, and its distance is within `[0, maxDistance]`.
- **Reflection law:** a reflected direction mirrors the incoming direction about the wall normal.
- **Bounded termination:** every probe stops within the configured maximum bounce count and maximum distance, for every valid scene, including parallel walls, rays that hit wall endpoints or corners, and rays that start on a wall.
- **Occlusion symmetry:** the walls crossed from A to B equal the walls crossed from B to A.
- **Finite output:** no result contains `NaN` or `Infinity` for valid input.
- **Gain bounds:** every computed gain lies in `[0, maxGain]` with `maxGain <= 1`.
- **Attenuation monotonicity:** with everything else fixed, more distance or more occluding walls never increases gain.
- **No channel inversion:** for every listener heading, the computed stereo pan is positive for relative bearings in `(0, PI)`, negative for `(-PI, 0)`, and zero at `0` and `PI`. This is a geometric guarantee; perceived front/back depends on the browser HRTF and is not claimed.
- **Rigid-motion invariance:** translating or rotating the whole scene together with the listener leaves distances, relative bearings, and gains unchanged within a stated tolerance.
- **Scene round trip:** parsing a serialized valid scene yields an equal scene. Invalid files are rejected with an error and never partially loaded.

## Stylized mapping

Geometry is exact; the mapping from geometry to sound (echo delay, loudness, pitch, low-pass cutoff) is perceptual (ADR-0001). Mapping functions take a tuning object, have defaults in the core, and are monotonic in distance and walls crossed. Tests check those properties, not physical accuracy.

## Public API and format

- Export only from `src/index.ts`. Everything else is internal.
- `.echocore.json` has a `version` field. The parser rejects unknown major versions.
- A breaking change to the API or the format updates the `core-sdk` spec, bumps the version, and is noted for the `echocore-map-scout` repository.

## Performance

Ray probing runs every frame. Keep it allocation-light and measure before optimizing. Ray count, bounce limit, and maximum distance are parameters, not constants.
