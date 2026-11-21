---
inclusion: fileMatch
fileMatchPattern: "apps/sonar-sight/**"
---

# SonarSight rules

MVP is building preview (Mode B), in three steps: Learn (browse places with `,` and `.`, face one with `F`), Walk (move, ping, sweep, beacons), and Test (the `P` pointing practice). See ADR-0006. Chart mode (Mode A) is a stretch goal and starts only after both P0 apps are deployed (ADR-0002). Key bindings and flows are in `docs/product-brief.md` section 5; the key table in `src/keymap.ts` is the single source for the key handler, the help, and the stage strip.

## Accessibility

- Every feature works from the keyboard alone. A help panel opened with `?` lists every shortcut.
- Focus is always visible and there are no keyboard traps.
- Blackout mode: one key toggles a full black overlay. Audio and keyboard control keep working, and the state change is announced.
- Announce mode changes, data summaries, and threshold crossings through ARIA live regions (`polite` by default, `assertive` for alerts). Throttle announcements while the user is scanning.
- Text and controls meet WCAG 2.2 AA contrast.

## Audio mapping

- Chart mode (stretch): pitch follows the value on a logarithmic frequency scale inside a bounded, comfortable range; stereo pan follows the x position. The mapping is documented in the help panel.
- Building mode: walls ahead return echoes; tagged emitters (exits, escalators, hazards) play quiet continuous beacons, occluded by walls through the core. A browsed place plays its own sound from its true direction; a practice plays nothing for the question and plays the place as feedback.
- The app shows a headphones notice before the first sound.

## Input

- CSV and `.echocore.json` imports are untrusted. Enforce a file size limit, validate through the core parser, and report errors in plain language with the offending row or field.

## Visual style

A signage board, deliberately unlike EchoCrypt: a light board with dark ink, sans-serif type, one dark scope with amber sonar pulses, and monospace only for numbers, key caps, and canvas labels. No serif type, fog, glow, or Halloween imagery. Meaning never depends on color alone (kind badges carry text). The tokens, layout, and components are in `.kiro/specs/sonar-sight/design.md` ("Visual design") with a static picture in `ui-mock.html`. Sonar pulses and pins mirror every audio event that carries meaning.
