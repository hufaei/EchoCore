# EchoCore v2

Hear the shape of a room. EchoCore is a zero-backend TypeScript SDK for 2D acoustic ray probing, binaural spatial audio, and sonar-style visuals in the browser, plus two very different apps built on the same skeleton.

Built for Kiroween 2026: **Skeleton Crew** track, with a companion entry for **Best Kiro Crew App**.

> **Status:** the core SDK is implemented to the [`core-sdk` spec](.kiro/specs/core-sdk/): scene format, ray probing, occlusion, wall-sliding movement, spatial mapping, audio engine with runtime volume, and sonar renderer (see [`packages/core/README.md`](packages/core/README.md)). It is named `@jltnoorg/echocore` and is not on npm yet; a workflow publishes it when the owner pushes a release tag ([releasing](docs/releasing.md)). `pnpm install`, `pnpm test`, `pnpm typecheck`, and `pnpm build` work. **EchoCrypt** is playable: three levels, synthesized sound, menus, and settings, built to the [`echo-crypt` spec](.kiro/specs/echo-crypt/) (see [`apps/echo-crypt/README.md`](apps/echo-crypt/README.md)). **SonarSight** Mode B (preview a building, in three steps: Learn, Walk, Test, with a light signage look) is built to the [`sonar-sight` spec](.kiro/specs/sonar-sight/) (see [`apps/sonar-sight/README.md`](apps/sonar-sight/README.md)). For both apps the owner's listening pass and playtest, SonarSight's blind test, and the browser manual checklists (including the deferred core audio and canvas checklists) are still pending.

Live site, once the Pages workflow has run on `main`: <https://hufaei.github.io/EchoCore/> (landing page), <https://hufaei.github.io/EchoCore/echo-crypt/> (EchoCrypt), and <https://hufaei.github.io/EchoCore/sonar-sight/> (SonarSight).

## What is in this repository

| Path | What it is |
| --- | --- |
| `packages/core` | `@jltnoorg/echocore`, the shared skeleton SDK |
| `apps/sonar-sight` | SonarSight, an accessibility tool for previewing a building's layout by ear |
| `apps/echo-crypt` | EchoCrypt, a stealth-horror escape game played mostly by ear |
| `.kiro/` | Specs, steering, custom agents, skills, and hooks used to build the project |

## The skeleton: `@jltnoorg/echocore`

The core knows three things: **walls**, **emitters** (sound sources), and a **listener**. It contains no business or game rules. On top of those three concepts it provides:

- **2D acoustic ray probing.** Rays cast from the listener measure reflection distances off walls and occlusion between each emitter and the listener.
- **3D binaural audio.** The browser's native Web Audio HRTF panner renders left, right, front, and back, and occluded emitters sound muffled through walls.
- **Sonar visuals.** Pulse rings expand across a dark `<canvas>` and briefly outline walls they hit, so the spatial layout is readable with the sound off.

The core has zero runtime dependencies. It also defines the versioned `.echocore.json` scene format that the apps and the companion Crew App share.

## Apps

### SonarSight

A fully keyboard-operable tool with a one-key blackout mode for blind testing. It looks like a light signage board with one dark sonar scope and amber pulses, unlike EchoCrypt. It is a familiarization tool, not a navigation aid. See [`apps/sonar-sight/README.md`](apps/sonar-sight/README.md) and [ADR-0006](docs/adr/0006-sonarsight-learn-walk-test.md).

- **Preview a building (built).** Load a fictional clinic lobby or subway concourse, or import a `.echocore.json` scene, then work through three steps. **Learn:** `+` and `-` play the next or previous place from its true direction, and `F` turns you to face it. **Walk:** move and turn a virtual listener: walls ahead return crisp echoes, while exits chime, escalators hum, and hazards pulse quietly through walls from their real direction. **Test:** `P` starts a five-question pointing practice: you turn to face a named place from memory, press Enter, and hear how far off you were (correct within 45 degrees).
- **Hear a chart (stretch goal, not built yet; [ADR-0002](docs/adr/0002-sonarsight-mvp-is-building-preview.md)).** Load stock, ECG, or custom CSV data and scan it with the arrow keys. Pitch follows the value, stereo pan follows the position, and threshold crossings sound an alert from the matching direction.

### EchoCrypt

A dark, minimal stealth-horror game. No login, three hand-designed levels.

The screen is almost fully black. Press Space to clap and a cyan sonar ripple reveals walls, keys, and doors for about 1.5 seconds. Clapping and running fill a noise meter that draws blind wraiths toward you. Listen through headphones to track them through walls, sneak along walls, or throw stones to lure them away, then find the key and escape.

## Companion Crew App: `echocore-map-scout`

A separate public repository. A Kiro Crew App that turns SVG floor plans (and later raw CSV tables) into `.echocore.json` scene packages (walls, exits, anomalous data points) that SonarSight imports directly. Link to be added.

## How Kiro is used

- **Specs** constrain the public interface of the core and each app (`.kiro/specs/`).
- **Property-based tests** (Vitest + fast-check) check the core's math invariants: ray probes always terminate, gains stay inside a safe range, stereo pan never inverts left and right, and results are unchanged when the whole scene moves rigidly.
- **Steering** (`.kiro/steering/`) records the product, stack, structure, conventions, workflow, and testing rules, plus file-scoped rules for the core and each app.
- **Custom agents** (`.kiro/agents/`):

  | Agent | Role |
  | --- | --- |
  | `dev-planner` | Turns spec tasks into briefs and dispatches them to sub-agents. Never writes code. |
  | `test-writer` | Writes property and example tests following `jl-test-philosophy`. Edits test files only. |
  | `reviewer` | Read-only review for functional bugs, minimal implementation (`jl-ponytail`), and test value (`jl-test-philosophy`). |

- **Skills** (`.kiro/skills/`) are vendored from [hufaei/my-skills](https://github.com/hufaei/my-skills), covering documentation, testing philosophy, minimal implementation, UI and motion design, and sub-agent driven development.
- **Hooks** (`.kiro/hooks/`):

  | Hook | Trigger | Action |
  | --- | --- | --- |
  | `check-after-spec-task` | A spec task completes | `pnpm check` (typecheck, then tests) |
  | `guard-dangerous-commands` | Before a shell command | Blocks force pushes, hard resets, forced cleans and branch deletes, and recursive deletes until the owner approves |
  | `core-tests-on-save` | A file under `packages/core/src/` is saved | Core tests only |

## Documents

- [Product brief](docs/product-brief.md): the detailed product definition, including controls, mechanics, wireframes, and the demo plan.
- [Concept review](docs/concept-review.md): risks, recommendations, scope priorities, and decisions.
- [Architecture decision records](docs/adr/README.md).

## Getting started

Requirements: Node.js 22 or later, pnpm, and headphones.

```sh
pnpm install
pnpm test                                  # builds the core first, then runs every package's tests
pnpm --filter @jltnoorg/echocore build     # once before a dev server: apps read the core from its dist
pnpm --filter echo-crypt dev
pnpm --filter sonar-sight dev
```

## Tech stack

TypeScript (strict, ESM), pnpm workspaces, Vite, Canvas 2D, Web Audio API, Vitest, fast-check. No UI framework and no backend.

## License

[MIT](LICENSE). Vendored skills under `.kiro/skills/` keep their own licenses; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
