---
inclusion: always
---

# Tech stack

| Area | Choice |
| --- | --- |
| Runtime | Browser only. No backend and no network calls at runtime. |
| Language | TypeScript with `strict: true`, ESM only |
| Monorepo | pnpm workspaces (`packages/*`, `apps/*`) |
| Apps | Vite + vanilla TypeScript, Canvas 2D, Web Audio API. No UI framework. |
| Tests | Vitest; fast-check for property-based tests |
| Tooling | Node.js 22 or later |
| License | MIT |
| Hosting | GitHub Pages, one path per app (ADR-0004) |
| Distribution | `@jltnoorg/echocore` published to public npm under the owner's `jltnoorg` scope (ADR-0003, ADR-0005) |

## Dependency policy

- `packages/core` has zero runtime dependencies. Dev dependencies only.
- Apps depend on `@jltnoorg/echocore` and, only when justified, on small focused libraries. Reach for platform APIs first (Web Audio, Canvas, `KeyboardEvent`, `File`).
- Every new runtime dependency needs a stated reason in the task summary.
- `@jltnoorg/echocore` is a publishable package: `exports` with types, a `files` allowlist, `license`, semantic versioning, and no dependency on workspace-only paths.

## Browser APIs

- Create or resume the `AudioContext` only from a user gesture (autoplay policy).
- Spatialization uses `PannerNode` with `panningModel: "HRTF"`. Occlusion uses a low-pass `BiquadFilterNode` plus gain.
- Cap simultaneous spatial voices with a voice pool (start at 16, then measure).
- All audio routes through one master chain: a `DynamicsCompressorNode` configured as a limiter, followed by a fixed output trim that cancels the compressor's automatic makeup gain (see the `core-sdk` design).
- Rendering uses `requestAnimationFrame`. Teardown stops loops and disconnects audio nodes.
- Respect `prefers-reduced-motion` for decorative motion. Sonar pulses that carry information stay, but may be shortened.

## Commands

These are the target commands; they become real when the workspace is scaffolded.

```text
pnpm install
pnpm test          # vitest --run across the workspace
pnpm typecheck     # tsc --noEmit across the workspace
pnpm build         # build the core and both apps
pnpm --filter sonar-sight dev
pnpm --filter echo-crypt dev
```

- Agents run tests once (`--run`). Agents never start watch mode or dev servers; ask the user to run those.
- The development machine is Windows with PowerShell. `package.json` scripts must be cross-platform (no bash-only syntax).
