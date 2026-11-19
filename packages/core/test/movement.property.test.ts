import fc from 'fast-check';
import { expect, test } from 'vitest';
import { wallsBetween } from '../src/index.js';
import type { Scene, Vec2 } from '../src/index.js';
import { slideMove } from '../src/movement.js';
import { movementCaseArb } from './arbitraries.js';
import { distanceToSegment } from './helpers.js';

// Clearance and segment distances are computed here, independently of movement.ts.

/** Distance from `p` to the nearest wall of `scene`, in meters (`Infinity` with no walls). */
const clearance = (scene: Scene, p: Vec2): number => Math.min(...scene.walls.map((w) => distanceToSegment(p, w.a, w.b)));

const side = (o: Vec2, v: Vec2, w: Vec2): number => Math.sign((v.x - o.x) * (w.y - o.y) - (v.y - o.y) * (w.x - o.x));

/**
 * Distance between segments `p`-`q` and `a`-`b` (`a` != `b`), in meters: `0` when they properly
 * cross, otherwise the smallest endpoint-to-segment distance. Touching and collinear cases fall
 * into the second branch, where some endpoint distance is the true (near-zero) distance.
 */
function segmentDistance(p: Vec2, q: Vec2, a: Vec2, b: Vec2): number {
  if (p.x === q.x && p.y === q.y) return distanceToSegment(p, a, b);
  if (side(p, q, a) * side(p, q, b) < 0 && side(a, b, p) * side(a, b, q) < 0) return 0;
  return Math.min(distanceToSegment(p, a, b), distanceToSegment(q, a, b), distanceToSegment(a, p, q), distanceToSegment(b, p, q));
}

// core-sdk Property 15: movement never tunnels
test('slideMove never crosses a wall, and a mover that starts clear stays clear within 1e-6 m', () => {
  fc.assert(
    fc.property(movementCaseArb, ({ scene, from, to, radius }) => {
      const r = slideMove(scene, from, to, radius);
      expect(Number.isFinite(r.x) && Number.isFinite(r.y)).toBe(true);
      expect(wallsBetween(scene, from, r)).toBe(0);
      if (clearance(scene, from) >= radius) {
        expect(clearance(scene, r)).toBeGreaterThanOrEqual(radius - 1e-6);
      }
    }),
  );
});

// core-sdk Property 16: movement is bounded and exact when free
test('slideMove never moves farther than to, and returns to exactly when the straight path stays clear', () => {
  fc.assert(
    fc.property(movementCaseArb, ({ scene, from, to, radius }) => {
      const r = slideMove(scene, from, to, radius);
      const wanted = Math.hypot(to.x - from.x, to.y - from.y);
      expect(Math.hypot(r.x - from.x, r.y - from.y)).toBeLessThanOrEqual(wanted * (1 + 1e-12) + 1e-12);
      if (scene.walls.every((w) => segmentDistance(from, to, w.a, w.b) >= radius + 1e-6)) {
        expect(r.x).toBe(to.x);
        expect(r.y).toBe(to.y);
      }
    }),
  );
});
