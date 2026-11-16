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
  /** Hit point, in meters. Within `1e-6` m of the wall segment. */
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
 * @param scene - Walls to probe. The origin need not lie inside the bounds.
 * @param origin - Ray origin, in meters. Must be finite.
 * @param options - Ray count, distance limit (meters), bounce limit, and optional fan (radians).
 * @returns One {@link ProbeRay} per ray. Every number is finite.
 * @throws RangeError when an option is out of range or the origin is not finite.
 */
export function probe(scene: Scene, origin: Vec2, options: ProbeOptions): ProbeResult {
  throw new Error('probe is not implemented yet');
}
