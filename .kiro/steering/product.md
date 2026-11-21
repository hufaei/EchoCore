---
inclusion: always
---

# Product: EchoCore v2

EchoCore is a zero-backend TypeScript SDK for spatial sound in the browser, plus two independent web apps built on it. It is a Kiroween entry: main track **Skeleton Crew**, with a companion Kiro Crew App competing for **Best Kiro Crew App**.

## The skeleton: `packages/core`

The core models exactly three things and nothing else:

- **Walls**: static line-segment obstacles that reflect and occlude sound.
- **Emitters**: positioned sound sources.
- **Listener**: a position plus a facing direction.

On top of them it provides three capabilities:

1. **2D acoustic ray probing**: cast rays from the listener, compute reflection distances off walls, and compute occlusion attenuation between each emitter and the listener.
2. **3D binaural audio**: drive the browser's native Web Audio HRTF panner to render left/right/front/back direction, with a muffled sound for occluded emitters.
3. **Sonar visual rendering**: draw expanding pulse rings on a dark `<canvas>`. When a ring hits a wall it briefly outlines the geometry, so a viewer with the sound off can still read the spatial layout.

The core contains no business or game rules. Charts, floor plans, keys, doors, wraiths, and noise meters belong to the apps.

## App 1: `apps/sonar-sight` (SonarSight)

An accessibility tool for getting familiar with a building before a visit. It is not a navigation aid. Minimal lab look. Fully keyboard operable, with a one-key blackout mode that covers the screen for blind testing.

- **Mode A, hear a chart (stretch goal, ADR-0002).** Load stock, ECG, or custom CSV series. Scan with the arrow keys: pitch follows the value and stereo pan follows the position along the x-axis. Crossing a threshold plays an alert tone from the matching direction, with a sonar pulse on the canvas.
- **Mode B, preview a building (MVP).** Load a floor plan (hospital lobby, subway station, mall) or import a `.echocore.json` scene. Move and turn a virtual listener. Walls ahead return crisp echoes; escalators, exits, and hazards emit faint continuous beacons heard through walls from their real direction. Mode B has three steps (ADR-0006): **Learn** (`+` and `-` play the next or previous place from its true direction, `F` faces it), **Walk** (move, ping, sweep, beacons), and **Test** (`P` starts a five-question pointing practice, judged within 45 degrees, nothing stored). The look is a light signage board with one dark scope and amber pulses, deliberately unlike EchoCrypt.

## App 2: `apps/echo-crypt` (EchoCrypt)

A stealth-horror escape game. Dark minimal style, no login, three hand-designed levels.

- The screen is almost fully black. Space claps: a cyan sonar ripple reveals walls, keys, and doors for about 1.5 seconds.
- Clapping and running raise a noise meter that attracts blind wraiths patrolling in the dark.
- Players locate wraiths by binaural audio through walls (a faint red screen cue assists), sneak along walls, or throw stones to create decoy sound sources, then take the key and unlock the exit.

## Companion: `echocore-map-scout` (separate public repository)

Planned last. A Kiro Crew App that converts external SVG floor plans (CSV input is a stretch goal) into `.echocore.json` scene packages (walls, exits, anomalous data points) that SonarSight imports directly. The `.echocore.json` format is defined and versioned by `packages/core`; this repository is the source of truth for that contract.

## Kiro evidence goals

- Specs constrain the public interface of `packages/core`.
- Property-based tests prove the core's math invariants (see `testing.md` and `core-sdk.md`).
- `.kiro/` (specs, steering, agents, skills, hooks) is committed and is part of the submission.

## Scope and priorities

Deadline: 2026-12-04 14:00 PT. Details in `docs/product-brief.md` and `docs/concept-review.md`.

| Priority | Scope |
| --- | --- |
| P0 | Core SDK with property tests; EchoCrypt with three levels; SonarSight Mode B; both apps on GitHub Pages; demo video |
| P1 | `echocore-map-scout` Crew App, SVG path |
| P2 | SonarSight Mode A; Crew App CSV path; extra polish |

Build order: core, EchoCrypt, SonarSight Mode B, Crew App.

## Product principles

- **True geometry, stylized sound (ADR-0001):** the core computes real distances, bearings, and occlusion; the mapping to sound is perceptual, monotonic, and tunable. Never claim physical accuracy.
- **Turn to resolve:** turning is a first-class action, because generic HRTF confuses front and back.

- Sound off must still make sense: every audio event that carries spatial meaning has a visual counterpart.
- Hearing safety: output levels stay inside a bounded range, and nothing plays at full scale without warning.
- Headphones are recommended, and the apps say so before audio starts.
- Static deployment only: each app builds to a static site with no server.
- Desktop only: latest Chrome, Edge, and Firefox; Safari best effort; keyboard and headphones.
- Public material says "echolocation-style sonar", never "Daredevil". Floor plans are fictional; sample data is synthetic or clearly licensed.
