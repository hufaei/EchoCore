# Requirements Document

## Introduction

EchoCrypt is a short stealth-horror escape game for the desktop browser, built on `@jltnoorg/echocore`. The screen is almost black. A clap sends a cyan sonar ripple that reveals walls, the key, and doors for about 1.5 seconds. Blind wraiths patrol the dark and hunt by sound. The player locates them by binaural audio through walls, sneaks, throws stones as decoys, takes the key, opens the door, and escapes. Three hand-designed levels, no login, no server.

The game is the main showcase of the skeleton: a wraith is a core listener and decides what it hears with the same `spatialize` and `wallsBetween` calls that render audio for the player ([concept review F1](../../../docs/concept-review.md#f1-strength-the-wraith-can-hear-with-the-players-acoustic-model)).

Owner priorities: presentation and showcase effect first, usability second. Hearing safety, keyboard operability, and the headphones notice are hard constraints and are never traded away.

Inputs to this spec:

- [Shared app conventions](../shared-app-conventions.md): workspace and dependency rules, the typecheck and test order fix, the GitHub Pages workflow and landing page, audio and sound-craft rules, visual rules, testing rules. This spec follows them and does not restate them in full.
- [Product brief, section 6](../../../docs/product-brief.md#6-echocrypt) (core loop, starting values, senses, levels, controls, wireframe, title screen) and [section 8](../../../docs/product-brief.md#8-demo-video-storyboard-about-3-minutes) (demo storyboard).
- [Concept review](../../../docs/concept-review.md) F1 (wraiths hear through the core), F4 (turn to resolve front and back), F9 (sound off), D7 (claps never reveal wraiths).
- Steering: `product.md`, `tech.md`, `structure.md`, `testing.md`, `conventions.md`, `echo-crypt.md`, `core-sdk.md`.
- The core public API in [`packages/core/README.md`](../../../packages/core/README.md) and the [`core-sdk` design](../core-sdk/design.md).

Requirements use EARS wording. "THE game" means the EchoCrypt app in `apps/echo-crypt`. "THE simulation" means its pure state transition. Every number given here is a starting value that lives in the tuning module (R4.9) and may change during playtesting without a spec change, unless the requirement says the value is a bound.

## Glossary

| Term | Meaning |
| --- | --- |
| Level file | A JSON document in the `echocrypt-level` format, version 1, that embeds an `.echocore.json` scene and adds the game entities |
| Active scene | The core `Scene` the simulation uses at a given moment: the level scene, minus the door wall once the door is open |
| Step | One fixed simulation update of 1/60 s |
| Input frame | The player input consumed by one step |
| Sim event | A record emitted by a step for audio, visuals, and UI (for example a clap, a footstep, a wraith mode change) |
| Noise | The player's noise meter, a number in `[0, 1]` |
| Sound (for hearing) | A position and a loudness in `[0, 1]` produced in a step: the player's presence, a stone impact, or the door opening |
| Perceived level | `spatialize(wraith, sound.position, wallsBetween(activeScene, wraith.position, sound.position), tuning).gain * sound.loudness` |
| Threshold | The perceived level a wraith must exceed to hear a sound |
| Wraith mode | One of `dormant`, `patrol`, `investigate`, `hunt` |
| Nav grid | A grid of 0.5 m cells over the scene bounds, derived from the active scene's walls, used for wraith path finding |
| Gait | The player's movement state: `still`, `sneak`, `walk`, or `run` |
| Floor | The level's surface material: `stone`, `bone`, or `water` |
| Bus | A mix group of sounds with one gain: `player`, `threat`, `ambience`, `ui`, `stinger` |
| Snapshot | A timed set of bus factors in `[0, 1]` (and optional low-pass caps) applied at a key moment |
| Variant pool | 2 to 4 pre-rendered versions of one sound, played in shuffle order |
| Murmur machine | The syllable scheduler that makes wraith whispers (shared conventions, sound-craft rule 7) |
| Threat cue | The wraith's sound drawn as ripples that leave the screen edge in the direction of a nearby active wraith and travel toward the player; they get clearer, thicker, longer, and hotter in color as the wraith gets closer, and come twice as fast while it hunts (R12.2, R12.6) |
| Hearing overlay | An optional debug view, off by default, that draws what each wraith hears |
| Reduced intensity | A setting that softens scares (R14.4) |
| Guide | The first-time guidance of level 1: three light hints, one freezing card, and a tip on the lose screen (R20) |
| Guide card | A short text panel that freezes the simulation until the player continues; used only where reading could cost the player, which is the wake card when the key is taken (R20.4) |
| Light hint | A short line in the HUD that explains something without pausing the game, taking focus, or blocking input, and hides itself: the controls line, the noise hint, and the wave hint (R20.3) |
| Sound set | A named transformation of the sound recipes that gives the whole game a different character; a development aid (R21) |

## Out of scope

- A level editor or a level import UI. Levels are shipped data files (brief section 9).
- Mobile, touch, gamepad, and screen sizes below 1024 x 640 CSS pixels.
- Accounts, servers, analytics, leaderboards, multiplayer, and any network call at runtime besides loading the app's own static files.
- Physically accurate acoustics (ADR-0001). Sounds are stylized on true geometry.
- Changes to the core public API. Gaps are listed as open questions in the design.
- Localization. All text is English.
- Saving a game in the middle of a level. Progress is the set of cleared levels.

## Requirements

### R1. App package, build, and module boundaries

**User story:** As the owner, I want EchoCrypt to be a small static app on the shared skeleton, so that it builds, tests, and deploys like the rest of the repository.

1. THE game SHALL live in `apps/echo-crypt` as the package `echo-crypt` with `private: true` and `type: "module"`, and SHALL depend on the core with `"@jltnoorg/echocore": "workspace:^"`.
2. THE game SHALL import the core only from `@jltnoorg/echocore`, never from `packages/core/src/**` or `dist/**` paths.
3. THE game SHALL have no runtime dependency other than `@jltnoorg/echocore`. Its dev dependencies SHALL be `vite`, `typescript`, `vitest`, and `fast-check` at the versions already locked in the workspace.
4. THE game SHALL provide the scripts `dev` = `vite`, `build` = `tsc --noEmit && vite build`, `typecheck` = `tsc --noEmit`, and `test` = `vitest --run`.
5. THE root `typecheck` script SHALL be `pnpm --filter @jltnoorg/echocore build && pnpm -r typecheck` and THE root `test` script SHALL be `pnpm --filter @jltnoorg/echocore build && pnpm -r test`.
6. THE game SHALL build to a static site with the Vite `base` `/EchoCore/echo-crypt/`, and every asset URL in app code SHALL be built from `import.meta.env.BASE_URL`.
7. THE game SHALL make no network request at runtime other than loading its own static files from the same origin.
8. THE game's pure modules (simulation, level validation, audio planning, view math, settings) SHALL use no DOM or Web Audio types and SHALL run under Vitest in Node.
9. THE game SHALL compile with TypeScript `strict: true` as ESM.

### R2. Title screen, headphones notice, and audio start

**User story:** As a first-time player, I want to be told to put on headphones before any sound plays, so that the directional audio works and nothing startles me at a bad volume.

1. WHEN the page loads, THE game SHALL show the title screen with the name "EchoCrypt", the line "Headphones strongly recommended", and a focused Begin control, and SHALL play no sound.
2. THE game SHALL create its one `AudioEngine` (through `createAudioEngine`) only inside the handler of the user gesture that first starts play from the title (the Begin click or key press, or a level-select button when no engine exists yet), with `masterGain` set to the persisted volume (default 0.8).
3. WHILE the title screen is shown, THE game SHALL pre-render its synthesized sounds with `OfflineAudioContext`, and SHALL NOT create an `AudioContext` before the first play gesture (R2.2).
4. WHEN Begin is activated before pre-rendering has finished, THE game SHALL show a progress indicator and SHALL continue as soon as rendering completes.
5. WHEN the audio context is still suspended after Begin, THE game SHALL ask the player to press a key and SHALL call `resume()` from that gesture.
6. THE title screen SHALL be readable within 1 second of page load on a desktop computer, without waiting for sound rendering.
7. THE title screen SHALL offer Begin, level select, controls, and settings.
8. WHEN audio cannot be created or rendered, THE game SHALL say so in plain language and SHALL let the player continue without sound.

### R3. Level file format and validation

**User story:** As the owner, I want levels to be validated data files, so that a mistake in a level is reported clearly and never half-loads.

1. THE game SHALL read levels in the `echocrypt-level` format, version 1, whose fields are defined in the design: `format`, `version`, `id`, `name`, `floor`, `seed`, `scene`, `player`, `key`, `door`, `exit`, `stones`, and `wraiths`.
2. THE game SHALL provide `parseLevel(input: unknown)` that returns either `{ ok: true, level }` or `{ ok: false, errors }`, where each error has a `path` and a plain-language `message`.
3. WHEN the input is invalid in any way, THE validator SHALL return `ok: false` and SHALL NOT return a partial level.
4. THE validator SHALL validate `scene` with the core `parseScene` and SHALL report each scene error with its path prefixed by `scene` (for example `scene.walls[3].b.x`).
5. WHEN `format` is not exactly `"echocrypt-level"`, or `version` is not exactly `1`, THE validator SHALL report an error at that path; the version message SHALL name the unsupported version.
6. WHEN any object in the input contains a key the format does not define, THE validator SHALL report an error at that key's path.
7. WHEN a position (player start, key, exit, patrol point) is not finite or lies outside the scene bounds, THE validator SHALL report an error at that coordinate's path.
8. WHEN the player start, the key, or the exit center is closer than the player radius to a wall, or a patrol point is closer than the wraith radius to a wall, THE validator SHALL report an error at that position's path naming the wall.
9. WHEN `door.wallId` does not name a wall of the scene, THE validator SHALL report an error at `door.wallId`.
10. WHEN a wraith id is not a string of 1 to 32 characters or repeats another wraith id, WHEN there are more than 3 wraiths, WHEN a patrol has fewer than 1 or more than 16 points, or WHEN `activate` is not `"start"` or `"key"`, THE validator SHALL report an error at that path.
11. WHEN `stones` is not an integer in `[0, 5]`, `floor` is not `stone`, `bone`, or `water`, `name` is not a string of 1 to 60 characters, `id` is not a lowercase slug of 1 to 32 characters, `seed` is not an integer in `[0, 4294967295]`, `exit.radius` is not in `[0.5, 3]` m, a wraith `hearingThreshold` is not in `(0, 1]`, or a wraith `speedScale` is not in `[0.5, 1.5]`, THE validator SHALL report an error at that path.
12. THE validator SHALL return at most 50 errors, SHALL build a new level from validated values without returning input objects or arrays, and SHALL store headings normalized to `(-PI, PI]`.
13. THE game SHALL ship its levels as data files bundled with the app and SHALL validate each one with `parseLevel` before it can be played. THE game SHALL offer no level import UI.
14. WHEN a shipped level fails validation, THE game SHALL mark that level unavailable in the level select with the first error as plain text, and SHALL keep the other levels playable.

### R4. Simulation

**User story:** As a developer, I want the game rules to be a pure, fixed-step state transition, so that they are testable and every run is reproducible.

1. THE simulation SHALL advance in fixed steps of 1/60 s, independent of the display frame rate.
2. THE simulation SHALL be a pure function `step(state, input, dt)` that returns the next state and the step's sim events, SHALL NOT mutate its arguments, and SHALL NOT read the clock, the DOM, Web Audio, or `Math.random`.
3. THE simulation SHALL draw every random number from a seeded generator whose state is part of the simulation state. THE seed of a level attempt SHALL be the level's `seed` plus the attempt number, modulo 2^32.
4. WITH the same level, seed, and sequence of input frames, THE simulation SHALL produce identical states and identical sim events.
5. THE frame loop SHALL run at most 5 steps per animation frame and SHALL clamp a frame interval longer than 0.25 s, so that a slow frame never causes a catch-up spiral.
6. THE game SHALL draw the view and place the audio listener at positions and headings interpolated between the last two simulation states.
7. WHILE the game is paused or a level has ended, THE frame loop SHALL run no steps.
8. WHEN the page becomes hidden, the window loses focus, or pointer lock is lost during play, THE game SHALL pause.
9. THE game SHALL keep every gameplay starting value (speeds, noise rates, timers, radii, distances) in one tuning module.

### R5. Controls and player movement

**User story:** As a player, I want keyboard-first controls relative to my facing, so that I can move, turn to resolve direction, and act without looking at the keys.

1. THE game SHALL bind controls by `KeyboardEvent.code`: `KeyW` or `ArrowUp` forward, `KeyS` or `ArrowDown` back, `KeyA` or `ArrowLeft` step left, `KeyD` or `ArrowRight` step right, `KeyQ` turn left, `KeyE` turn right, `ShiftLeft` or `ShiftRight` run, `KeyC` sneak (not Ctrl: sneaking forward would be Ctrl+W, which closes the tab), `Space` clap, `KeyF` throw a stone, `Escape` pause, and `KeyH` toggle the hearing overlay.
2. WHILE pointer lock is active on the game canvas, horizontal mouse movement SHALL turn the player. WHEN the player clicks the canvas during play, THE game SHALL request pointer lock.
3. THE player SHALL move relative to the facing direction, and a diagonal input SHALL NOT move faster than a straight one.
4. THE player's speed SHALL be 0.8 m/s sneaking, 1.5 m/s walking, and 3.0 m/s running. WHEN sneak and run are both held, sneak SHALL win.
5. THE game SHALL turn the player at 2.6 rad/s while Q or E is held, and SHALL keep the heading normalized to `(-PI, PI]`.
6. THE simulation SHALL move the player with the core `slideMove` and a body radius of 0.3 m, so that the player slides along walls and never passes through them.
7. WHILE a level is being played, THE game SHALL prevent the browser's default action for every bound key (for example page scroll on Space).
8. WHILE a level is in progress, THE game SHALL ask for confirmation before the page is closed or reloaded, because the browser reserves `Ctrl+W` and cannot block it.
9. THE simulation SHALL emit a footstep event each time the player has covered one stride of the current gait (0.55 m sneak, 0.75 m walk, 1.0 m run).
10. WHILE the player sneaks within 0.12 m of contact with a wall, THE game SHALL add a wall-scrape layer to each footstep and SHALL briefly outline the touched part of the wall.

### R6. Clap and sonar reveal

**User story:** As a player in the dark, I want a clap to show me the room for a moment, so that I can read the layout at the cost of making noise.

1. WHEN the player claps and at least 2.0 s have passed since the last clap, THE simulation SHALL probe the active scene from the player position with 360 rays over a full circle and a maximum distance of 30 m, SHALL emit a clap event with the probe result, and SHALL add the clap noise (R7.2).
2. WHEN the player claps during the cooldown, THE simulation SHALL NOT clap, and THE game SHALL play a soft denied tick and show the cooldown on the HUD.
3. WHEN a clap event arrives, THE game SHALL pulse the core sonar renderer with the probe result, using `pulseSpeed = 1 / tuning.delayPerMeter`, `holdSeconds` 0.3, and `fadeSeconds` 1.2, so that each wall point appears when the ring reaches it and the reveal lasts about 1.5 s.
4. WHEN a clap reveals the key or the exit within 30 m, THE game SHALL draw its marker at full reveal opacity if no wall lies between the player and the marker, and at 0.35 of it otherwise. WHEN a clap ray's first hit is on the door wall, THE game SHALL draw the door outline in its door color.
5. A clap SHALL NOT reveal wraiths: no wraith position, marker, or outline SHALL be drawn or announced because of a clap, and a clap event SHALL carry no wraith data.
6. WHEN a clap event arrives, THE game SHALL play up to 6 echo one-shots, one from the nearest hit point of each of the nearest walls, each spatialized with `spatialize` and started after its cue's `delaySeconds`, so that each echo is heard when its wall lights up.
7. THE view SHALL be centered on the player with the heading pointing up, as the core renderer draws it.

### R7. Noise meter

**User story:** As a player, I want to see how loud I have been, so that I can judge when to stop, sneak, or run.

1. THE noise level SHALL start at 0 and SHALL stay in `[0, 1]`.
2. IN each step, THE simulation SHALL add the gait rate for the level's floor times `dt` when the player moved (stone and bone: sneak 0, walk 0.05/s, run 0.25/s; water: sneak 0.02/s, walk 0.08/s, run 0.30/s), and 0.35 for an accepted clap.
3. IN a step that adds no noise, THE simulation SHALL lower the noise by 0.15/s times `dt`, down to 0. IN a step that adds noise, there SHALL be no decay.
4. THE simulation SHALL NOT raise the noise level in a step that adds no noise.
5. THE HUD SHALL show the noise level as a thin bar at the bottom of the screen.
6. A stone impact or the door opening SHALL NOT add to the player's noise level.

### R8. Wraith hearing through the core

**User story:** As the owner, I want wraiths to hear with exactly the acoustic model the player hears with, so that the skeleton is visibly shared and the game is fair.

1. THE simulation SHALL treat each wraith as a core `Listener` (its position and heading).
2. IN each step, THE simulation SHALL collect the sounds of that step: the player's presence at the player position with loudness equal to the noise level, each stone impact at its impact point with loudness 0.4, and the door starting to open at the door's midpoint with loudness 0.3.
3. THE simulation SHALL compute each sound's perceived level for each active wraith as `spatialize(wraith, sound.position, wallsBetween(activeScene, wraith.position, sound.position), tuning).gain * sound.loudness`, with the same core `Tuning` object the game uses for the player's audio.
4. A wraith SHALL hear a sound exactly when the perceived level is greater than the wraith's threshold (the level's `hearingThreshold`, default 0.02).
5. THE simulation SHALL NOT use any other hearing rule: no line of sight, no extra distance limit, no separate attenuation.

### R9. Wraith behavior and navigation

**User story:** As a player, I want wraiths whose behavior I can learn and outwit, so that tension comes from sound and not from randomness.

1. A wraith SHALL be in one of the modes `dormant`, `patrol`, `investigate`, and `hunt`, and SHALL change mode only along these edges: `dormant -> patrol`, `patrol -> investigate`, `investigate -> hunt`, `investigate -> patrol`, `hunt -> investigate`.
2. A wraith with `activate: "start"` SHALL begin in `patrol`. A wraith with `activate: "key"` SHALL begin `dormant`, SHALL neither move nor hear nor make sound while dormant, and SHALL change to `patrol` in the step the player picks up the key.
3. WHILE patrolling, a wraith SHALL walk its patrol points in order, cyclically, at 1.0 m/s, and SHALL pause at each point for 1.5 s plus a random extra time in `[0, 1)` s from the simulation's random generator.
4. WHEN a patrolling wraith hears a sound, THE wraith SHALL change to `investigate` with the loudest heard sound's position as its target.
5. WHILE investigating, a wraith SHALL move toward its target at 1.6 m/s and SHALL retarget to the loudest sound it hears. WHEN it has heard the player's presence in every step for 0.75 s, it SHALL change to `hunt`. WHEN it has reached its target and heard nothing for 3.0 s, it SHALL change to `patrol` and continue from its nearest patrol point.
6. WHILE hunting, a wraith SHALL move toward the player at 2.5 m/s while it hears the player. WHEN the loudest sound it hears is not the player, it SHALL change to `investigate` with that sound as target. WHEN it has not heard the player for 1.0 s, it SHALL change to `investigate` with the player's last heard position as target.
7. A wraith's speeds SHALL be multiplied by its `speedScale` (default 1).
8. THE simulation SHALL build a nav grid of 0.5 m cells over the scene bounds, in which a cell is walkable exactly when its center is at least the wraith radius (0.35 m) from every wall of the active scene, and in which two cells are connected when they are 4- or 8-neighbors, both walkable, a diagonal step has both orthogonal neighbors walkable, and the segment between their centers crosses no wall.
9. THE simulation SHALL find wraith paths with A* on the nav grid, returning a shortest connected path when the goal is reachable and none otherwise. WHEN a target is unreachable, the wraith SHALL go to the reachable cell nearest the target.
10. THE simulation SHALL move wraiths with the core `slideMove` and a body radius of 0.35 m.
11. WHEN the door opens, THE simulation SHALL rebuild the nav grid from the new active scene.
12. WHEN an active wraith's center is closer than 0.6 m to the player's center and no wall lies between them, THE simulation SHALL end the level as lost.

### R10. Stones

**User story:** As a player, I want to throw stones to make noise elsewhere, so that I can lure a wraith away.

1. WHEN the player throws and has stones left, THE simulation SHALL cast one ray along the player's heading with the core `probe` and a maximum distance of 8 m. The landing point SHALL be the first hit pulled back 0.05 m toward the player, or the point 8 m ahead when no wall is hit.
2. THE stone SHALL land after its flight distance divided by 12 m/s, and THE simulation SHALL then emit a stone impact event and the impact sound for hearing (R8.2).
3. WHEN a stone lands, THE game SHALL play the impact sound for the level's floor at the impact point and SHALL pulse the sonar renderer with a 90-ray, 3 m probe from the impact point.
4. THE player SHALL start each level with the level's `stones` count, and THE HUD SHALL show the number left.
5. WHEN the player throws with no stones left, THE simulation SHALL NOT throw, THE game SHALL play a soft denied tick, and THE live region SHALL announce "No stones left" once per level.

### R11. Key, door, exit, win, and lose

**User story:** As a player, I want clear goals and clear endings, so that each level is a short, readable escape.

1. WHEN the player's center comes within 0.6 m of the key, THE simulation SHALL give the player the key and emit a key event; THE game SHALL play the key chime, show a brief glint, update the HUD, and announce "Key taken".
2. WHEN the player holds the key and comes within 0.9 m of the door wall, THE simulation SHALL start opening the door, emit the door sound for hearing (R8.2), and after 1.2 s SHALL replace the active scene with a new scene object without the door wall.
3. WHEN the player without the key comes within 0.9 m of the closed door, THE game SHALL play a locked thud, flash the door outline, and announce "The door is locked", at most once every 3 s.
4. WHEN the player holds the key, the door is open, and the player's center is within the exit radius of the exit position, THE simulation SHALL end the level as won.
5. WHEN a level is won and lost in the same step, THE simulation SHALL treat it as won.
6. WHEN a level is won, THE game SHALL play the escape sound, show the win screen with the level name and time, mark the level cleared, and unlock the next level.
7. WHEN a level is lost, THE game SHALL play the death sting with the death snapshot, show the lose screen, and offer an immediate retry with `R` or `Enter`, which starts the next attempt (R4.3).
8. Once a level has ended, THE simulation SHALL return the same state and no events for every further step.

### R12. Fairness and threat cues

**User story:** As a player, I want every danger to be perceivable, so that a loss feels like my mistake and the game still works with the sound off.

1. FOR every active wraith, THE game SHALL play its moan loop, footsteps, and whispers at its position through core cues, so that they are muffled through walls, and SHALL add a rising hunt tone while any wraith hunts.
2. FOR every active wraith within 10 m of the player, THE game SHALL draw the wraith's sound as red threat ripples that leave the screen edge at the wraith's relative bearing and travel toward the player, whether or not a wall is between them. The wraith's closeness SHALL be 0 at 10 m, SHALL fade in over the outermost 1.5 m, and SHALL then grow as the wraith gets closer to 1 at 0 m. Closeness SHALL set the ripples' clarity (opacity), thickness, reach, and spread; their color SHALL move from a deep red at 10 m through blood red at 5 m to a bright scarlet at 0 m. Distance alone sets all of these, so clearer, thicker, hotter ripples always mean a closer wraith, whatever the wraith's mode. THE ripples SHALL be drawn on the overlay canvas, so they keep their size in CSS pixels on any display scaling (R15.7).
3. A player with the sound off SHALL be able to finish every level: every audio event that carries spatial meaning SHALL have a visual counterpart, as listed in the design.
4. WHERE sound captions are turned on, THE game SHALL show short text captions for spatial sounds that name the source, its direction relative to the player (for example "ahead left", "behind"), and "through a wall" when walls lie between.
5. THE game SHALL NOT reveal wraiths by any visual means other than the threat cue and the opt-in hearing overlay (R18.2).
6. WHILE a wraith hunts, THE game SHALL send that wraith's ripples twice as fast as those of a patrolling or investigating wraith (a ripple takes 0.9 s from birth to gone instead of 1.8 s), so that a player with the sound off can tell a hunting wraith from a patrolling one at the same distance. WHEN `prefers-reduced-motion` is set, THE ripples SHALL stand still in a fixed pose, so direction and distance still show but the faster rhythm does not (design open question 20).

### R13. Sound system

**User story:** As the owner, I want sound built with the craft of a commercial game, so that the showcase sounds polished and the audio carries the game.

1. THE game SHALL route every sound through one of the buses `player`, `threat`, `ambience`, `ui`, and `stinger`, each with a gain in `[0, 1]`.
2. EVERY frequent sound SHALL have 3 or 4 variants rendered from different seeds, played in shuffle order without the same variant twice in a row, with a random pitch offset within +/-3 % and a random level offset in `[-1.5, 0]` dB. Rare sounds (key chime, escape, death sting) SHALL have at least 2 variants.
3. THE player's footsteps SHALL take the level's floor and the gait as parameters and SHALL use a separate variant pool for each floor and gait.
4. WHEN a special state applies (sneaking along a wall), THE game SHALL play a layer on top of the base sound in the same frame instead of replacing it.
5. EVERY sound of variable length (door grind, hunt tone) SHALL have an enter one-shot from a variant pool, a seamless loop for the state's duration, and an exit one-shot from a variant pool.
6. THE game SHALL apply snapshots at key moments (clap reveal, key pickup, death) that duck other buses by 2 to 4 dB (default 3 dB) with an 80 ms ramp in and a 300 ms ramp out, and a pause mix while paused.
7. THE game SHALL voice wraith whispers with a murmur machine: syllables in pools A, B, and C with formant sweeps, played in a looping pattern while active and ending with one C syllable, with distinct mood presets for patrol, investigate, and hunt.
8. THE game's pitched sounds SHALL be tuned to D minor, except where the design names a deliberate exception.
9. EVERY synthesized sound SHALL have an attack of at least 2 ms and a gentle low-pass on its tonal body.
10. THE game SHALL render its synthesized sounds with `OfflineAudioContext` from fixed seeds, SHALL peak-normalize every buffer to at most -1 dBFS, and SHALL pick variants and offsets with an audio random generator that is separate from the simulation's generator.
11. THE game SHALL use CC0 recordings only where synthesis falls short, SHALL register each one in `THIRD_PARTY_NOTICES.md` with its source URL, author, and license, with the CC0 deed in `licenses/`, and SHALL keep all app audio under 2 MB.
12. THE game SHALL keep at most 8 loops playing at once and at most 6 echoes per clap, so that one-shots always find a voice in the engine's voice pool (`maxVoices: 24`, a starting value to measure).
13. THE game SHALL start every loop at gain 0 and ramp it up, and SHALL ramp a loop to gain 0 before stopping it, so that loops never click.
14. WHERE the owner provides screenshots of the Celeste FMOD project, THE default numbers in R13.2 and R13.6 SHALL be replaced by the values read from them.

### R14. Hearing safety and settings

**User story:** As a player wearing headphones, I want the game to stay at a safe level and let me soften it, so that a horror game never hurts or overwhelms me.

1. EVERY gain THE game sends to the audio engine SHALL be a product of factors in `[0, 1]` (the cue gain from `spatialize` or a fixed cue gain of at most 1, the sound's level, the bus gain, the intensity factor, the snapshot factors, and the variant level offset), so that it lies in `[0, 1]`.
2. THE game SHALL NOT play a sound at full scale: every buffer peaks at or below -1 dBFS, every sound level is at most 0.8, and the death sting has an attack of at least 30 ms.
3. THE game SHALL offer a keyboard-operable volume control on the title settings and in the pause menu that calls `setMasterGain` and persists the value. The default SHALL be 0.8.
4. WHERE reduced intensity is on, THE game SHALL use the soft death sting variant, SHALL halve the gain of the stinger bus and of the hunt tone, SHALL replace the red death flash with a slow fade, and SHALL NOT shake the screen.
5. THE game SHALL store settings, progress (cleared levels), and the first-time guide flag (R20.1) in `localStorage` only. WHEN stored data is missing or invalid, THE game SHALL use the default for each invalid field. WHEN storage is unavailable, THE game SHALL keep settings for the session and say that they will not be saved.
6. THE game SHALL have no login, no server, and no analytics.

### R15. Visual presentation and accessibility

**User story:** As a player and as a judge watching a video, I want a dark, gothic look that still reads clearly, so that the game feels like Kiroween and every cue is legible.

1. THE play screen SHALL be almost black, with the cyan sonar reveal, the red threat ripples (faint, thin, and short when the wraith is far, clear, thick, and long when it is near), and bone-white markers and text as its only prominent colors.
2. THE title, pause, win, and lose screens and the level transitions SHALL use a bone-white serif title, a candle-flicker afterglow, and a slow fog vignette.
3. THE play screen SHALL stack the core sonar canvas, an overlay canvas for the game's markers drawn with `worldToScreen`, `revealTime`, and `hitOpacity`, and a DOM HUD.
4. THE HUD SHALL show the noise bar, the stones left, the key status, and whether the clap is ready.
5. THE game SHALL announce key events (key taken, door locked, door opening, door open, no stones left, level cleared, caught, paused) in a polite ARIA live region.
6. WHEN `prefers-reduced-motion` is set, THE game SHALL turn off decorative motion (fog drift, candle flicker, screen shake, sliding transitions) and SHALL keep every information-carrying reveal.
7. THE game SHALL size its canvases for the device pixel ratio and SHALL resize them with the window.
8. EVERY UI control SHALL be operable with the keyboard alone and SHALL show a visible focus indicator.
9. THE game SHALL support the latest desktop Chrome, Edge, and Firefox, with Safari as best effort.

### R16. Menus and progress

**User story:** As a player, I want simple menus and remembered progress, so that I can pick up where I left off.

1. THE level select SHALL list the three levels in order. Level 1 SHALL always be unlocked, and each later level SHALL be locked until the level before it is cleared.
2. WHEN the player presses Escape during play, THE game SHALL pause and show Resume, Restart, Volume, Reduced intensity, Sound captions, Controls, and Quit to title. Escape SHALL resume.
3. THE controls screen SHALL list every binding from the same binding table the input code uses.
4. THE win screen SHALL offer Next level (when there is one) and Level select. THE lose screen SHALL offer Retry and Level select.
5. WHEN a level starts, THE game SHALL show a level card with the level name, which any key skips.

### R17. Levels

**User story:** As a player, I want three short levels that each teach one idea, so that I learn the game by playing it.

1. THE game SHALL ship three levels in this order: "The Antechamber" (teaches clap, move, key, door; one slow wraith that appears when the key is taken), "The Ossuary" (teaches sneaking and listening through walls; two wraiths with crossing patrols), and "The Bell Crypt" (teaches stones as decoys; a wide flooded hall guarded by a sensitive wraith).
2. IN every shipped level, the key SHALL be reachable from the player start with the door closed, the exit SHALL be unreachable with the door closed and reachable with it open, the player SHALL be enclosed by walls, and every patrol point SHALL be reachable from the wraith's start.
3. A first clear of each level SHALL take about two to four minutes, and a first-time player SHALL clear level 1 within three tries (brief success criterion, checked in a playtest).

### R18. Showcase

**User story:** As the owner recording the demo, I want every EchoCrypt shot of the storyboard to be easy to capture, so that the video shows the skeleton at its best.

1. THE game SHALL make each EchoCrypt shot of the storyboard achievable, as listed in the design's showcase checklist: 0:00 to 0:15 (black screen, headphones, a clap reveals a crypt), 0:15 to 1:15 (sneak, a wraith heard through a wall with its direction shown, a stone thrown, an escape), and 2:05 to 2:30 (split screen with SonarSight, "the wraith is a listener too").
2. WHEN the player presses `H`, THE game SHALL toggle a hearing overlay, off by default, that draws for each active wraith its position, mode, and path, and for each sound of the last step a line from the wraith to the sound labeled with the perceived level, the threshold, the walls between, and whether it was heard. The overlay SHALL only read simulation state and SHALL NOT change it.
3. THE first 30 seconds (title to first clap) SHALL meet the timing and feel targets in the design.

### R19. Deployment and documentation

**User story:** As a judge, I want to open the game from a link, so that I can play it without installing anything.

1. THE repository SHALL deploy the game with `.github/workflows/pages.yml` to `https://hufaei.github.io/EchoCore/echo-crypt/` on push to `main` and on manual dispatch. The workflow builds the core and EchoCrypt explicitly and copies only `apps/echo-crypt/dist`; this deliberately differs from the shared conventions' "each app that exists" wording, and the owner reconciles it when SonarSight lands.
2. THE repository SHALL serve a landing page from `site/index.html` at `https://hufaei.github.io/EchoCore/` that introduces EchoCore in two sentences and links both apps (SonarSight as "coming soon" until it exists) and the repository.
3. THE game SHALL have a README in `apps/echo-crypt` that explains how to build the core and start the dev server, the controls, the level format, and the sound design, and links this spec.
4. THE deployed game SHALL load without console errors in the latest Chrome, Edge, and Firefox.

### R20. First-time guide

**User story:** As a first-time player, I want the game to teach me the controls and the danger as I meet them, so that I can clear level 1 without reading a manual.

1. THE game SHALL keep a "guide done" flag in `localStorage` under `echo-crypt.guideDone`. A missing, invalid, or unreadable value SHALL mean "not done".
2. WHILE the guide is not done, THE game SHALL run the guide in level 1 (The Antechamber) and in no other level.
3. THE guide SHALL show these three light hints in the HUD. A light hint SHALL NOT stop the game, take focus, or block any key; it SHALL sit next to what it explains (or on the centered line), hide itself, and be announced once in the live region when its text changes: (a) from 2 s after play starts until the player has clapped once and moved 3 m, on the centered line, the controls ("W A S D to move. Q and E or the mouse to turn. Space to clap."); (b) from the first time the noise meter reaches 0.15 (the first clap does it), for 8 s of play, directly above the noise bar, a line saying that the bar is the noise the player makes, that clapping and running fill it, that wraiths hear it, and that standing still lets it fall, with the bar marked as the subject while the line shows; (c) from the first time a wraith's threat ripples are drawn in the attempt, for 8 s of play, on the centered line, a line saying that the sound waves at the screen edge point to a wraith and that clearer and thicker means closer; while (c) shows it takes the place of (a). A timed hint ((b) or (c)) that ran its full 8 s SHALL NOT show again after a retry; one that a loss cut short SHALL show again. A first clap SHALL never freeze the game.
4. THE guide SHALL freeze the simulation only where reading could cost the player, which is one guide card: the wake card, in the step the key is taken, saying that a wraith woke, that it cannot see and only hears, and to sneak (C) or run (Shift). It releases held input and waits for the player to continue, and while it is open the canvases keep drawing. THE card SHALL NOT open while a clap reveal is still showing; it waits until the reveal has faded.
5. THE guide SHALL show the wake card at most once per page load, so a retry does not repeat it; a card that never opened because the attempt ended first does not count as shown. Checking "First-time guide" again (R20.7) starts the guide over, so the wake card and the timed hints can show again.
6. WHEN the player is caught while the guide is not done, THE lose screen SHALL add the line "Tip: press H while playing to see what the wraith hears, then try again."
7. THE guide SHALL become done when the player clears level 1 or skips it. The wake card SHALL have a "Skip the guide" button. THE settings screen and the pause menu SHALL have a checkbox "First-time guide" that is checked while the guide is not done; unchecking it marks the guide done, and checking it clears the flag so the owner can see the guide again.
8. THE wake card SHALL be a native `<dialog>` with focus on its Continue button; Enter, Space, or the button continues, and Escape continues too and does not open the pause menu. Its text SHALL be readable by assistive technology, and under `prefers-reduced-motion` it SHALL appear without animation. Light hints SHALL also appear and hide without animation under `prefers-reduced-motion`.
9. THE pause triggers of R4.8 SHALL do nothing while a guide card is open, because the game is already stopped.

### R21. Sound sets (development aid)

**User story:** As the owner, I want to switch between several complete sound palettes while I test locally, so that I can pick the one that sounds best without having to describe it in words.

1. THE game SHALL define sound sets: pure transformations of the recipe table that keep every sound id, bus, variant count, loop length, and pitch, and change only timbre and envelope (brightness, decay, body, transient). The set `crypt` SHALL be the identity and the default. THE game SHALL ship three more sets, `hollow`, `glass`, and `close`, each audibly different from `crypt` and from each other.
2. IN a development build (`import.meta.env.DEV`), THE game SHALL let the owner choose the set with a "Sound set" select on the settings screen and in the pause menu, or with the URL parameter `?sounds=<id>`. The choice SHALL be stored under `echo-crypt.dev.soundSet` and SHALL take effect after a page reload, which an "Apply and reload" button next to the select performs.
3. IN a production build, THE game SHALL ignore the select, the URL parameter, and the stored key, SHALL not show the select, and SHALL always use the default set.
4. EVERY set SHALL satisfy R13.2, R13.8, R13.9, R13.10, R14.1, and R14.2, checked by tests that run over all sets. An unknown set id SHALL fall back to the default set.
5. Promoting the owner's favorite set to the shipped default SHALL be a change of one constant.
