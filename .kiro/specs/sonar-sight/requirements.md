# Requirements Document

## Introduction

SonarSight is a browser tool for getting familiar with a building's layout by ear before a visit. It is not a navigation aid. This spec covers its MVP, Mode B (building preview): the user loads a fictional sample building or imports a `.echocore.json` scene, then hears the building's places one by one and turns to face them, moves and turns a virtual listener, pings the walls ahead, sweeps the room, hears quiet beacons on exits, escalators, and hazards through walls, asks "where am I", and finally tests what it remembers with a short pointing practice. The three steps are Learn, Walk, and Test (ADR-0006). Everything works from the keyboard, with a screen reader, and with the screen blacked out.

The app is built on `@jltnoorg/echocore` and uses only its public API. It deliberately looks like lobby wayfinding signage, a light board with one dark scope for the sonar and amber pulses, with no Halloween elements, as a contrast to EchoCrypt.

Inputs to this spec:

- Shared decisions for both apps: [shared app conventions](../shared-app-conventions.md). This spec follows them and does not repeat them except where a requirement needs the detail.
- Product scope: [product brief, section 5](../../../docs/product-brief.md#5-sonarsight) (positioning, Mode B keys, audio, screen, sample content, wireframe and blackout), section 8 (storyboard 1:15 to 2:30), and section 10 (success criteria).
- Decisions: [ADR-0001](../../../docs/adr/0001-stylized-acoustics-on-true-geometry.md) (true geometry, stylized sound), [ADR-0002](../../../docs/adr/0002-sonarsight-mvp-is-building-preview.md) (Mode B is the MVP), [ADR-0004](../../../docs/adr/0004-host-apps-on-github-pages.md) (GitHub Pages).
- Steering: `product.md`, `sonar-sight.md`, `tech.md`, `structure.md`, `testing.md`, `conventions.md`, and `core-sdk.md` (tags are opaque to the core).
- Core API: [`packages/core/README.md`](../../../packages/core/README.md) and the [`core-sdk` design](../core-sdk/design.md).

Requirements use EARS wording. "THE app" means SonarSight (`apps/sonar-sight`). Angles in requirements are given in degrees for readability; the code uses radians (`conventions.md`).

## Glossary

| Term | Meaning |
| --- | --- |
| Building | A loaded scene plus the app data derived from it: its display name, its landmarks, and its start listener |
| Landmark | Any emitter of the loaded scene, as the app sees it: a kind (or none), a display name, and a position |
| Kind | One of `exit`, `escalator`, `hazard`, read from an emitter's tags (design, "Scene tag vocabulary") |
| Beacon | A landmark with a kind. While beacons are on, it can play a quiet looping sound. |
| Silent landmark | A landmark without a kind. It plays no sound but is announced and drawn. |
| Label tag | An emitter tag of the form `label:<text>` that gives the landmark its display name |
| Explorer | The focusable region that holds the sonar canvases and receives the movement and sonar keys |
| Step | One move of 0.5 m forward or back along the facing direction |
| Bump | The sound, visual flash, and announcement of a cancelled step |
| Ping | A fan of rays ahead of the listener; each hit returns one echo and lights up on the canvas |
| Sweep | A full-circle ping played as 16 sectors, clockwise from the front, at a fixed time spacing |
| Echo | A short pitched one-shot played from a ray's hit point |
| Reveal | The moment a sonar pulse reaches a hit point or a landmark and it lights up |
| Announcement | A text message for screen readers, shown in the side panel and written to a live region |
| Live region | A visually hidden element with `role="status"` (polite) or `role="alert"` (assertive) |
| Throttle | The rule that limits how often announcements reach the live regions |
| Blackout | A full black overlay that hides the screen while audio and keys keep working |
| Bus | A group of sounds with one shared gain factor: sonar, beacon, or UI |
| Snapshot | A temporary set of bus factors; here, beacons duck by 3 dB during a ping or sweep |
| Voice budget | The maximum number of beacon loops the app holds at once (6), inside the core's 16-voice pool |
| Clockwise offset | A relative bearing mapped to `[0, 360)` degrees, increasing clockwise from the front |
| Place | The word the interface uses for a landmark |
| Cursor | The place the user last chose with the plus or minus key, or none |
| Pin | A short highlight of a place on the scope (a ring, a name, and an edge cue) that shows where a place sound came from |
| Practice | The pointing test: the app names a place, the user turns to face it from memory and answers with Enter |
| Question | One round of a practice |
| Scope | The dark sonar window: the explorer with its two canvases |
| Stage strip | The row under the header that shows the Learn, Walk, and Test steps with their keys |
| Caption bar | The bar at the bottom that shows the latest announcement as text |

## Out of scope

- Mode A, hearing a chart (CSV and synthetic series). It is a P2 stretch goal (ADR-0002) and gets its own spec later, after both P0 apps are deployed.
- Real navigation, GPS, routing, or turn-by-turn directions.
- Mobile, touch, and Safari-specific fixes (Safari is best effort).
- Editing, saving, or exporting scenes. The app never rewrites a loaded file.
- Converting SVG or CSV floor plans. That is the job of the separate `echocore-map-scout` Crew App.
- Multiple floors, doors that open, or moving obstacles.
- Localization (the UI is English only), custom key remapping, and screen-reader verbosity settings.
- Any change to the core's public API or to the `.echocore.json` format. A gap found later goes to the `core-sdk` spec first (`workflow.md`).

## Requirements

### R1. Workspace, build, and deployment

**User story:** As the owner, I want SonarSight to build and deploy like EchoCrypt, so that both apps ship from one repository as static sites.

1. THE app SHALL live in `apps/sonar-sight` as the package `sonar-sight` with `private: true` and `type: "module"`, SHALL depend on the core with `"@jltnoorg/echocore": "workspace:^"`, and SHALL import the core only from `@jltnoorg/echocore`.
2. THE app SHALL be written in TypeScript with `strict: true` and built with Vite, with no UI framework and no runtime dependency other than the core.
3. THE app SHALL provide the scripts `dev`, `build`, `typecheck`, and `test` defined in the shared app conventions, and the root `typecheck` and `test` scripts SHALL build the core before running across the workspace.
4. THE app SHALL build to a static site with the Vite `base` `/EchoCore/sonar-sight/`, and SHALL make no network requests at runtime; the sample buildings are bundled into the build.
5. WHEN `.github/workflows/pages.yml` runs, THE workflow SHALL build SonarSight and copy `apps/sonar-sight/dist` to `_site/sonar-sight/`.
6. THE landing page `site/index.html` SHALL link to SonarSight instead of showing it as "coming soon".
7. THE built app SHALL load in the latest Chrome, Edge, and Firefox with no console errors.

### R2. Start, headphones notice, and audio start

**User story:** As a user, I want to be told to use headphones and a low volume before any sound, so that the first sound is neither a surprise nor too loud.

1. WHEN the app opens, THE app SHALL show a modal notice that recommends headphones and a low starting volume, states that SonarSight is a familiarization tool and not a navigation aid, and offers a Start button that has focus.
2. THE app SHALL NOT create an `AudioContext` or play any sound before the Start button is activated, and SHALL call `createAudioEngine` inside the Start activation handler.
3. WHEN Start is activated, THE app SHALL create one audio engine with the stored master gain (R15.8), load the Clinic lobby sample building, move focus to the explorer, play the start chime, and announce the loaded building.
4. IF the audio engine cannot be created or the sounds cannot be synthesized, THEN THE app SHALL announce assertively that audio is unavailable and SHALL keep movement, visuals, and announcements working without sound.
5. WHEN the page fires `pagehide`, THE app SHALL stop its frame loop and dispose the audio engine and the sonar renderer.

### R3. Buildings and sample content

**User story:** As a user, I want ready-made buildings, so that I can try the tool without preparing a file.

1. THE app SHALL ship two fictional sample buildings as `.echocore.json` files, "Clinic lobby" and "Subway concourse", with the layouts, landmarks, and start listeners given in the design.
2. THE app SHALL load the sample files through the same validation pipeline as imported files (R4.3, R4.4).
3. THE app SHALL offer one button per sample building in the controls area, and activating a button SHALL load that building.
4. WHEN a building loads, THE app SHALL place the listener at the scene's `start`, or at the center of the bounds facing north when the scene has no `start`; SHALL fade out every beacon of the previous building; SHALL clear the previous sonar visuals and revealed markers; SHALL cancel a sweep in progress; SHALL turn beacons on; and SHALL announce the building name, the facing direction, and the number of landmarks and beacons.
5. THE sample buildings SHALL be fictional and SHALL say so in `meta.source`.

### R4. Importing a scene file

**User story:** As a user with my own floor plan, I want to import a `.echocore.json` file safely, so that a bad file tells me what is wrong and never breaks the building I have open.

1. THE app SHALL import a file through a keyboard-operable "Import scene file" button that opens the browser file picker, and through dropping a file onto the window.
2. WHEN a file is larger than 5 MB (5,242,880 bytes), THE app SHALL refuse it before reading its text, with a message that states the file size and the limit.
3. WHEN a file's text is not valid JSON, THE app SHALL refuse it with a plain-language message.
4. THE app SHALL validate parsed JSON with the core `parseScene`, and WHEN `parseScene` returns errors, THE app SHALL list up to 10 of them as `<path>: <message>` (with `(file)` for the root path) and SHALL state how many more were found.
5. WHEN an import fails for any reason, THE app SHALL keep the current building, listener, and beacons unchanged, SHALL announce assertively a summary that names the file and says the current building is still loaded, and SHALL show the problems in an "Import problems" panel.
6. WHEN an import succeeds, THE app SHALL load the building as in R3.4, with `meta.name` as the building name, or the file name without its extension when `meta.name` is absent or empty.
7. WHEN a drop contains more than one file, THE app SHALL import only the first and SHALL say so in the announcement.
8. THE app SHALL show file names, building names, labels, and error text only as text (`textContent` or canvas `fillText`), never as HTML, after removing control and bidirectional-control characters and truncating to the lengths in the design.
9. THE app SHALL never call `eval`, `Function`, or any other code-from-text API on imported content.

### R5. Scene tag vocabulary and landmarks

**User story:** As the author of `echocore-map-scout`, I want one fixed tag vocabulary, so that the scenes my tool writes behave predictably in SonarSight.

1. THE app SHALL give an emitter the kind `exit`, `escalator`, or `hazard` WHEN its tags contain that exact lowercase string.
2. WHEN an emitter has more than one kind tag, THE app SHALL use the first kind in the priority order `hazard`, `exit`, `escalator`.
3. THE app SHALL ignore every other emitter tag, including case variants such as `Exit`, and SHALL ignore all wall tags.
4. WHEN an emitter has a tag that starts with exactly `label:`, THE app SHALL use the cleaned text after the prefix as the landmark's display name, taking the first such tag whose cleaned text is not empty.
5. WHEN an emitter has no usable label tag, THE app SHALL name it after its kind ("Exit", "Escalator", "Hazard"), or, without a kind, after its id with `-`, `_`, and `.` replaced by spaces, or "Landmark" when that is empty.
6. THE app SHALL treat every emitter without a kind as a silent landmark: it plays no beacon, and it is announced by "where am I" and drawn when revealed.

### R6. Moving and turning

**User story:** As a user, I want to walk and turn in fixed, predictable steps, so that I can build a mental map and never pass through a wall.

1. WHEN Up or Down is pressed in the explorer, THE app SHALL compute a target 0.5 m forward or back along the facing direction.
2. WHEN the target lies outside the scene bounds inset by the body radius (0.25 m), THE app SHALL cancel the step.
3. OTHERWISE THE app SHALL call `slideMove(scene, position, target, 0.25)`, and WHEN the result is not exactly equal to the target in both coordinates, THE app SHALL cancel the step.
4. WHEN a step is cancelled, THE listener position SHALL stay unchanged, and THE app SHALL play the bump sound from the step direction, flash a direction cue on that side of the canvas, and announce that the step was blocked by a wall or by the edge of the plan, ahead or behind.
5. WHEN a step is not cancelled, THE listener SHALL move to the target exactly, and THE app SHALL play the step sound.
6. WHEN Left or Right is pressed in the explorer, THE app SHALL turn the listener 5 degrees counterclockwise or clockwise, and 90 degrees with Shift held.
7. THE app SHALL store the heading as an integer number of 5-degree steps (modulo 72) added to the building's start heading, so that every heading is normalized to `(-PI, PI]` and every sequence of turns that adds up to a multiple of 360 degrees restores the start heading exactly.
8. WHILE an arrow key is held, THE app SHALL accept repeated steps at most once per 0.25 s and repeated turns at most once per 0.05 s, so that holding Left or Right keeps turning at about 100 degrees per second once the system key repeat has started.
9. WHEN the listener moves or turns, THE app SHALL pass the same listener to the audio engine (`setListener`) and the sonar renderer (`setView`) in the same frame, SHALL update the side panel, and SHALL announce the new facing direction after a turn.

### R7. Ping

**User story:** As a user, I want to ping the space ahead, so that I hear and see where the walls in front of me are.

1. WHEN Space is pressed in the explorer and no ping or sweep is in progress, THE app SHALL play the ping sound and probe a 90-degree fan centered on the heading, with 91 rays, a maximum distance of 20 m, and no bounces.
2. THE app SHALL pulse the sonar renderer with that probe result.
3. THE app SHALL play one echo for each hit among the 7 audio rays (every 15 degrees from -45 to +45 degrees), from the hit point, with the cue from `spatialize` and the app's echo tuning, the cue's echo delay, and its pitch quantized to the app scale.
4. THE app SHALL ignore Space while a ping or sweep is in progress, and SHALL ignore auto-repeated Space presses.

### R8. Sweep

**User story:** As a user, I want a full-circle sweep, so that I can survey the whole room in a fixed order and tell front from back by timing.

1. WHEN Enter is pressed in the explorer and no ping or sweep is in progress, THE app SHALL play the sweep start sound and then 16 sectors of 22.5 degrees, starting at the front and moving clockwise, the first 0.2 s after the press and each next one 0.125 s later.
2. AT each sector's start time, THE app SHALL pulse the sonar renderer with a 23-ray fan probe of that sector (20 m, no bounces) and SHALL play one echo for the hit of the sector's center ray, with the distance carried by pitch and level and no echo delay.
3. WHEN the listener moves or turns, or a building loads, during a sweep, THE app SHALL cancel the sectors that have not started.
4. THE app SHALL ignore Enter while a ping or sweep is in progress, and SHALL ignore auto-repeated Enter presses.

### R9. Beacons

**User story:** As a user, I want exits, escalators, and hazards to sound quietly from their real direction, even through walls, so that I learn where they are while I explore.

1. WHILE beacons are on, THE app SHALL play a looping beacon for each beacon among the 6 nearest beacons within 30 m of the listener, breaking distance ties by order in the scene file.
2. THE app SHALL give each kind its own timbre: a soft chime for exits, a low hum for escalators, and a slow pulse for hazards.
3. WHILE a beacon loop plays, THE app SHALL update its position, gain, and low-pass cutoff every frame from `spatialize` with the number of walls from `wallsBetween` and the app's beacon tuning.
4. WHEN a beacon loop starts, THE app SHALL start it silent, ramp it up, and play an enter sound from the beacon; WHEN it ends, THE app SHALL ramp it to silence over 0.3 s, play an exit sound from the beacon (except for the loops of a building that another load has just replaced), and only then stop the loop.
5. THE app SHALL never hold more than 6 beacon loops, counting loops that are fading out.
6. WHEN M is pressed, THE app SHALL toggle beacons on or off, play the matching on or off sound, update the side panel, and announce the new state.
7. WHILE a ping or sweep is in progress, THE app SHALL lower the beacon bus by 3 dB, ramping down over 80 ms and back up over 300 ms after it ends.
8. WHILE a beacon loop plays, THE app SHALL show a direction cue at the canvas edge toward the beacon, stronger when the beacon is louder.

### R10. Where am I and spoken directions

**User story:** As a user who cannot see the screen, I want a short spoken summary of where I am, so that I can check my mental map at any time.

1. WHEN W is pressed, THE app SHALL announce the facing direction, the distance to the nearest wall straight ahead within 20 m (or that there is none), and up to 3 landmarks.
2. THE app SHALL select the 3 landmarks nearest to the listener (ties by order in the scene file), and WHEN none of them is an exit and the building has an exit, SHALL replace the third with the nearest exit, then order them by distance.
3. EACH landmark phrase SHALL give the display name, the distance in words, the direction in words, and, when walls lie between, "through a wall" or "through N walls".
4. THE app SHALL describe a relative bearing `b` as "ahead" when `|b| <= 15` degrees, "behind" when `|b| >= 165` degrees, and otherwise with the side ("left" for negative `b`, "right" for positive `b`): "ahead <side>" below 67.5 degrees, "<side>" from 67.5 to 112.5 degrees, and "behind <side>" above 112.5 degrees.
5. FOR every listener and point, THE side word SHALL agree with the sign of the core pan for that point: "left" only with a negative pan, "right" only with a positive pan.
6. THE app SHALL describe a distance `d` in meters as "less than 1 meter" when `d < 1`, as the nearest whole meter when `d < 20` ("1 meter", "6 meters"), and otherwise as "about" the nearest multiple of 5 meters.
7. THE app SHALL describe the heading as one of 8 compass names (North, North-east, East, South-east, South, South-west, West, North-west) followed by its compass bearing in whole degrees.

### R11. Announcements and live regions

**User story:** As a screen reader user, I want timely, short announcements that do not pile up while I move, so that I hear what matters.

1. THE app SHALL keep two visually hidden live regions, one polite (`role="status"`) and one assertive (`role="alert"`), that stay in the accessibility tree during blackout.
2. THE app SHALL send import failures and "audio unavailable" to the assertive region and every other announcement to the polite region.
3. THE app SHALL emit polite announcements at least 0.8 s apart; a polite announcement that arrives sooner SHALL replace any pending one and SHALL be emitted when the interval has passed.
4. THE app SHALL emit assertive announcements at least 1.0 s apart, independent of the polite interval, with the same replacement rule.
5. WHEN the same text is emitted twice in a row, THE app SHALL make the screen reader announce it again.
6. THE side panel SHALL show the most recent announcement as soon as it is submitted, even while the live region waits for the throttle.
7. THE app SHALL NOT announce accepted steps, pings, or sweep sectors, because their sound and visuals carry them.

### R12. Keyboard operation, help, and focus

**User story:** As a keyboard user, I want every function on a key or a focusable control, with a help panel that lists them, so that I never need a mouse.

1. THE app SHALL make every function operable from the keyboard alone, through the key bindings in the design or through focusable native controls.
2. THE app SHALL handle movement and sonar keys (arrows, Space, Enter) only when focus is on the explorer or on the page body, and global keys (W, `-`, `=`, `+`, F, P, B, M, `?`, Page Up, Page Down, Esc) anywhere in the page except inside an open modal dialog.
3. THE app SHALL NOT handle any key pressed with Ctrl, Alt, or Meta held, so that browser and screen reader shortcuts keep working.
4. WHEN `?` is pressed or the Help button is activated, THE app SHALL open a modal help dialog that lists every key binding (generated from the same table the key handler uses) and the audio mapping, and WHEN Esc is pressed or Close is activated, THE app SHALL close it and return focus to the element that had it.
5. WHEN Esc is pressed outside a dialog while the "Import problems" panel is open, THE app SHALL close that panel.
6. THE app SHALL show a visible focus indicator with at least 3:1 contrast on every focusable element, SHALL follow the focus order in the design, and SHALL contain no keyboard trap.
7. THE explorer SHALL be a focusable element with `role="application"` and an accessible name that states its keys, so that screen readers pass the keys through.
8. THE app SHALL provide a labeled volume slider from 0 to 100 percent in steps of 5 that calls `setMasterGain`, and the Page Down and Page Up keys SHALL lower or raise the volume by 10 percent and announce the new value.

### R13. Blackout

**User story:** As a tester or trainer, I want to black out the screen with one key, so that exploration can be practiced and checked by ear alone.

1. WHEN B is pressed, THE app SHALL toggle a full black overlay over the whole window that shows only a small "Blackout on (B)" label.
2. WHILE blackout is on, audio, keyboard control, live regions, and dialogs SHALL keep working; the overlay SHALL be hidden from assistive technology and SHALL NOT take focus.
3. WHEN blackout turns on or off, THE app SHALL play the matching on or off sound and announce the new state.
4. WHILE blackout is on, THE side panel SHALL be visually hidden and SHALL remain available to assistive technology.
5. THE app SHALL start with blackout off and SHALL NOT persist the blackout state.
6. WHEN the help dialog or the start notice opens during blackout, THE app SHALL show it above the overlay.

### R14. Visual design and visual counterparts

**User story:** As a viewer with the sound off, I want every meaningful sound to have a visual counterpart, so that the layout is readable from the screen alone.

1. THE app SHALL use the signage look defined in R19, with no Halloween imagery.
2. THE app SHALL draw the core sonar renderer on one canvas and the app markers on a second canvas stacked above it, both in the renderer's view (listener at the center, heading up), using `worldToScreen`, `revealTime`, and `hitOpacity`.
3. THE app SHALL draw the listener as a small marker at the canvas center pointing up, and a north indicator at the canvas edge.
4. WHEN a ping or sweep sector reveals a landmark (within range, inside the fan or sector, and with no wall between), THE app SHALL show its marker at its reveal time with the renderer's hold and fade timing, and SHALL then keep a faint marker until another building loads.
5. WHEN a step is cancelled, THE app SHALL flash a direction cue on the side of the step for 0.4 s.
6. THE side panel SHALL show the building name, the places list (R17.7), the position in meters, the heading as a compass direction, and whether beacons are on, and THE caption bar SHALL show the last announcement.
7. THE app's text and controls SHALL meet WCAG 2.2 AA contrast: at least 4.5:1 for normal text, 3:1 for large text, and 3:1 for control boundaries and focus indicators.
8. WHEN `prefers-reduced-motion` is set, THE app SHALL keep every reveal, marker, and direction cue; the core renderer omits its rings.
9. THE layout SHALL fit windows from 900 px wide without horizontal scrolling, so that the app can share a 1920 px screen with EchoCrypt.

### R15. Sound design and hearing safety

**User story:** As a user, I want sounds that are calm, clear, and never too loud, so that I can listen for a long time without fatigue.

1. THE app SHALL synthesize every sound once at startup with `OfflineAudioContext` from fixed seeds and SHALL ship no audio recordings.
2. THE app SHALL play every frequent sound from a pool of 3 or 4 variants in shuffle order (never the same variant twice in a row), with a random pitch offset and a random downward level offset of up to 1.5 dB from a play-time seeded random source.
3. THE app SHALL tune pitched sounds to D major pentatonic, SHALL quantize echo pitch to that scale, and SHALL keep pitch offsets of pitched sounds within 1 percent.
4. EVERY synthesized sound SHALL have an attack of at least 2 ms, a gentle low-pass on its body, and a peak sample value of at most 0.5.
5. EVERY gain the app sends to the audio engine SHALL be a product of factors clamped to `[0, 1]`, and every cue SHALL pass the engine's cue rule.
6. THE app SHALL make sounds behind the listener duller through the rear low-pass factor of its core tunings.
7. THE app SHALL implement the sounds in the design's sound table, with the buses, levels, and snapshot given there.
8. THE app SHALL store the master gain in `localStorage` under `sonar-sight.volume`, SHALL default to 0.8, and SHALL fall back to 0.8 for a missing or invalid stored value or when storage is unavailable.

### R16. Showcase and success criteria

**User story:** As the owner, I want the demo shots and the success criterion to be checked before submission, so that the video and the claims hold.

1. THE app SHALL support the storyboard shot from 1:15 to 2:05: in the Clinic lobby with blackout on, exploring by pings and beacons and pressing W, within 50 seconds.
2. THE app SHALL support the split-screen shot from 2:05 to 2:30 in a 960 x 1080 window next to EchoCrypt.
3. WITH the screen in blackout, a first-time tester SHALL be able to point to the main entrance's direction in the Clinic lobby after one minute of exploring, checked by the procedure in the design.
4. WITH the sound off, every audio event that carries spatial meaning SHALL be readable on screen (R14).
5. THE practice (R18) SHALL give the 45-degree pointing check of R16.3 inside the app, so that a user can test themselves without an operator; its scores SHALL NOT count as the blind-test result.

### R17. Study: browsing and facing places

**User story:** As a user preparing for a visit, I want to hear each place of the building one by one from where I stand and turn to face it, so that I learn the layout without having to find every place by walking and pinging.

1. THE app SHALL keep a cursor on one landmark or on none; the cursor SHALL start empty and SHALL be cleared when a building loads or a practice starts.
2. WHEN `+` (or `=`) is pressed, THE app SHALL move the cursor to the next landmark clockwise around the listener, and WHEN `-` is pressed, to the previous one; the order SHALL be by compass bearing from north to the landmark, ties by distance and then file order, SHALL wrap around, and SHALL depend on the listener's position only, never on its heading.
3. WHEN the cursor is empty, `+` SHALL choose the first landmark clockwise from the facing direction, and `-` the first landmark counterclockwise from it.
4. WHEN the cursor moves, THE app SHALL play the landmark's sound from its true direction through the walls between (the kind's chime for an exit, escalator, or hazard, and a soft knock for a silent landmark), announce its name, distance, and direction in words (with "through a wall" where walls lie between), highlight it in the places list, and show a pin on the scope with an edge cue toward it for 2 s.
5. WHEN F is pressed and the cursor is on a landmark, THE app SHALL turn the listener to the multiple of 5 degrees nearest to the landmark's direction, so that the remaining bearing is at most 2.5 degrees and the place reads "ahead" (R10.4), and SHALL announce `Facing <name>, <heading>`; the turn SHALL run over time at the speed of a held turn key and keep the place pinned until it is ahead, any step, turn, ping, sweep, place key, or practice start SHALL cancel it, and each step SHALL behave like any other turn (R6.9, R8.3).
6. WHEN F is pressed with an empty cursor, THE app SHALL announce how to choose a place and SHALL NOT turn; WHEN the listener stands on the chosen place (closer than 1 cm), THE app SHALL announce that the user is at it and SHALL NOT turn.
7. THE app SHALL show a places list with one row per landmark in the same clockwise order, each with a kind badge whose text names the kind (EXIT, ESCALATOR, HAZARD, or PLACE), the name, and the distance and direction in words, SHALL mark the cursor's row, and SHALL rewrite the words after every accepted step or turn and every building load.
8. IF the building has no landmarks, THEN `+`, `=`, and `-` SHALL announce that there are no places and SHALL do nothing else.

### R18. Practice: the pointing test

**User story:** As a user, I want to test what I remember of a building without anyone's help, so that I know whether I could find my way around the real place.

1. WHEN P is pressed and no practice is running, THE app SHALL start a practice when at least 2 landmarks lie 1 m or more from the listener, with `min(5, n)` different questions in a random order, one per eligible landmark, where `n` is the number of eligible landmarks; otherwise THE app SHALL announce that a practice needs at least 2 places that are 1 meter or more away and SHALL NOT start one.
2. WHEN a question opens, THE app SHALL announce `Question <k> of <n>: face the <name>` and SHALL play no sound for the place.
3. WHILE a practice is running, THE app SHALL refuse steps, ping, where am I, the beacons toggle, the place keys (`+`, `=`, `-`), and F with one polite announcement `Not available during practice. Press P to stop.`; turns, blackout, volume, help, and Esc SHALL keep working, and Enter SHALL answer instead of sweeping.
4. WHEN Enter is pressed during a practice, THE app SHALL take the direction the listener faces as the answer.
5. THE app SHALL define the error of an answer as the angle between the facing direction and the direction to the place, in `[0, 180]` degrees, and SHALL count the answer as correct exactly when the error is at most 45 degrees.
6. WHEN an answer is given, THE app SHALL announce the verdict, the error in whole degrees, and the place's name, distance, and direction in words as seen from the current facing, SHALL play the place's sound from its true direction, SHALL show a pin on the scope with an edge cue toward the place, and SHALL then open the next question.
7. WHEN the last answer is given, THE app SHALL announce how many answers were within 45 degrees and the names of the missed places, SHALL end the practice mode (R18.8 stops applying and beacons return to their state before the practice), and SHALL keep the result list visible until the next practice or the next building load.
8. WHILE a practice is running, THE app SHALL turn beacons off, hide every landmark marker and name on the scope (pins excepted), replace the places list with the practice card, and mark the Test step in the stage strip.
9. WHEN P is pressed during a practice, THE app SHALL stop it, restore the beacons, and announce that the practice stopped.
10. THE practice SHALL have no timer, no hint, and no failure state, and THE app SHALL NOT store its questions, answers, or scores.
11. WHEN a building loads or is imported during a practice, THE app SHALL end the practice and clear its result.

### R19. Layout and look: a signage board

**User story:** As a user, I want a calm, high-contrast screen that follows the steps I take, and as the owner I want SonarSight to look like a different product from EchoCrypt, so that the two apps do not read as one.

1. THE app SHALL lay out a header (the building buttons, Import scene file, and Help), a stage strip, a main area with the scope and a panel, and a caption bar, as in the design, so that the layout fits windows from 900 px wide and shows without scrolling in a 960 x 1080 window.
2. THE stage strip SHALL show the Learn, Walk, and Test steps with their keys and an "Anytime" line, SHALL be generated from the same key table as the key handler and the help (R12.4), and SHALL be marked on the Test step while a practice runs.
3. THE app SHALL use a light board with dark ink and sans-serif type, one dark scope for the sonar, and amber sonar pulses passed to the core renderer, and SHALL NOT use serif type, fog, glow, or candle effects.
4. THE app SHALL show a landmark's kind with the badge text and a selected state with lightness, border, or text as well as hue, so that no meaning depends on color alone.
5. THE app SHALL meet R14.7 for every text, control, badge, and focus color pair of the design's token table, and a test SHALL compute those ratios from the tokens in `style.css`.
6. THE caption bar SHALL show the text of the latest announcement as soon as it is submitted (R11.6) and SHALL stay at least two lines high so that the layout does not move.
7. THE app SHALL follow the focus order in the design and SHALL draw a 3 px focus ring on every focusable element, including the explorer.
8. THE app SHALL have no decorative motion, and pins, edge cues, markers, and flashes SHALL stay under `prefers-reduced-motion`, with the pin fade shortened to 0.25 s.