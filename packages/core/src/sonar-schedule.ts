/**
 * Sonar timing model: when a pulse ring reaches a hit, how bright the hit is over time, and
 * when the whole pulse is over. Also which rays of a pulse count as neighbours for wall trails.
 *
 * Times are seconds on one clock (the renderer uses `performance.now() / 1000`), distances are
 * meters, and speeds are meters per second. Nothing here validates its inputs: the renderer passes
 * validated options, and the public helpers ({@link revealTime}, {@link hitOpacity}) state their
 * preconditions instead.
 *
 * @packageDocumentation
 */
import { normalizeAngle } from './angle.js';

/** Angle tolerance for {@link raysCloseCircle}, in radians; far below the 2 * PI / 4096 smallest ray step. */
const CIRCLE_TOLERANCE = 1e-9;

/**
 * Whether the last and first rays of a probe are neighbours, so a wall trail may join them.
 *
 * A `ProbeResult` does not record whether a fan was used, so this checks the spacing instead:
 * the rays close the circle when the gap from the last ray back to the first equals the step
 * from the first ray to the second. That holds for every full-circle probe with 3 or more rays.
 * A fan only passes when its rays are spaced evenly around the whole circle, which is the same
 * picture. With fewer than 3 rays the pair is already joined as rays `0` and `1`, so this is `false`.
 *
 * @param rays - Rays in probe order; each `angle` is a world angle in radians, in `(-PI, PI]`.
 */
export function raysCloseCircle(rays: readonly { readonly angle: number }[]): boolean {
  const count = rays.length;
  if (count < 3) return false;
  const first = rays[0]!.angle;
  const step = normalizeAngle(rays[1]!.angle - first);
  const wrap = normalizeAngle(first - rays[count - 1]!.angle);
  return step > 0 && Math.abs(wrap - step) <= CIRCLE_TOLERANCE;
}

/**
 * Radius of a pulse ring.
 *
 * @param tSeconds - Current time, in seconds.
 * @param t0Seconds - Time the pulse started, in seconds.
 * @param pulseSpeed - Ring growth speed, in meters per second, `> 0`.
 * @returns Meters, `pulseSpeed * (t - t0)`, clamped at `0` because a frame timestamp can precede the pulse start.
 */
export function ringRadius(tSeconds: number, t0Seconds: number, pulseSpeed: number): number {
  return Math.max(0, pulseSpeed * (tSeconds - t0Seconds));
}

/**
 * Opacity of a pulse ring: linear from `1` at the pulse start to `0` at the pulse end.
 *
 * @param tSeconds - Current time, in seconds.
 * @param t0Seconds - Time the pulse started, in seconds.
 * @param endSeconds - Time the pulse ends, from {@link pulseEndTime}, in seconds.
 * @returns Alpha in `[0, 1]`, clamped before `t0` and after `end`. When `end <= t0` it is `0`, never `NaN`.
 */
export function ringOpacity(tSeconds: number, t0Seconds: number, endSeconds: number): number {
  const span = endSeconds - t0Seconds;
  // Checked before dividing so a zero-length pulse never divides by zero.
  if (!(span > 0)) return 0;
  return Math.min(1, Math.max(0, 1 - (tSeconds - t0Seconds) / span));
}

/**
 * Time at which a sonar pulse ring reaches a point, the same reveal time the sonar renderer uses
 * for its hits. Apps use it to reveal their own markers (emitters, for example) in step with a pulse.
 *
 * Pure math with no validation. Preconditions: `t0Seconds` finite, `distanceMeters` finite and
 * `>= 0`, `pulseSpeed` finite and `> 0`. Outside them the result is unspecified (it may be `NaN`).
 *
 * @param t0Seconds - Time the pulse started, in seconds (the renderer uses `performance.now() / 1000`).
 * @param distanceMeters - Distance from the pulse origin to the point, in meters.
 * @param pulseSpeed - Ring growth speed, in meters per second; pass the renderer's `pulseSpeed`.
 * @returns Seconds, `t0Seconds + distanceMeters / pulseSpeed`.
 */
export function revealTime(t0Seconds: number, distanceMeters: number, pulseSpeed: number): number {
  return t0Seconds + distanceMeters / pulseSpeed;
}

/**
 * Opacity of a revealed point, the same curve the sonar renderer uses for its hits: `0` before
 * the reveal, `1` for `holdSeconds` after it (inclusive), then a linear fade to `0` over `fadeSeconds`.
 *
 * Pure math with no validation. Preconditions: all times finite, `holdSeconds` and `fadeSeconds`
 * `>= 0`. Outside them the result is unspecified (it may be `NaN`).
 *
 * @param tSeconds - Current time, in seconds, on the same clock as `revealAtSeconds`.
 * @param revealAtSeconds - Reveal time from {@link revealTime}, in seconds.
 * @param holdSeconds - Full-opacity time after the reveal, in seconds.
 * @param fadeSeconds - Fade duration, in seconds. With `0` the point drops to `0` right after the hold.
 *   The renderer halves its `fadeSeconds` under reduced motion; pass the halved value to match it.
 * @returns Alpha in `[0, 1]`.
 */
export function hitOpacity(tSeconds: number, revealAtSeconds: number, holdSeconds: number, fadeSeconds: number): number {
  if (tSeconds < revealAtSeconds) return 0;
  // Subtracting the summed hold end keeps `t === revealAt + hold` at exactly 0 elapsed.
  const fadeElapsed = tSeconds - (revealAtSeconds + holdSeconds);
  if (fadeElapsed <= 0) return 1;
  // Checked before dividing so a zero fade never divides by zero.
  if (fadeElapsed >= fadeSeconds) return 0;
  return 1 - fadeElapsed / fadeSeconds;
}

/**
 * Time after which a pulse draws nothing, so the renderer can drop it.
 *
 * @param t0Seconds - Time the pulse started, in seconds.
 * @param maxHitDistanceMeters - Largest first-hit distance of the pulse, in meters, `>= 0`.
 * @param pulseSpeed - Ring growth speed, in meters per second, `> 0`.
 * @param holdSeconds - Full-opacity time after a reveal, in seconds, `>= 0`.
 * @param fadeSeconds - Fade duration, in seconds, `>= 0`.
 * @returns Seconds, `t0 + maxHitDistance / pulseSpeed + hold + fade`: the farthest hit has just faded to `0`.
 */
export function pulseEndTime(
  t0Seconds: number,
  maxHitDistanceMeters: number,
  pulseSpeed: number,
  holdSeconds: number,
  fadeSeconds: number,
): number {
  return revealTime(t0Seconds, maxHitDistanceMeters, pulseSpeed) + holdSeconds + fadeSeconds;
}

/**
 * Which first hits of a pulse a wall trail joins: rays `i` and `i + 1` whose first hits are on
 * the same wall, plus the last and first rays when `closed` and they are on the same wall.
 * A missed ray (`null`) or a hit on another wall breaks the trail.
 *
 * @param wallIds - Wall id of each ray's first hit, in ray order, or `null` for a miss.
 * @param closed - Whether the rays close the circle, from {@link raysCloseCircle} (so `false` for fewer than 3 rays).
 * @returns Index pairs `[i, j]` into `wallIds`, in ray order; the closing pair, if any, is `[last, 0]` at the end.
 */
export function trailPairs(wallIds: readonly (string | null)[], closed: boolean): [number, number][] {
  const pairs: [number, number][] = [];
  const last = wallIds.length - 1;
  for (let i = 0; i < last; i++) {
    if (wallIds[i] !== null && wallIds[i] === wallIds[i + 1]) pairs.push([i, i + 1]);
  }
  if (closed && last > 0 && wallIds[last] !== null && wallIds[last] === wallIds[0]) pairs.push([last, 0]);
  return pairs;
}
