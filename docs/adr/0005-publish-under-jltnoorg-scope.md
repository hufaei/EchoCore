# ADR-0005: Publish the core as `@jltnoorg/echocore`

**Date**: 2026-11-18
**Status**: accepted
**Deciders**: Project owner, with Kiro

## Context

ADR-0003 decided to publish the core to npm under an `@echocore` scope that the owner would set up. The package is still unpublished at version `0.0.0`, so a rename costs no consumers. The owner already has the `jltnoorg` npm scope with two-factor authentication enabled and prefers not to create and maintain a separate `echocore` organization. The two apps in this repository are private and are never published.

## Decision

The core is published as `@jltnoorg/echocore`. The apps are named `echo-crypt` and `sonar-sight` without a scope, stay `private`, and depend on the core through the workspace. The rest of ADR-0003 (publish to the public registry; the Crew App and third-party apps depend on the published package) still holds.

## Alternatives Considered

### Alternative 1: Create an `echocore` organization on npm
- **Pros**: The package name matches the project name (`@echocore/core`).
- **Cons**: One more account object to create and manage; the name may already be taken.
- **Why not**: The owner's existing scope is ready now, and the deadline is close.

### Alternative 2: `@jltnoorg/core`
- **Pros**: Shorter.
- **Cons**: Under a personal scope, `core` does not say what the package is.
- **Why not**: `echocore` keeps the project name visible in the install command.

## Consequences

### Positive
- Publishing needs no new npm setup beyond the trusted publisher.

### Negative
- The install command, docs, and filters change to `@jltnoorg/echocore`.
- The package name no longer matches the project's npm scope, because there is none.

### Risks
- `echocore-map-scout` and any early reader of the docs must use the new name. Mitigation: the core README and the `core-sdk` spec name only `@jltnoorg/echocore`; ADR-0003 points here.
