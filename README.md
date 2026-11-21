<div align="center">
  <img src="docs/assets/echocore-mark.svg" alt="EchoCore logo" width="112" />

  <h1>EchoCore v2</h1>

  <p><strong>Hear the shape of a room.</strong></p>

  <p>
    A zero-backend TypeScript SDK for 2D acoustic ray probing, binaural spatial audio,<br />
    and sonar-style visuals—plus two very different browser apps built on the same skeleton.
  </p>

  <p>
    <a href="https://github.com/hufaei/EchoCore/actions/workflows/ci.yml"><img src="https://github.com/hufaei/EchoCore/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI status" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-f4b84a" alt="MIT license" /></a>
    <a href="https://nodejs.org/"><img src="https://img.shields.io/badge/Node.js-22%2B-339933?logo=nodedotjs&logoColor=white" alt="Node.js 22 or later" /></a>
    <a href="https://www.typescriptlang.org/"><img src="https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white" alt="TypeScript strict" /></a>
    <!-- TODO: After the first npm release, replace this badge with https://img.shields.io/npm/v/@jltnoorg/echocore and link to the package. -->
    <a href="docs/releasing.md"><img src="https://img.shields.io/badge/npm-release%20pending-cb3837?logo=npm&logoColor=white" alt="npm release pending" /></a>
  </p>
</div>

Built for **Kiroween 2026 — Skeleton Crew**, with a companion entry for **Best Kiro Crew App**.

## Explore EchoCore

| Destination | Link |
| --- | --- |
| EchoCrypt | [Play in the browser](https://hufaei.github.io/EchoCore/echo-crypt/) |
| SonarSight | [Open in the browser](https://hufaei.github.io/EchoCore/sonar-sight/) |
| Demo video | <!-- TODO: Add the public demo video URL. --> _Link pending_ |
| Kiroween submission | <!-- TODO: Add the Kiroween submission URL. --> _Link pending_ |
| npm package | <!-- TODO: Add https://www.npmjs.com/package/@jltnoorg/echocore after the first release. --> _Not published yet_ |
| Map Scout companion | <!-- TODO: Add the public echocore-map-scout repository URL. --> _Repository link pending_ |

The GitHub Pages links become available after the Pages workflow has run successfully on `main`.

## One skeleton, two applications

EchoCore turns a small set of spatial concepts—**walls**, **emitters**, and a **listener**—into sound and visuals. The same core supports an accessibility tool and a stealth-horror game without containing either application's business rules.

| Project | What it does |
| --- | --- |
| **SonarSight** | A keyboard-operable way to become familiar with a building before a visit. Learn landmarks, walk a virtual listener through the floor plan, and practice pointing toward places from memory. It is a familiarization tool, **not a navigation aid**. |
| **EchoCrypt** | A short stealth-horror game played mostly by ear. Clap to reveal the crypt with a cyan sonar pulse, manage the noise you make, distract blind wraiths, find the key, and escape across three hand-made levels. |
| **`@jltnoorg/echocore`** | The shared TypeScript SDK and versioned `.echocore.json` scene format. It has zero runtime dependencies and can be used independently of either app. |

## What the core provides

- **2D acoustic ray probing:** cast rays, find wall hits and reflection paths, and count occluding walls between two points.
- **Binaural spatial audio:** use the browser's native Web Audio HRTF panner for direction, distance, and muffled sound through walls.
- **Sonar rendering:** reveal wall outlines as expanding pulse rings reach them on a Canvas 2D view.
- **Wall-sliding movement:** move listeners through a scene without crossing walls.
- **Portable scenes:** validate, parse, and serialize the shared `.echocore.json` format.

Distances, bearings, and occlusion come from true geometry. The mapping from geometry to sound is deliberately stylized and tunable; EchoCore does not attempt physically accurate room acoustics.

Read the [SDK documentation](packages/core/README.md) for installation, examples, coordinates, and the complete public API.

## Quick start

Requirements: **Node.js 22 or later**, **pnpm**, and a desktop browser. Headphones are recommended; start at a moderate volume.

```sh
git clone https://github.com/hufaei/EchoCore.git
cd EchoCore
pnpm install
pnpm --filter @jltnoorg/echocore build
```

Run either app in development mode:

```sh
pnpm --filter echo-crypt dev
pnpm --filter sonar-sight dev
```

Run the repository checks and production builds:

```sh
pnpm check
pnpm build
```

### npm package

The core is prepared to publish publicly as **`@jltnoorg/echocore`**, but is not on npm yet. The release workflow uses GitHub Actions and npm trusted publishing.

<!-- TODO: After publication, add the install command here:
npm install @jltnoorg/echocore
-->

See the [release guide](docs/releasing.md) for the publishing process.

## Repository map

| Path | Contents |
| --- | --- |
| `packages/core` | The `@jltnoorg/echocore` SDK |
| `apps/sonar-sight` | The building-familiarization app |
| `apps/echo-crypt` | The stealth-horror game |
| `site` | The GitHub Pages landing page |
| `docs` | Product brief, release guide, and architecture decisions |
| `.kiro` | Specs, steering, custom agents, skills, and hooks |

## Companion Crew App

**`echocore-map-scout`** is a separate public repository. It turns SVG floor plans into validated `.echocore.json` scenes that SonarSight can import directly.

<!-- TODO: Replace this note with the repository link once public. -->

## Built with Kiro

EchoCore uses Kiro specs to constrain the core and app interfaces, steering documents to record project conventions, and custom agents and hooks to support development. Property-based tests with Vitest and fast-check check spatial invariants such as bounded ray probes, safe gain ranges, correct stereo direction, and rigid-motion invariance.

- [Product brief](docs/product-brief.md)
- [Concept review](docs/concept-review.md)
- [Architecture decision records](docs/adr/README.md)
- [Core specification](.kiro/specs/core-sdk/)

## Project status

The core SDK and both browser apps are implemented. CI runs typechecking, automated tests, production builds, and an npm package dry run. Owner-led listening passes, full playtesting, SonarSight's blind test, and the remaining manual browser, audio, and canvas checklists are still pending.

SonarSight currently implements building preview with **Learn, Walk, Test**. Chart sonification remains an unimplemented stretch goal.

## Tech stack

TypeScript (strict, ESM) · pnpm workspaces · Vite · Web Audio API · Canvas 2D · Vitest · fast-check

No backend, accounts, UI framework, or runtime dependencies in the core SDK.

## License

EchoCore is licensed under the **[MIT License](LICENSE)**.

**Copyright (c) 2026 [hufaei](https://github.com/hufaei).**

Vendored skills under `.kiro/skills/` retain their own licenses; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
