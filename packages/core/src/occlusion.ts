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
  throw new Error('wallsBetween is not implemented yet');
}
