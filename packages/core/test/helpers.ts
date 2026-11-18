// Shared test helpers that are not generators: angle comparison, point-to-segment distance, and
// the brute-force ray oracle from core-sdk Property 4, which Property 13 reuses for its
// ill-conditioned-ray filter.
import type { Vec2, Wall } from '../src/index.js';

const TWO_PI = 2 * Math.PI;

/** Gap between two angles modulo a whole turn, in `[0, PI]`. */
export function angleGap(a: number, b: number): number {
  const d = Math.abs(a - b) % TWO_PI;
  return Math.min(d, TWO_PI - d);
}

/** Distance from `p` to the segment `a`-`b`, in meters. */
export function distanceToSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const ex = b.x - a.x;
  const ey = b.y - a.y;
  const s = Math.min(1, Math.max(0, ((p.x - a.x) * ex + (p.y - a.y) * ey) / (ex * ex + ey * ey)));
  return Math.hypot(p.x - (a.x + s * ex), p.y - (a.y + s * ey));
}

/** A wall the oracle's ray meets. */
export interface Candidate {
  readonly wallId: string;
  readonly t: number; // meters along the ray
  readonly u: number; // position along the wall, 0 at `a`, 1 at `b`
  readonly sin: number; // |sin| of the angle between the ray and the wall
}

const ORACLE_U_SLACK = 1e-6;

/**
 * Brute-force oracle, independent of geometry.ts: solves `P + t D = A + u (B - A)` for every wall
 * by Cramer's rule on the 2x2 system `[D, -E] [t, u]^T = A - P`. `d` must be a unit direction.
 * Candidates have `t` in `[minDistance, maxDistance]`. Property 4 passes R5.4's `1e-9` m, so a
 * wall through the origin is not a first hit; Property 13 keeps `0` so its filter sees such walls.
 */
export function oracleCandidates(walls: readonly Wall[], p: Vec2, d: Vec2, maxDistance: number, minDistance = 0): Candidate[] {
  const found: Candidate[] = [];
  for (const w of walls) {
    const ex = w.b.x - w.a.x;
    const ey = w.b.y - w.a.y;
    const rx = w.a.x - p.x;
    const ry = w.a.y - p.y;
    const det = d.x * -ey - -ex * d.y;
    if (det === 0) continue;
    const t = (rx * -ey - -ex * ry) / det;
    const u = (d.x * ry - rx * d.y) / det;
    if (u < -ORACLE_U_SLACK || u > 1 + ORACLE_U_SLACK || t < minDistance || t > maxDistance) continue;
    found.push({ wallId: w.id, t, u, sin: Math.abs(det) / Math.hypot(ex, ey) });
  }
  return found;
}

/** The candidate with the smallest `t`, or `undefined` when there is none. */
export function nearestCandidate(candidates: readonly Candidate[]): Candidate | undefined {
  return candidates.reduce<Candidate | undefined>((best, c) => (best === undefined || c.t < best.t ? c : best), undefined);
}

/**
 * The Property 4 exclusion: a ray whose nearest candidate is within `1e-6` of a wall endpoint
 * (in `u`) or within `1e-6` of parallel (in `|sin|`) is ill-conditioned and is skipped.
 */
export function isIllConditioned(c: Candidate): boolean {
  return Math.abs(c.u) <= 1e-6 || Math.abs(c.u - 1) <= 1e-6 || c.sin < 1e-6;
}
