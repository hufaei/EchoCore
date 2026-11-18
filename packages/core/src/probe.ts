import { normalizeAngle } from './angle.js';
import { assertFinitePoint, facingNormal, rayWallDistance, reflect } from './geometry.js';
import type { Scene, Vec2 } from './scene.js';

/** Options for {@link probe}. */
export interface ProbeOptions {
  /** Number of rays, an integer in `[1, 4096]`. */
  readonly rayCount: number;
  /** Total path length per ray, in meters, finite and greater than 0. Bounced segments count toward it. */
  readonly maxDistance: number;
  /** Reflections per ray, an integer in `[0, 16]`. Default `0` (first hits only). */
  readonly maxBounces?: number;
  /**
   * Cast the rays across a fan instead of a full circle.
   * `heading` is a world angle in radians (finite). `spread` is the fan width in radians, in `(0, 2 * PI)`.
   */
  readonly fan?: { readonly heading: number; readonly spread: number };
}

/** Where a ray segment meets a wall. */
export interface RayHit {
  /** Id of the wall that was hit. */
  readonly wallId: string;
  /** Hit point, in meters. Within `1e-6` m of the wall segment, for hits up to about 2000 m along the ray. */
  readonly point: Vec2;
  /** Path length from the probe origin to this hit, in meters, in `[0, maxDistance]`. */
  readonly distance: number;
  /** Unit wall normal facing the incoming ray. */
  readonly normal: Vec2;
}

/** One straight piece of a ray's path. */
export interface RaySegment {
  /** Start point, in meters. */
  readonly start: Vec2;
  /** End point, in meters: the hit point, or where the distance limit runs out. */
  readonly end: Vec2;
  /** Segment length, in meters. */
  readonly length: number;
  /** The wall hit at `end`, or `null` when the segment ends at the distance limit. */
  readonly hit: RayHit | null;
}

/** One ray of a probe. */
export interface ProbeRay {
  /** World angle of the first segment, in radians, in `(-PI, PI]`. */
  readonly angle: number;
  /** First hit, or `null`. The same object as `segments[0].hit`. */
  readonly hit: RayHit | null;
  /** The path: at most `maxBounces + 1` segments with a total length of at most `maxDistance`. */
  readonly segments: readonly RaySegment[];
}

/** Result of {@link probe}. */
export interface ProbeResult {
  /** The probe origin, in meters. */
  readonly origin: Vec2;
  /** One entry per ray, in ray order. */
  readonly rays: readonly ProbeRay[];
}

/**
 * Casts rays from `origin` and reports where they hit walls, with optional reflections.
 *
 * Without `fan`, ray `i` has world angle `i * 2 * PI / rayCount`. With `fan`, the rays are spread
 * evenly from `heading - spread / 2` to `heading + spread / 2` (a single ray points at `heading`).
 * On an exact distance tie, the wall listed first in `scene.walls` wins.
 *
 * Hits closer than `1e-9` m to the start of a segment are ignored, so a ray never hits a wall
 * through its own origin: a wall passing through the probe origin is ignored at the start of the
 * ray (as `wallsBetween` ignores a wall whose line holds an endpoint), though the ray can
 * still hit it later, for example after a reflection. A ray within `1e-6` of parallel to a wall
 * (`|sin|` of the angle between them) does not hit it, and wall endpoints count as hits. Every
 * hit point is within `1e-6` m of its wall segment, for walls up to the longest a valid scene
 * allows (about 1414 m, the bounds diagonal) and for hits up to about 2000 m along the ray (the
 * error grows with distance along the ray).
 *
 * @param scene - Walls to probe. The origin need not lie inside the bounds.
 * @param origin - Ray origin, in meters. Must be finite.
 * @param options - Ray count, distance limit (meters), bounce limit, and optional fan (radians).
 * @returns One {@link ProbeRay} per ray. Every number is finite.
 * @throws RangeError when an option is out of range or the origin is not finite.
 */
export function probe(scene: Scene, origin: Vec2, options: ProbeOptions): ProbeResult {
  const { rayCount, maxDistance, maxBounces = 0, fan } = options;
  if (!Number.isInteger(rayCount) || rayCount < 1 || rayCount > 4096) {
    throw new RangeError(`rayCount must be an integer in [1, 4096], got ${rayCount}`);
  }
  if (!Number.isFinite(maxDistance) || maxDistance <= 0) {
    throw new RangeError(`maxDistance must be a finite number of meters greater than 0, got ${maxDistance}`);
  }
  if (!Number.isInteger(maxBounces) || maxBounces < 0 || maxBounces > 16) {
    throw new RangeError(`maxBounces must be an integer in [0, 16], got ${maxBounces}`);
  }
  if (fan !== undefined) {
    if (!Number.isFinite(fan.heading)) {
      throw new RangeError(`fan.heading must be a finite number of radians, got ${fan.heading}`);
    }
    // Written as a negated range check so that NaN is rejected too.
    if (!(fan.spread > 0 && fan.spread < 2 * Math.PI)) {
      throw new RangeError(`fan.spread must be in radians in (0, 2 * PI), got ${fan.spread}`);
    }
  }
  assertFinitePoint(origin, 'probe origin');

  const start = { x: origin.x, y: origin.y };
  const rays: ProbeRay[] = [];
  for (let i = 0; i < rayCount; i++) {
    let raw: number;
    if (fan === undefined) raw = (i * 2 * Math.PI) / rayCount;
    else if (rayCount === 1) raw = fan.heading;
    else raw = fan.heading - fan.spread / 2 + (i * fan.spread) / (rayCount - 1);
    const angle = normalizeAngle(raw);
    const segments = traceRay(scene, start, Math.cos(angle), Math.sin(angle), maxDistance, maxBounces);
    rays.push({ angle, hit: segments[0]?.hit ?? null, segments });
  }
  return { origin: start, rays };
}

/**
 * Smallest hit distance on every segment, in meters. A segment starts at the probe origin or on a
 * wall, and a wall through its start point must not count as a hit at distance 0 (R5.4).
 */
const T_MIN = 1e-9;

/** Follows one ray through up to `maxBounces` reflections; see the bounce loop in the core-sdk design. */
function traceRay(scene: Scene, origin: Vec2, dirX: number, dirY: number, maxDistance: number, maxBounces: number): RaySegment[] {
  const walls = scene.walls;
  const segments: RaySegment[] = [];
  let start = origin;
  let dx = dirX;
  let dy = dirY;
  let remaining = maxDistance;
  let travelled = 0;
  let skip = -1;

  for (let bounce = 0; bounce <= maxBounces; bounce++) {
    let bestT = Infinity;
    let bestIndex = -1;
    for (let w = 0; w < walls.length; w++) {
      if (w === skip) continue;
      const wall = walls[w]!;
      const t = rayWallDistance(start.x, start.y, dx, dy, wall.a, wall.b, T_MIN, Math.min(remaining, bestT));
      // Strictly smaller, so an exact tie keeps the wall listed first.
      if (t < bestT) {
        bestT = t;
        bestIndex = w;
      }
    }

    if (bestIndex < 0) {
      segments.push({ start, end: { x: start.x + remaining * dx, y: start.y + remaining * dy }, length: remaining, hit: null });
      break;
    }

    const wall = walls[bestIndex]!;
    const point = { x: start.x + bestT * dx, y: start.y + bestT * dy };
    const normal = facingNormal(wall.a, wall.b, dx, dy);
    // Clamped because `travelled + remaining` can round one ulp above maxDistance.
    travelled = Math.min(maxDistance, travelled + bestT);
    segments.push({ start, end: point, length: bestT, hit: { wallId: wall.id, point, distance: travelled, normal } });
    remaining = maxDistance - travelled;
    if (remaining <= 0 || bounce === maxBounces) break;

    const reflected = reflect(dx, dy, normal);
    start = point;
    dx = reflected.x;
    dy = reflected.y;
    skip = bestIndex;
  }
  return segments;
}
