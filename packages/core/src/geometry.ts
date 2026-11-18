/**
 * Internal 2D geometry for probing and occlusion. Not exported from `index.ts`.
 *
 * Lengths are in meters. Tolerances follow the core-sdk design ("Ray/segment intersection").
 */
import type { Listener, Vec2 } from './scene.js';

/**
 * A ray is parallel to a wall when `|cross(D, E)| <= PARALLEL_TOLERANCE * |E|`, with the design's
 * `PARALLEL_TOLERANCE` (`1e-6`) as a bound on `|sin|` of the angle between them. Stored squared
 * here. Together with the endpoint slack it keeps hit points within `1e-6` m
 * of the wall for walls up to the bounds diagonal (about 1414 m) and for hits up to about 2000 m
 * along the ray (the error grows with distance along the ray).
 */
const PARALLEL_TOLERANCE_SQUARED = 1e-6 ** 2;
/** Slack past each wall end, in meters (not in `u`), so that wall endpoints count as hits. */
const ENDPOINT_SLACK_METERS = 1e-9;

/** The z component of the cross product `(ax, ay) x (bx, by)`. */
function cross(ax: number, ay: number, bx: number, by: number): number {
  return ax * by - ay * bx;
}

/**
 * Distance along a ray to a wall, or `Infinity` when the ray misses it.
 *
 * Takes scalars and returns a scalar, so the per-wall inner loop of `probe` allocates nothing.
 *
 * @param px - Ray origin `x`, in meters.
 * @param py - Ray origin `y`, in meters.
 * @param dx - Unit ray direction `x`.
 * @param dy - Unit ray direction `y`.
 * @param a - Wall start, in meters.
 * @param b - Wall end, in meters.
 * @param tMin - Smallest accepted distance, in meters.
 * @param tMax - Largest accepted distance, in meters.
 * @returns The ray parameter `t` in `[tMin, tMax]` (meters, because the direction is unit length),
 *   never `-0`; or `Infinity` for no hit, a parallel wall, or a collinear overlap.
 */
export function rayWallDistance(
  px: number,
  py: number,
  dx: number,
  dy: number,
  a: Vec2,
  b: Vec2,
  tMin: number,
  tMax: number,
): number {
  const ex = b.x - a.x;
  const ey = b.y - a.y;
  const lengthSquared = ex * ex + ey * ey;
  const denom = cross(dx, dy, ex, ey);
  // Squares instead of a per-wall Math.hypot; the same test up to last-bit rounding.
  if (denom * denom <= PARALLEL_TOLERANCE_SQUARED * lengthSquared) return Infinity;
  const apx = a.x - px;
  const apy = a.y - py;
  const t = cross(apx, apy, ex, ey) / denom;
  if (t < tMin || t > tMax) return Infinity;
  const u = cross(apx, apy, dx, dy) / denom;
  const slack = ENDPOINT_SLACK_METERS / Math.sqrt(lengthSquared);
  if (u < -slack || u > 1 + slack) return Infinity;
  return t + 0; // `-0 + 0` is `0`
}

/**
 * Unit normal of the wall from `a` to `b`, facing a ray with direction `(dx, dy)`.
 *
 * @returns A unit vector `n` with `dot(n, (dx, dy)) < 0` for any non-parallel direction. Components are never `-0`.
 */
export function facingNormal(a: Vec2, b: Vec2, dx: number, dy: number): Vec2 {
  const ex = b.x - a.x;
  const ey = b.y - a.y;
  const length = Math.hypot(ex, ey);
  const flip = -ey * dx + ex * dy > 0 ? -1 : 1;
  return { x: (flip * -ey) / length + 0, y: (flip * ex) / length + 0 };
}

/**
 * Mirrors a direction about a unit normal: `R = D - 2 * dot(D, n) * n`, renormalized.
 *
 * @returns The reflected unit direction.
 */
export function reflect(dx: number, dy: number, normal: Vec2): Vec2 {
  const k = 2 * (dx * normal.x + dy * normal.y);
  const rx = dx - k * normal.x;
  const ry = dy - k * normal.y;
  const length = Math.hypot(rx, ry);
  return { x: rx / length, y: ry / length };
}

/**
 * Orientation of `w` relative to the directed line `u -> v`: `cross(v - u, w - u)`.
 *
 * @returns Positive on one side, negative on the other, `0` on the line. Units are square meters.
 */
export function orient(u: Vec2, v: Vec2, w: Vec2): number {
  return cross(v.x - u.x, v.y - u.y, w.x - u.x, w.y - u.y);
}

/**
 * Throws when a point argument is not finite. A non-finite point is a programmer error.
 *
 * @param label - Names the argument in the message, for example `"probe origin"`.
 * @throws RangeError when `p.x` or `p.y` is `NaN` or infinite.
 */
export function assertFinitePoint(p: Vec2, label: string): void {
  if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) {
    throw new RangeError(`${label} must have finite x and y in meters, got (${p.x}, ${p.y})`);
  }
}

/**
 * The shared listener check: finite position and heading. Callers that write Web Audio params
 * add the float32 range check on top (see the core-sdk design, "Error handling").
 *
 * @throws RangeError when `listener.position` or `listener.heading` is not finite.
 */
export function assertListener(listener: Listener): void {
  assertFinitePoint(listener.position, 'listener.position');
  if (!Number.isFinite(listener.heading)) {
    throw new RangeError(`listener.heading must be a finite angle in radians, got ${listener.heading}`);
  }
}
