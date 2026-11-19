import { describe, expect, test } from 'vitest';
import { slideMove, wallsBetween } from '../src/index.js';
import type { Scene, Vec2 } from '../src/index.js';
import { distanceToSegment } from './helpers.js';

type WallSpec = readonly [ax: number, ay: number, bx: number, by: number];

const sceneOf = (...walls: WallSpec[]): Scene => ({
  version: 1,
  bounds: { width: 30, height: 30 },
  walls: walls.map(([ax, ay, bx, by], i) => ({ id: `w${i}`, a: { x: ax, y: ay }, b: { x: bx, y: by } })),
  emitters: [],
});

const p = (x: number, y: number): Vec2 => ({ x, y });

const clearance = (scene: Scene, q: Vec2): number => Math.min(...scene.walls.map((w) => distanceToSegment(q, w.a, w.b)));

const expectNear = (actual: Vec2, expected: Vec2, tolerance: number): void => {
  expect(Math.abs(actual.x - expected.x)).toBeLessThanOrEqual(tolerance);
  expect(Math.abs(actual.y - expected.y)).toBeLessThanOrEqual(tolerance);
};

// SKIN (1e-6 m) and rounding move a slide result by about 1e-6 m from the ideal contact geometry.
const SLIDE_TOLERANCE = 1e-5;

describe('slideMove', () => {
  test('a diagonal move into a long straight wall slides along it at clearance radius', () => {
    const wall = sceneOf([0, 10, 30, 10]);
    // Contact at (6.5, 10.5); the remaining (2.5, -2.5) loses its part into the wall and keeps (2.5, 0).
    const r = slideMove(wall, p(5, 12), p(9, 8), 0.5);
    expect(r.y).toBeGreaterThan(10);
    expect(Math.abs(clearance(wall, r) - 0.5)).toBeLessThanOrEqual(1e-6);
    expect(Math.abs(r.x - 9)).toBeLessThanOrEqual(SLIDE_TOLERANCE);
  });

  test('a move into a concave corner stops in the corner', () => {
    const corner = sceneOf([10, 10, 20, 10], [10, 10, 10, 20]);
    // Touching both walls with radius 0.5 puts the center at (10.5, 10.5).
    const r = slideMove(corner, p(13, 13), p(8, 9), 0.5);
    expectNear(r, p(10.5, 10.5), SLIDE_TOLERANCE);
    for (const w of corner.walls) expect(distanceToSegment(r, w.a, w.b)).toBeGreaterThanOrEqual(0.5 - 1e-6);
  });

  test("a move that grazes a wall's end slides around the end disc and continues", () => {
    const wall = sceneOf([0, 15, 10, 15]);
    // Moving straight down at x = 10.3, the circle touches the end disc of (10, 15) with its
    // center at (10.3, 15.4), normal (0.6, 0.8). The remaining (0, -3.4) keeps its tangential part
    // (1.632, -1.224), which carries the mover past the wall's line beside the end.
    const r = slideMove(wall, p(10.3, 18), p(10.3, 12), 0.5);
    expectNear(r, p(11.932, 14.176), SLIDE_TOLERANCE);
    expect(r.y).toBeLessThan(15);
    expect(clearance(wall, r)).toBeGreaterThanOrEqual(0.5 - 1e-6);
  });

  test.each([
    { name: 'in open space', at: p(5, 5) },
    { name: 'overlapping a wall', at: p(5, 15.2) },
    { name: 'on a wall line', at: p(5, 15) },
  ])('from === to returns to: $name', ({ at }) => {
    const wall = sceneOf([0, 15, 30, 15]);
    expect(slideMove(wall, at, at, 0.5)).toEqual(at);
  });

  // R11.5: from (5, 15.2) the mover overlaps the wall along y = 15 (clearance 0.2 < radius 0.5).
  describe('a mover that starts overlapping a wall', () => {
    const wall = sceneOf([0, 15, 30, 15]);
    const from = p(5, 15.2);

    test.each([
      { name: 'away from it', to: p(5, 18) },
      { name: 'along it', to: p(8, 15.2) },
    ])('can move $name', ({ to }) => {
      const r = slideMove(wall, from, to, 0.5);
      expectNear(r, to, 1e-9);
      expect(clearance(wall, r)).toBeGreaterThanOrEqual(0.2 - 1e-9);
    });

    test.each([
      { name: 'a short move toward it', to: p(5, 15.05) },
      { name: 'a move through it', to: p(5, 14) },
    ])('cannot move toward it: $name', ({ to }) => {
      const r = slideMove(wall, from, to, 0.5);
      expect(r.y).toBeGreaterThan(15);
      expect(clearance(wall, r)).toBeGreaterThanOrEqual(0.2 - 1e-9);
    });

    test('keeps the along part of a diagonal move toward it', () => {
      const r = slideMove(wall, from, p(8, 15.05), 0.5);
      expectNear(r, p(8, 15.2), 1e-9);
    });

    // With the center on the wall line (clearance 0) the contact normal must still be defined.
    test('starting on the wall line, cannot cross it but can slide along it', () => {
      const onLine = p(5, 15);
      expectNear(slideMove(wall, onLine, p(5, 14), 0.5), onLine, 1e-9);
      expectNear(slideMove(wall, onLine, p(8, 14), 0.5), p(8, 15), 1e-9);
    });
  });

  test("a slide that would wrap around a wall's end falls back to a waypoint whose chord crosses no wall", () => {
    // Moving right at y = 9, the mover passes 1 m under wall A's end (10, 10) and meets the slanted
    // wall B with its center at (11.8 - 0.05 * sqrt(104), 9). The remaining 8.2 m slides up B to
    // about (11.61, 10.58), past A's line: the chord from `from` to there crosses A at x of about
    // 9.2, so the result is the contact waypoint instead.
    const scene = sceneOf([0, 10, 10, 10], [11, 5, 13, 15]);
    const from = p(5, 9);
    const r = slideMove(scene, from, p(19.5, 9), 0.5);
    expect(wallsBetween(scene, from, r)).toBe(0);
    expectNear(r, p(11.8 - 0.05 * Math.sqrt(104), 9), SLIDE_TOLERANCE);
    expect(clearance(scene, r)).toBeGreaterThanOrEqual(0.5 - 1e-6);
  });

  // Property 15 counterexample (seed -1213269852): at these coordinates the clearance from the
  // closest point is just above the radius while the perpendicular distance is just below it.
  test('keeps clearance when the band and closest-point distances round to opposite sides of the radius', () => {
    const scene: Scene = {
      version: 1,
      bounds: { width: 985.362011423349, height: 999.9999999999987 },
      walls: [{ id: 'w0', a: p(985.3469512146396, 999.996345490216), b: p(0, 0) }],
      emitters: [],
    };
    const r = slideMove(scene, p(881.5656138343135, 894.6008273139703), p(985.362011423349, 999.9999999999987), 0.05);
    expect(clearance(scene, r)).toBeGreaterThanOrEqual(0.05 - 1e-6);
  });

  // Stress-run counterexamples (seeds -904564080 and 82195878): a mover within rounding of a wall
  // line, moving almost along it, must not end on the far side.
  test.each([
    {
      name: 'a nearly vertical wall, mover 1e-9 m beside its line',
      wall: [9.313225746154804e-10, 53.9334669898096, 0, 0] as WallSpec,
      from: p(0, 53.28250640882414),
      to: p(7.980447962706307e-9, 53.9334669898096),
      radius: 1.6422351879533381,
    },
    {
      name: 'walls through the origin, mover at a subnormal offset',
      wall: [9.648146657584907e-14, 6.90391578800998e-126, 3.8290478724749044e-161, 3.8247127197609996] as WallSpec,
      from: p(6.338332716553708e-121, 5.978755953334815e-287),
      to: p(0, 5.368253891662135e-37),
      radius: 1.7199084100313484,
    },
  ])('never ends across a wall line it starts on: $name', ({ wall, from, to, radius }) => {
    const scene = sceneOf(wall);
    expect(wallsBetween(scene, from, slideMove(scene, from, to, radius))).toBe(0);
  });

  // Review counterexample: for a move of 1e-165 m the quadratic's leading term underflows to 0.
  test('a tiny free move far from every wall returns to exactly', () => {
    const scene = sceneOf([1000, 0.6, 1005, 3.6]);
    const to = p(1e-165, 0);
    expect(slideMove(scene, p(0, 0), to, 0.5)).toEqual(to);
  });

  // Validation must not be skipped by an early exit (no walls, or a zero move).
  test('rejects a non-finite from or to with RangeError', () => {
    const finite = p(5, 5);
    for (const scene of [sceneOf(), sceneOf([0, 15, 30, 15])]) {
      for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
        for (const point of [p(bad, 1), p(1, bad)]) {
          expect(() => slideMove(scene, point, finite, 0.5)).toThrow(RangeError);
          expect(() => slideMove(scene, finite, point, 0.5)).toThrow(RangeError);
        }
      }
    }
  });

  test.each([0, 0.0009, Number.NaN, Number.POSITIVE_INFINITY])('rejects radius %s with RangeError', (radius) => {
    const scene = sceneOf([0, 15, 30, 15]);
    expect(() => slideMove(scene, p(5, 5), p(6, 6), radius)).toThrow(RangeError);
    expect(() => slideMove(scene, p(5, 5), p(5, 5), radius)).toThrow(RangeError);
  });

  test('accepts radius 0.001', () => {
    const r = slideMove(sceneOf([0, 15, 30, 15]), p(5, 5), p(6, 6), 0.001);
    expect(Number.isFinite(r.x) && Number.isFinite(r.y)).toBe(true);
  });
});
