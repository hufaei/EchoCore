# ADR-0003: Publish `@echocore/core` to npm

**Date**: 2026-11-16
**Status**: accepted; package name and scope amended by [ADR-0005](0005-publish-under-jltnoorg-scope.md) (`@jltnoorg/echocore`)
**Deciders**: Project owner, with Kiro

## Context

The `echocore-map-scout` Crew App lives in a separate repository and must validate scenes with the same rules SonarSight uses. Crew installs apps by cloning their repository and running `npm install && npm run build`. Skeleton Crew judges also look for a template that others can build on. See [concept review F7](../concept-review.md#f7-the-crew-app-needs-a-narrower-input-contract).

## Decision

`@echocore/core` is published to the public npm registry under the `@echocore` scope. The Crew App and any third-party app depend on the published package. The npm account and scope are set up by the project owner.

## Alternatives Considered

### Alternative 1: Git dependency on this repository
- **Pros**: No registry account needed.
- **Cons**: Installs the whole monorepo; requires a build step on install; fragile in Crew's install flow.
- **Why not**: Poor developer experience for a template meant to be reused.

### Alternative 2: Copy a JSON Schema into the Crew App
- **Pros**: No runtime dependency.
- **Cons**: Two sources of truth for validation; drift is likely.
- **Why not**: The core validator checks more than a JSON Schema can express (for example, degenerate walls).

## Consequences

### Positive
- One validator for every consumer.
- `npm install @echocore/core` is the simplest proof that the skeleton is reusable.

### Negative
- The core needs a publishable `package.json` (exports, types, files, license) and semantic versioning.

### Risks
- The npm scope is not available or not ready in time. Mitigation: fall back to a git dependency for the Crew App only.
