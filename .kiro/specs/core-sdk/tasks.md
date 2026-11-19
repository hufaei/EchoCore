# Implementation Plan: core-sdk

## Overview

Each top-level group can ship as its own pull request. Inside a group, tasks run in order. From group 2 on, every group ships with tests, written before or alongside the implementation and derived from the spec rather than from the code. Every group ends with a checkpoint where `pnpm typecheck` and `pnpm test` pass.

References: requirements in [requirements.md](requirements.md) (R1 to R11), properties and module design in [design.md](design.md) (Property 1 to Property 16).

## Tasks

- [x] 1. Monorepo scaffold
  - [x] 1.1 Create the root workspace
    - Root `package.json`: `private: true`, `type: "module"`, `packageManager` pinned to the installed pnpm version, `engines.node: ">=22"`.
    - Root scripts: `test` = `pnpm -r test`, `typecheck` = `pnpm -r typecheck`, `build` = `pnpm -r build`, `check` = `pnpm typecheck && pnpm test`. No bash-only syntax.
    - `pnpm-workspace.yaml` with `packages/*` and `apps/*`.
    - `tsconfig.base.json`: `strict`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`, `module` and `moduleResolution` `NodeNext`, `target` `ES2022`, `lib` `["ES2022", "DOM"]`, `skipLibCheck`.
    - _Requirements: R1.1, R1.2, R1.3_
  - [x] 1.2 Create the `@jltnoorg/echocore` package
    - `packages/core/package.json`: name `@jltnoorg/echocore`, version `0.0.0`, `type: "module"`, `license: "MIT"`, `sideEffects: false`, `exports["."]` with `types` `./dist/index.d.ts` and `import` `./dist/index.js`, `files: ["dist"]`, `publishConfig.access: "public"`, `repository` pointing at `packages/core` of this repository.
    - Scripts: `build` = `tsc -p tsconfig.build.json`, `typecheck` = `tsc --noEmit`, `test` = `vitest --run`.
    - Dev dependencies only: `typescript`, `vitest`, `fast-check`, at the latest stable versions, locked by `pnpm-lock.yaml`.
    - `tsconfig.json` (extends the base, includes `src` and `test`, `noEmit`) and `tsconfig.build.json` (includes `src` only, `rootDir` `src`, `outDir` `dist`, declarations on).
    - A copy of the root `LICENSE` in `packages/core/`.
    - _Requirements: R1.3, R1.4, R1.5, R1.7_
  - [x] 1.3 Implement `normalizeAngle` test-first as the smoke test
    - Write `test/angle.property.test.ts` for Property 1 first and confirm it fails against a stub that returns its input.
    - Implement `src/angle.ts` per the design algorithm, with TSDoc, and export it from `src/index.ts`.
    - _Requirements: R2.3, R10.1, R10.2_
    - _Properties: 1_
  - [x] 1.4 Checkpoint: verify the workspace
    - `pnpm install`, `pnpm test`, and `pnpm typecheck` pass.
    - `pnpm build` emits `packages/core/dist/index.js` and `packages/core/dist/index.d.ts`.
    - `pnpm --filter @jltnoorg/echocore pack --dry-run` lists only `dist/`, `package.json`, and `LICENSE`.
    - _Requirements: R1.6_

- [x] 2. Scene model and parsing
  - [x] 2.1 Define the scene types in `src/scene.ts` with TSDoc and units
    - _Requirements: R2.1, R2.2, R2.4, R2.6, R2.7_
  - [x] 2.2 Write the scene format tests
    - `test/scene-format.property.test.ts`: Property 2 (round trip) and Property 3 (invalid scenes rejected), with a shared valid-scene generator in `test/arbitraries.ts`.
    - `test/scene-format.test.ts`: the product brief sample, readable messages, list limits, the 50-error cap, `-0`, and `__proto__`.
    - _Requirements: R3, R4_
    - _Properties: 2, 3_
  - [x] 2.3 Implement `parseScene`, `serializeScene`, and `SCENE_LIMITS` in `src/scene-format.ts`
    - Follow the validation table and canonical key order in the design. Build fresh objects; never return input references.
    - _Requirements: R3.1 to R3.16, R4.1 to R4.3_
  - [x] 2.4 Export the scene API from `src/index.ts` with TSDoc
    - _Requirements: R10.1, R10.2_
  - [x] 2.5 Checkpoint: `pnpm typecheck` and `pnpm test` pass

- [x] 3. Ray probing and occlusion
  - [x] 3.1 Write the probing and occlusion tests
    - `test/probe.property.test.ts`: Properties 4, 5, 6, 7, and 8 (probe and `wallsBetween` part). The Property 4 oracle is written independently of `src/geometry.ts`.
    - `test/occlusion.property.test.ts`: Property 9.
    - `test/probe.test.ts` and `test/occlusion.test.ts`: the corner example, the exact-tie example in both wall orders, parallel ray, origin on a wall, closed box with 16 bounces, fan angles, shared corner counts 2, endpoint on a wall's line counts 0, `from === to`.
    - _Requirements: R5, R6_
    - _Properties: 4, 5, 6, 7, 8, 9_
  - [x] 3.2 Implement `src/geometry.ts` (internal vector helpers, intersection, orientation)
    - _Requirements: R5.3, R5.4, R6.1_
  - [x] 3.3 Implement `probe` in `src/probe.ts` with options validation
    - _Requirements: R5.1 to R5.9_
  - [x] 3.4 Implement `wallsBetween` in `src/occlusion.ts` with canonical endpoint order
    - _Requirements: R6.1 to R6.3_
  - [x] 3.5 Export the probing API from `src/index.ts` with TSDoc
    - _Requirements: R10.1, R10.2_
  - [x] 3.6 Checkpoint: `pnpm typecheck` and `pnpm test` pass

- [x] 4. Spatial mapping
  - [x] 4.1 Write the spatial mapping tests
    - `test/spatial.property.test.ts`: Properties 10, 11, 12, and 13.
    - Extend the Property 8 test to cover `spatialize`.
    - `test/spatial.test.ts`: `createTuning` rejects each out-of-range field; rear dulling lowers the cutoff.
    - _Requirements: R7_
    - _Properties: 8, 10, 11, 12, 13_
  - [x] 4.2 Implement `relativeBearing`, `spatialize`, `DEFAULT_TUNING`, and `createTuning` in `src/spatial.ts`
    - Use the formulas and default values in the design; cite ADR-0001 in the module TSDoc.
    - _Requirements: R7.1 to R7.9_
  - [x] 4.3 Export the spatial API from `src/index.ts` with TSDoc
    - _Requirements: R10.1, R10.2_
  - [x] 4.4 Checkpoint: `pnpm typecheck` and `pnpm test` pass

- [x] 5. Audio adapter
  - [x] 5.1 Write the audio helper tests
    - `test/audio-space.property.test.ts`: Property 14.
    - `test/voice-pool.test.ts`: the 17th sound steals the oldest one-shot, all loops refuses, a released slot is reused, `startLoop` with a playing id updates it.
    - `test/audio-space.test.ts`: heading north, an emitter to the east maps to positive audio `x`.
    - `test/audio-engine.test.ts`: option `RangeError`s and the `assertCue` table, including the accepted boundary values.
    - _Requirements: R8.4, R8.5, R8.6, R8.9_
    - _Properties: 14_
  - [x] 5.2 Implement `src/voice-pool.ts` and `src/audio-space.ts`
    - _Requirements: R8.4, R8.5, R8.6_
  - [x] 5.3 Implement `createAudioEngine` in `src/audio-engine.ts`
    - Master gain, limiter, and the fixed 0.5 output trim after the limiter, HRTF panners with `rolloffFactor = 0`, one-shots and loops, legacy listener API fallback, dispose, input validation per the design. No math beyond unit conversion.
    - _Requirements: R8.1 to R8.9_
  - [x] 5.4 Export the audio API from `src/index.ts` with TSDoc stating the user-gesture rule
    - _Requirements: R8.1, R10.1, R10.2_
  - [x] 5.5 Create the manual check page in `packages/core/demo/` with the audio section
    - Add `vite` as a dev dependency of `@jltnoorg/echocore`, locked by `pnpm-lock.yaml`. The core keeps zero runtime dependencies. Add the script `demo` = `vite demo`. The owner starts it with `pnpm --filter @jltnoorg/echocore demo`; agents never start it.
    - Create `demo/index.html` and `demo/main.ts`. `main.ts` imports the core only through `../src/index.ts`, never other `src/` modules.
    - Add `demo` to `include` in `tsconfig.json` so `pnpm typecheck` covers it. `tsconfig.build.json` keeps including `src` only, and `files` stays `["dist"]`.
    - Synthesize every sound in code into `AudioBuffer`s; no network access and no asset files. Create or resume the `AudioContext` only from a user gesture. Show a "headphones recommended" notice before audio starts. Every control is keyboard operable.
    - Provide controls for each item of the design's Audio checklist: an east emitter and a 180-degree turn, an emitter behind one wall versus a clear path, twenty one-shots at once, sixteen loops plus one one-shot, and dispose.
    - Do not change the public core API. If the public `AudioEngine` offers no way to tap its output for a level meter, the page says that the level item is checked with browser or OS tools.
    - No automated tests; UI wiring is verified manually, per `testing.md`.
    - _Requirements: R8.1 to R8.9_
  - [x] 5.6 Checkpoint: `pnpm typecheck` and `pnpm test` pass. The audio manual checklist in the design is deferred to the EchoCrypt integration (owner decision); the manual check page (`pnpm --filter @jltnoorg/echocore demo`) can be used for it.

- [x] 6. Sonar renderer and core README
  - [x] 6.1 Write the renderer helper tests
    - `test/sonar-schedule.test.ts`: reveal time equals distance / speed, opacity stays in `[0, 1]`, pulse end time.
    - `test/view.test.ts`: ahead maps up, positive bearing maps right, the edge cue for bearing `PI / 2` is on the right border.
    - _Requirements: R9.2, R9.4, R9.5_
  - [x] 6.2 Implement `src/sonar-schedule.ts` and `src/view.ts`
    - _Requirements: R9.2, R9.4, R9.5_
  - [x] 6.3 Implement `createSonarRenderer` in `src/sonar-renderer.ts`
    - Rings, hit points, wall trails, direction cues, reduced motion, `requestAnimationFrame` lifecycle.
    - _Requirements: R9.1 to R9.7_
  - [x] 6.4 Export the renderer API from `src/index.ts` with TSDoc
    - _Requirements: R10.1, R10.2_
  - [x] 6.5 Write `packages/core/README.md` with install, concepts, the coordinate convention, and a "hello echo" example that parses a scene, probes it, and spatializes an emitter
    - _Requirements: R10.3_
  - [x] 6.6 Checkpoint: `pnpm typecheck` and `pnpm test` pass, and `pnpm --filter @jltnoorg/echocore pack --dry-run` includes the README. The canvas manual checklist in the design is deferred to the EchoCrypt integration (owner decision).

- [x] 7. Core hardening after the whole-SDK review
  - [x] 7.1 Probe and occlusion: tests first, then the tolerance and origin fixes
    - Tests first: add grazing rays (`|sin|` just above `1e-6`) and rays aimed just past the endpoints of long walls to the probe edge-case generator; add a short-wall arbitrary (`[0.001, 0.01]` m at large coordinates) to the edge-case scene generator; make Property 6 also assert that the hit normal faces the incoming ray after the first segment; add the two review counterexamples as fixed regression examples; change the "origin on a wall" example to the new rule. Confirm the new checks fail on the current code where they should.
    - Then implement: `PARALLEL_TOLERANCE = 1e-6`; endpoint slack in meters (`1e-9 / |E|` in `u`); `tMin = 1e-9` m on the first segment too; replace the per-wall `Math.hypot` parallel test with a squared comparison (no behavior change beyond last-bit rounding).
    - _Requirements: R5.3, R5.4, R5.6, R6.3_
    - _Properties: 4, 5, 6, 7_
  - [x] 7.2 Scene format: error paths and contract wording
    - Tests first: the missing-version message; bracket-form paths for non-identifier unknown keys (update the existing raw-key test).
    - Implement bracket-form paths; read own enumerable keys only; narrow the "never throws" TSDoc to JSON data; add TSDoc to `Scene.walls`, `Scene.emitters`, and `Scene.meta`.
    - _Requirements: R3_
    - _Properties: 2, 3_
  - [x] 7.3 Spatial and audio: validation order, float32 range, shared listener check
    - Tests first: float32 out-of-range cue fields and a non-number `gain` throw `RangeError` from `assertCue`; Properties 11 and 12 use listener headings that include multiples of `2 * PI`.
    - Implement: build the new nodes before silencing a stolen voice; the float32 check for cue fields, positions, and headings; `typeof gain === "number"`; `dispose` does not reject on an already closed own context; one shared internal listener check in `geometry.ts` used by `spatialize`, `relativeBearing`, and the engine (the renderer adopts it in 7.4); the TSDoc notes from the design (suspended context, direct-sound delay, default listener, `maxVoices` cap).
    - _Requirements: R7, R8.9_
    - _Properties: 11, 12_
  - [x] 7.4 Sonar renderer: echo-synced default, public helpers, pulse validation, trails
    - Tests first: `trailPairs` example tests per the design; a test that the default `pulseSpeed` equals `1 / DEFAULT_TUNING.delayPerMeter` if it can be observed without a canvas, otherwise state why not.
    - Implement: the default `pulseSpeed`; `trailPairs` in `sonar-schedule.ts` used by the renderer; `pulse` validation; `dispose` clears the canvas; `stop` TSDoc (the last frame stays visible); the renderer uses the shared listener check; export `worldToScreen`, `revealTime`, `hitOpacity`, and `ScreenPoint` from `src/index.ts` with public-quality TSDoc stating units and preconditions.
    - _Requirements: R9, R10.1, R10.2_
  - [x] 7.5 Packaging and CI
    - `prepack` runs the build; the build clears `dist` first with a cross-platform command; top-level `types`; `./package.json` in `exports`; CI runs `pnpm build` and `pnpm --filter @jltnoorg/echocore pack --dry-run` after typecheck and test.
    - _Requirements: R1.5, R1.6, R1.8_
  - [x] 7.6 Docs in sync
    - Root `README.md` status line; `packages/core/README.md` for the new exports, the echo-synced `pulseSpeed`, direct-sound `delaySeconds: 0`, `setListener` and `setView` taking the same listener, `DirectionCue.bearing` equal to `SpatialCue.bearing`, and the narrowed `parseScene` contract; mark the API sketch in `docs/product-brief.md` as superseded by the `core-sdk` design. Use the `jl-doc-steward` skill.
    - _Requirements: R10.3_
  - [x] 7.7 Checkpoint: `pnpm typecheck`, `pnpm test`, and `pnpm build` pass, `pnpm --filter @jltnoorg/echocore pack --dry-run` lists only `dist/`, `package.json`, `LICENSE`, and `README.md`, and a second whole-SDK review finds no blocking or major issues

- [x] 8. Movement, runtime volume, and releasing
  - [x] 8.1 Movement: tests first, then `slideMove`
    - Tests first: `test/movement.property.test.ts` for Properties 15 and 16, with an independent point-to-segment and segment-to-segment distance in the test file; `test/movement.test.ts` for the movement example cases in the design. Confirm they fail against a stub that returns `to`.
    - Then implement `src/movement.ts` per the design ("Movement"): capsule contact test, slide loop with `MAX_CONTACTS = 4` and `SKIN = 1e-6` m, the final `wallsBetween` check with waypoint fallback, the shared point check, no per-wall allocation. Export `slideMove` from `src/index.ts` with TSDoc stating meters and the radius bound.
    - _Requirements: R11_
    - _Properties: 15, 16_
  - [x] 8.2 Runtime master volume
    - Tests first: `assertMasterGain` boundary examples in `test/audio-engine.test.ts`.
    - Implement `assertMasterGain` (internal, used by the options check and by `setMasterGain`) and `AudioEngine.setMasterGain` with a 0.05 s `setTargetAtTime` ramp; a no-op after dispose; TSDoc in linear gain.
    - Add a keyboard-operable master volume slider to `packages/core/demo/` that calls `setMasterGain`.
    - _Requirements: R8.10_
  - [x] 8.3 CI and the publish workflow
    - `ci.yml`: `concurrency` that cancels an in-progress run on the same ref, and a job `timeout-minutes`.
    - `publish.yml` per the design ("Releasing"), and `docs/releasing.md` with the owner's one-time setup and release steps.
    - The version stays `0.0.0`; the owner sets it when releasing.
    - _Requirements: R1.9_
  - [x] 8.4 Docs in sync
    - `packages/core/README.md`: `slideMove`, `setMasterGain`, and a link to `docs/releasing.md`. Root `README.md` status line. Use the `jl-doc-steward` skill.
    - _Requirements: R10.2, R10.3_
  - [x] 8.5 Checkpoint: `pnpm typecheck`, `pnpm test`, and `pnpm build` pass, `pnpm --filter @jltnoorg/echocore pack --dry-run` lists only `dist/`, `package.json`, `LICENSE`, and `README.md`, and one review of the whole group 8 diff finds no blocking issues

## Notes

- Tests come first on purpose. The dependency graph schedules each group's test task before its implementation tasks.
- The graph lists the leaf tasks of the latest group (group 8). Groups 1 to 8 are all done; the Kiro spec format requires a non-empty graph, so the last group's waves stay as a record. Checkpoint tasks are never listed because they gate a group rather than produce code.
- Group 6 builds on the finished probing and spatial APIs and does not depend on group 5. Task 6.4 edits `src/index.ts`, which task 5.4 already changed, so it must keep the existing audio exports.
- Task 6.5 runs last so the README describes the final exports.
- Group 7 hardens the core after the whole-SDK review. Its tasks run one at a time, because they share one working tree and each test-first step leaves failing tests until its implementation lands.
- Group 7 changes the public API (new exports, a new default `pulseSpeed`, stricter audio validation, the origin-on-a-wall rule). The package is still unpublished at version `0.0.0`, so the version stays `0.0.0`; the owner sets the first published version.
- Group 8 adds API (`slideMove`, `AudioEngine.setMasterGain`) without changing existing behavior, and adds the release workflow. 8.1 and 8.3 touch different files and can run in parallel. 8.2 needs no `index.ts` change (`setMasterGain` is a method of the exported `AudioEngine`); it runs after 8.1 only to keep one test-first change in the working tree at a time. The owner reviews group 8 once, as a whole.
- For `echocore-map-scout`: the package is now `@jltnoorg/echocore` (ADR-0005). The `.echocore.json` format is unchanged by group 8. From group 7: the format is unchanged except error paths, which now use bracket form for non-identifier keys (for example `walls[0]["a b"]`). The design now also states rules that were already enforced: `version` is a single integer, bounds are not walls, coordinates lie in bounds with no tolerance, and ids are unique per list.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["8.1", "8.3"] },
    { "id": 1, "tasks": ["8.2"] },
    { "id": 2, "tasks": ["8.4"] }
  ]
}
```
