# ADR-0006: SonarSight is a Learn, Walk, Test tool with its own signage look

**Date**: 2026-11-21
**Status**: accepted
**Deciders**: the project owner and the assistant

## Context

After both apps were built they shared one interaction pattern: a first-person listener in a 2D plan, a key to probe the space, binaural sources heard through walls, and a dark screen with cyan pulses. The purposes differ (an accessibility tool and a stealth-horror game), but on the surface the Skeleton Crew claim of "two distinct applications" was weak. The core and the `.echocore.json` format already serve both apps and are not the problem.

## Decision

SonarSight keeps its first-person Walk mode and adds two steps: Learn (browse places and turn to face them from where you stand) and Test (a pointing practice, the in-app form of the product brief's success criterion). It also gets a light signage look with amber pulses on one dark scope. The core and the scene format do not change.

## Alternatives Considered

### Alternative 1: A building audibility audit

The listener becomes a grid of points, and the output is a map and a report of where each landmark can be heard.

- **Pros**: A strongly distinct form from EchoCrypt; a different kind of result.
- **Cons**: A new interface and new output formats; little direct value for blind users; a bigger scope than the deadline allows.
- **Why not**: It moves away from the purpose of familiarizing yourself with a building before a visit.

### Alternative 2: A top-down map mode with a fixed north-up listener

The listener never turns, and north is always up.

- **Pros**: A very different picture from EchoCrypt.
- **Cons**: North and south sit on the front-back axis, which generic HRTF renders weakly, so it needs a pitch mapping and more tuning.
- **Why not**: Too much tuning for the remaining time. Deferred; it could come later.

### Alternative 3: Chart mode (Mode A, hear a chart)

- **Pros**: The most different form from EchoCrypt.
- **Cons**: It does not use walls, which weakens the claim of one shared skeleton.
- **Why not**: [ADR-0002](0002-sonarsight-mvp-is-building-preview.md) already defers it.

## Consequences

### Positive

- Two different product shapes and looks on one skeleton.
- The success criterion becomes testable in the app.
- No core change.

### Negative

- More app code and a bigger help panel.
- Walk is still similar in kind to EchoCrypt's movement.

### Risks

- The practice is judged by turning only and by a 45-degree limit. The blind test with real testers still decides whether the criterion holds; the practice scores are not part of that result.
- Starting a practice turns the beacons off, so each beacon plays its exit sound and briefly hints where the places are. This is accepted to keep one beacon code path.
- Generic HRTF can confuse front and back. `F` mitigates this by turning the chosen place to the front.
