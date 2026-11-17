import fc from 'fast-check';
import { expect, test } from 'vitest';
import { createTuning, normalizeAngle, probe, relativeBearing, spatialize } from '../src/index.js';
import type { Listener, Scene, Vec2, Wall } from '../src/index.js';
import { boundsArb, fanArb, finiteIn, freePointNear, listenerIn, pointIn, probeOptionsArb, sceneArb, tuningOverridesArb } from './arbitraries.js';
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
        freePointNear(bounds),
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

const aheadOrBehindArb: fc.Arbitrary<{ listener: Listener; point: Vec2; expectedBearing: number }> = boundsArb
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
    expectedBearing: side === 1 ? 0 : Math.PI,
  }));

// core-sdk Property 12: no channel inversion
test('pan is positive on the right, negative on the left, and exactly 0 straight ahead or behind', () => {
  const caseArb: fc.Arbitrary<{ listener: Listener; point: Vec2; expectedBearing?: number }> = fc.oneof(
    listenerAndPointArb,
    aheadOrBehindArb,
  );
  fc.assert(
    fc.property(caseArb, ({ listener, point, expectedBearing }) => {
      const { bearing, pan } = spatialize(listener, point, 0);
      // The pan must agree with the public relative bearing, in its documented range.
      expect(bearing).toBe(relativeBearing(listener, point));
      expect(bearing).toBeGreaterThan(-Math.PI);
      expect(bearing).toBeLessThanOrEqual(Math.PI);

      // Exactly ahead or behind must stay exact, or the pan below would never be checked at 0.
      if (expectedBearing !== undefined) {
        expect(bearing).toBe(expectedBearing);
        expect(pan).toBe(0);
      } else if (bearing === 0 || bearing === Math.PI) expect(pan).toBe(0);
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
      // Rounding in the motion can turn a graze into a hit or a miss, so a ray is skipped when the
      // Property 4 oracle calls its nearest candidate ill-conditioned before or after the motion.
      // It can also flip the sign of `t` for a ray that starts on a wall, so a nearest candidate
      // closer than 1e-6 m skips the ray as well.
      const illConditioned = (sceneWalls: readonly Wall[], origin: Vec2, angle: number): boolean => {
        const d = { x: Math.cos(angle), y: Math.sin(angle) };
        const nearest = nearestCandidate(oracleCandidates(sceneWalls, origin, d, options.maxDistance));
        return nearest !== undefined && (isIllConditioned(nearest) || nearest.t < 1e-6);
      };
      before.rays.forEach((ray, i) => {
        const movedRay = after.rays[i];
        if (illConditioned(scene.walls, listener.position, ray.angle)) return;
        if (movedRay !== undefined && illConditioned(movedScene.walls, movedListener.position, movedRay.angle)) return;

        const moved = movedRay?.hit;
        if (ray.hit === null) {
          expect(moved, `ray ${i} misses before the motion`).toBeNull();
          return;
        }
        expect(moved, `ray ${i} hits ${ray.hit.wallId} at ${ray.hit.distance} m before the motion`).toBeTruthy();
        expect(Math.abs((moved?.distance ?? Number.NaN) - ray.hit.distance)).toBeLessThanOrEqual(1e-6);
      });
    }),
    {
      examples: [
        [
          {
            // Regression (seed 1745801148): ray 0 grazes both walls from their shared near end at the
            // listener (|sin| ~ 1e-9, u ~ 0). It misses before the motion and hits at distance 0
            // after it, which only the moved-scene filter excuses.
            scene: {
              version: 1,
              bounds: { width: 12.51928345334626, height: 5.683803074671895 },
              walls: [
                { id: 'w0', a: { x: 12.519283453346238, y: 0 }, b: { x: 1.0651294196270733e-227, y: 8.4e-323 } },
                { id: 'w1', a: { x: 1.1920679467221553e-229, y: 6.029695331076181e-121 }, b: { x: 12.51928345334624, y: 0 } },
              ],
              emitters: [],
            },
            listener: { position: { x: 0, y: 0 }, heading: 0 },
            extra: { x: 0, y: 0 },
            walls: 0,
            options: { rayCount: 2, maxDistance: 0.1, fan: { heading: 0, spread: 2.0000000000000005e-9 } },
            motion: { rotation: 8.536796682996468e-308, translation: { x: 0, y: 0 } },
          },
        ],
        [
          {
            // Regression (seed 724683968, reduced to the wall that matters): the listener sits on
            // wall w within rounding. Ray 0 leaves it and misses before the motion, then hits w at
            // distance ~0 after it; only the on-wall filter excuses it.
            scene: {
              version: 1,
              bounds: { width: 1.000000000000002, height: 1.0000000000000004 },
              walls: [
                { id: 'w', a: { x: 6.532313266579449e-110, y: 1.696605913583133e-283 }, b: { x: 1.5945545870676753e-177, y: 0.01211967782425363 } },
              ],
              emitters: [],
            },
            listener: { position: { x: 0, y: 1.2119677824253629e-8 }, heading: 0 },
            extra: { x: 0, y: 0 },
            walls: 0,
            options: { rayCount: 1, maxDistance: 0.1, fan: { heading: 1.630335921572104, spread: 5e-324 } },
            motion: { rotation: 0, translation: { x: 9.588073174409622e-94, y: 0 } },
          },
        ],
        [
          {
            // Regression (seed 691336591): the listener sits on w0 within rounding. Before the
            // motion ray 0 first hits w1 at 7.7e-6 m; after it the first hit is w0 at ~0 m.
            scene: {
              version: 1,
              bounds: { width: 7.700881634949822, height: 1.0000000000000009 },
              walls: [
                { id: 'w0', a: { x: 9.4e-323, y: 1.9691497930020515e-293 }, b: { x: 1.9412649612801788e-286, y: 0.9999999999999992 } },
                { id: 'w1', a: { x: 5.00367711906628e-289, y: 2.768720933118578e-40 }, b: { x: 7.7008816349498135, y: 1.0000000000000009 } },
              ],
              emitters: [],
            },
            listener: { position: { x: 1.9412649612801825e-292, y: 0.000001000000000000001 }, heading: 0 },
            extra: { x: 0, y: 0 },
            walls: 0,
            options: { rayCount: 1, maxDistance: 0.1, fan: { heading: 0, spread: 5e-324 } },
            motion: { rotation: 0, translation: { x: 3.0125428799127332e-291, y: 0 } },
          },
        ],
      ],
    },
  );
});
