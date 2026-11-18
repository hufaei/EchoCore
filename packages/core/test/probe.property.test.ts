import fc from 'fast-check';
import { expect, test } from 'vitest';
import { createTuning, probe, spatialize, wallsBetween } from '../src/index.js';
import type { ProbeOptions, RayHit, Scene, Vec2, Wall } from '../src/index.js';
import { freePointNear, headingArb, pointOnWallArb, probeCaseArb, probeEdgeCaseArb, tuningOverridesArb } from './arbitraries.js';
import { angleGap, distanceToSegment, isIllConditioned, nearestCandidate, oracleCandidates } from './helpers.js';

// Random scenes mixed with constructed edge cases (parallel walls, boxes, short and long walls,
// on-wall origins, rays aimed at endpoints and corners, grazing rays, rays just past wall ends).
const anyProbeCase = fc.oneof(probeCaseArb, probeEdgeCaseArb);

const unit = (x: number, y: number): Vec2 => {
  const n = Math.hypot(x, y);
  return { x: x / n, y: y / n };
};
const dot = (a: Vec2, b: Vec2): number => a.x * b.x + a.y * b.y;

function wallById(scene: Scene, id: string): Wall {
  const wall = scene.walls.find((w) => w.id === id);
  expect(wall, `hit reports unknown wall id ${JSON.stringify(id)}`).toBeDefined();
  return wall as Wall;
}

/** Ray angles from the design formula, before normalization. */
function designAngles(options: ProbeOptions): number[] {
  const { rayCount, fan } = options;
  return Array.from({ length: rayCount }, (_, i) => {
    if (fan === undefined) return (i * 2 * Math.PI) / rayCount;
    if (rayCount === 1) return fan.heading;
    return fan.heading - fan.spread / 2 + (i * fan.spread) / (rayCount - 1);
  });
}

// core-sdk Property 4: oracle agreement for first hits
test('the first hit of every ray is the nearest wall intersection found by brute force', () => {
  fc.assert(
    fc.property(probeCaseArb, ({ scene, origin, options }) => {
      const result = probe(scene, origin, options);

      // The oracle builds directions from the reported angles, so check those first.
      expect(result.rays).toHaveLength(options.rayCount);
      const expected = designAngles(options);
      result.rays.forEach((ray, i) => {
        expect(ray.angle).toBeGreaterThan(-Math.PI);
        expect(ray.angle).toBeLessThanOrEqual(Math.PI);
        expect(angleGap(ray.angle, expected[i] as number)).toBeLessThanOrEqual(1e-12);
      });

      let checked = 0;
      for (const ray of result.rays) {
        const d = { x: Math.cos(ray.angle), y: Math.sin(ray.angle) };
        // R5.4: intersections closer than 1e-9 m to the origin are not first hits.
        const candidates = oracleCandidates(scene.walls, origin, d, options.maxDistance, 1e-9);
        const nearest = nearestCandidate(candidates);

        if (nearest === undefined) {
          expect(ray.hit).toBeNull();
          checked++;
          continue;
        }
        // Ill-conditioned rays are excluded one by one: near a wall endpoint or near parallel.
        if (isIllConditioned(nearest)) continue;

        expect(ray.hit, `oracle expects wall ${nearest.wallId} at t = ${nearest.t}`).not.toBeNull();
        const hit = ray.hit as RayHit;
        const tied = candidates.filter((c) => c.t - nearest.t <= 1e-9).map((c) => c.wallId);
        expect(tied).toContain(hit.wallId);
        expect(Math.abs(hit.distance - nearest.t)).toBeLessThanOrEqual(1e-6);
        checked++;
      }
      // A case whose every ray was excluded proves nothing about first hits, so it is skipped.
      fc.pre(checked > 0);
    }),
  );
});

// core-sdk Property 5: hits lie on walls
test('every hit point lies on its wall and every hit distance is within [0, maxDistance]', () => {
  fc.assert(
    fc.property(anyProbeCase, ({ scene, origin, options }) => {
      for (const ray of probe(scene, origin, options).rays) {
        for (const { hit } of ray.segments) {
          if (hit === null) continue;
          const wall = wallById(scene, hit.wallId);
          expect(distanceToSegment(hit.point, wall.a, wall.b)).toBeLessThanOrEqual(1e-6);
          // No tolerance: the implementation clamps the travelled distance.
          expect(hit.distance).toBeGreaterThanOrEqual(0);
          expect(hit.distance).toBeLessThanOrEqual(options.maxDistance);
        }
      }
    }),
  );
});

const MIN_DIRECTION_SEGMENT = 1e-6;

// core-sdk Property 6: reflection law
test('each reflected segment mirrors the incoming direction about the hit normal', () => {
  const bouncingCase = fc
    .tuple(anyProbeCase, fc.integer({ min: 1, max: 16 }))
    .map(([c, maxBounces]) => ({ ...c, options: { ...c.options, maxBounces } }));

  fc.assert(
    fc.property(bouncingCase, ({ scene, origin, options }) => {
      for (const ray of probe(scene, origin, options).rays) {
        const segments = ray.segments;
        segments.forEach((segment, k) => {
          // Directions come from segment endpoints, except the first, which comes from the angle.
          // Segments shorter than MIN_DIRECTION_SEGMENT give no usable direction.
          const own =
            k > 0 && segment.length >= MIN_DIRECTION_SEGMENT
              ? unit(segment.end.x - segment.start.x, segment.end.y - segment.start.y)
              : undefined;
          // Every hit after the first, the last one included, must face its own segment's direction.
          if (own !== undefined && segment.hit !== null) {
            expect(dot(segment.hit.normal, own), `the normal of segment ${k} does not face the ray`).toBeLessThan(0);
          }
          const next = segments[k + 1];
          if (next === undefined) return;
          expect(segment.hit, `segment ${k} is followed by another segment but has no hit`).not.toBeNull();
          const n = (segment.hit as RayHit).normal;

          // The law only means something if n is the wall's unit normal.
          const wall = wallById(scene, (segment.hit as RayHit).wallId);
          expect(Math.abs(Math.hypot(n.x, n.y) - 1)).toBeLessThanOrEqual(1e-9);
          expect(Math.abs(dot(n, unit(wall.b.x - wall.a.x, wall.b.y - wall.a.y)))).toBeLessThanOrEqual(1e-9);

          let d = own;
          if (k === 0) {
            d = { x: Math.cos(ray.angle), y: Math.sin(ray.angle) };
            // The exact incoming direction is known here, so "facing the ray" is checked strictly.
            expect(dot(n, d)).toBeLessThan(0);
          }
          // Short segments are skipped: they give no usable direction.
          if (d === undefined || next.length < MIN_DIRECTION_SEGMENT) return;

          const k2 = 2 * dot(d, n);
          const out = unit(next.end.x - next.start.x, next.end.y - next.start.y);
          expect(Math.abs(out.x - (d.x - k2 * n.x))).toBeLessThanOrEqual(1e-6);
          expect(Math.abs(out.y - (d.y - k2 * n.y))).toBeLessThanOrEqual(1e-6);
        });
      }
    }),
  );
});

// core-sdk Property 7: bounded termination
test('every ray stops within maxBounces + 1 segments and maxDistance of path length', () => {
  fc.assert(
    fc.property(anyProbeCase, ({ scene, origin, options }) => {
      const maxSegments = (options.maxBounces ?? 0) + 1;
      for (const ray of probe(scene, origin, options).rays) {
        expect(ray.segments.length).toBeGreaterThanOrEqual(1);
        expect(ray.segments.length).toBeLessThanOrEqual(maxSegments);

        // The bound is only meaningful if the reported lengths describe a connected path.
        let start = origin;
        let total = 0;
        for (const segment of ray.segments) {
          expect(segment.start).toEqual(start);
          expect(segment.length).toBeGreaterThanOrEqual(0);
          const span = Math.hypot(segment.end.x - segment.start.x, segment.end.y - segment.start.y);
          expect(Math.abs(span - segment.length)).toBeLessThanOrEqual(1e-9);
          total += segment.length;
          start = segment.end;
        }
        expect(total).toBeLessThanOrEqual(options.maxDistance * (1 + 1e-12));
      }
    }),
  );
});

/**
 * Walks `value` over objects and arrays and fails on the first number that is not finite.
 * `null` and non-number leaves are ignored, so fields added to a result later are covered too.
 */
function expectAllFinite(value: unknown, path: string): void {
  if (typeof value === 'number') {
    expect(Number.isFinite(value), `${path} is ${value}`).toBe(true);
  } else if (Array.isArray(value)) {
    value.forEach((item, i) => expectAllFinite(item, `${path}[${i}]`));
  } else if (typeof value === 'object' && value !== null) {
    for (const [key, item] of Object.entries(value)) expectAllFinite(item, `${path}.${key}`);
  }
}

// core-sdk Property 8: finite output
test('probe, wallsBetween, and spatialize return only finite numbers for valid input', () => {
  const finiteCase = anyProbeCase.chain((c) =>
    fc.record({
      c: fc.constant(c),
      // Absent when the scene has no walls.
      onWall: c.scene.walls.length === 0 ? fc.constant(undefined) : pointOnWallArb(c.scene.walls),
      free: freePointNear(c.scene.bounds),
      heading: headingArb,
      overrides: tuningOverridesArb,
    }),
  );

  fc.assert(
    fc.property(finiteCase, ({ c: { scene, origin, options }, onWall, free, heading, overrides }) => {
      expectAllFinite(probe(scene, origin, options), 'probe');
      const tuning = createTuning(overrides);

      // Every ordered pair, including a point with itself (zero distance, where the bearing and
      // the distance-based ratios are most likely to divide by zero).
      const points = [origin, free, ...(onWall === undefined ? [] : [onWall])];
      for (const from of points) {
        for (const to of points) {
          const count = wallsBetween(scene, from, to);
          expect(Number.isInteger(count) && count >= 0, `wallsBetween(${JSON.stringify(from)}, ${JSON.stringify(to)}) = ${count}`).toBe(true);
          // The listener stands at `from`; the real wall count feeds the mapping, as apps do.
          expectAllFinite(spatialize({ position: from, heading }, to, count, tuning), 'spatialize');
        }
      }
    }),
  );
});
