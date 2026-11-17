import { describe, expect, test } from 'vitest';
import { probe } from '../src/index.js';
import type { ProbeOptions, ProbeRay, RayHit, RaySegment, Scene, Vec2, Wall } from '../src/index.js';

const TWO_PI = 2 * Math.PI;

const wall = (id: string, ax: number, ay: number, bx: number, by: number): Wall => ({ id, a: { x: ax, y: ay }, b: { x: bx, y: by } });
const sceneOf = (walls: Wall[]): Scene => ({ version: 1, bounds: { width: 20, height: 20 }, walls, emitters: [] });

/** The only ray of a probe, which the caller expects to be single. */
function onlyRay(scene: Scene, origin: Vec2, options: ProbeOptions): ProbeRay {
  const { rays } = probe(scene, origin, options);
  expect(rays).toHaveLength(1);
  return rays[0] as ProbeRay;
}

function hitOf(ray: ProbeRay): RayHit {
  expect(ray.hit).not.toBeNull();
  return ray.hit as RayHit;
}

const direction = (from: Vec2, to: Vec2): Vec2 => {
  const n = Math.hypot(to.x - from.x, to.y - from.y);
  return { x: (to.x - from.x) / n, y: (to.y - from.y) / n };
};

/** Asserts `actual` is normalized to (-PI, PI] and equals `expected` modulo a whole turn. */
function expectAngle(actual: number, expected: number): void {
  expect(actual).toBeGreaterThan(-Math.PI);
  expect(actual).toBeLessThanOrEqual(Math.PI);
  const gap = Math.abs(actual - expected) % TWO_PI;
  expect(Math.min(gap, TWO_PI - gap)).toBeLessThanOrEqual(1e-12);
}

describe('the design corner example', () => {
  // Both walls meet the ray at (0, 0). Math.sin and Math.cos of -3 * PI / 4 differ by one ulp, so
  // w1 wins by a last-bit smaller t; it would also win an exact tie by being listed first.
  const corner = sceneOf([wall('w1', 0, 0, 10, 0), wall('w2', 0, 0, 0, 10)]);
  const origin = { x: 5, y: 5 };
  const options = (maxBounces: number): ProbeOptions => ({
    rayCount: 1,
    maxDistance: 20,
    maxBounces,
    fan: { heading: (-3 * Math.PI) / 4, spread: 1 },
  });

  function expectCornerHit(ray: ProbeRay): void {
    const hit = hitOf(ray);
    expect(hit.wallId).toBe('w1');
    expect(hit.point.x).toBeCloseTo(0, 9);
    expect(hit.point.y).toBeCloseTo(0, 9);
    expect(hit.distance).toBeCloseTo(5 * Math.SQRT2, 9);
    expect(hit.normal.x).toBeCloseTo(0, 9);
    expect(hit.normal.y).toBeCloseTo(1, 9);
  }

  test('without bounces the result is the corner hit on w1 alone', () => {
    const ray = onlyRay(corner, origin, options(0));
    expectCornerHit(ray);
    expect(ray.segments).toHaveLength(1);
  });

  test.each([1, 16])('with maxBounces %i the reflected segment leaves through the corner to the distance limit', (maxBounces) => {
    const ray = onlyRay(corner, origin, options(maxBounces));
    expectCornerHit(ray);
    expect(ray.segments).toHaveLength(2);
    const [first, second] = ray.segments as [RaySegment, RaySegment];
    expect(second.hit).toBeNull();
    const out = direction(second.start, second.end);
    expect(out.x).toBeCloseTo(-Math.SQRT1_2, 9);
    expect(out.y).toBeCloseTo(Math.SQRT1_2, 9);
    expect(first.length + second.length).toBeCloseTo(20, 9);
  });
});

describe('an exact distance tie', () => {
  // Both walls are hit at (10, 5) with t = 10 exactly; the wall listed first wins.
  const lower = wall('w1', 10, 0, 10, 5);
  const upper = wall('w2', 10, 5, 10, 10);
  const options: ProbeOptions = { rayCount: 1, maxDistance: 20 };

  test.each([
    { walls: [lower, upper], winner: 'w1' },
    { walls: [upper, lower], winner: 'w2' },
  ])('goes to $winner when it is listed first', ({ walls, winner }) => {
    const hit = hitOf(onlyRay(sceneOf(walls), { x: 0, y: 5 }, options));
    expect(hit.wallId).toBe(winner);
    expect(hit.point).toEqual({ x: 10, y: 5 });
    expect(hit.distance).toBe(10);
  });
});

test.each([
  { name: 'toward a collinear wall', x: 1 },
  { name: 'along the wall it starts on', x: 8 },
])('a ray $name does not hit that wall', ({ x }) => {
  // The perpendicular wall further on shows that the ray was cast and only the collinear wall was skipped.
  const scene = sceneOf([wall('along', 5, 5, 15, 5), wall('stop', 18, 0, 18, 10)]);
  const hit = hitOf(onlyRay(scene, { x, y: 5 }, { rayCount: 1, maxDistance: 30 }));
  expect(hit.wallId).toBe('stop');
  expect(hit.distance).toBeCloseTo(18 - x, 9);
});

test('a ray starting on a wall hits that wall at distance 0 and still terminates', () => {
  const options: ProbeOptions = { rayCount: 1, maxDistance: 10, maxBounces: 3, fan: { heading: 0.3, spread: 1 } };
  const ray = onlyRay(sceneOf([wall('w1', 5, 0, 5, 10)]), { x: 5, y: 4 }, options);

  const hit = hitOf(ray);
  expect(hit.wallId).toBe('w1');
  expect(hit.distance).toBe(0);
  expect(hit.point.x).toBeCloseTo(5, 9);
  expect(hit.point.y).toBeCloseTo(4, 9);
  // The ray heads east, so the normal facing it points west.
  expect(hit.normal.x).toBeCloseTo(-1, 9);
  expect(hit.normal.y).toBeCloseTo(0, 9);

  // The reflected segment skips w1, meets nothing else, and runs out the full distance.
  expect(ray.segments).toHaveLength(2);
  expect(ray.segments[1]?.hit).toBeNull();
  expect(ray.segments[1]?.length).toBeCloseTo(10, 9);
});

test('a hit exactly at the end of the path reports a distance within maxDistance', () => {
  // Found by search: the ray goes east 1.71 m to `near`, reflects straight back, and meets `far`
  // after exactly the remaining distance. Every step is exact (axis-aligned, 8 m walls), but
  // t1 + (maxDistance - t1) rounds one ulp above maxDistance, so only the design's clamp keeps
  // the reported distance in range.
  const maxDistance = 5.884053923396116;
  const scene = sceneOf([wall('near', 5.298575840501979, 1, 5.298575840501979, 9), wall('far', 1.124527301820354, 1, 1.124527301820354, 9)]);
  const ray = onlyRay(scene, { x: 3.588570455787487, y: 5 }, { rayCount: 1, maxDistance, maxBounces: 1 });

  expect(ray.segments).toHaveLength(2);
  const last = ray.segments[1]?.hit;
  expect(last?.wallId).toBe('far');
  expect(last?.distance).toBeLessThanOrEqual(maxDistance);
});

test('a ray in a closed box bounces 16 times, and each hit distance is the path length so far', () => {
  const box = sceneOf([wall('n', 0, 0, 10, 0), wall('e', 10, 0, 10, 10), wall('s', 10, 10, 0, 10), wall('w', 0, 10, 0, 0)]);
  // Checked by unfolding: the first 17 hits stay at least 0.35 m from every corner, and the 17th
  // is at about 127 m, well inside maxDistance.
  const options: ProbeOptions = { rayCount: 1, maxDistance: 1000, maxBounces: 16, fan: { heading: 0.4, spread: 1 } };
  const ray = onlyRay(box, { x: 3, y: 4 }, options);

  expect(ray.segments).toHaveLength(17);
  let travelled = 0;
  for (const segment of ray.segments) {
    expect(segment.hit).not.toBeNull();
    travelled += segment.length;
    expect(segment.hit?.distance).toBeCloseTo(travelled, 9);
  }
});

describe('ray angles', () => {
  const empty = sceneOf([]);
  const anglesOf = (options: ProbeOptions): number[] => probe(empty, { x: 1, y: 1 }, options).rays.map((r) => r.angle);

  test.each([
    { name: 'one fan ray points at the normalized heading', options: { rayCount: 1, fan: { heading: 4, spread: 1 } }, expected: [4 - TWO_PI] },
    {
      name: 'three fan rays span the spread evenly',
      options: { rayCount: 3, fan: { heading: 0, spread: Math.PI / 2 } },
      expected: [-Math.PI / 4, 0, Math.PI / 4],
    },
    {
      name: 'a fan across the -PI / PI seam is normalized',
      options: { rayCount: 3, fan: { heading: Math.PI, spread: Math.PI / 2 } },
      expected: [(3 * Math.PI) / 4, Math.PI, (-3 * Math.PI) / 4],
    },
    { name: 'a full circle starts at 0', options: { rayCount: 4 }, expected: [0, Math.PI / 2, Math.PI, -Math.PI / 2] },
  ])('$name', ({ options, expected }) => {
    const angles = anglesOf({ maxDistance: 5, ...options });
    expect(angles).toHaveLength(expected.length);
    angles.forEach((angle, i) => expectAngle(angle, expected[i] as number));
  });
});

test('ray.hit is the same object as the first segment hit', () => {
  // Ray 0 (east) hits the wall; ray 1 (west) hits nothing.
  const { rays } = probe(sceneOf([wall('w1', 5, 0, 5, 10)]), { x: 2, y: 5 }, { rayCount: 2, maxDistance: 10 });
  const [east, west] = rays as [ProbeRay, ProbeRay];
  expect(east.hit).not.toBeNull();
  expect(east.hit).toBe(east.segments[0]?.hit);
  expect(west.hit).toBeNull();
  expect(west.segments[0]?.hit).toBeNull();
});

describe('argument validation', () => {
  const scene = sceneOf([wall('w1', 5, 0, 5, 10)]);
  const origin = { x: 1, y: 1 };
  const base: ProbeOptions = { rayCount: 4, maxDistance: 10 };

  test.each<[string, Partial<ProbeOptions>]>([
    ['rayCount 0', { rayCount: 0 }],
    ['rayCount 4097', { rayCount: 4097 }],
    ['rayCount 1.5', { rayCount: 1.5 }],
    ['maxBounces -1', { maxBounces: -1 }],
    ['maxBounces 17', { maxBounces: 17 }],
    ['maxBounces 0.5', { maxBounces: 0.5 }],
    ['maxDistance 0', { maxDistance: 0 }],
    ['maxDistance -1', { maxDistance: -1 }],
    ['maxDistance NaN', { maxDistance: Number.NaN }],
    ['maxDistance Infinity', { maxDistance: Number.POSITIVE_INFINITY }],
    ['fan.heading NaN', { fan: { heading: Number.NaN, spread: 1 } }],
    ['fan.heading Infinity', { fan: { heading: Number.POSITIVE_INFINITY, spread: 1 } }],
    ['fan.spread 0', { fan: { heading: 0, spread: 0 } }],
    ['fan.spread 2 * PI', { fan: { heading: 0, spread: TWO_PI } }],
    ['fan.spread NaN', { fan: { heading: 0, spread: Number.NaN } }],
  ])('rejects %s with a RangeError', (_, change) => {
    expect(() => probe(scene, origin, { ...base, ...change })).toThrow(RangeError);
  });

  test.each<Vec2>([
    { x: Number.NaN, y: 1 },
    { x: 1, y: Number.NaN },
    { x: Number.POSITIVE_INFINITY, y: 1 },
    { x: 1, y: Number.NEGATIVE_INFINITY },
  ])('rejects the non-finite origin ($x, $y) with a RangeError', (bad) => {
    expect(() => probe(scene, bad, base)).toThrow(RangeError);
  });

  // The permitted side of each range boundary, so an off-by-one rejection is caught too.
  test.each<[string, Partial<ProbeOptions>]>([
    ['rayCount 1', { rayCount: 1 }],
    ['rayCount 4096', { rayCount: 4096 }],
    ['maxBounces 0', { maxBounces: 0 }],
    ['maxBounces 16', { maxBounces: 16 }],
    ['the smallest positive maxDistance', { maxDistance: Number.MIN_VALUE }],
    ['a spread just above 0', { fan: { heading: 0, spread: Number.MIN_VALUE } }],
    ['a spread just below 2 * PI', { fan: { heading: 0, spread: TWO_PI - 1e-12 } }],
  ])('accepts %s', (_, change) => {
    expect(probe(scene, origin, { ...base, ...change }).rays.length).toBeGreaterThan(0);
  });
});
