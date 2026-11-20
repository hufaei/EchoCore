/**
 * Point-to-wall helpers. The core exports no point-to-segment distance, so the app keeps its own
 * (design open question 14). Lengths in meters.
 */
import type { Vec2, Wall } from '@jltnoorg/echocore';

type Segment = { readonly a: Vec2; readonly b: Vec2 };

/** The point of segment `s` closest to `p`. A degenerate segment returns its endpoint `a`. */
export function closestPointOnSegment(p: Vec2, s: Segment): Vec2 {
  const dx = s.b.x - s.a.x;
  const dy = s.b.y - s.a.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) return { x: s.a.x, y: s.a.y };
  const t = Math.min(1, Math.max(0, ((p.x - s.a.x) * dx + (p.y - s.a.y) * dy) / lengthSquared));
  return { x: s.a.x + t * dx, y: s.a.y + t * dy };
}

/** Distance from `p` to segment `s`, in meters. */
export function pointSegmentDistance(p: Vec2, s: Segment): number {
  const q = closestPointOnSegment(p, s);
  return Math.hypot(p.x - q.x, p.y - q.y);
}

/** The wall nearest `p` with its distance and closest point, or `null` without walls. Ties go to the earlier wall. */
export function nearestWall(
  scene: { readonly walls: readonly Wall[] },
  p: Vec2,
): { readonly wall: Wall; readonly distance: number; readonly point: Vec2 } | null {
  let best: { wall: Wall; distance: number; point: Vec2 } | null = null;
  for (const wall of scene.walls) {
    const point = closestPointOnSegment(p, wall);
    const distance = Math.hypot(p.x - point.x, p.y - point.y);
    if (best === null || distance < best.distance) best = { wall, distance, point };
  }
  return best;
}

/** Euclidean distance between two points, in meters. */
export function distance(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
