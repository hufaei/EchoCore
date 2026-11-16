---
inclusion: fileMatch
fileMatchPattern: "apps/sonar-sight/**"
---

# SonarSight rules

MVP is building preview (Mode B). Chart mode (Mode A) is a stretch goal and starts only after both P0 apps are deployed (ADR-0002). Key bindings and flows are in `docs/product-brief.md` section 5.

## Accessibility

- Every feature works from the keyboard alone. A help panel opened with `?` lists every shortcut.
- Focus is always visible and there are no keyboard traps.
- Blackout mode: one key toggles a full black overlay. Audio and keyboard control keep working, and the state change is announced.
- Announce mode changes, data summaries, and threshold crossings through ARIA live regions (`polite` by default, `assertive` for alerts). Throttle announcements while the user is scanning.
- Text and controls meet WCAG 2.2 AA contrast.

## Audio mapping

- Chart mode (stretch): pitch follows the value on a logarithmic frequency scale inside a bounded, comfortable range; stereo pan follows the x position. The mapping is documented in the help panel.
- Building mode: walls ahead return echoes; tagged emitters (exits, escalators, hazards) play quiet continuous beacons, occluded by walls through the core.
- The app shows a headphones notice before the first sound.

## Input

- CSV and `.echocore.json` imports are untrusted. Enforce a file size limit, validate through the core parser, and report errors in plain language with the offending row or field.

## Visual style

Minimal lab look: dark background, one accent color, monospace data labels. Sonar pulses mirror every audio event that carries meaning.
