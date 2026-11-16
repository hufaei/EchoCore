---
inclusion: fileMatch
fileMatchPattern: "apps/echo-crypt/**"
---

# EchoCrypt rules

## Game logic

- All game rules (noise meter, wraith perception and pursuit, stones, keys, doors, win and lose conditions) live in the app and are built on core walls, emitters, and the listener.
- Wraiths are core listeners. They decide what they hear with the same core attenuation and occlusion that renders audio for the player. Never give wraiths a separate hearing model.
- The simulation runs on a fixed timestep, separate from rendering, and takes a seeded random source. Given the same seed and inputs, a run is reproducible, so rules are testable as pure functions.
- Levels are data files, not code. The three shipped levels are hand-authored. The level format is defined in the `echo-crypt` spec.

## Fairness and feel

- Every threat has an audio cue and a visual cue (the faint red edge cue). A player with the sound off can still play, only worse.
- The clap reveal lasts about 1.5 seconds and is the main way to see. It reveals walls, keys, and doors, never wraiths. Tuning values live in one config module.
- Keyboard-first controls. Starting bindings and tuning values are in `docs/product-brief.md` section 6; the spec finalizes them and the start screen shows them.

## Safety

- Scares stay under the master limiter. No full-scale screams.
- Provide a visible volume control and a reduced-intensity option.

## Scope

No login, no server, no analytics. Progress and settings may persist in `localStorage` only.
