import { assertFinitePoint, orient } from './geometry.js';
import type { Scene, Vec2 } from './scene.js';

/**
 * Counts the walls that the straight path from `from` to `to` crosses.
 *
 * The result is exactly the same when `from` and `to` are swapped. A wall whose line passes
 * through `from` or `to` is not counted. A path through a corner shared by two walls counts both,
 * so closed rooms do not leak sound through exact corners. Walls collinear with the path are not counted.
 *
 * @param scene - Walls to test. The points need not lie inside the bounds.
 * @param from - Path start, in meters. Must be finite.
 * @param to - Path end, in meters. Must be finite.
 * @returns The number of crossed walls; `0` when `from` equals `to`.
 * @throws RangeError when a point is not finite.
 */
export function wallsBetween(scene: Scene, from: Vec2, to: Vec2): number {
  assertFinitePoint(from, 'wallsBetween from');
  assertFinitePoint(to, 'wallsBetween to');
  // `orient(p, q, w)` and `orient(q, p, w)` are not exact negations in floating point, so both
  // call orders must feed the same operands to every computation for the result to be symmetric.
  const fromFirst = from.x < to.x || (from.x === to.x && from.y <= to.y);
  const p = fromFirst ? from : to;
  const q = fromFirst ? to : from;
  let count = 0;
  for (const { a, b } of scene.walls) {
    // Compare signs, not raw products: a product of two tiny orientations can underflow to 0.
    const s3 = Math.sign(orient(a, b, p));
    const s4 = Math.sign(orient(a, b, q));
    if (s3 * s4 >= 0) continue;
    const s1 = Math.sign(orient(p, q, a));
    const s2 = Math.sign(orient(p, q, b));
    if (s1 * s2 <= 0 && (s1 !== 0 || s2 !== 0)) count++;
  }
  return count;
}
