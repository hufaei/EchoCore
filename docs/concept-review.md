# EchoCore v2 concept review

- **Status:** Accepted on 2026-11-16. Outcomes are listed under [Decisions](#decisions).
- **Date:** 2026-11-16
- **Reviewed:** the original project outline, `README.md`, and `.kiro/steering/`.
- **Companion document:** [product-brief.md](product-brief.md) turns the recommendations into a detailed product definition.

## Constraints that shape the review

| Constraint | Value | Source |
| --- | --- | --- |
| Submission deadline | Friday, December 4, 2026, 2:00 PM PT (Saturday, December 5, 06:00 China Standard Time) | [Kiroween 2026 on Devpost](https://kiroween.devpost.com/) |
| Time left | About 18 days from 2026-11-16, including video and write-up | Derived |
| Skeleton Crew | A lean, flexible code template, shown through two distinct applications built on it | [Kiroween on Devpost](https://kiroween-2025.devpost.com/) |
| Judging focus | Potential value, use of Kiro, and creativity (2025 criteria; assumed similar for 2026, verify on the rules page) | [Kiroween 2025 on Devpost](https://kiroween-2025.devpost.com/) |
| Crew App | A package declared in `app.json` that contributes agents, skills, MCP servers, UI pages, file actions, or backends to Kiro Crew. Apps live in their own git repositories. | [Kiro Crew Apps docs](https://kiro.dev/docs/crew/apps/) |

## Summary

The concept is strong. One small acoustic model serves two opposite products: a calm accessibility tool and a horror game. That contrast is exactly what Skeleton Crew asks for. The main risks are scope (four deliverables in 18 days), one mode that does not use the skeleton, and audio expectations that real acoustics cannot meet at room scale. All three have cheap fixes.

## Findings

### F1. Strength: the wraith can hear with the player's acoustic model

EchoCrypt's blind wraiths decide what they hear using the same occlusion and attenuation code that renders audio for the player. In core terms a wraith is just another listener. This is the clearest possible proof that the skeleton is a real shared foundation rather than a utility folder.

**Recommendation:** make "wraiths hear through the core" an explicit design rule and a demo talking point.

### F2. SonarSight Mode A barely uses the skeleton

Chart sonification maps value to pitch and x position to pan. It needs no walls, no rays, and no occlusion, so it exercises only part of the binaural layer. It also has well-known prior art (Apple Audio Graphs since iOS 15, the Highcharts sonification module), so it adds less novelty than Mode B. It doubles SonarSight's UI and test scope.

**Recommendation:** make Mode B (building preview) the SonarSight MVP. Keep Mode A as a stretch goal, built with core emitters (bearing from the x position) and a generic emitter pitch parameter, so it still runs through the skeleton.

### F3. Physical echoes are not audible as echoes at room scale

Sound needs about 5.8 ms per meter for the round trip to a wall (2d / 343 m/s). A wall 3 m away answers after about 17 ms. Reflections that arrive within roughly 30 to 50 ms fuse with the direct sound (the precedence effect) and are heard as coloration, not as a distinct echo. Untrained users will not hear "a wall ahead" from physically correct delays.

**Recommendation:** adopt **stylized acoustics** as a product principle. The core computes true geometry (distances, bearings, occlusion). The audio mapping is perceptual and tunable: exaggerated echo delay, loudness, and pitch that change monotonically with distance, like a parking sensor. Property tests check the geometry and the monotonic mappings, not physical accuracy.

### F4. Generic HRTF confuses front and back

Browser HRTF panning uses one generic head model. Front/back confusion is common with non-individualized HRTFs, while left/right is reliable.

**Recommendations:**

- Turning is a first-class action in both apps. Small head turns are how people resolve front/back in real life.
- Add a timbre cue for sources behind the listener (slightly duller sound), and always mirror direction on the canvas.
- Keep the "no channel inversion" invariant about geometry (the computed bearing and pan). Do not claim perceptual front/back accuracy.

### F5. The invariants need sharper wording to be worth testing

"Rays never loop forever" is trivially true once bounces and distance are bounded. The interesting properties are about correctness:

- **Oracle agreement:** the first hit of every ray equals the nearest intersection found by brute force over all walls.
- **Hits lie on walls:** every reported hit point lies on its wall segment within tolerance, and its distance is within `[0, maxDistance]`.
- **Reflection law:** the reflected direction mirrors the incoming direction about the wall normal.
- **Occlusion symmetry:** the walls crossed from A to B equal the walls crossed from B to A.
- **Gain bounds and monotonicity:** gains stay in `[0, maxGain]` and never increase with distance or with walls crossed.
- **Pan sign:** pan is positive for bearings in `(0, PI)`, negative for `(-PI, 0)`, and zero at `0` and `PI`.
- **Rigid-motion invariance** and **scene round trip**, as already listed in `core-sdk.md`.

"Sound pressure stays in a safe range" belongs to two places: pure gains (property-tested) and the master limiter (configured once, checked manually with a meter).

**Recommendation:** carry this list into the `core-sdk` design as its correctness properties.

### F6. Scope does not fit 18 days without a cut line

The outline has four deliverables (core, two apps, Crew App) plus deployment, a demo video, and a write-up. Each app alone is a few days of focused work.

**Recommendation:** prioritize explicitly.

| Priority | Scope |
| --- | --- |
| P0 | Core SDK with property tests; EchoCrypt with three levels; SonarSight Mode B with two sample buildings; both apps deployed; demo video |
| P1 | `echocore-map-scout` Crew App, SVG path only |
| P2 | SonarSight Mode A; Crew App CSV path; extra polish |

### F7. The Crew App needs a narrower input contract

Real-world SVG floor plans are messy: transforms, curves, hatch fills, text-as-paths, and walls drawn as thick rectangles. An agent cannot reliably guess walls from arbitrary SVG in the time available.

**Recommendations:**

- Deterministic extraction (a script or MCP tool) turns `line`, `polyline`, `polygon`, `rect`, and straight `path` commands into wall segments, applying transforms and a user-given scale.
- The agent's job is semantics: label exits, escalators, and hazards from ids, labels, colors, and text, and ask the user when unsure.
- Every output goes through the core's own scene validator before download.
- Package it as a Crew app with an agent, a skill, an MCP tool, and a file action on `.svg` files.
- The CSV path only matters if Mode A ships, so it moves to P2 with Mode A.
- To reuse the validator, publish the core to npm (named `@jltnoorg/echocore` since ADR-0005). This also shows that the skeleton is reusable outside this repository.

### F8. Show that the skeleton is lean

Judges of Skeleton Crew look at how easily a third app could start from the template.

**Recommendations:** keep the core small enough to read in one sitting, document a short "hello echo" example in the core README, and keep every app term out of the core (already in `core-sdk.md`).

### F9. The demo will often be watched with the sound off

Many judges skim videos on laptop speakers or muted.

**Recommendations:** every audio event has a visual counterpart (already a product principle). Burn captions into the video ("wraith behind the wall, left"), show a headphones note at the start, and record browser audio directly so the stereo image survives. A storyboard is in the product brief.

### F10. Accessibility claims must stay honest

SonarSight helps people get familiar with a space before a visit. It is not a navigation aid and must not be presented as one.

**Recommendations:** test with NVDA and keyboard only on Windows. Ask at least one screen reader user for feedback if possible, and say plainly in the write-up whether that happened.

### F11. Naming and content rights

- "Daredevil" is a Marvel character. Use "echolocation-style sonar" in all public material.
- Use fictional floor plans, not real hospitals or stations.
- Generate sample stock and ECG data synthetically, or use data with a clear license.

### F12. Platform scope

HRTF panners cost CPU, and many simultaneous voices can stutter on modest laptops.

**Recommendations:** desktop only. Target the latest Chrome, Edge, and Firefox, with Safari as best effort. Require keyboard and headphones. Cap simultaneous spatial voices with a voice pool in the core audio adapter (start at 16, then measure).

## Proposed schedule

| Dates (2026) | Work |
| --- | --- |
| Nov 16 to 17 | `core-sdk` spec (requirements, design with properties, tasks) |
| Nov 18 to 21 | Core implementation and property tests; `echo-crypt` spec |
| Nov 22 to 26 | EchoCrypt: level 1 playable by Nov 24, levels 2 and 3 by Nov 26 |
| Nov 25 to 29 | `sonar-sight` spec and Mode B, partly in parallel with EchoCrypt levels |
| Nov 30 to Dec 2 | Crew App (P1); deploy both apps |
| Dec 3 | Demo video, write-up, final review |
| Dec 4 morning PT | Buffer, then submit |

## Decisions

| # | Decision | Outcome |
| --- | --- | --- |
| D1 | What happens to SonarSight Mode A? | Stretch goal (P2). [ADR-0002](adr/0002-sonarsight-mvp-is-building-preview.md) |
| D2 | Acoustic model | Stylized acoustics on top of true geometry. [ADR-0001](adr/0001-stylized-acoustics-on-true-geometry.md) |
| D3 | Build order | Core, then EchoCrypt, then SonarSight Mode B, then the Crew App, which is planned last |
| D4 | How the Crew App reuses the core | Publish the core to npm (named `@jltnoorg/echocore` since ADR-0005). [ADR-0003](adr/0003-publish-core-to-npm.md), scope amended by [ADR-0005](adr/0005-publish-under-jltnoorg-scope.md) |
| D5 | Hosting | GitHub Pages, with Vercel as the fallback. [ADR-0004](adr/0004-host-apps-on-github-pages.md) |
| D6 | UI prototypes before the app specs | Not now. The wireframes in the product brief are enough until the core is done. |
| D7 | Can a clap reveal wraiths? | No. Wraiths are located by sound and the red edge cue only. |
