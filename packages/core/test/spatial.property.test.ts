import fc from 'fast-check';
import { expect, test } from 'vitest';
import { normalizeAngle, probe } from '../src/index.js';
import type { Listener, Scene, Vec2 } from '../src/index.js';
import { createTuning, relativeBearing, spatialize } from '../src/spatial.js';
import { boundsArb, fanArb, finiteIn, listenerIn, pointIn, probeOptionsArb, sceneArb, tuningOverridesArb } from './arbitraries.js';
import { angleGap, isIllConditioned, nearestCandidate, oracleCandidates } from './helpers.js';

const wallCountArb = fc.integer({ min: 0, max: 50 });

// A listener and a point: inside the bounds, outside them (spatialize accepts any finite
// point), or exactly at the listener (distance 0).
const listenerAndPointArb: fc.Arbitrary<{ listener: Listener; point: Vec2 }> = boundsArb.chain((bounds) =>
  listenerIn(bounds).chain((listener) =>
    fc.record({
      listener: fc.constant(listener),
      point: fc.oneof(
        pointIn(bounds),
        fc.record({ x: finiteIn(-bounds.width, 2 * bounds.width), y: finiteIn(-bounds.height, 2 * bounds.height) }),
        fc.constant({ ...listener.position }),
      ),
    }),
  ),
);

// core-sdk Property 10: gain bounds
test('every gain lies in [0, maxGain] and maxGain is at most 1', () => {
  fc.assert(
    fc.property(tuningOverridesArb, listenerAndPointArb, wallCountArb, (overrides, { listener, point }, walls) => {
      const tuning = createTuning(overrides);
      expect(tuning.maxGain).toBeLessThanOrEqual(1);
      const { gain } = spatialize(listener, point, walls, tuning);
      expect(gain).toBeGreaterThanOrEqual(0);
      expect(gain).toBeLessThanOrEqual(tuning.maxGain);
    }),
  );
});

// Distances of at least 1 mm keep the recomputed bearing within about 1e-10 rad of the generated one.
const distanceArb = finiteIn(1e-3, 2000);
// Rounding in `p - L` must not carry the point across the rear-dulling boundary at |bearing| = PI / 2.
const bearingArb = finiteIn(-Math.PI, Math.PI).filter((b) => Math.abs(Math.abs(b) - Math.PI / 2) >= 1e-6);

// Equal pairs make each variable change on its own as well as both together.
const pairOf = (arb: fc.Arbitrary<number>): fc.Arbitrary<readonly [number, number]> =>
  fc.oneof(
    arb.map((v) => [v, v] as const),
    fc.tuple(arb, arb),
  );

// core-sdk Property 11: mapping monotonicity
test('more distance or more walls never raises gain, cutoff, or pitch, and never lowers delay', () => {
  const monotonicCaseArb = boundsArb.chain((bounds) =>
    fc.record({
      overrides: tuningOverridesArb,
      listener: listenerIn(bounds),
      bearing: bearingArb,
      distances: pairOf(distanceArb),
      walls: pairOf(wallCountArb),
    }),
  );

  fc.assert(
    fc.property(monotonicCaseArb, ({ overrides, listener, bearing, distances, walls }) => {
      const tuning = createTuning(overrides);
      // Both points lie along one world angle, so only the distance differs between them.
      const angle = listener.heading + bearing;
      const place = (d: number): Vec2 => ({
        x: listener.position.x + d * Math.cos(angle),
        y: listener.position.y + d * Math.sin(angle),
      });
      const [pA, pB] = [place(distances[0]), place(distances[1])];

      // Order by the distance spatialize reports: `hypot` can swap distances a few ulps apart.
      const distanceOf = (p: Vec2): number => spatialize(listener, p, 0, tuning).distance;
      const [nearPoint, farPoint] = distanceOf(pA) <= distanceOf(pB) ? [pA, pB] : [pB, pA];
      const near = spatialize(listener, nearPoint, Math.min(...walls), tuning);
      const far = spatialize(listener, farPoint, Math.max(...walls), tuning);

      expect(far.gain).toBeLessThanOrEqual(near.gain);
      expect(far.lowpassHz).toBeLessThanOrEqual(near.lowpassHz);
      expect(far.pitchRatio).toBeLessThanOrEqual(near.pitchRatio);
      expect(far.delaySeconds).toBeGreaterThanOrEqual(near.delaySeconds);
    }),
  );
});

// Headings along the axes with their exact forward vectors: a point offset along that vector
// has a relative bearing of exactly 0 (ahead) or exactly PI (behind) after normalization.
const AXES = [
  { heading: 0, x: 1, y: 0 },
  { heading: Math.PI / 2, x: 0, y: 1 },
  { heading: Math.PI, x: -1, y: 0 },
  { heading: -Math.PI / 2, x: 0, y: -1 },
] as const;

const aheadOrBehindArb: fc.Arbitrary<{ listener: Listener; point: Vec2 }> = boundsArb
  .chain((bounds) =>
    fc.record({
      position: pointIn(bounds),
      axis: fc.constantFrom(...AXES),
      side: fc.constantFrom(1, -1),
      distance: finiteIn(1e-3, 1000),
    }),
  )
  .map(({ position, axis, side, distance }) => ({
    listener: { position, heading: axis.heading },
    // `+ 0` turns `-0` into `0`, so the offset along the other axis is exactly zero.
    point: { x: position.x + side * distance * axis.x + 0, y: position.y + side * distance * axis.y + 0 },
  }));

// core-sdk Property 12: no channel inversion
test('pan is positive on the right, negative on the left, and exactly 0 straight ahead or behind', () => {
  fc.assert(
    fc.property(fc.oneof(listenerAndPointArb, aheadOrBehindArb), ({ listener, point }) => {
      const { bearing, pan } = spatialize(listener, point, 0);
      // The pan must agree with the public relative bearing, in its documented range.
      expect(bearing).toBe(relativeBearing(listener, point));
      expect(bearing).toBeGreaterThan(-Math.PI);
      expect(bearing).toBeLessThanOrEqual(Math.PI);

      if (bearing === 0 || bearing === Math.PI) expect(pan).toBe(0);
      else if (bearing > 0) expect(pan).toBeGreaterThan(0);
      else expect(pan).toBeLessThan(0);
    }),
  );
});

interface RigidMotion {
  readonly rotation: number; // radians, about the world origin
  readonly translation: Vec2; // meters, applied after the rotation
}

const rigidMotionArb: fc.Arbitrary<RigidMotion> = fc.record({
  rotation: finiteIn(-Math.PI, Math.PI),
  // Up to 1000 m in any direction.
  translation: fc
    .tuple(finiteIn(0, 1000), finiteIn(-Math.PI, Math.PI))
    .map(([length, direction]) => ({ x: length * Math.cos(direction) + 0, y: length * Math.sin(direction) + 0 })),
});

const moveBy =
  ({ rotation, translation }: RigidMotion) =>
  (p: Vec2): Vec2 => {
    const c = Math.cos(rotation);
    const s = Math.sin(rotation);
    return { x: c * p.x - s * p.y + translation.x + 0, y: s * p.x + c * p.y + translation.y + 0 };
  };

// core-sdk Property 13: rigid-motion invariance
test('moving the scene and the listener together keeps distances, bearings, gains, and first hits', () => {
  const rigidCaseArb = sceneArb.chain((scene) =>
    fc.record({
      scene: fc.constant(scene),
      listener: listenerIn(scene.bounds),
      extra: pointIn(scene.bounds),
      walls: wallCountArb,
      // A fan, so that the ray angles can rotate with the scene.
      options: fc.tuple(probeOptionsArb, fanArb).map(([options, fan]) => ({ ...options, fan })),
      motion: rigidMotionArb,
    }),
  );

  fc.assert(
    fc.property(rigidCaseArb, ({ scene, listener, extra, walls, options, motion }) => {
      const move = moveBy(motion);
      // Used directly, without parseScene: the moved scene may leave the original bounds.
      const movedScene: Scene = {
        version: 1,
        bounds: scene.bounds,
        walls: scene.walls.map((w) => ({ ...w, a: move(w.a), b: move(w.b) })),
        emitters: scene.emitters.map((e) => ({ ...e, position: move(e.position) })),
      };
      const movedListener: Listener = {
        position: move(listener.position),
        heading: normalizeAngle(listener.heading + motion.rotation),
      };

      // Default tuning: generated tunings can make the gain arbitrarily steep in distance, which
      // would turn sub-picometer rounding into gain differences above the 1e-9 tolerance.
      for (const point of [...scene.emitters.map((e) => e.position), extra]) {
        const before = spatialize(listener, point, walls);
        const after = spatialize(movedListener, move(point), walls);
        expect(Math.abs(after.distance - before.distance)).toBeLessThanOrEqual(1e-6);
        expect(Math.abs(after.gain - before.gain)).toBeLessThanOrEqual(1e-9);
        // Closer than 1 mm the bearing is ill-conditioned, so it is not compared.
        if (before.distance >= 1e-3) expect(angleGap(after.bearing, before.bearing)).toBeLessThanOrEqual(1e-6);
      }

      const before = probe(scene, listener.position, options);
      const after = probe(movedScene, movedListener.position, {
        ...options,
        fan: { ...options.fan, heading: options.fan.heading + motion.rotation },
      });
      before.rays.forEach((ray, i) => {
        // Rays the Property 4 oracle calls ill-conditioned (near an endpoint or parallel) are skipped.
        const d = { x: Math.cos(ray.angle), y: Math.sin(ray.angle) };
        const nearest = nearestCandidate(oracleCandidates(scene.walls, listener.position, d, options.maxDistance));
        if (nearest !== undefined && isIllConditioned(nearest)) return;

        const moved = after.rays[i]?.hit;
        if (ray.hit === null) {
          expect(moved, `ray ${i} misses before the motion`).toBeNull();
          return;
        }
        expect(moved, `ray ${i} hits ${ray.hit.wallId} at ${ray.hit.distance} m before the motion`).toBeTruthy();
        expect(Math.abs((moved?.distance ?? Number.NaN) - ray.hit.distance)).toBeLessThanOrEqual(1e-6);
      });
    }),
  );
});
