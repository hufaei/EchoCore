# EchoCrypt

A short stealth-horror escape played mostly by ear, built on [`@jltnoorg/echocore`](../../packages/core/README.md). The crypt is dark. A clap sends a cyan sonar ripple that shows the walls, the key, and the door for about 1.5 seconds. Blind wraiths patrol the dark and hunt by sound. Track them through walls with headphones, sneak, throw stones as decoys, take the key, open the door, and escape. Three hand-made levels, no login, no server.

**Headphones strongly recommended.** Direction comes from the browser's binaural (HRTF) panner, which only works on headphones. The game stays inside a bounded output level, and it has a volume control and a reduced-intensity option.

Play it on GitHub Pages: <https://hufaei.github.io/EchoCore/echo-crypt/> (after the Pages workflow has run on `main`).

## Run it locally

Requirements: Node.js 22 or later, pnpm, a desktop browser (latest Chrome, Edge, or Firefox; Safari best effort).

```sh
pnpm install
pnpm --filter @jltnoorg/echocore build   # once: the app reads the core from its dist
pnpm --filter echo-crypt dev
```

Other commands: `pnpm --filter echo-crypt test` (Vitest, run once), `pnpm --filter echo-crypt typecheck`, `pnpm --filter echo-crypt build` (static site in `dist/`, served under `/EchoCore/echo-crypt/`).

## Controls

Bindings follow key position (`KeyboardEvent.code`), so they work on any keyboard layout. The table comes from `KEY_BINDINGS` in `src/input.ts`, the same table the game and its Controls screen use.

| Action | Keys |
| --- | --- |
| Move forward | W, Up |
| Move back | S, Down |
| Step left | A, Left |
| Step right | D, Right |
| Turn left | Q |
| Turn right | E |
| Run (hold) | Shift |
| Sneak (hold) | C |
| Clap: reveal the room | Space |
| Throw a stone | F |
| Pause | Esc |
| Show what the wraiths hear | H |
| Turn (click the game to capture the pointer) | Mouse |

Sneak is on C, not Ctrl: sneaking forward with Ctrl would be Ctrl+W, which the browser reserves to close the tab. The game asks for confirmation before the page closes during a level.

## How it plays

- **Clap** (Space, every 2 s): reveals walls, the key, the exit, and the door. It never reveals a wraith. Echoes from the six nearest walls arrive as each wall lights up. A clap is loud: it adds 0.35 to the noise meter.
- **Noise meter** (the thin bar at the bottom): walking and running fill it, standing still drains it. On stone and bone, sneaking is silent; in water, even sneaking makes noise. Stones and the door make their own sounds but never fill the meter.
- **Wraiths** hear the player's noise, stone impacts, and the door starting to open. Patrolling wraiths investigate what they hear, hunt a player they keep hearing, and give up after losing them. A faint red arc on the screen edge points toward any wraith within 10 m.
- **Stones** (F): one ray up to 8 m along your facing; the impact is a decoy the wraiths hear.
- **Key, door, exit:** take the key, walk to the door (it grinds open for 1.2 s), and reach the exit.

| Level | Teaches | Floor | Wraiths |
| --- | --- | --- | --- |
| The Antechamber | Clap, move, key, door | stone | `warden`, slow, wakes when the key is taken |
| The Ossuary | Sneaking and listening through walls | bone | `rattler` and `keeper`, crossing patrols |
| The Bell Crypt | Stones as decoys | water | `bellwarden`, sensitive (threshold 0.01) |

## The wraith is a listener too

A wraith is a core `Listener`. It decides what it hears with exactly the calls that render its sounds for you: `spatialize(wraith, sound, wallsBetween(scene, wraith, sound), GAME_TUNING).gain * loudness`, heard when that is above its threshold. There is no other hearing rule: no line of sight, no extra range limit. Geometry is true and the mapping to sound is stylized ([ADR-0001](../../docs/adr/0001-stylized-acoustics-on-true-geometry.md)). Press H to see each wraith's hearing lines, for example `presence 0.031 > 0.020 · 1 wall · heard`.

The simulation is a pure, fixed-step function (`src/sim.ts`, 60 steps per second) with a seeded random source, so the same level, attempt, and inputs replay exactly. Rendering and audio interpolate between the last two states.

## Level format: `echocrypt-level`, version 1

Level files live in `src/levels/` and are bundled with the app. They embed a complete [`.echocore.json` scene](../../packages/core/README.md) and add the game entities. Every file is validated by `parseLevel` (`src/level.ts`) before it can be played; a broken level shows as "Unavailable" with its first error.

| Field | Rule |
| --- | --- |
| `format` | `"echocrypt-level"` |
| `version` | `1` |
| `id` | lowercase slug, 1 to 32 characters |
| `name` | text, 1 to 60 characters |
| `floor` | `"stone"`, `"bone"`, or `"water"` |
| `seed` | integer in `[0, 4294967295]` |
| `scene` | a valid `.echocore.json` scene (version 1) |
| `player` | `{ position: {x, y}, heading }`, at least 0.3 m from every wall |
| `key` | `{ position }`, at least 0.3 m from every wall |
| `door` | `{ wallId }` naming a wall of the scene |
| `exit` | `{ position, radius }`, radius 0.5 to 3 m |
| `stones` | integer 0 to 5 |
| `wraiths` | 0 to 3 of `{ id, activate: "start" or "key", patrol: 1 to 16 points (each at least 0.35 m from walls), hearingThreshold? (0, 1], default 0.02, speedScale? [0.5, 1.5], default 1 }` |

Units are meters and radians; `x` grows east, `y` grows south, heading 0 is east.

## Sound design

Every sound is synthesized at startup with `OfflineAudioContext` from fixed seeds (`src/synth/recipes.ts` holds each sound as data); the game ships no recordings. The approach follows the owner's reference on Celeste's sound by Power Up Audio, applied in Web Audio:

- **Variant pools:** frequent sounds have 3 or 4 genuinely different renders, played in shuffle order with no immediate repeat, with small pitch offsets and level offsets that only go down.
- **Material and layers:** footsteps take the floor and the gait as parameters; sneaking along a wall adds a scrape layer on the step.
- **Enter, loop, exit:** the door grind and the hunt tone (a seamless Shepard-Risset glide).
- **Buses and snapshots:** `player`, `threat`, `ambience`, `ui`, `stinger`. A clap, the key, and death duck other buses by about 3 dB with short ramps; pause ducks the threat and ambience buses by about 6 dB and muffles them. The clap never ducks the threat bus, so it never masks a wraith.
- **Murmur machine:** wraith whispers are streams of short formant syllables (pools A, B, C) whose rate, pitch, and bend follow the wraith's mode.
- **Key:** pitched sounds are tuned to D minor, with three named exceptions (the escape's F-sharp, the death sting's E-flat, and the Shepard glide).
- **Safety:** every buffer peaks at -6 dBFS, every gain is a product of factors in `[0, 1]`, and the core limiter sits on the master. Reduced intensity softens the death sting and halves the stingers and the hunt tone.

## Playtest results

Pending: the owner's listening pass and playtest run after the first merge (tasks 8.4 and 8.5 in the spec).

## Spec

Requirements, design (including the level tables, the sound table, and the manual checklists), and tasks: [`.kiro/specs/echo-crypt/`](../../.kiro/specs/echo-crypt/).
