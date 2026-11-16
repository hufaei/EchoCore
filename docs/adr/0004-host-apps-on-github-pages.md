# ADR-0004: Host both apps on GitHub Pages

**Date**: 2026-11-16
**Status**: accepted
**Deciders**: Project owner, with Kiro

## Context

Both apps are static sites with no backend. The demo and judges need stable public URLs. The repository is already on GitHub.

## Decision

SonarSight and EchoCrypt are deployed to GitHub Pages from this repository, each under its own path. Vite builds use the matching `base` path.

## Alternatives Considered

### Alternative 1: Vercel free tier
- **Pros**: Preview deployments per branch; custom subdomains.
- **Cons**: Another account and project configuration.
- **Why not**: Not needed for two static sites. It stays the fallback if Pages becomes a problem.

## Consequences

### Positive
- No extra service; deployment lives next to the code.

### Negative
- One Pages site per repository, so both apps share a domain and differ by path.

### Risks
- Wrong `base` path breaks asset loading. Mitigation: check both deployed URLs after the first deploy.
