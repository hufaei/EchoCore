# Implementation Plan: echo-crypt

## Overview

Each top-level group can ship as its own pull request. Inside a group, tasks run in order unless the dependency graph says otherwise. Wherever a group adds pure rules, the test task comes before its implementation task, and the tests are derived from the spec rather than from the code. Property tests are tagged `// echo-crypt Property N: <name>` and use the fast-check default of 100 runs; each property has exactly one test. Adapter code (DOM, canvas, Web Audio, `OfflineAudioContext`) has no automated tests; it is checked by hand with the checklists in the design. Every group ends with a checkpoint where `pnpm typecheck` and `pnpm test` pass.

References: requirements in [requirements.md](requirements.md) (R1 to R19), module design, levels, sound table, checklists, and properties in [design.md](design.md) (Property 1 to Property 9), and the [shared app conventions](../shared-app-conventions.md). All constants named below are defined in the design and live in `src/config.ts` (the tuning module, R4.9) unless the design places them in another module; each group adds the constants it needs.

## Tasks

- [x] 1. Scaffold and deployment
  - [x] 1.1 Create the `echo-crypt` app package
    - `apps/echo-crypt/package.json`: name `echo-crypt`, `private: true`, `type: "module"`, dependency `"@jltnoorg/echocore": "workspace:^"`, dev dependencies `vite`, `typescript`, `vitest`, `fast-check` at the versions already locked in the workspace. No other dependency.
    - Scripts: `dev` = `vite`, `build` = `tsc --noEmit && vite build`, `typecheck` = `tsc --noEmit`, `test` = `vitest --run`. Agents never run `dev`.
    - `tsconfig.json` extends `../../tsconfig.base.json` with `module: "ESNext"`, `moduleResolution: "Bundler"`, `types: ["vite/client"]`, `noEmit: true`, and includes `src`, `test`, and `vite.config.ts`. `vite.config.ts` sets `base: "/EchoCore/echo-crypt/"`. EchoCrypt is scaffolded first, so SonarSight later matches these two files.
    - App code imports the core only from `@jltnoorg/echocore`; no deep imports into `packages/core/src/**` or `dist/**`. Asset URLs go through `import.meta.env.BASE_URL`.
    - _Requirements: R1.1, R1.2, R1.3, R1.4, R1.6, R1.9_
  - [x] 1.2 Fix the root typecheck and test order
    - Root `package.json`: `typecheck` = `pnpm --filter @jltnoorg/echocore build && pnpm -r typecheck`, `test` = `pnpm --filter @jltnoorg/echocore build && pnpm -r test`. Keep `build` and `check` as they are. No bash-only syntax.
    - Confirm `.github/workflows/ci.yml` still passes, since it calls the root scripts.
    - If SonarSight task 1.2 has already landed this change on the working branch, skip this task and say so in the report.
    - _Requirements: R1.5_
  - [x] 1.3 Pages workflow and landing page
    - `.github/workflows/pages.yml`: on push to `main` and `workflow_dispatch`; permissions `pages: write` and `id-token: write`; environment `github-pages`; install, build the core and EchoCrypt, assemble `_site/` with `site/index.html` at the root and `apps/echo-crypt/dist` under `echo-crypt/`; deploy with `actions/upload-pages-artifact` and `actions/deploy-pages`. SonarSight task 1.5 adds its own build-and-copy step later.
    - `site/index.html`: one static page with inline CSS and no required script, Kiroween flavor (dark, candlelit, a subtle pulse ring that stops under `prefers-reduced-motion`), two sentences about EchoCore, a link to `echo-crypt/`, SonarSight shown as "coming soon", and a link to the repository.
    - `.kiro/steering/structure.md`: add `site/` and `.github/workflows/pages.yml` to the tree.
    - Owner step (agents cannot do it): in the repository settings, set Pages source to "GitHub Actions" once, before the first deployment.
    - The workflow builds the core and EchoCrypt explicitly and copies only `apps/echo-crypt/dist` (R19.1); it does not try to detect other apps.
    - If SonarSight task 1.2 has already created the workflow and landing page, add only the EchoCrypt build-and-copy step and change the EchoCrypt card to a link.
    - _Requirements: R1.6, R1.7, R19.1, R19.2_
  - [x] 1.4 Implement `rng.ts` test-first as the smoke test
    - Write `test/rng.test.ts` first: `nextRandom` is pure (the same state gives the same value and next state), values lie in `[0, 1)`, `createRng(seed)` yields the same sequence as chained `nextRandom` from that seed, and `hashSeed` is stable for a fixed string. Confirm it fails against a stub.
    - Implement `nextRandom(state)` (mulberry32 as a pure step, `state = (s + 0x6d2b79f5) >>> 0`), `createRng(seed)`, and `hashSeed(text)` per the design's "Random numbers". No DOM or Web Audio types.
    - _Requirements: R1.8, R4.3, R13.10_
  - [x] 1.5 Deployable title screen with the headphones notice and Begin
    - `index.html`, `src/style.css` (the design's color tokens, type stacks, and focus ring), `src/main.ts`, and `src/ui.ts`: the title screen with "EchoCrypt", "Headphones strongly recommended", and a focused Begin button, plus Level select, Controls, and Settings buttons that group 7 fills in. No sound plays on the title, and it is readable within 1 s of load without waiting on anything.
    - The Begin handler is the only place that calls `createAudioEngine({ masterGain: 0.8, maxVoices: 24 })` (group 7 passes the stored volume; `maxVoices: 24` per the design's loop budget). If it throws, show "Audio could not start. You can play without sound." and continue. If `engine.context.state` is still `suspended`, show "Press any key to turn on sound" and call `resume()` from that key press.
    - A visually hidden polite live region and one `announce(text)` function in `main.ts`, used by every later announcement.
    - `pagehide` cancels the frame loop and disposes the engine (the renderer joins in group 3).
    - _Requirements: R2.1, R2.2, R2.5, R2.6, R2.7, R2.8, R15.5, R15.8_
  - [x] 1.6 Checkpoint: `pnpm typecheck`, `pnpm test`, and `pnpm build` pass, and `apps/echo-crypt/dist` exists with asset URLs under `/EchoCore/echo-crypt/`

- [x] 2. Level format, validator, and level 1
  - [x] 2.1 Author level 1 data
    - `src/levels/antechamber.echocrypt.json`, transcribed from the design's "The Antechamber" tables: the 14 walls in table order, player, key, door, exit, stones, seed, floor, and the `warden` wraith. `"emitters": []` and no `start` in the scene.
    - _Requirements: R3.13, R17.1_
  - [x] 2.2 Write the level tests
    - `test/arbitraries.ts`: the level generator from the design's "Shared generator rules" (shipped levels plus mutated copies whose positions move to walkable cell centers, found with a plain clearance check against every wall; random `stones`, `floor`, `activate`, `hearingThreshold`, `speedScale`, `seed`; each candidate kept only when `parseLevel(JSON.parse(JSON.stringify(candidate)))` is `ok`). Level files are imported with `?raw`. The input-sequence, attempt, and small-scene generators are added in 3.3 and 5.3.
    - `test/level.property.test.ts`: Property 6, with the full violation catalog and expected paths, the no-shared-objects walk, and the input-unchanged check.
    - `test/level.test.ts`: the `level` row of the example tests. `test/geometry.test.ts`: `pointSegmentDistance`, `closestPointOnSegment`, and `nearestWall` on endpoints, interior projections, and ties.
    - `test/levels.test.ts`: the Antechamber parses `ok` with the design's id, name, floor, seed, stones, 14 walls, and wraith settings; a corrupted copy is reported unavailable with its first error while the others stay playable. Reachability checks come in 5.7.
    - _Requirements: R3.1, R3.2, R3.3, R3.4, R3.5, R3.6, R3.7, R3.8, R3.9, R3.10, R3.11, R3.12, R3.13, R3.14_
    - _Properties: 6_
  - [x] 2.3 Implement `geometry.ts` and `level.ts`
    - `pointSegmentDistance`, `closestPointOnSegment`, `nearestWall` (the core exports no point-to-wall distance).
    - `Level`, `WraithSpec`, `Floor`, `LevelError`, `ParseLevelResult`, `LEVEL_FORMAT`, `LEVEL_VERSION`, `parseLevel` per the design's "Level file" and "Validation": table order, exact messages, core `parseScene` errors prefixed with `scene`, bracket paths for non-identifier keys, the 50-error cap, no `level` key on failure, new objects on success, headings normalized, position and `door.wallId` checks skipped when the scene is invalid, quoted ids cleaned and truncated to 32 characters.
    - _Requirements: R3.1 to R3.12_
  - [x] 2.4 Implement `levels.ts`
    - `SHIPPED_LEVEL_IDS` and `loadShippedLevels(texts)`: `JSON.parse` inside `try` (`the level file is not valid JSON` at the root), then `parseLevel`, returning a playable or unavailable entry per level. Bundle the files with `?raw`, so there is no runtime fetch. Only the Antechamber exists until 6.4.
    - _Requirements: R1.7, R3.13, R3.14_
  - [x] 2.5 Checkpoint: `pnpm typecheck` and `pnpm test` pass

- [x] 3. Simulation core and the clap: first playable
  - [x] 3.1 Write the input, clock, and player tests
    - `test/input.test.ts`, `test/clock.test.ts`, and `test/player.test.ts`: the `input`, `clock`, and `player` rows of the example tests (bindings, sneak over run, presses used once, repeats, `blur`, mouse clamp; the 0.25 s cap, at most 5 steps, `alpha` in `[0, 1)`, the short arc across `PI`; diagonal speed, 2.6 rad/s, strides, no noise-relevant move into a wall, the scrape at 0.4 m and not at 0.45 m).
    - _Requirements: R4.1, R4.5, R4.6, R5.1, R5.3, R5.4, R5.5, R5.6, R5.9, R5.10_
  - [x] 3.2 Implement `input.ts`, `clock.ts`, and `player.ts`
    - `Command`, `KEY_BINDINGS` (the single table, including `overlay` on `KeyH`), `resolveKey`, `InputLatch`, `pressKey`, `releaseKey`, `addMouseTurn` (`MOUSE_RADIANS_PER_PIXEL = 0.0025`), `takeFrame`, `InputFrame`.
    - `STEP_SECONDS`, `advanceClock`, `interpolateListener`.
    - `Gait`, `PlayerState`, `gaitOf`, `movePlayer` (turn first, normalized direction, speeds 0.8, 1.5, 3.0 m/s, core `slideMove` with radius 0.3 m, the 1e-6 m "moved" rule, strides 0.55, 0.75, 1.0 m), `wallContact`.
    - In `config.ts`: `GAME_TUNING = createTuning({ rearLowpassFactor: 0.35 })`, the one `Tuning` for every `spatialize` call in the app, and the player constants.
    - _Requirements: R1.8, R4.1, R4.5, R4.6, R4.9, R5.1, R5.3, R5.4, R5.5, R5.6, R5.9, R5.10_
  - [x] 3.3 Write the simulation and reveal tests
    - First add the `SimState`, `SimEvent`, and `Outcome` types to `sim.ts` exactly as the design's "State" and "Events" (the full event union, so group 4 can plan sounds for every event), with `step` as a stub. Wraith fields use a minimal `WraithState` and `createWraith` in `wraith.ts` that group 5 completes; the `nav` field is added in 5.9.
    - `test/arbitraries.ts`: input sequences (runs of held frames, press rates, mouse turn, the noise bias option) and attempts in `[0, 20]`.
    - `test/sim.property.test.ts`: Property 2, with deep-frozen states and input frames (set an explicit per-test timeout, for example 60 s: 100 runs of up to 900 steps exceed the Vitest default of 5 s), the restart-from-step-`k` check, and the same-object return after an outcome (built by setting `outcome` on a state).
    - `test/movers.property.test.ts`: Property 5, over the player and every wraith in the state, with the noise bias in half of the runs. It needs no edit when wraiths start moving in group 5.
    - `test/sim.test.ts`: the clap cases of the `sim` row (360 rays at 30 m; denied within 119 steps with the remaining time; accepted at 120). The noise cases come in 5.1.
    - `test/reveal.test.ts`: the `reveal` row (6 nearest walls with delay `d * 0.03`, a key behind a wall at 0.35, a taken key not revealed, the door outline only when a ray hits the door, the same plan with and without wraiths).
    - _Requirements: R4.2, R4.3, R4.4, R5.6, R6.1, R6.2, R6.4, R6.5, R6.6, R11.8_
    - _Properties: 2, 5_
  - [x] 3.4 Implement `sim.ts` steps 1 to 5 and 13, and `reveal.ts`
    - `createInitialState(level, attempt)` with RNG state `(level.seed + attempt) >>> 0`; `step(state, input, dt)` as a pure function: the outcome guard, cooldown countdowns, player, clap (`probe` with 360 rays and 30 m, cooldown 120 steps, `clap` or `clapDenied`), throw stub (group 6), `tick + 1`. `sceneWithoutWall`.
    - `planClapReveal` (echoes grouped by wall, nearest hit, 6 nearest, `spatialize` with 0 walls and the cue delay; key and exit markers with the 1 or 0.35 factor; the door outline) and the `EchoPlan` and `MarkerReveal` types. No wraith input.
    - _Requirements: R1.8, R4.2, R4.3, R4.4, R5.6, R6.1, R6.2, R6.4, R6.5, R6.6, R11.8_
  - [x] 3.5 Implement the view adapter `view.ts`
    - Canvas sizing for the sonar and overlay canvases with a `ResizeObserver` and the device pixel ratio; renderer recreation on a ratio change and on every level start.
    - `createSonarRenderer` with `pixelsPerMeter: 28 * dpr`, `pulseSpeed: 1 / GAME_TUNING.delayPerMeter`, `holdSeconds: 0.3`, `fadeSeconds: 1.2`, color `#00e5ff`, and `reducedMotion` read once from `prefers-reduced-motion` and passed explicitly (the overlay uses the same flag); call `sonar.start()` right after creating it, since the renderer draws only between `start()` and `stop()`; `dispose()` it on recreation, on leaving a level, and on `pagehide`.
    - Overlay drawing per "Rendering layers": key and exit markers with `worldToScreen`, `revealTime`, and `hitOpacity` (fade 0.6 s under reduced motion), the door outline in `--door`, touched-wall outlines, the player triangle; CSS `drop-shadow` glow. Wraiths are never drawn here outside the hearing overlay (group 8).
    - _Requirements: R6.3, R6.4, R6.7, R12.5, R15.1, R15.3, R15.7_
  - [x] 3.6 Wire the play screen and the frame loop
    - Begin starts the Antechamber (group 7 adds the level card and level select). The frame loop per the design's "Startup, frame loop, and teardown" step 5: `advanceClock`, `takeFrame`, `step`, event dispatch, `interpolateListener`, `setListener` and `setView` with the same listener.
    - Keyboard through `resolveKey` with `preventDefault` for every bound code during play; pointer lock on canvas click and `movementX` turning; `blur` releases input; `beforeunload` while a level is in progress.
    - Minimal pause: Escape, `visibilitychange` to hidden, window `blur`, or losing pointer lock stops stepping and resets the accumulator; group 7 adds the pause dialog.
    - Level start creates the renderer through `view.ts` (whose create helper calls `sonar.start()`, task 3.5); leaving the level and `pagehide` call `sonar.dispose()`.
    - Clap events: `sonar.pulse(event.probe)` and `planClapReveal` with `t0 = performance.now() / 1000` in the same frame. A DOM HUD (`aria-hidden`) with the clap ring and "Clap ready"; a denied clap flashes it.
    - _Requirements: R4.5, R4.6, R4.7, R4.8, R5.2, R5.7, R5.8, R6.2, R6.3, R6.7, R15.3, R15.4_
  - [x] 3.7 Checkpoint: `pnpm typecheck` and `pnpm test` pass, and the Antechamber can be walked and read with claps, silently

- [x] 4. Sound system
  - [x] 4.1 Write the cue chain and recipe tests
    - `test/variants.property.test.ts`: Property 8, with pool counts from 1 to 4 including the counts of `RECIPES`.
    - `test/variants.test.ts`, `test/mixer.test.ts`, `test/murmur.test.ts`, and `test/recipes.test.ts`: the `variants`, `mixer` (`composeGain(0.5, NaN)`, snapshot ramp start, mid, hold, recovery, two snapshots multiply, the low-pass cap minimum), `murmur`, and `synth/recipes` rows (attacks, the 30 ms death sting attack, levels at most 0.8, variant counts, D minor frequencies with the named exceptions, whole loop cycles).
    - _Requirements: R13.2, R13.6, R13.7, R13.8, R13.9, R14.2_
    - _Properties: 8_
  - [x] 4.2 Implement the pure sound modules
    - `scale.ts` (`D_MINOR_HZ`, `noteHz`), `mixer.ts` (`BusId`, `composeGain`, `Snapshot`, `SNAPSHOTS` with `clapReveal`, `keyPickup`, `death`, `pause`, `snapshotFactor`, `lowpassCap`), `variants.ts` (`createVariantPicker`, seed `0xec40`, the SonarSight contract), `murmur.ts` (`Mood`, `MOODS`, `MurmurState`, `tickMurmur`, seed `0xec41`).
    - `synth/recipes.ts`: `SoundId` and every row of the sound table as data, including the murmur syllable pools per mood; seeds `hashSeed(soundId) + variantIndex`.
    - In `config.ts`: `BUS`, `DUCK_3DB`, sound levels, and the snapshot defaults (3 dB, 80 ms in, 300 ms out).
    - _Requirements: R1.8, R13.1, R13.2, R13.3, R13.5, R13.6, R13.7, R13.8, R13.9, R14.2_
  - [x] 4.3 Implement the synthesis adapter `synth/render.ts`
    - Render every `(soundId, variant)` with `new OfflineAudioContext(1, Math.ceil(seconds * 48000), 48000)` from the recipes, starting on page load while the title shows; seeded noise, a gentle low-pass on tonal bodies, peak-normalized to 0.5; seamless loops (whole cycles, 50 ms noise crossfade, the Shepard-Risset loop by construction). Report progress.
    - Begin before the bank is ready shows "Preparing sounds" with a progress bar and continues when it completes; a failed render is treated like a failed engine. No `AudioContext` before Begin.
    - _Requirements: R2.3, R2.4, R13.9, R13.10, R14.2_
  - [x] 4.4 Write the audio plan and gain tests
    - `test/gains.property.test.ts`: Property 7, the one test file for it, created here: every cue of `planEventSounds` over simulated runs and of hand-built events of every `SimEvent` kind, of `planLoops` for every state, and of `tickMurmur`, with random picker seeds, snapshots, reduced intensity, and `alpha`; `composeGain` of up to 8 arbitrary doubles; `snapshotFactor` for every bus and time. 5.10 adds `threatCues` and 7.1 adds `parseVolume`.
    - `test/audio-plan.test.ts`: the `audio-plan` row (scrape layer in the same frame, `step.water.run`, the door grind enter, loop at gain 0, and exit 1.2 s later, at most 8 loops with 3 hunting wraiths and an opening door, `huntEnter` and `huntExit`, and the app-side long fade: the ambience target gain is 0 at its start, half at 1 s, and full from 2 s).
    - _Requirements: R13.1, R13.3, R13.4, R13.5, R13.12, R13.13, R14.1_
    - _Properties: 7_
  - [x] 4.5 Implement `audio-plan.ts`
    - `SoundRequest`, `LoopRequest`, `headLockedCue`, `worldCue` (with `wallsBetween` and `GAME_TUNING`), `planEventSounds` for every event kind (clap layers, echoes with their delays, steps by floor and gait plus the scrape layer, impacts, key, door, wraith steps, hunt enter and exit, escape, death sting or the soft one), `planLoops` (ambience, moans with the mode factor, hunt loop, door grind, at most 8), the gain formula of "Buses, levels, snapshots" including the reduced-intensity factor of 0.5 on the stinger bus and the hunt sounds.
    - _Requirements: R1.8, R6.6, R12.1, R13.1, R13.3, R13.4, R13.5, R13.12, R14.1, R14.4_
  - [x] 4.6 Implement the audio adapter `audio.ts` and wire sound
    - Own the engine; play `SoundRequest`s; no-ops when audio is unavailable. Loops start at gain 0 and `updateLoop` to the target in the same frame; release with `updateLoop` to 0 and `stopLoop` 0.3 s later; a `startLoop` that returns `false` is retried next frame.
    - Clap layers and up to 6 echoes in the frame of the pulse, with the `clapReveal` snapshot; footsteps and scrapes; `uiDenied` on a denied clap; the ambience loop faded in over 2 s at level start; `levelToll` as the first sound after Begin; murmur schedulers per active wraith each frame; snapshot low-pass caps applied to loops and new one-shots.
    - _Requirements: R2.2, R2.4, R6.2, R6.6, R13.4, R13.6, R13.7, R13.12, R13.13_
  - [x] 4.7 Checkpoint: `pnpm typecheck` and `pnpm test` pass, and the Antechamber plays with clap, echoes, steps, and ambience

- [x] 5. Noise, hearing, wraiths, navigation, and threat cues
  - [x] 5.1 Write the noise tests
    - `test/noise.property.test.ts`: Property 1 (whole-run simulation; set an explicit per-test timeout, for example 60 s), with exact comparisons using the module's arithmetic, including steps with `stoneImpact` or `doorOpening` events once group 6 emits them.
    - `test/sim.test.ts`: add the noise cases (rates per floor and gait after 60 steps, decay to 0, a clap adds 0.35).
    - _Requirements: R6.1, R7.1, R7.2, R7.3, R7.4, R7.6_
    - _Properties: 1_
  - [x] 5.2 Implement the noise rule and the noise bar
    - Step 6 of the design's step order with the rate table; the clap adds 0.35; impacts and the door never change `noise`.
    - HUD: the bottom-center noise bar (4 px, 40 % width, bone fill that turns `--blood` above 0.6).
    - _Requirements: R6.1, R7.1, R7.2, R7.3, R7.4, R7.5, R7.6_
  - [x] 5.3 Write the hearing tests
    - `test/arbitraries.ts`: the small-scene generator (bounds 2 to 30 m, up to 15 walls, through `parseScene`).
    - `test/hearing.property.test.ts`: Property 3. `test/hearing.test.ts`: the `hearing` row (the distance table rows at 13.9 and 14.1 m open, 5.5 and 5.7 m through one wall, threshold 0.01 doubles them, presence with noise 0 never heard).
    - _Requirements: R8.1, R8.3, R8.4, R8.5_
    - _Properties: 3_
  - [x] 5.4 Implement `hearing.ts`
    - `Sound`, `HearingRecord`, `Hearer`, `perceivedLevel`, `hearSounds(hearer, sounds, scene, tuning)` (a `Hearer` is `{ id, position, heading, threshold }`, so this module does not import `wraith.ts`), using only `spatialize` with `GAME_TUNING` and `wallsBetween` on the active scene, and `heard = perceived > threshold`. No other rule.
    - _Requirements: R1.8, R8.1, R8.3, R8.4, R8.5_
  - [x] 5.5 Write the navigation tests
    - `test/nav.property.test.ts`: Property 4, with the first-principles oracle graph and Dijkstra. It uses the small-scene generator that 5.3 adds to `test/arbitraries.ts`, so it runs after 5.3. `test/nav.test.ts`: the `nav` row (21 x 8 grid for 10.2 m x 4 m, no corner cutting, a thin wall cuts an edge, the nearest reachable cell).
    - _Requirements: R9.8, R9.9_
    - _Properties: 4_
  - [x] 5.6 Implement `nav.ts`
    - `NavGrid`, `buildNavGrid(scene, clearanceMeters)` with 0.5 m cells and an 8-bit edge mask per cell, `cellOf`, `cellCenter`, `isConnected`, `findPath` (A* with octile heuristic, binary heap ordered by `(f, h, index)`, fixed neighbor order), `nearestReachableCell`.
    - _Requirements: R1.8, R9.8, R9.9_
  - [x] 5.7 Add the level checks for the Antechamber
    - In `test/levels.test.ts`: the R17.2 checks of the design's "Level checks" with a 0.3 m player grid and a 0.35 m wraith grid. If a check fails, fix the level in the design first, then the JSON; never loosen the test.
    - _Requirements: R17.2_
  - [x] 5.8 Write the wraith tests
    - `test/wraith.property.test.ts`: Property 9 (whole-run simulation; set an explicit per-test timeout, for example 60 s), with the noise bias in half of the runs. `test/wraith.test.ts`: the `wraith` row (dormant until woken, patrol pause in `[90, 150)` steps, patrol to investigate on a sound, investigate to hunt at 45 consecutive steps and not at 44 with a gap, linger 180 steps then the nearest patrol point, hunt to investigate on a louder sound and after 60 unheard steps, the stuck valve at 120 steps, `speedScale`). The wake is driven by a `keyTaken` input to `stepWraith`, which the key phase supplies in 6.2.
    - `test/sim.test.ts`: `lastHearing` lists every active wraith and sound of the step; caught at 0.59 m with no wall, not caught at 0.59 m through a wall (a hand-built state with a thin test wall between the centers; simulated movers never get that close across a wall).
    - _Requirements: R9.1, R9.2, R9.3, R9.4, R9.5, R9.6, R9.7, R9.10, R9.12_
    - _Properties: 9_
  - [x] 5.9 Implement `wraith.ts` and the wraith steps of `sim.ts`
    - Complete `WraithState`, `ALLOWED_TRANSITIONS` (exactly five edges), `createWraith` (start at `patrol[0]`, facing `patrol[1]` or north), `stepWraith` per "Wraith state machine": hearing, at most one mode change, planning with replanning rules, `slideMove` with radius 0.35 m, `wraithStep` every 0.8 m, the safety valve.
    - `sim.ts`: the `nav` field built at level start with 0.35 m clearance, `lastHearing`, step 10 (the presence sound; impacts and the door join in 6.2), step 11, and the `lost` half of step 12.
    - Re-run Properties 2 and 5 with the noise bias; they now exercise moving wraiths.
    - _Requirements: R8.2, R9.1 to R9.7, R9.10, R9.12_
  - [x] 5.10 Write the threat tests
    - `test/threat.test.ts`: the `threat` row (0.55 for a hunting wraith at 0 m, about 0.069 on patrol at 10 m, none at 10.01 m, none for dormant wraiths, a cue through a wall, bearing positive on the right).
    - Extend `test/gains.property.test.ts` (Property 7): every `threatCues` strength is in `[0, 0.55]`.
    - _Requirements: R12.2_
    - _Properties: 7_
  - [x] 5.11 Implement `threat.ts` and wire the wraiths
    - `threatCues(listener, wraiths)` with the design's strength formula and color `#b3122e`; `sonar.setDirectionCues` every frame with interpolated positions (an empty list when none).
    - Audio: moan loops, wraith steps, and whispers at the interpolated wraith positions through `worldCue`, the hunt tone while any wraith hunts, loops faded on mode changes.
    - _Requirements: R12.1, R12.2, R12.5_
  - [x] 5.12 Checkpoint: `pnpm typecheck` and `pnpm test` pass, and a wraith can be heard through walls and evaded

- [x] 6. Stones, levels 2 and 3, key, door, exit, win, and lose
  - [x] 6.1 Write the stones, key, door, and ending tests
    - `test/sim.test.ts`: the `sim` stones row (pulled back 0.05 m from a wall 5 m ahead, 8 m with no wall, 5 m lands after 25 steps, an impact adds no noise, `throwDenied` with `first` once) and the key, door, and end row (key at 0.6 m and dormant wraiths wake; locked feedback at most every 180 steps; opening 72 steps, then a new active scene without the door wall, the level scene unchanged, and the nav grid rebuilt; won with key, open door, and exit radius; won beats lost in one step).
    - `test/reveal.test.ts`: `planStonePulse` is a 90-ray, 3 m probe from the landing point.
    - _Requirements: R9.2, R9.11, R10.1, R10.2, R10.3, R10.4, R10.5, R11.1, R11.2, R11.3, R11.4, R11.5, R11.8_
  - [x] 6.2 Implement throws, stones, key, door, and outcome
    - `sim.ts` steps 5, 7, 8, 9, and the `won` half of 12 per the design: the single-ray throw probe with an 8 m maximum, flight `max(1, round(d / 12 * 60))` steps, impact sounds (loudness 0.4) and the door sound (loudness 0.3) in the step's sound list, the key at 0.6 m waking dormant wraiths, the door within 0.9 m (locked throttle 180 steps, opening 72 steps, `sceneWithoutWall`, nav rebuild), won checked before lost, `endedAtTick`.
    - `reveal.ts`: `planStonePulse`.
    - _Requirements: R8.2, R9.2, R9.11, R10.1, R10.2, R10.4, R10.5, R11.1, R11.2, R11.3, R11.4, R11.5, R11.8_
  - [x] 6.3 Write the level 2 and 3 tests
    - In `test/levels.test.ts`: the Ossuary and the Bell Crypt match the design (ids, names, floors, seeds, stones, wall counts 25 and 35, wraith settings) and pass the R17.2 checks; the Property 6 base set now includes all three levels through `test/arbitraries.ts`.
    - _Requirements: R3.13, R17.1, R17.2_
  - [x] 6.4 Author levels 2 and 3
    - `src/levels/ossuary.echocrypt.json` and `src/levels/bell-crypt.echocrypt.json` from the design tables (walls in table order; the pillars in the order `nw`, `sw`, `ne`, `se`, and within each pillar `n`, `e`, `s`, `w`). Add both to `SHIPPED_LEVEL_IDS`. If a check in 6.3 fails, fix the design first, then the JSON.
    - _Requirements: R3.13, R17.1, R17.2_
  - [x] 6.5 Wire stones, key, door, and endings
    - Stones: head-locked whoosh, the floor's impact at the landing point, `sonar.pulse(planStonePulse(...))`, HUD "Stones N", `uiDenied` and "No stones left" once per level.
    - Key: `keyChime` with the `keyPickup` snapshot, the glint, HUD "Key: taken", "Key taken". Door: locked thud, outline flash, HUD hint "Needs the key" for 2 s, "The door is locked"; grind enter, loop, and exit with the outline shrinking toward its `a` end, "The door is opening" and "The door is open".
    - Win: fade wraith loops, `huntExit` if hunting, `escape`, a basic win screen with the level name and `m:ss` time, "Level cleared". Lose: `deathSting` (or `deathStingSoft`) with the `death` snapshot, the red flash and shake (or the slow fade under reduced intensity), a basic lose screen, "Caught", and `R` or `Enter` retrying with `attempt + 1`. Remove `beforeunload` at the end.
    - _Requirements: R6.4, R10.3, R10.4, R10.5, R11.1, R11.3, R11.6, R11.7, R12.3, R14.4, R15.4, R15.5_
  - [x] 6.6 Checkpoint: `pnpm typecheck` and `pnpm test` pass, and all three levels can be played from start to escape

- [x] 7. Menus, settings, progress, and captions
  - [x] 7.1 Write the settings, progress, controls, and captions tests
    - `test/settings.test.ts` and `test/progress.test.ts`: the `settings`, `progress` row. `test/controls.test.ts`: every binding and the mouse row. `test/captions.test.ts`: the `captions` row (band edges, "through a wall" and "through 2 walls", the 4 s per-wraith throttle, at most 3 visible).
    - Extend `test/gains.property.test.ts` (Property 7): `parseVolume` of any string or `null` is in `[0, 1]`.
    - _Requirements: R12.4, R14.3, R14.5, R16.1, R16.3_
    - _Properties: 7_
  - [x] 7.2 Implement `settings.ts`, `progress.ts`, `controls.ts`, and `captions.ts`
    - Storage keys, `parseVolume` (a trimmed, non-empty decimal string in `[0, 1]`, rounded to 0.05; `""` and anything else gives 0.8), `parseFlag`, `stepVolume`; `parseProgress`, `markCleared`, `isUnlocked`; `controlsModel()` built from `KEY_BINDINGS`; `describeBearing` (the design's exact band comparisons), `captionFor`, `CaptionQueue`.
    - _Requirements: R1.8, R12.4, R14.3, R14.5, R16.1, R16.3_
  - [x] 7.3 Title, level select, controls, settings, and the level card
    - Storage reads and writes in `ui.ts` inside `try`/`catch`, each field falling back on its own, with "Settings will not be saved in this browser." when storage throws. The engine is created with the stored volume.
    - Begin starts the first unlocked level not yet cleared. Level select: three buttons in order with "Cleared", "Locked", or "Unavailable: <first error>" (via `textContent`); locked and unavailable buttons keep focus with `aria-disabled="true"`; Up and Down move within the list.
    - Controls screen from `controlsModel()` plus the mouse row and the C recommendation. Settings: the labeled Volume range (`step="5"`, `aria-valuetext`, `setMasterGain`), Reduced intensity, and Sound captions checkboxes.
    - Level card with the level name for 1.6 s and `levelToll`; any key skips it. Menu sounds `uiMove`, `uiSelect`, `uiBack`. No login, no server, no analytics.
    - _Requirements: R2.2, R2.7, R3.14, R14.3, R14.5, R14.6, R15.8, R16.1, R16.3, R16.5_
  - [x] 7.4 Pause, win, and lose menus, and reduced intensity
    - The pause `<dialog>` with Resume, Restart, Volume, Reduced intensity, Sound captions, Controls, and Quit to title; it opens from every pause trigger of 3.6, exits pointer lock, applies the `pause` snapshot, releases held input, and announces "Paused"; Escape or Resume closes it and removes the snapshot. Dialogs return focus on close.
    - Win screen: Next level (when there is one) and Level select; the level is stored as cleared and the next unlocked. Lose screen: Retry and Level select.
    - Reduced intensity applies the soft death sting, halves the stinger bus and hunt tone, replaces the red flash with a 900 ms fade, and drops the shake.
    - _Requirements: R4.7, R4.8, R11.6, R11.7, R13.6, R14.3, R14.4, R16.2, R16.4_
  - [x] 7.5 Captions
    - The bottom-center caption strip (bone on 60 % black, 2.5 s each, at most 3) when captions are on, for the sources the design lists, with `relativeBearing` and wall counts. Captions turn on for the session when audio fails.
    - _Requirements: R2.8, R12.3, R12.4_
  - [x] 7.6 Checkpoint: `pnpm typecheck` and `pnpm test` pass, and the game is complete from title to the third level with keyboard only

- [ ] 8. Showcase polish
  - [x] 8.1 Write the hearing overlay tests
    - `test/hearing-overlay.test.ts`: the `hearing-overlay` row (labels for heard and unheard records, such as `presence 0.031 > 0.020 · 1 wall · heard`; the model leaves a frozen state deep-equal).
    - _Requirements: R18.2_
  - [x] 8.2 Implement the hearing overlay
    - `hearing-overlay.ts`: `hearingOverlayModel(state)` returning primitives (wraith rings, ids and modes, dashed paths, heard and unheard lines with labels, the legend). `view.ts` draws it; `H` toggles a flag in `main.ts` only, off by default, never reaching `step`; the HUD shows "Hearing overlay (H)" while on. Labels stay readable in a 960 x 1080 window.
    - _Requirements: R5.1, R12.5, R18.2_
  - [x] 8.3 Visual mood and motion
    - Load the `jl-emil-design-eng` and `jl-animate` skills before changing any motion.
    - The title serif, candle-flicker afterglow (irregular 2.7 s track), fog vignette and drifting fog layers (below 4 % on the play screen), 400 ms fades through black, the win glow, the lose flash and shake, per "Visual design". Under `prefers-reduced-motion`: no drift, flicker, shake, or sliding, 150 ms crossfades, and every reveal, marker, outline, arc, and the door shrinking stay.
    - The first-30-seconds hints ("Space to clap" after 2 s in level 1, then the move and turn hint until 3 m moved) and the timing targets of the design's table.
    - _Requirements: R15.1, R15.2, R15.6, R15.8, R18.3_
  - [ ] 8.4 Sound mix, CC0 sourcing, and owner listening pass
    - The owner runs the game with headphones (the owner starts `pnpm --filter echo-crypt dev`; agents never do) and walks the design's Audio (game) checklist. Tuning changes go only into `config.ts` and `synth/recipes.ts`, stay within the hearing-safety bounds, and keep Properties 7 and 8 green.
    - If a sound cannot be synthesized well (candidates: water steps and splashes, bone rattles), use a CC0 recording from Freesound or OpenGameArt: trimmed, normalized to the same peak, loaded through `import.meta.env.BASE_URL`, registered in `THIRD_PARTY_NOTICES.md` with its source URL, author, and license, with the CC0 deed in `licenses/CC0-1.0.txt`; the app's audio stays under 2 MB.
    - If the owner provides the Celeste FMOD screenshots, replace the defaults (variant counts, pitch and level offsets, duck depth, ramps) in `config.ts`, `synth/recipes.ts`, and the design's sound and snapshot tables in the same change.
    - _Requirements: R13.2, R13.6, R13.11, R13.14, R14.2_
  - [ ] 8.5 Owner playtest pass
    - The design's Game feel checklist with at least one first-time player: level 1 within three tries, first clears of about 2 to 4 minutes, losses explained with H, interpolation at 60 Hz and 144 Hz, the Bell Crypt lure working when quiet and failing when noisy. Record tries and times. Tuning goes into `config.ts` and the level files; level changes update the design tables first and keep the level checks green.
    - _Requirements: R4.9, R17.3_
  - [ ] 8.6 Storyboard rehearsal
    - The design's showcase checklist: 0:00 to 0:15 (fresh profile, title, Begin, first clap in the Antechamber), 0:15 to 1:15 (sneak, a wraith through a wall with caption and arc, a stone lure, key, door, escape, with the shipped seeds), 2:05 to 2:30 (960 x 1080 window with H on next to SonarSight; if SonarSight is not deployable yet, check the window size alone and repeat before recording), and the first-30-seconds targets.
    - _Requirements: R18.1, R18.3_
  - [ ] 8.7 Checkpoint: `pnpm typecheck` and `pnpm test` pass, and the owner accepts the listening pass, the playtest, and the rehearsal

- [ ] 9. Finish
  - [ ] 9.1 Run the game's manual checklists
    - The design's Audio (game), Visual sound off, Keyboard and pointer, and Reduced motion and intensity checklists in the latest Chrome, Edge, and Firefox on Windows (Safari best effort), plus no console errors in each. Record each result in the report. The Deployment item runs after the merge to `main`.
    - _Requirements: R1.7, R2.1, R5.7, R5.8, R12.3, R14.4, R15.6, R15.8, R15.9, R19.4_
  - [ ] 9.2 Run the deferred core checklists
    - The design's Core Audio and Core Canvas checklists (deferred from `core-sdk` tasks 5.6 and 6.6), the Canvas one with the game's renderer. The "sixteen loops plus one one-shot" item runs on the core demo page, because the game's engine has 24 voices. Record each result in the report.
    - Then mark the passing items in the Audio and Canvas checklists of `.kiro/specs/core-sdk/design.md`, with one line naming the browsers and the date. A failing item goes to the `core-sdk` spec as a finding; it is not fixed in the app.
    - _Requirements: R2.2, R6.3, R14.3_
  - [x] 9.3 Write `apps/echo-crypt/README.md`
    - What EchoCrypt is; headphones; how to run it (`pnpm install`, `pnpm --filter @jltnoorg/echocore build` once, then `pnpm --filter echo-crypt dev`); the controls from `KEY_BINDINGS`; the `echocrypt-level` version 1 format with its field table; the sound design (buses, snapshots, variant pools, the murmur machine, D minor); "the wraith is a listener too"; the playtest results from 8.5; a link to this spec.
    - _Requirements: R19.3_
  - [x] 9.4 Docs in sync
    - Use the `jl-doc-steward` skill. Root `README.md`: status line and the Pages links (`https://hufaei.github.io/EchoCore/` and `.../echo-crypt/`). `THIRD_PARTY_NOTICES.md`: every CC0 entry from 8.4 is present with URL, author, and license, or the file states that EchoCrypt ships no recordings. `.kiro/steering/structure.md` matches the tree. Docs describe what the code does today.
    - _Requirements: R13.11, R19.1, R19.2, R19.3_
  - [ ] 9.5 Checkpoint: `pnpm typecheck`, `pnpm test`, and `pnpm build` pass, the reviewer's whole-app review finds no blocking issues, and after the merge to `main` the Pages deployment item passes

- [ ] 10. Threat cue, first-time guide, and sound sets (changes from the first owner playtest)
  - Built implementation first, then tests (owner decision: no test-first for this group). Each implementation task runs the existing tests and leaves the workspace typechecking.
  - [x] 10.1 Implement the new threat cue
    - `config.ts`: the cue constants (color stops, the 0.45 floor, the 1.5 m fade-in, the pulse range 0.6 to 1 and rate 1.5 Hz); remove `THREAT_MAX_STRENGTH` and `THREAT_MODE_WEIGHT` when nothing else uses them.
    - `threat.ts`: `threatStrength(d)`, `threatColor(d)`, `huntPulse(nowSeconds)`, and `threatCues(listener, wraiths, nowSeconds)` per "Threat cues". `main.ts` passes the frame's `now` (seconds) and nothing else changes there.
    - The tests of 10.2 already exist in the working tree; make them pass.
    - Reworked in 10.12: the game now draws `threatWaves` as ripples on the overlay canvas and no longer calls `threatCues`, `huntPulse`, or `sonar.setDirectionCues`; those stay in `threat.ts` and `config.ts` with their tests.
    - _Requirements: R12.2, R12.6, R15.1_
  - [x] 10.2 Threat cue tests
    - `test/threat.test.ts` (the new `threat` row of the design), `test/threat.property.test.ts` (Property 10), and the Property 7 bound `[0, 1]` in `test/gains.property.test.ts`. Review them against the design and fix gaps; keep generators local.
    - _Requirements: R12.2, R12.6_
    - _Properties: 7, 10_
  - [x] 10.3 Implement `guide.ts` and the storage keys
    - `guide.ts` (pure, no DOM): `guideStep(state, obs)`, `CARD_TEXT`, `CONTROLS_HINT`, `NOISE_HINT`, `WAVE_HINT`, the state and observation types, `INITIAL_GUIDE_STATE` (as reworked in 10.12). `settings.ts`: add `guideDone: 'echo-crypt.guideDone'` and `devSoundSet: 'echo-crypt.dev.soundSet'` to `STORAGE_KEYS`. `config.ts`: the guide numbers (noise hint at 0.15 for 8 s, wave hint 8 s, hint delay 2 s, 3 m).
    - _Requirements: R20.1, R20.2, R20.3, R20.4, R20.5_
  - [x] 10.4 Guide tests
    - `test/guide.test.ts` (the `guide` row of the design), `test/guide.property.test.ts` (Property 11, local generators), and the `guideDone` and `devSoundSet` keys in `test/settings.test.ts`.
    - _Requirements: R20.1, R20.2, R20.3, R20.4, R20.5_
    - _Properties: 11_
  - [x] 10.5 Wire the guide
    - `index.html`, `style.css`, `ui.ts`, `main.ts`: `<dialog id="dlg-guide">` with a title, text, Continue (focused), and "Skip the guide"; the freeze and continue flow of the design's "First-time guide" (release held input, remember and restore pointer lock, `pause` snapshot, canvases keep drawing, the pause triggers return while a card is open, Escape continues); the observation built each frame; the inline hint line replaces the two old hint lines; each hint announced once in the live region; `lose-tip` on the lose screen; the guide flag written on clearing level 1, on skip, and from the "First-time guide" checkbox in the settings screen and the pause menu.
    - Load the `jl-emil-design-eng` and `jl-animate` skills before writing the card's motion.
    - _Requirements: R20.1 to R20.9, R15.5, R16.4_
  - [x] 10.6 Implement `synth/sets.ts`
    - Pure module per "Sound sets": `SOUND_SET_IDS`, `DEFAULT_SOUND_SET`, `applySoundSet(recipes, id)`, `parseSoundSet(raw)`, the `Voicing` table with the starting values. No wiring and no change to `recipes.ts` or `render.ts`.
    - _Requirements: R21.1, R21.4, R21.5_
  - [x] 10.7 Sound set tests
    - `test/recipes.test.ts`: run every existing check for the shipped recipes and again for each set from `SOUND_SET_IDS` (`it.each`). `test/sound-sets.test.ts`: the `sound-sets` row of the design.
    - _Requirements: R13.2, R13.8, R13.9, R13.10, R14.1, R14.2, R21.1, R21.4_
  - [x] 10.8 Wire the sound sets
    - Choose the set once at startup (`DEFAULT_SOUND_SET` in production; in a development build `?sounds=` over the stored key over the default) and render the bank from `applySoundSet(RECIPE_LIST, id)`. The "Sound set" select in the settings screen and the pause menu is shown only when `import.meta.env.DEV` (`ui.ts` removes it otherwise); it writes `echo-crypt.dev.soundSet` and calls `location.reload()`. Production ignores the key and the URL parameter.
    - `pnpm --filter echo-crypt build` must succeed.
    - _Requirements: R21.2, R21.3_
  - [x] 10.9 Docs
    - Use the `jl-doc-steward` skill. `apps/echo-crypt/README.md`: the threat cue (distance, color, hunting; the sound-wave ripples since 10.12), the first-time guide and how to see it again, and the development sound sets (`?sounds=`, the select, how to promote a favorite). Docs describe what the code does today.
    - _Requirements: R19.3_
  - [ ] 10.10 Owner checks and the listening choice
    - The owner runs the new "First-time guide" and "Sound sets (development build)" checklists and the sound-ripple items of "Visual, sound off", tunes the cue's stops and floor in `config.ts` and the ripples' look (the `WAVE_*` constants in `view.ts`) on screen, listens to the four sets, and names the favorite. Promoting it changes `DEFAULT_SOUND_SET`; tuning goes into `config.ts` and the `Voicing` table.
    - _Requirements: R12.2, R20, R21_
  - [x] 10.11 Checkpoint: `pnpm typecheck`, `pnpm test`, and `pnpm build` pass, and the reviewer's review of the group finds no blocking issues
  - [x] 10.12 Light hints, one wake card, sound-wave ripples, and hunt speed 2.5 (owner decisions: a first clap must never freeze the game, and sound waves replace the red edge cue)
    - `guide.ts`: `CardId` is `'wake'` only (the noise card, the arc card, and the clap hint are gone); `GuideObservation` is `{ done, levelIndex, outcome, playSeconds, movedMeters, clapped, noiseRaisedSeconds, waveSeenSeconds, keyTakenNow }`; `GuideState` is `{ shown, noiseHintDone, waveHintDone }`; `GuideResult` is `{ state, card, hint, noiseHint }`; `NOISE_HINT` and `WAVE_HINT` join `CONTROLS_HINT`. `config.ts`: `GUIDE_NOISE_HINT_AT` (0.15), `GUIDE_NOISE_HINT_SECONDS` (8), `GUIDE_WAVE_HINT_SECONDS` (8).
    - `main.ts`, `ui.ts`, `index.html`, `style.css`: `#hud-noise-hint` directly above the noise bar with the `guided` class on `.hud-noise`; the wave hint on the centered `#hud-hint` line, taking priority over the controls line; each light hint announced once when its text changes; `noiseRaisedSeconds` and `waveSeenSeconds` tracked per attempt in play time; only the wake card freezes the game, and it waits until a clap reveal has faded. Placeholder styling from existing tokens only; the owner restyles it.
    - Sound-wave ripples replace the red edge arc: `threat.ts` adds `ThreatWave` and `threatWaves`; `view.ts` adds `drawThreatWaves` and the `WAVE_*` constants and draws on the overlay canvas; `main.ts` no longer calls `setDirectionCues`. `threatCues`, `huntPulse`, and the `HUNT_PULSE_*` constants stay in the code and tests, unused by the game. `threatWaves` and `drawThreatWaves` have no automated test; the "Visual, sound off" checklist covers them.
    - `config.ts`: the wraith hunt speed is 2.5 m/s; patrol 1.0 and investigate 1.6 are unchanged.
    - `test/guide.test.ts` and `test/guide.property.test.ts` follow the design's `guide` row and Property 11; `apps/echo-crypt/README.md` follows the code.
    - _Requirements: R12.2, R12.6, R15.1, R20.3, R20.4, R20.5, R20.8_
    - _Properties: 11_
    - _Properties: 11_
## Notes

- Tests come first on purpose. The dependency graph schedules each test task before its implementation task, and each test-first pair leaves failing tests until its implementation lands.
- The graph lists only incomplete leaf tasks. Checkpoint tasks are never listed because they gate a group rather than produce code.
- A wave groups tasks whose inputs are ready, not tasks that may share one working tree. Several tasks append to `test/arbitraries.ts` and `src/sim.ts`; when sub-agents share a working tree, the `dev-planner` runs tasks that touch the same file one at a time (or in separate worktrees).
- Parallel work inside EchoCrypt: once group 1 is done, the pure sound modules (4.1 to 4.3) run alongside groups 2 and 3, because they need only `rng.ts`. Tasks 4.4 and 4.5 need the `SimEvent` union from 3.3, and 4.6 needs the play screen from 3.6. Hearing and navigation (5.3 to 5.6) are pure and run alongside the end of group 3 once `GAME_TUNING` exists (3.2). Level data runs alongside logic: 2.1 with 2.2, and 6.3 and 6.4 with 6.1 and 6.2.
- Parallel tasks share `config.ts`, `sim.ts`, `test/arbitraries.ts`, and `test/sim.test.ts`. Each task adds its own section; the graph never puts two tasks that edit the same section of `sim.ts` in one wave.
- Parallel work with SonarSight: EchoCrypt group 1 owns the shared scaffold (root script order, `pages.yml`, `site/index.html`), which SonarSight task 1.2 skips when it has landed. Whichever app lands first does the shared work; the two must not edit `pages.yml` or `site/index.html` at the same time. After EchoCrypt group 1, SonarSight groups 2 to 5 do not depend on EchoCrypt and can run in parallel with any EchoCrypt group. Task 8.6's split-screen shot needs SonarSight deployable.
- Property 7 has one test file, `test/gains.property.test.ts`, created in 4.4 and extended in 5.10 and 7.1. Properties 2 and 5 call `step` on whole runs, so they cover later groups without edits and are re-run in 5.9. Property 6's base set grows with the shipped levels through `test/arbitraries.ts`.
- The design does not reference task numbers, except that its "listening pass (task)" in the sound notes is task 8.4.
- Group 10 follows the first owner playtest (the first loss showed that level 1 gave no warning and no reason, and the threat cue was too dim to see). Tasks 10.1, 10.3, 10.5, and 10.8 all edit `main.ts`, `ui.ts`, `index.html`, `style.css`, `settings.ts`, or `config.ts`, so they run one at a time; the test tasks and the pure module 10.6 run in parallel with them where the graph says so. Task 10.12 follows later owner decisions (a first clap never freezes the game, sound-wave ripples replace the red edge arc, and the hunt speed is 2.5 m/s); it also edits `guide.ts`, `threat.ts`, and `view.ts`, and it reworks what 10.1, 10.3, and 10.5 built.
- Owner tasks: 8.4, 8.5, 8.6, 9.1, 9.2, and 10.10 need the owner (headphones, testers, browsers). Agents prepare the build and the report templates and never start the dev server.
- Sound defaults (variant counts, pitch and level offsets, 3 dB ducking, 80 ms and 300 ms ramps) come from the owner's Celeste reference. They are replaced when the owner's FMOD screenshots arrive (R13.14), in task 8.4 or whenever they arrive; the screenshots do not block any task.
- App code imports only from `@jltnoorg/echocore`. A gap in the core API or the `.echocore.json` format found during this plan goes to the `core-sdk` spec first (`workflow.md`); this plan changes neither. Known gaps are listed in the design's open question 14 and are worked around in the app.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2"] },
    { "id": 1, "tasks": ["1.3", "1.4", "1.5"] },
    { "id": 2, "tasks": ["2.1", "2.2", "4.1"] },
    { "id": 3, "tasks": ["2.3", "4.2"] },
    { "id": 4, "tasks": ["2.4", "4.3"] },
    { "id": 5, "tasks": ["3.1"] },
    { "id": 6, "tasks": ["3.2"] },
    { "id": 7, "tasks": ["3.3", "5.3"] },
    { "id": 8, "tasks": ["3.4", "4.4", "5.4", "5.5"] },
    { "id": 9, "tasks": ["3.5", "4.5", "5.6"] },
    { "id": 10, "tasks": ["3.6", "5.7"] },
    { "id": 11, "tasks": ["4.6"] },
    { "id": 12, "tasks": ["5.1"] },
    { "id": 13, "tasks": ["5.2", "5.8"] },
    { "id": 14, "tasks": ["5.9", "5.10"] },
    { "id": 15, "tasks": ["5.11"] },
    { "id": 16, "tasks": ["6.1", "6.3"] },
    { "id": 17, "tasks": ["6.2", "6.4"] },
    { "id": 18, "tasks": ["6.5"] },
    { "id": 19, "tasks": ["7.1"] },
    { "id": 20, "tasks": ["7.2"] },
    { "id": 21, "tasks": ["7.3"] },
    { "id": 22, "tasks": ["7.4"] },
    { "id": 23, "tasks": ["7.5"] },
    { "id": 24, "tasks": ["8.1"] },
    { "id": 25, "tasks": ["8.2"] },
    { "id": 26, "tasks": ["8.3", "8.4"] },
    { "id": 27, "tasks": ["8.5"] },
    { "id": 28, "tasks": ["8.6"] },
    { "id": 29, "tasks": ["9.1", "9.2", "9.3"] },
    { "id": 30, "tasks": ["9.4"] },
    { "id": 31, "tasks": ["10.1", "10.6"] },
    { "id": 32, "tasks": ["10.3"] },
    { "id": 33, "tasks": ["10.2", "10.4", "10.5", "10.7"] },
    { "id": 34, "tasks": ["10.8"] },
    { "id": 35, "tasks": ["10.9"] },
    { "id": 36, "tasks": ["10.12"] },
    { "id": 37, "tasks": ["10.10"] }
  ]
}
```
