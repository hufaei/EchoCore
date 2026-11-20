# Shared app conventions

Both app specs (`echo-crypt`, `sonar-sight`) follow these decisions. A change here updates both specs. This file is not a spec of its own; each spec links to it.

## Workspace and dependency

- Apps live in `apps/echo-crypt` and `apps/sonar-sight`, package names `echo-crypt` and `sonar-sight`, `private: true`, `type: "module"`.
- Each app depends on the core with `"@jltnoorg/echocore": "workspace:^"` and imports only from `@jltnoorg/echocore` (no deep imports). The npm registry version is not used during development (ADR-0005).
- Dev dependencies: `vite`, `typescript`, `vitest`, `fast-check`, at the versions already locked in the workspace. No UI framework. Any runtime dependency needs a stated reason.
- Scripts per app: `dev` = `vite`, `build` = `tsc --noEmit && vite build`, `typecheck` = `tsc --noEmit`, `test` = `vitest --run`. Agents never run `dev`.

## Typecheck and test order

The core's `exports` point to `dist/`, so an app cannot typecheck or test until the core is built. The fix, made in the first app scaffold task:

- Root scripts build the core first: `typecheck` = `pnpm --filter @jltnoorg/echocore build && pnpm -r typecheck`, `test` = `pnpm --filter @jltnoorg/echocore build && pnpm -r test`. `&&` works in pnpm scripts on Windows PowerShell, macOS, and Linux.
- `pnpm -r build` already builds the core before the apps, because pnpm orders workspace packages by dependency.
- The owner runs `pnpm --filter @jltnoorg/echocore build` once before `pnpm --filter <app> dev`; the app READMEs say so.
- Rejected alternative: a `source` export condition pointing at `src/index.ts`. It would change the published package's `exports` for a development convenience.

## GitHub Pages

- One generic workflow, `.github/workflows/pages.yml`, on push to `main` and on manual dispatch. It runs `pnpm install --frozen-lockfile` and `pnpm build` (which builds the core and every app present, in dependency order), assembles `_site/` with `site/index.html` at the root, and copies each app build that exists (`apps/echo-crypt/dist` to `_site/echo-crypt/`, `apps/sonar-sight/dist` to `_site/sonar-sight/`), skipping an app whose `dist` is absent. It deploys with `actions/upload-pages-artifact` and `actions/deploy-pages` (permissions `pages: write`, `id-token: write`; environment `github-pages`). No app adds its own step to this workflow: the file is the same whichever app creates it, so two branches that each create it differ at most in wording and merge by keeping one copy.
- Vite `base` is `/EchoCore/echo-crypt/` and `/EchoCore/sonar-sight/` (the repository is `hufaei/EchoCore`, so the site is `https://hufaei.github.io/EchoCore/`). Asset URLs inside the apps go through `import.meta.env.BASE_URL`.
- Whichever app scaffold runs first creates the workflow and the landing page; the other only changes its own landing card from "coming soon" to a link. Until an app exists, the landing page shows it as "coming soon".
- `site/` holds the landing page: one static `index.html` with inline CSS, no build step and no script required. It has Kiroween flavor (dark, candlelit, a subtle pulse ring), introduces EchoCore in two sentences, and links both apps and the repository. Decorative motion respects `prefers-reduced-motion`.
- The owner enables Pages with source "GitHub Actions" in the repository settings once.

## Audio rules for both apps

- Headphones notice before any sound. The `AudioContext` (through `createAudioEngine`) is created only in the handler of the user's "Start" click or key press.
- One `AudioEngine` per app. The volume control calls `setMasterGain`; the value persists in `localStorage`. Default master gain 0.8.
- Every gain sent to the engine is a product of factors in `[0, 1]` (the cue gain from `spatialize`, a sound's own level, a bus gain, a ducking factor), so it never exceeds 1 and the core limiter bound holds.
- Synthesized sounds are rendered once at startup with `OfflineAudioContext` into `AudioBuffer`s, from fixed seeds, so they are the same on every load. A separate seeded RNG picks variants and pitch offsets at play time; it is never the simulation RNG.
- Movement uses the core `slideMove` for every mover.
- App sound and synthesis code lives in each app. It is not core vocabulary (walls, emitters, listeners), so it does not move into the core (`structure.md`); some duplication between the apps is accepted.

## Sound craft (owner reference: Celeste by Power Up Audio)

The owner provided a reference on how Celeste's sound is built in FMOD Studio (a write-up of Power Up Audio's practice and the public Celeste FMOD project). We adopt its rules in Web Audio; we do not use FMOD, its runtime, or its files.

1. **Variant pools with shuffle.** Every frequent sound has 3 to 4 genuinely different variants (different synthesis seeds or recordings), played in shuffle order (no variant twice in a row), plus a small random pitch offset (default +/-3 %) and level offset (default +/-1.5 dB, downward only so it never exceeds 1). Never fake variety with one buffer and pitch alone.
2. **Parameter-driven material.** One event, many materials: footsteps take a surface parameter and pick the pool for that surface.
3. **State forks and layers.** A different state gets a different sound, not the same sound reused. A special state adds a layer on top of the base sound in the same frame (base + state layer), instead of replacing it.
4. **Enter, loop, exit.** Anything of variable length is three parts: an enter one-shot (from a pool of variants), a seamless loop for as long as the state lasts, and an exit one-shot (from a pool).
5. **Snapshots.** Key moments activate a mixer snapshot: other buses duck by 2 to 4 dB (default 3 dB) and may get a low-pass, with short ramps (default 80 ms in, 300 ms out), then recover. In our apps a snapshot is a set of bus factors in `[0, 1]` multiplied into cue gains.
6. **Roundness.** Soft attacks (no clicks: at least a 2 ms attack ramp), no harsh highs (gentle low-pass on synthesized bodies), pitched sounds tuned to one key per app.
7. **Murmur machine (from Celeste's dialogue system).** A voice-like sound is a stream of short synthesized syllables: a sawtooth or square source through a low-pass and 2 to 3 narrow band-pass formant peaks that sweep over time. Syllables are pre-rendered into three pools: A (short, steady pitch, passing), B (longer, with a pitch bend, emphasis), C (falling or rising ending). While the voice is active, a scheduler plays a pattern such as A, A, B, A in a loop, picking from the pools in shuffle order; when it stops it plays one C and goes silent. Mood presets set the pitch range, bend depth, and syllable rate.

The default numbers above (variant count, pitch and level offsets, ducking depth and ramps) are replaced if the owner provides screenshots of the Celeste FMOD project (footstep pitch range and variants, dash or jump layers, an enter/loop/exit timeline, a snapshot's depth and time). The screenshots do not block implementation.

CC0 recordings are used only where synthesis falls short. Each file is listed in `THIRD_PARTY_NOTICES.md` with its source URL, author, and license, and a copy of the CC0 deed is in `licenses/`. Recordings are trimmed, normalized to peaks at or below -1 dBFS, and kept small (the whole app's audio under 2 MB).

## Visual rules for both apps

- The core sonar renderer draws on a canvas; app markers (keys, doors, beacons) are drawn on a second canvas stacked above it, using `worldToScreen`, `revealTime`, and `hitOpacity` so they appear in the same view and timing. Glow uses CSS `filter: drop-shadow` on the overlay.
- The app owns canvas sizing (device pixel ratio, resize).
- Each app reads `prefers-reduced-motion` once and passes it to `createSonarRenderer` as `reducedMotion` explicitly, so the overlay (which halves its fade under reduced motion, like the renderer) always matches the renderer's choice.
- Every audio event that carries spatial meaning has a visual counterpart. `prefers-reduced-motion` turns off decorative motion; information-carrying reveals stay.
- Desktop only, keyboard first. Every UI control is keyboard operable, with visible focus.
- Untrusted input (imported files, level files) is validated at the boundary with plain-language errors; imported text is never injected as HTML.

## Testing rules for both apps

- App rules are pure functions in `src/` modules that use no DOM or Web Audio types, tested in `apps/<app>/test/` with Vitest; one property test per design property, tagged `// <spec> Property N: <name>`.
- UI wiring, audio, and visuals are checked by hand with the checklist in each design.
