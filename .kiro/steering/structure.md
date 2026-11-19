---
inclusion: always
---

# Repository structure

```text
EchoCore/
├── .kiro/
│   ├── agents/          # custom agents: dev-planner, test-writer, reviewer
│   ├── hooks/           # agent hooks
│   ├── skills/          # vendored jl-* skills
│   ├── specs/           # one directory per spec
│   └── steering/        # project steering
├── packages/
│   └── core/            # @jltnoorg/echocore, the shared skeleton
│       ├── demo/        # dev-only manual check page, not published
│       ├── src/
│       │   └── index.ts # the only public entry point
│       └── test/
├── apps/
│   ├── sonar-sight/     # sonar-sight (private, unpublished)
│   └── echo-crypt/      # echo-crypt (private, unpublished)
├── site/                # GitHub Pages landing page (one static index.html)
├── .github/
│   └── workflows/       # ci.yml, publish.yml, pages.yml (Pages deployment)
├── docs/                # architecture notes and ADRs
├── licenses/            # third-party license copies
├── README.md
├── LICENSE
└── THIRD_PARTY_NOTICES.md
```

## Boundaries

- Apps import the core only through `@jltnoorg/echocore` (the exports of `src/index.ts`). No deep imports into `packages/core/src/**`.
- The core never imports from an app. Apps never import from each other.
- Logic both apps need moves into the core only after it is expressed in the wall / emitter / listener vocabulary. Otherwise it stays in each app.
- Workspace globs are `packages/*` and `apps/*` only.

## Inside the core

Keep a pure layer and thin adapters:

- Pure modules (geometry, ray probing, attenuation, scene model, scene validation) reference no DOM or Web Audio types and run in Node under Vitest.
- Adapter modules (Web Audio graph, Canvas renderer) translate pure results into browser calls and contain no math beyond unit conversion.

The exact module split is decided in the `core-sdk` spec.

## Specs

One spec per deliverable: `core-sdk`, `sonar-sight`, `echo-crypt`. Later specs use kebab-case feature names.
