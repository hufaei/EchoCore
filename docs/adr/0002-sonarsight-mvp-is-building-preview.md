# ADR-0002: SonarSight MVP is building preview; chart mode is a stretch goal

**Date**: 2026-11-16
**Status**: accepted
**Deciders**: Project owner, with Kiro

## Context

The outline gives SonarSight two modes: hearing charts (Mode A) and previewing buildings (Mode B). Mode A maps values to pitch and positions to pan and uses no walls, rays, or occlusion, so it exercises little of the skeleton. It also has established prior art (Apple Audio Graphs, Highcharts sonification). The submission deadline is 2026-12-04, about 18 days away. See [concept review F2 and F6](../concept-review.md#f2-sonarsight-mode-a-barely-uses-the-skeleton).

## Decision

SonarSight ships Mode B (building preview) as its MVP. Mode A is a P2 stretch goal. If it is built, it runs through core emitters (bearing from x position) and a generic emitter pitch parameter, not a separate audio path. The Crew App's CSV input moves to P2 with it.

## Alternatives Considered

### Alternative 1: Ship both modes as MVP
- **Pros**: Matches the original outline; two use cases in one tool.
- **Cons**: Doubles SonarSight's UI and test scope inside an 18-day schedule.
- **Why not**: It puts EchoCrypt and the core's quality at risk.

### Alternative 2: Drop Mode A entirely
- **Pros**: Smallest scope.
- **Cons**: Loses a cheap extension once Mode B exists.
- **Why not**: Keeping it as a stretch costs nothing until there is time.

## Consequences

### Positive
- SonarSight demonstrates all three core capabilities.
- Scope fits the schedule with room for polish.

### Negative
- Data accessibility is not shown unless the stretch goal lands.

### Risks
- Mode A pressure late in the schedule. Mitigation: start it only after both P0 apps are deployed.
