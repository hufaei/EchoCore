# Implementation Plan: sonar-sight

## Overview

Each top-level group can ship as its own pull request. Inside a group, tasks run in order. Wherever a group adds pure rules, the test task comes before its implementation task, and the tests are derived from the spec rather than from the code. Property tests are tagged `// sonar-sight Property N: <name>` and use the fast-check default of 100 runs. Adapter code (DOM, canvas, Web Audio, `OfflineAudioContext`) has no automated tests; it is checked by hand with the checklists in the design. Every group ends with a checkpoint where `pnpm typecheck` and `pnpm test` pass.

References: requirements in [requirements.md](requirements.md) (R1 to R19), module design and properties in [design.md](design.md) (Property 1 to Property 12), and the [shared app conventions](../shared-app-conventions.md). All constants named below are defined in the design and live in `src/config.ts` unless the design places them in another module; each group adds the constants it needs.

## Tasks

- [x] 1. Scaffold and deployment
  - [x] 1.1 Create the `sonar-sight` app package
    - `apps/sonar-sight/package.json`: name `sonar-sight`, `private: true`, `type: "module"`, dependency `"@jltnoorg/echocore": "workspace:^"`, dev dependencies `vite`, `typescript`, `vitest`, `fast-check` at the versions already locked in the workspace. No other dependency.
    - Scripts per the shared conventions: `dev` = `vite`, `build` = `tsc --noEmit && vite build`, `typecheck` = `tsc --noEmit`, `test` = `vitest --run`. Agents never run `dev`.
    - `tsconfig.json` extends `../../tsconfig.base.json` with `module: "ESNext"`, `moduleResolution: "Bundler"`, `types: ["vite/client"]`, `noEmit: true`, and includes `src`, `test`, and `vite.config.ts`. `vite.config.ts` sets `base: "/EchoCore/sonar-sight/"`. If `apps/echo-crypt` already exists, match its tsconfig and Vite config instead, so the two apps stay alike.
    - App code imports the core only from `@jltnoorg/echocore`; no deep imports into `packages/core/src/**`.
    - _Requirements: R1.1, R1.2, R1.3, R1.4_
  - [x] 1.2 Shared scaffold
    - By owner decision, SonarSight does not wait for EchoCrypt: this branch creates the shared scaffold itself, and conflicts with the EchoCrypt branch are resolved at merge time. If the files already exist on the working branch, keep them and change only what this task needs.
    - Do the work exactly as the shared conventions describe: root `typecheck` = `pnpm --filter @jltnoorg/echocore build && pnpm -r typecheck` and `test` = `pnpm --filter @jltnoorg/echocore build && pnpm -r test`; the generic `pages.yml` on push to `main` and manual dispatch (`pnpm install --frozen-lockfile`, `pnpm build`, copy each `apps/<app>/dist` that exists to `_site/<app>/`), with `pages: write` and `id-token: write`, environment `github-pages`, `actions/upload-pages-artifact` and `actions/deploy-pages`; `site/index.html` as one static page with inline CSS, Kiroween flavor, a subtle pulse ring that respects `prefers-reduced-motion`, two sentences about EchoCore, and links to both apps and the repository, with EchoCrypt shown as "coming soon". `.kiro/steering/structure.md`: add `site/` and `.github/workflows/pages.yml` to the tree.
    - _Requirements: R1.3, R1.5, R1.6_
  - [x] 1.3 Implement `text.ts` test-first as the smoke test
    - Write `test/text.test.ts` first (the `text` row of the design's example tests) and confirm it fails against a stub that returns its input.
    - Implement `cleanText(raw, maxLength)` and `plural` per the design ("Scene tag vocabulary"): remove C0 and C1 controls and bidirectional controls, collapse whitespace, trim, truncate to `maxLength - 1` UTF-16 code units plus `…`.
    - _Requirements: R4.8_
  - [x] 1.4 Deployable shell with the headphones notice and Start
    - `index.html`, `src/style.css`, `src/main.ts`, and `src/ui.ts` per the design ("Screen layout and focus order", "Visual design"): the CSS grid with header, explorer, 300 px side panel (260 px below 1100 px), and footer key hints; the color tokens and fonts; the explorer `<div tabindex="0" role="application">` with its accessible name holding two stacked `aria-hidden` canvases; the side panel `<dl>`; two visually hidden live regions at the end of `<body>`.
    - The start notice is a modal `<dialog>` opened on load: it recommends headphones and a low starting volume, says SonarSight is a familiarization tool and not a navigation aid, and has a focused Start button; its `cancel` event is prevented.
    - The Start handler is the only place that calls `createAudioEngine`. On failure it announces "audio unavailable" (design table) assertively and continues without sound. After Start, focus moves to the explorer.
    - `pagehide` stops the frame loop and disposes the engine (the renderer is added in group 3).
    - Create one `announce(text, priority)` function in `main.ts` that sets the panel's Last line and writes to the matching live region; group 5 puts the throttle behind it without changing its callers.
    - _Requirements: R2.1, R2.2, R2.4, R2.5, R11.1, R14.1, R14.9_
  - [x] 1.5 Landing link
    - The generic `pages.yml` already copies `apps/sonar-sight/dist` to `_site/sonar-sight/` once the app exists, so no workflow step is added.
    - In `site/index.html`, the SonarSight card is a link to `sonar-sight/` (when 1.2 created the page in this branch, it is a link from the start).
    - _Requirements: R1.5, R1.6_
  - [x] 1.6 Checkpoint: `pnpm typecheck`, `pnpm test`, and `pnpm build` pass, and `apps/sonar-sight/dist` exists with asset URLs under `/EchoCore/sonar-sight/`

- [x] 2. Scene loading, sample buildings, and import
  - [x] 2.1 Write the tag and building tests
    - `test/arbitraries.ts`: the scene, building, and listener generators from the design's "Shared generator rules" (tags from the vocabulary, unknown tags, and `label:` tags with control, bidirectional, and empty text; every scene passes `parseScene`).
    - `test/tags.test.ts` and `test/building.test.ts`: the `tags` and `building` rows of the example tests.
    - _Requirements: R3.4, R5.1, R5.2, R5.3, R5.4, R5.5, R5.6_
  - [x] 2.2 Implement `tags.ts` and `building.ts`
    - `Kind`, `KIND_PRIORITY` (`hazard`, `exit`, `escalator`), `readKind`, `readLabel`, `landmarkName`; `Building`, `Landmark`, `createBuilding(scene, fallbackName, serial)`, `DEFAULT_START_HEADING = -PI / 2`, per the design's "Data Models" and "Scene tag vocabulary". Exact, case-sensitive matching; wall tags ignored.
    - _Requirements: R3.4, R5.1 to R5.6_
  - [x] 2.3 Write the sample building tests
    - `test/buildings.test.ts`: both samples (imported with `?raw`) parse `ok` through `parseBuildingText`; wall and emitter ids, positions, tags, landmark names, kinds, and starts match the design tables; `meta.source` says the plan is fictional; each start is at least 0.25 m from every wall. The reachability case is added in 3.3.
    - _Requirements: R3.1, R3.2, R3.5_
  - [x] 2.4 Author the two sample buildings
    - `src/buildings/clinic-lobby.echocore.json` and `src/buildings/subway-concourse.echocore.json`, transcribed from the design's tables, in the canonical form of `serializeScene` (2-space indentation, canonical key order, `"format": "echocore-scene"`, `"version": 1`). Produce the text with `serializeScene` from a scene built from the tables, so the key order is right.
    - _Requirements: R3.1, R3.5_
  - [x] 2.5 Write the import tests
    - `test/import.property.test.ts`: Property 5, with each sample and generated buildings as the current building.
    - `test/import.test.ts`: the `import` row of the example tests, including the size boundary, `(file)` for the root path, the 10-line cap with `and 40 more problems.`, and base names for `.echocore.json` and `.JSON`.
    - _Requirements: R4.2, R4.3, R4.4, R4.5, R4.6_
    - _Properties: 5_
  - [x] 2.6 Implement `import.ts`
    - `MAX_IMPORT_BYTES = 5242880`, `MAX_LISTED_PROBLEMS = 10`, `sizeProblem`, `parseBuildingText`, `importSceneText`, `failedImport`, and `ImportOutcome` per the design's "Import pipeline", with the exact messages. A failed outcome returns `current` itself. `JSON.parse` only; no `eval`, `Function`, or other code-from-text API.
    - _Requirements: R3.2, R4.2 to R4.6, R4.8, R4.9_
  - [x] 2.7 Wire building loading, the sample buttons, and import
    - One `loadBuilding(building, announcement)` routine in `main.ts`, following step 5 of the design's "Startup, frame loop, and teardown". This task does the parts that exist now (create the explorer, update the panel and `aria-pressed`, announce); groups 3 and 4 add sweep cancel, renderer recreation, marker clearing, and the beacon release to the same routine.
    - Start loads the Clinic lobby. One button per sample; a sample that fails to parse announces `The sample building could not be loaded.` and keeps the previous building.
    - "Import scene file" button with a visually hidden `<input type="file" accept=".json,application/json">` outside the tab order; window `dragover` and `drop` with `preventDefault`; only the first dropped file, with `Only the first file was opened.`; `sizeProblem` before `file.text()`.
    - Failures keep everything, announce the summary assertively, and show the "Import problems" `<section>` with a Dismiss button; successes load the building and hide the panel. All imported text goes through `textContent` only.
    - _Requirements: R2.3, R3.3, R3.4, R4.1, R4.5, R4.6, R4.7, R4.8, R14.6_
  - [x] 2.8 Checkpoint: `pnpm typecheck` and `pnpm test` pass

- [x] 3. Movement, ping, sweep, and visuals
  - [x] 3.1 Write the motion and keymap tests
    - `test/motion.property.test.ts`: Properties 3 and 4. The Property 3 scene generator places walls within 1 m of the explorer in half of the cases.
    - `test/motion.test.ts` and `test/keymap.test.ts`: the `motion` and `keymap` rows of the example tests, including `acceptRepeat` at 0.24 s and 0.25 s.
    - _Requirements: R6.1 to R6.8, R12.2, R12.3_
    - _Properties: 3, 4_
  - [x] 3.2 Implement `motion.ts` and `keymap.ts`
    - `Explorer`, `createExplorer`, `headingOf`, `listenerOf`, `step`, `turn` per "Movement and turning": bounds inset by 0.25 m give `edge`; `slideMove` with an exact-equality check gives `moved` or `wall`; blocked steps return the input explorer; `headingSteps` modulo 24.
    - `Command`, `KeyInput`, `KeyContext`, `KEY_BINDINGS` (the full table, including the global keys wired in groups 4 and 5), `resolveKey`, `acceptRepeat` per "Keyboard".
    - _Requirements: R6.1 to R6.8, R12.1, R12.2, R12.3_
  - [x] 3.3 Add the sample reachability test
    - In `test/buildings.test.ts`: for each sample, every landmark has a point within 1.5 m that is reachable from the start with `step` and `turn` along the four axis headings (breadth-first search on the 0.5 m lattice). If it fails, fix the sample layout in the design first, then the JSON; never loosen the test.
    - _Requirements: R3.1_
  - [x] 3.4 Write the cue chain tests
    - `test/scale.test.ts`, `test/variants.test.ts` (including same seed, same sequence), and `test/mixer.test.ts` (the `composeGain` cases; `duckFactor` comes in 4.1): the matching rows of the example tests.
    - _Requirements: R15.2, R15.3, R15.5_
  - [x] 3.5 Implement the cue chain
    - `rng.ts` (`createRng` mulberry32, `hashSeed`), `variants.ts` (`createVariantPicker` with shuffle order, pitch and level offsets, picker seed `0x50a7`), `scale.ts` (`SCALE_SEMITONES`, `quantizeToScale`), `mixer.ts` (`composeGain`), `cues.ts` (`SoundRequest`, `headLockedSound`, `directSound`, `echoSound`, `stepSounds`).
    - In `config.ts`: `ECHO_TUNING`, `BEACON_TUNING`, `BUS`, `DUCK`, and the levels. In `synth/recipes.ts`: `SoundId` and each sound's variant count, pitch offset, bus, and level from the sound table; the synthesis parameters are filled in by 4.2.
    - _Requirements: R15.2, R15.3, R15.5, R15.6, R15.7_
  - [x] 3.6 Write the sonar plan tests
    - `test/sonar-plan.property.test.ts`: Property 6.
    - `test/gains.property.test.ts`: Property 8 for `planPing`, `planSweep` (start sound and echoes), the step and bump sounds of `step` outcomes, and `composeGain` of arbitrary doubles. This file is the one Property 8 test; 4.1 and 4.5 extend it.
    - `test/sonar-plan.test.ts`: the `sonar-plan` row of the example tests.
    - _Requirements: R7.1, R7.3, R8.1, R8.2, R14.4, R15.5_
    - _Properties: 6, 8_
  - [x] 3.7 Implement `sonar-plan.ts`
    - `planPing` (one 91-ray fan of 90 degrees, 20 m, no bounces; 7 audio rays at stride 15 with `echoSound` and the cue delay), `planSweep` (16 sectors of 23 rays, clockwise from the front, offsets `0.2 + j * 0.125` s, center-ray echoes with delay 0), `clockwiseOffset`, reveals (range, fan or sector, `wallsBetween` = 0), and `endsAfterSeconds`, per "Ping and sweep" and "Reveals and markers".
    - _Requirements: R7.1, R7.3, R8.1, R8.2, R14.4_
  - [x] 3.8 Implement the overlay adapter `overlay.ts`
    - Canvas sizing for both canvases with a `ResizeObserver` and the device pixel ratio; renderer recreation when the ratio changes.
    - Overlay drawing each frame: revealed markers with `revealTime` and `hitOpacity` (hold 0.3 s, fade 1.2 s, or 0.6 s under reduced motion), remembered faint markers at 0.35, names in 12 px monospace with `fillText`, the listener triangle at the center pointing up, and the `N` indicator toward north. Glow with CSS `drop-shadow`.
    - _Requirements: R14.2, R14.3, R14.4, R14.8_
  - [x] 3.9 Wire the explorer: keys, movement, ping, sweep, and the frame loop
    - Key handling through `resolveKey` with the context rule, `preventDefault` for resolved commands, and `acceptRepeat` for held arrows.
    - Steps and turns: `setListener` and `setView` with the same listener in the next frame; panel updates; turn and blocked-step announcements; the bump flash as an accent direction cue for 0.4 s.
    - Ping and sweep: the busy rule; `sonar.pulse` for a ping at once, and for each sweep sector once in the first frame with `now >= start` (never early except on a cancel), recording that frame's time as the sector's actual pulse time; reveals passed to the overlay with their actual pulse time; a move or turn pulses at once every handed-over sector that has not pulsed yet and drops the sectors that have not been handed over, and a load drops every remaining sector, per the cancel rule in the design's "Sweep". Sounds are handed to the audio adapter in 4.4.
    - Read `prefers-reduced-motion` once at startup. Create the sonar renderer with `pixelsPerMeter: 24 * dpr`, `pulseSpeed: PULSE_SPEED`, color `#00e5ff`, and that `reducedMotion` value on every creation; the overlay fade uses the same value; `loadBuilding` disposes and recreates it and clears remembered markers; `pagehide` disposes it.
    - _Requirements: R3.4, R6.4, R6.5, R6.8, R6.9, R7.2, R7.4, R8.3, R8.4, R14.5_
  - [x] 3.10 Checkpoint: `pnpm typecheck` and `pnpm test` pass

- [x] 4. Beacons and the sound system
  - [x] 4.1 Write the sound data and settings tests
    - `test/recipes.test.ts`: the `synth/recipes` row (attack at least 2 ms, variant counts match the sound table, level and bus present, whole cycles per loop length).
    - `test/settings.test.ts`: the `settings` row. `test/mixer.test.ts`: add the `duckFactor` cases.
    - Extend `test/gains.property.test.ts` (Property 8) to `headLockedSound` for every UI sound id and to `parseStoredVolume` of any string or `null`.
    - _Requirements: R9.7, R15.3, R15.4, R15.5, R15.7, R15.8_
    - _Properties: 8_
  - [x] 4.2 Implement the recipes, the snapshot, and settings
    - Fill `synth/recipes.ts` with every recipe of the sound table as data (frequencies and glides, partials, envelopes, filters, noise, loop lengths, seeds via `hashSeed(soundId) + variantIndex`).
    - `duckFactor` in `mixer.ts` (3 dB, 80 ms in, 300 ms out). `settings.ts`: `VOLUME_KEY`, `parseStoredVolume`, `stepVolume`.
    - _Requirements: R9.7, R15.1, R15.3, R15.4, R15.7, R15.8_
  - [x] 4.3 Implement the synthesis adapter `synth/render.ts`
    - Render every `(soundId, variant)` with `OfflineAudioContext(1, ..., 48000)` from the recipes when the page loads, with seeded noise, a gentle low-pass on bodies, peak normalized to 0.5, seamless loops (whole cycles, decaying strikes rendered over two loop lengths, 50 ms noise crossfade). No recordings.
    - A failed render is treated as audio unavailable. If Start is pressed first, the handler creates the engine at once and awaits the bank.
    - _Requirements: R2.4, R15.1, R15.4_
  - [x] 4.4 Implement the audio adapter `audio.ts` and one-shot playback
    - Own the engine; play `SoundRequest`s; become no-ops when audio is unavailable; call `resume()` on the next handled key when the context is still suspended.
    - Play the ping and its echoes in the same frame as the pulse; hand each sweep echo over within 0.05 s of its start with `delaySeconds = max(0, start - now)`, separately from the sector's pulse (3.9); play `step`, `bump` (from the step target, `ECHO_TUNING`, delay 0), `sweepStart`, `uiTick`, `error` on failed imports, and the `start` chime after Start. Record each ping or sweep interval as the ducking snapshot.
    - _Requirements: R2.3, R2.4, R6.4, R6.5, R7.1, R7.3, R8.1, R8.2, R15.2, R15.7_
  - [x] 4.5 Write the beacon tests
    - `test/beacons.property.test.ts`: Property 7, with a fake engine that applies the actions.
    - `test/beacons.test.ts`: the `beacons` row of the example tests.
    - Extend `test/gains.property.test.ts` (Property 8) to `beaconCue` with `duckFactor(time, snapshot)` and `directSound` for `beaconEnter` and `beaconExit`.
    - _Requirements: R9.1, R9.3, R9.4, R9.5, R15.5_
    - _Properties: 7, 8_
  - [x] 4.6 Implement `beacons.ts`
    - `loopId`, `selectBeacons` (6 nearest within 30 m, ties by file order, `[]` when off), `createBeaconDriver`, `updateBeacons` (the four steps in the design's order, budget 6 counting releasing loops, stop 0.3 s after release), `forgetBeacon`, `beaconCue`.
    - _Requirements: R9.1, R9.3, R9.4, R9.5_
  - [x] 4.7 Wire beacons into the frame loop
    - Apply `start` (silent `startLoop`, `updateLoop` to the target in the same frame, `beaconEnter`; `forgetBeacon` when `startLoop` returns `false`), `release` (`updateLoop` to gain 0, `beaconExit`), `stop`, and per-frame `updateLoop` with `beaconCue` and `duckFactor(now)`.
    - One direction cue per playing beacon with the strength rule in "Visual design".
    - M toggles beacons with `toggleOn` or `toggleOff`, the panel, and the announcement. `loadBuilding` releases the old building's loops and turns beacons on.
    - _Requirements: R3.4, R9.1 to R9.8_
  - [x] 4.8 Volume slider, keys, and storage
    - The labeled `<input type="range" min="0" max="100" step="5">` with `aria-valuetext`; `-`, `=`, and `+` through `stepVolume` with `uiTick` and `Volume <n> percent.`; `setMasterGain`; `localStorage` under `sonar-sight.volume` wrapped in `try`/`catch`; the engine is created with the stored value.
    - _Requirements: R2.3, R12.8, R15.8_
  - [x] 4.9 Checkpoint: `pnpm typecheck` and `pnpm test` pass

- [x] 5. Accessibility: words, announcements, keyboard, and blackout
  - [x] 5.1 Write the words, where-am-i, announcer, and help tests
    - `test/words.property.test.ts`: Property 1. `test/announcer.property.test.ts`: Property 2.
    - `test/words.test.ts`, `test/where-am-i.test.ts` (including the two expected texts at the sample starts), `test/announcer.test.ts`, and `test/help.test.ts`: the matching rows of the example tests.
    - _Requirements: R10.1 to R10.7, R11.3, R11.4, R11.5, R12.4_
    - _Properties: 1, 2_
  - [x] 5.2 Implement `words.ts`, `where-am-i.ts`, `announcer.ts`, and `help.ts`
    - Per "Words and where am I", "Announcements", and "Help panel content". `helpModel()` is generated from `KEY_BINDINGS` plus the Tab row, so the help and the key handler cannot drift apart.
    - If an expected sample text in 5.1 disagrees with the geometry, stop and raise it with the owner; do not edit the expectation to match the code.
    - _Requirements: R10.1 to R10.7, R11.3, R11.4, R11.5, R12.4_
  - [x] 5.3 Focus, blackout, and contrast
    - Focus ring `2px solid var(--accent)` with offset on every focusable element; DOM focus order Help, explorer, Clinic lobby, Subway concourse, Import scene file, Volume, Dismiss; no keyboard trap.
    - Blackout overlay per "Blackout": `aria-hidden`, `pointer-events: none`, not focusable, only `Blackout on (B)`; dialogs in the top layer above it; side panel and live regions stay in the accessibility tree; B with `toggleOn` or `toggleOff` and the announcement; off on every page load (a building load keeps it) and never persisted.
    - Measure the token contrasts (text, muted, accent, borders, focus ring on `--bg` and `--surface`) with a contrast tool and record the ratios in the report; adjust a token if it misses WCAG 2.2 AA.
    - _Requirements: R12.6, R12.7, R13.1 to R13.6, R14.7_
  - [x] 5.4 Announcements, where am I, and the help dialog
    - Put the throttle behind `announce`: `submit` on every call (the panel's Last line updates at once), `tick` in the frame loop, emitted text written to its region by clearing it and setting the text 50 ms later (design, "Announcements"); no tick while the help dialog is open, because the modal makes the regions inert. Import failures, "audio unavailable", and sample failures are assertive; the rest polite. Accepted steps, pings, and sweep sectors are not announced.
    - Building-loaded and import-succeeded texts with `plural`, per the design table.
    - W plays `whereAmI` and announces `whereAmI(building, listener)`.
    - `?` and the Help button open the help `<dialog>` with `showModal()`, focus its heading, and return focus on close; Esc outside a dialog closes the Import problems panel.
    - _Requirements: R10.1, R11.1, R11.2, R11.5, R11.6, R11.7, R12.2, R12.4, R12.5_
  - [x] 5.5 Checkpoint: `pnpm typecheck` and `pnpm test` pass

- [ ] 6. Showcase polish
  - [ ] 6.1 Owner listening pass
    - The owner runs the app with headphones (the owner starts `pnpm --filter sonar-sight dev`; agents never do) and walks the Audio checklist. Tuning changes go only into `config.ts` and `synth/recipes.ts` (tunings, levels, bus gains, recipe parameters), stay within the hearing-safety bounds, and keep Property 8 green.
    - If the owner provides the Celeste FMOD screenshots, replace the shared defaults (variants, offsets, duck depth and times) as the shared conventions say, and update the design's sound table in the same change.
    - _Requirements: R15.2, R15.3, R15.6, R15.7_
  - [ ] 6.2 Motion and visual polish against the storyboard
    - Load the `jl-emil-design-eng` and `jl-animate` skills before changing any motion.
    - Tune the information-carrying motion only: marker reveal and fade, the remembered-marker level, the bump flash, edge cue strength, and the overlay glow. Add no decorative motion. Every change keeps the reduced-motion rule (reveals, markers, and cues stay).
    - _Requirements: R14.2, R14.4, R14.5, R14.8, R16.4_
  - [ ] 6.3 Storyboard rehearsal
    - 1:15 to 2:05: the sequence in the design's showcase checklist (Clinic lobby, blackout, pings, turn toward the main entrance, one sweep, steps, a bump, W) fits in 50 s.
    - 2:05 to 2:30: in a 960 x 1080 window next to EchoCrypt, the explorer, panel, and footer show without scrolling, and a Subway concourse sweep reads well. If EchoCrypt is not deployable yet, check the window size alone and repeat the split shot before recording.
    - _Requirements: R14.9, R16.1, R16.2_
  - [ ] 6.4 Blind-test success criterion
    - The owner runs the design's procedure with at least two first-time testers (Clinic lobby, blackout, 30-second key explanation, one minute without W, point toward the main entrance; pass within 45 degrees; criterion holds when a majority pass).
    - Record every result, including failures, in the task report; task 7.2 copies them into the app README.
    - _Requirements: R16.3_
  - [ ] 6.5 Checkpoint: `pnpm typecheck` and `pnpm test` pass, and the owner accepts the listening pass and the rehearsal

- [ ] 7. Finish
  - [ ] 7.1 Run the manual checklists
    - The design's checklists in the latest Chrome, Edge, and Firefox on Windows: keyboard-only, screen reader (NVDA with Firefox and Chrome, Narrator with Edge), blackout, contrast, audio, visual with sound off, and import errors. Record each result in the report. The deployment item runs after the merge to `main`.
    - Confirm no console errors in each browser.
    - _Requirements: R1.7, R12.1, R12.6, R13.2, R14.8, R16.4_
  - [x] 7.2 Write `apps/sonar-sight/README.md` (blind-test results follow 6.4)
    - What SonarSight is and that it is not a navigation aid; headphones; the keys (from `KEY_BINDINGS`); how to run it (`pnpm install`, `pnpm --filter @jltnoorg/echocore build` once, then `pnpm --filter sonar-sight dev`); the sample buildings are fictional.
    - "SonarSight scene tags v1": the tag table and rules from the design, so scene authors and `echocore-map-scout` have one place to read them.
    - The blind-test results from 6.4, stating plainly who tested and how many passed.
    - _Requirements: R5.1 to R5.6, R16.3_
  - [ ] 7.3 Docs in sync
    - Use the `jl-doc-steward` skill. Root `README.md`: status line and the live SonarSight link (already added with 7.2; check they still match). `.kiro/steering/structure.md` already lists `site/` and `.github/workflows/pages.yml` (task 1.2); check it still matches. Docs describe what the code does today.
    - _Requirements: R1.5, R1.6_
  - [ ] 7.4 Tag vocabulary note for `echocore-map-scout`
    - Document the "SonarSight scene tags v1" vocabulary (`exit`, `escalator`, `hazard`, `label:<text>` up to 26 characters, exact lowercase, priority `hazard`, `exit`, `escalator`) in the app README, as the contract for `echocore-map-scout`. In `packages/core/README.md` add only one sentence near the scene format: the core treats tags as opaque strings, and apps define their own vocabularies, for example SonarSight (an absolute GitHub link to the app README section, because the core README ships to npm). The `.echocore.json` format itself is unchanged.
    - _Requirements: R5.1, R5.2, R5.4_
  - [ ] 7.5 Checkpoint: `pnpm typecheck`, `pnpm test`, and `pnpm build` pass, the reviewer's whole-app review finds no blocking issues, and after the merge to `main` the Pages deployment item passes

- [x] 8. Learn and Test: the study browser and the pointing practice (pure logic)
  - [x] 8.1 Add the `landmark` sound
    - In `src/synth/recipes.ts`: add `'landmark'` to `SoundId`, its `SOUNDS` entry (3 variants, bus `beacon`, level 0.45, pitch randomization +/-1 %), and its recipe from the design's sound table (a soft wooden knock on F#5). Seeds are `hashSeed('landmark') + variantIndex` like every sound. `synth/render.ts` should need no change; if the recipe schema lacks a field the recipe needs, extend the schema in the smallest way.
    - `test/recipes.test.ts`: cover the new sound by the same rules as the others (attack at least 2 ms, variant count equal to the sound table, level and bus present). If the test already iterates over every `SoundId`, only its expected table changes.
    - _Requirements: R15.1, R15.3, R15.4, R15.7_
  - [x] 8.2 Write the study tests
    - `test/study.test.ts`: the `study` row of the example tests, and `test/study.property.test.ts`: Properties 9 and 10, tagged `// sonar-sight Property N: <name>`. Add the generators they need to `test/arbitraries.ts` (buildings with at least one landmark and listeners at several headings at one position).
    - `test/where-am-i.test.ts`: add cases for `landmarkWords` and `landmarkPhrase`; at both sample starts, each landmark phrase in the expected `whereAmI` text equals `landmarkPhrase(...) + '.'`.
    - Extend `test/gains.property.test.ts` (Property 8) with `landmarkSound` for every landmark of the generated building.
    - Write the tests from the spec against stubs that fail. If an expected value in the `study` row (for example the Clinic lobby compass order) disagrees with the geometry, stop and raise it with the owner; never edit the expectation to match the code.
    - _Requirements: R17.2 to R17.8_
    - _Properties: 8, 9, 10_
  - [x] 8.3 Implement `study.ts` and the `where-am-i.ts` exports
    - `config.ts`: `AT_PLACE_METERS`, `PIN_HOLD_SECONDS`, `PIN_FADE_SECONDS`, `PIN_CUE_SECONDS`, `PIN_CUE_STRENGTH` per the design's "Study" section.
    - `study.ts`: `compassAngle`, `placesClockwise`, `stepCursor`, `faceSteps`, `landmarkSound`, `placeRows`, `KindLabel`, `PlaceRow`. `where-am-i.ts`: export `landmarkWords` and `landmarkPhrase`, and build `whereAmI` from `landmarkPhrase` with unchanged output. Pure modules only: no DOM, no Web Audio types.
    - _Requirements: R17.2 to R17.7_
  - [x] 8.4 Write the practice tests
    - `test/practice.test.ts`: the `practice` and `practice (view)` rows of the example tests, and `test/practice.property.test.ts`: Properties 11 and 12.
    - _Requirements: R18.1, R18.2, R18.4 to R18.7_
    - _Properties: 11, 12_
  - [x] 8.5 Implement `practice.ts`
    - `startPractice`, `currentTarget`, `isFinished`, `answerPractice`, `practiceScore`, `startText`, `answerText`, `practiceView`, and the constants, per the design's "Practice" section, using `createRng` from `rng.ts` for the shuffle. Pure module.
    - _Requirements: R18.1, R18.2, R18.4 to R18.7_
  - [x] 8.5b Add `practiceView` (tests first, then code)
    - Tests in `test/practice.test.ts` (the `practice (view)` row), then `practiceView` in `practice.ts`: the Practice card text as a pure function, so the DOM adapter holds no wording.
    - _Requirements: R18.6, R18.7, R19.2_
  - [x] 8.6 Write the keymap and help tests
    - `test/keymap.test.ts`: the `keymap` (study) row. `test/help.test.ts`: the `help` rows (the study and practice section, and `stageModel`).
    - _Requirements: R12.1, R12.2, R12.4, R19.2_
  - [x] 8.7 Implement the commands, the bindings, and `stageModel`
    - `keymap.ts`: the `place`, `face`, and `practice` commands; the new `KEY_BINDINGS` rows and the `stage`, `cap`, and `short` fields on every row per the design's "Keyboard" table; `resolveKey` for `,`, `.`, F, and P under the existing rules. The Enter row's help text names the practice answer.
    - `help.ts`: `stageModel()` and the new help sections per "Help panel content".
    - _Requirements: R12.1, R12.2, R12.4, R19.2_
  - [x] 8.8 Checkpoint: `pnpm typecheck` and `pnpm test` pass

- [x] 9. The signage look and the wiring of Learn and Test
  - [x] 9.1 Write the contrast test
    - `test/contrast.test.ts`: read `../src/style.css` from disk (a `?raw` import of a CSS file comes back empty under this Vitest setup, so the test loads the file with `node:fs`), read the custom properties of `:root`, compute the WCAG contrast ratio, and assert that every text and control pair of the design's "Visual design" token table meets WCAG 2.2 AA (4.5:1 for text, 3:1 for control borders and the focus ring). The table's ratios are design targets; the test asserts the WCAG thresholds. The test fails until 9.2 adds the tokens.
    - _Requirements: R14.7, R19.5_
  - [x] 9.2 Rewrite the shell: `index.html`, `src/style.css`, and `ui.ts`
    - Build the structure of "Screen layout and focus order" and the tokens, type, and component rules of "Visual design"; follow `ui-mock.html` for proportions. Keep every element id that `main.ts` uses unless this task renames it and fixes the references; add the stage strip, the places list, the building name heading, the practice card, the "You are here" list, and the caption bar (the old Last line). Remove the footer key hints; the stage strip replaces them. Restyle the start and help dialogs.
    - `ui.ts`: extend `Shell`; add `renderStages(container, model)`, `renderPlaces(list, rows)`, and `renderPractice(card, view)`, each with data in and DOM out and no rules. All text goes in through `textContent`.
    - `main.ts` may change only as far as the renamed elements require, and it must keep compiling and behaving as before; task 9.4 adds the new features.
    - _Requirements: R12.6, R14.1, R14.6, R14.9, R19.1 to R19.4, R19.6 to R19.8_
  - [x] 9.3 Recolor the scope and add pins in the overlay
    - `config.ts`: `SONAR_COLOR = '#ffd23f'` and the scope palette constants. `overlay.ts`: draw with that palette; add `pin(landmarkIndex, nowSeconds)` (ring and name chip with hold and fade, 0.25 s fade under reduced motion, also for a landmark behind walls, leaving a remembered marker) and `setMarkersVisible(visible)` (hides markers, names, and remembered markers, but not pins).
    - _Requirements: R14.2 to R14.4, R14.8, R17.4, R18.6, R18.8_
  - [x] 9.4 Wire Learn and Test into `main.ts`
    - Dispatch `place`, `face`, and `practice`; treat the `sweep` command as the answer while a practice runs; refuse the listed commands with one announcement; keep `cursor`, `practice`, and `lastResult`; turn beacons off and restore them; start pins and the pin edge cue (bearing recomputed every frame); render the places list on every accepted step or turn, load, and cursor change, and the practice card on every practice change; mark the Test stage; hide the Places card during a practice; make `F` turn through the same routine as every turn, with its own announcement; reset everything on a building load; use `Math.random() * 2 ** 32 >>> 0` for the practice seed; change the building-loaded sentence per the design's announcement table; set `BEACON_CUE_COLOR` to `#f3efe6`.
    - Every adapter rule stays in the pure modules; `main.ts` only wires them.
    - _Requirements: R17.1 to R17.8, R18.1 to R18.11, R19.2_
  - [x] 9.4a Review follow-up: write the tests for `isAtPlace` and `isRefusedInPractice`
    - Two rules that a review found untested inside `main.ts`: the "stands on the place" threshold and the practice refusal list. Tests in `test/study.test.ts` and `test/practice.test.ts`, written before the code.
    - _Requirements: R17.6, R18.3_
  - [x] 9.4b Review follow-up: apply the review decisions
    - Move the two rules into `study.ts` and `practice.ts`; place the browse and answer sounds from the current facing (`syncView`); clear stale pins when a practice starts (`Overlay.clearPins`); keep the practice question from being replaced by a later polite message (`PRACTICE_TEXT_HOLD_SECONDS`); refuse a held key once; small nits. Design: "Study", "Practice", open question 17.
    - _Requirements: R17.4, R18.3, R18.6, R18.8_
  - [x] 9.5 Docs in sync for the new product shape
    - Use the `jl-doc-steward` skill. Write ADR-0006 "SonarSight is a Learn, Walk, Test tool with its own signage look" in `docs/adr/` with the template and the index row. Context: both apps shared one interaction pattern (first-person walk, ping, binaural sources through walls). Decision: SonarSight adds Learn (browse and face places) and Test (a pointing practice), and a light signage board with amber pulses. Alternatives: a building audibility audit (the listener is a grid), a top-down map mode, and chart mode (Mode A). Consequences and risks: practice is deliberately small; the top-down map is possible later; the core is unchanged.
    - Update `apps/sonar-sight/README.md` (keys generated from `KEY_BINDINGS`, the three steps, the look), `.kiro/steering/sonar-sight.md` (visual style and keys), `.kiro/steering/product.md` (Mode B paragraph), `docs/product-brief.md` section 5 (keys, wireframe, the in-app form of the success criterion), the root `README.md`, and the SonarSight card text in `site/index.html` if it describes the old look. Docs describe what the code does today.
    - _Requirements: R19.1, R19.3_
  - [x] 9.6 Checkpoint: `pnpm typecheck`, `pnpm test`, and `pnpm build` pass, and the reviewer's review of groups 8 and 9 finds no blocking issues
- [x] 10. Finer turning, plus and minus for places, Page Up and Down for volume
  - [x] 10.1 Owner-requested change set, done directly without new tests: a turn press is 5 degrees (72 headings) and holding the key keeps turning at about 100 degrees per second; `-` and `+` (and `=`) browse places; Page Up and Page Down set the volume; the places list is redrawn at most once per frame. Existing assertions that encoded the old values were updated; docs were synced. Design: "Movement and turning", "Keyboard", open questions 14 and 18.
    - _Requirements: R6.6, R6.7, R6.8, R12.2, R12.8, R17.2, R17.3, R17.5_

## Notes

- Tests come first on purpose. The dependency graph schedules each test task before its implementation task, and each test-first pair leaves failing tests until its implementation lands.
- The graph lists only incomplete leaf tasks. Checkpoint tasks are never listed because they gate a group rather than produce code.
- Parallel work with EchoCrypt: SonarSight group 1 shares the scaffold with EchoCrypt group 1 (root scripts, `pages.yml`, `site/index.html`). By owner decision the two branches do not wait for each other: each creates the shared scaffold (task 1.2), the generic `pages.yml` keeps the two copies alike, and the conflicts in the root `package.json`, `pnpm-lock.yaml`, `pages.yml`, `site/index.html`, and `structure.md` are resolved at merge time. SonarSight groups 2 to 5 do not depend on EchoCrypt beyond that shared scaffold and can run in parallel with any EchoCrypt group. Task 6.3's split-screen shot and task 7.1's deployment item need EchoCrypt deployable.
- If `apps/echo-crypt` already exists when task 1.1 runs, the two apps' `tsconfig.json` and `vite.config.ts` match. App sound and synthesis code is not shared with EchoCrypt; the duplication is accepted (shared conventions).
- Group 3 holds the pure cue chain (`rng`, `variants`, `scale`, `composeGain`, `cues`) because the sonar plans return sound requests. Group 4 renders the variant pools into buffers, adds the ducking snapshot, and plays every sound. Between groups 3 and 4 the app is silent but fully visual.
- Property 8 has one test file, `test/gains.property.test.ts`, created in 3.6 and extended in 4.1 and 4.5, so it stays one property test as `testing.md` requires.
- The design names task 5.3 for the contrast measurement, task 6.1 for the listening pass, and task 7.2 for the app README; the numbering above keeps those references valid.
- Owner tasks: 6.1, 6.3, 6.4, and the browser and screen reader items of 7.1 need the owner (headphones, testers, screen readers). Agents prepare the build and the report templates and never start the dev server.
- App code imports only from `@jltnoorg/echocore`. A gap in the core API or the `.echocore.json` format found during this plan goes to the `core-sdk` spec first (`workflow.md`); this plan changes neither.
- Deferred by owner decision: group 6 and tasks 7.1, 7.3, and 7.4 wait for a later polish step, after the first pull request is merged and the owner has collected tester feedback. Task 7.2 is done in the first pull request without the blind-test results, which are added after 6.4.
- Mode A (hearing a chart) is out of scope. It is a P2 stretch goal and gets its own spec later, after both P0 apps are deployed (ADR-0002).
- Groups 8 and 9 add the Learn and Test steps and the signage look (ADR-0006). They carry the highest numbers but run before groups 6 and 7, because the listening pass, the motion polish, the rehearsal, the blind test, and the final checks should judge the finished app. The numbering keeps the existing references valid; the dependency graph lists the order.
- Groups 8 and 9 follow the same rules as the others: tests before the pure code they cover, adapters checked by hand with the design's checklists (the new "Study and practice" checklist), and `pnpm typecheck` and `pnpm test` at every checkpoint. The core and the `.echocore.json` format do not change.
- The owner's part of group 9 is a look at the result in a browser and the "Study and practice" checklist; agents never start the dev server.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2"] },
    { "id": 1, "tasks": ["1.3", "1.4", "1.5"] },
    { "id": 2, "tasks": ["2.1", "2.3"] },
    { "id": 3, "tasks": ["2.2", "2.4", "2.5"] },
    { "id": 4, "tasks": ["2.6"] },
    { "id": 5, "tasks": ["2.7"] },
    { "id": 6, "tasks": ["3.1", "3.4"] },
    { "id": 7, "tasks": ["3.2", "3.5"] },
    { "id": 8, "tasks": ["3.3", "3.6"] },
    { "id": 9, "tasks": ["3.7"] },
    { "id": 10, "tasks": ["3.8"] },
    { "id": 11, "tasks": ["3.9"] },
    { "id": 12, "tasks": ["4.1"] },
    { "id": 13, "tasks": ["4.2"] },
    { "id": 14, "tasks": ["4.3", "4.5"] },
    { "id": 15, "tasks": ["4.4", "4.6"] },
    { "id": 16, "tasks": ["4.7"] },
    { "id": 17, "tasks": ["4.8"] },
    { "id": 18, "tasks": ["5.1"] },
    { "id": 19, "tasks": ["5.2"] },
    { "id": 20, "tasks": ["5.3"] },
    { "id": 21, "tasks": ["5.4"] },
    { "id": 27, "tasks": ["8.1", "8.2", "8.6", "9.1"] },
    { "id": 28, "tasks": ["8.3", "8.4", "8.7"] },
    { "id": 29, "tasks": ["8.5", "8.5b"] },
    { "id": 30, "tasks": ["9.2", "9.3"] },
    { "id": 31, "tasks": ["9.4", "9.4a"] },
    { "id": 33, "tasks": ["9.4b"] },
    { "id": 32, "tasks": ["9.5"] },
    { "id": 22, "tasks": ["6.1", "6.2"] },
    { "id": 23, "tasks": ["6.3"] },
    { "id": 24, "tasks": ["6.4"] },
    { "id": 25, "tasks": ["7.1", "7.2"] },
    { "id": 26, "tasks": ["7.3", "7.4"] }
  ]
}
```
