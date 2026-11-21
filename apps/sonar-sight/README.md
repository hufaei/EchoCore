# SonarSight

SonarSight helps you get familiar with a building's layout by ear before a visit. It works in three steps, and a stage strip at the top of the page lists the keys of each:

1. **Learn.** Press `+` to hear the next place clockwise from where you stand and `-` for the previous one. Each plays from its true direction, through walls. The place is announced, highlighted in the places list, and pinned on the sonar scope. Press `F` to turn and face it.
2. **Walk.** Move and turn a virtual listener through the floor plan, ping the space ahead with echolocation-style sonar, and hear exits, escalators, and hazards as quiet beacons from their real direction, also through walls.
3. **Test.** Press `P` for a pointing practice (see [Practice](#practice)).

A sonar canvas shows the same echoes and places, so the layout is readable with the sound off.

SonarSight is a familiarization tool. It is not a navigation aid.

This is Mode B (preview a building) of the [`sonar-sight` spec](../../.kiro/specs/sonar-sight/). Mode A (hear a chart) is not built ([ADR-0002](../../docs/adr/0002-sonarsight-mvp-is-building-preview.md)).

Headphones are recommended. Start with a low volume and raise it with the Volume slider or the Page Up and Page Down keys.

## Keys

The explorer (the sonar area) takes the movement and sonar keys. The other keys also work when a button or the slider has focus. Ctrl, Alt, and Meta combinations are left to the browser.

| Keys | Action |
| --- | --- |
| Up arrow | Step forward 0.5 meters |
| Down arrow | Step back 0.5 meters |
| Left arrow | Turn left 5 degrees |
| Right arrow | Turn right 5 degrees |
| Shift + Left arrow | Turn left 90 degrees |
| Shift + Right arrow | Turn right 90 degrees |
| Space | Ping the space ahead. Not available during practice |
| Enter | Sweep all around, clockwise from the front. During practice: submit your answer |
| W | Where am I: facing, wall ahead, nearest landmarks |
| Minus | Hear the previous place, counterclockwise |
| Equals or Plus | Hear the next place, clockwise |
| F | Turn to face the chosen place |
| P | Start or stop the pointing practice |
| B | Blackout on or off |
| M | Beacons on or off |
| ? | Open this help |
| Page Down | Volume down |
| Page Up | Volume up |
| Escape | Close the help or the import problems panel |
| Tab, Shift + Tab | Move between controls |

The table matches `KEY_BINDINGS` in [`src/keymap.ts`](src/keymap.ts), which also generates the in-app help. Holding Left or Right arrow keeps turning, at about 100 degrees per second.

Blackout covers the screen in black for blind testing. Announcements still reach screen readers, and blackout is off on every page load.

## What you hear

- **Echoes** come from the wall that returned them. A higher note means a closer wall, from the top note within about 3 meters to the lowest at about 19 meters or more. Closer walls also sound louder and answer sooner.
- **A sweep** plays 16 echoes clockwise, starting straight ahead. Silence in a direction means open space for at least 20 meters.
- **Beacons**: exits ring a soft chime, escalators hum and tick like moving step plates, hazards pulse slowly. A muffled beacon is behind a wall. A beacon behind you gets gradually duller as you turn away from it. Map markers use the same colors and shapes as the badges in the places list: a green circle for exits, a blue square for escalators, a yellow triangle for hazards, and an outlined circle for other places.
- **Places**: `+` and `-` play a place from where it really is. Exits chime, escalators hum, hazards pulse, and places without a kind knock softly. A muffled sound is behind a wall. Place sounds play one at a time, and the continuous beacons duck while one plays.
- **Steps**: a light tap means you took a step. A soft thud means the step was blocked and you did not move.

All sounds are synthesized in the browser when the page loads. Generic HRTF can confuse front and back, so turn 90 degrees and listen again when unsure, press W, or press `F` to turn a chosen place to the front.

## Practice

Press `P` to start a pointing practice. The app names a place and plays no sound for the question. Turn to face the place from memory, using the turn keys only, and press Enter. The app says how far off you were, counts the answer as correct within 45 degrees, and plays the place from where it really is. There are five questions in random order (fewer if the building has fewer places at least 1 meter away), and the practice needs at least 2 such places. There is no timer, no hint, and nothing is stored. Press `P` again to stop.

During a practice, steps, ping, where am I, beacons, browsing, and `F` are not available. Starting a practice turns the beacons off, so each beacon plays its exit sound once.

## Look

SonarSight is a light signage board with one dark sonar scope. Pulses are amber (EchoCrypt is near-black with cyan). The page has a stage strip (Learn, Walk, Test, with their keys), a places list with kind badges (`EXIT`, `ESCALATOR`, `HAZARD`, `PLACE`), a status list, the volume slider, and a caption bar that shows the latest announcement.

## Sample buildings

Two sample buildings are bundled. Both are fictional floor plans drawn for SonarSight.

- **Clinic lobby** (loaded after Start)
- **Subway concourse**

## Importing a scene

Use **Import scene file** or drop a file on the page. SonarSight opens `.echocore.json` scene files up to 5 MB; larger files are refused before they are read. The text is parsed with `JSON.parse` and validated by the core `parseScene` (see the [core README](../../packages/core/README.md)). If anything is wrong, the Import problems panel lists up to 10 problems, and the current building stays loaded. When several files are dropped, only the first is opened.

An example scene file is in [`examples/mall-atrium.echocore.json`](examples/mall-atrium.echocore.json): a fictional 30 m by 20 m mall atrium with two exits, an escalator, an open stairwell (hazard), and four silent places (information desk, restrooms, shoe shop, food counter). It shows every tag of the vocabulary below and is a template for your own files. Import it to hear the escalator and the other beacons together; you start in the south, facing north toward the escalator.

## SonarSight scene tags v1

The core treats tags as opaque strings. This is how SonarSight reads emitter tags, and it is the contract that the `echocore-map-scout` Crew App writes to.

| Tag on an emitter | Meaning |
| --- | --- |
| `exit` | Beacon of kind exit (soft chime) |
| `escalator` | Beacon of kind escalator (low hum) |
| `hazard` | Beacon of kind hazard (slow pulse) |
| `label:<text>` | Display name `<text>`, for any emitter |
| anything else | Ignored, and kept in the file untouched |

Rules:

1. Matching is exact and case-sensitive. `Exit`, ` exit`, and `exits` are not kinds; they are ignored like any unknown tag.
2. When an emitter carries several kind tags, the kind is the first of `hazard`, `exit`, `escalator` that it carries. Safety information wins, then the way out.
3. An emitter without a kind tag is a silent landmark: it makes no sound, but "where am I" announces it, and it is drawn when a ping or sweep reveals it. Use this for a reception desk, a help point, or restrooms.
4. A tag that starts with exactly `label:` gives the display name: the text after the prefix, with control and bidirectional characters removed and whitespace collapsed. The first label whose cleaned text is not empty wins. A tag holds at most 32 characters, so a label holds at most 26. Write short names, for example `label:Main entrance`.
5. Without a usable label, the name is the kind's name (`Exit`, `Escalator`, `Hazard`). For a silent landmark it is the id with `-`, `_`, and `.` replaced by spaces (`info-desk` becomes `info desk`), or `Landmark` if that is empty.
6. Wall tags have no meaning in v1 and are ignored.
7. SonarSight never rewrites a file, so unknown tags written by other tools survive.

A change to this vocabulary updates the [`sonar-sight` design](../../.kiro/specs/sonar-sight/design.md) first.

## Running it

Requirements: Node.js 22 or later and pnpm. From the repository root:

```sh
pnpm install
pnpm --filter @jltnoorg/echocore build   # once, so the app can import the core
pnpm --filter sonar-sight dev
```

Tests and a production build:

```sh
pnpm --filter sonar-sight test
pnpm --filter sonar-sight build          # typecheck, then build to apps/sonar-sight/dist
```

The build uses the base path `/EchoCore/sonar-sight/`. The [Pages workflow](../../.github/workflows/pages.yml) deploys it on every push to `main`, to <https://hufaei.github.io/EchoCore/sonar-sight/>. That link works once GitHub Pages is enabled for the repository.

## Blind test

The blind-test results will be recorded here after the owner runs the [procedure in the design](../../.kiro/specs/sonar-sight/design.md#blind-test-success-criterion-product-brief-section-10) (task 6.4); there are no results yet. The in-app [practice](#practice) runs the same 45-degree check, but its scores are not the blind-test result.
