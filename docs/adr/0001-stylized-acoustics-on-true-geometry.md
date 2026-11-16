# ADR-0001: Stylized acoustics on top of true geometry

**Date**: 2026-11-16
**Status**: accepted
**Deciders**: Project owner, with Kiro

## Context

Both apps promise that a user can hear walls and sources around them. At room scale, real reflections arrive about 5.8 ms per meter of distance, so a wall 3 m away answers after about 17 ms. Reflections within roughly 30 to 50 ms fuse with the direct sound (the precedence effect) and are not heard as distinct echoes. Physically correct audio would therefore fail the product promise for untrained listeners. See [concept review F3](../concept-review.md#f3-physical-echoes-are-not-audible-as-echoes-at-room-scale).

## Decision

The core computes true 2D geometry: distances, bearings, ray hits, reflections, and walls crossed. The mapping from geometry to sound (echo delay, loudness, pitch, low-pass cutoff) is perceptual, monotonic in distance and occlusion, and tunable through parameters. The project does not claim physical accuracy.

## Alternatives Considered

### Alternative 1: Physically based acoustics
- **Pros**: Defensible realism; matches real echolocation research.
- **Cons**: Echoes are inaudible at room scale for untrained users; needs reverb or impulse-response modelling.
- **Why not**: It defeats the core user experience and costs time the schedule does not have.

### Alternative 2: Purely symbolic cues without geometry
- **Pros**: Simplest to build.
- **Cons**: Loses occlusion and direction, which both apps depend on; weakens the shared-skeleton story.
- **Why not**: The geometry is what makes the core reusable.

## Consequences

### Positive
- Sounds can be tuned for clarity without touching geometry code.
- Property tests have clear targets: exact geometry, plus bounded and monotonic mappings.

### Negative
- Users hear a learned code, not a natural echo; the apps must teach it in their help.

### Risks
- Tuning drifts per app. Mitigation: mapping parameters live in one tuning object per app, with defaults in the core.
