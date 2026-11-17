import fc from 'fast-check';
import { expect, test } from 'vitest';
import { listenerOrientation, toAudioPosition } from '../src/audio-space.js';
import type { Vec3 } from '../src/audio-space.js';
import { spatialize } from '../src/index.js';
import { boundsArb, freePointNear, headingArb, pointIn } from './arbitraries.js';

// Written here rather than imported, so the check stays independent of the adapter's math.
const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: Vec3, b: Vec3): Vec3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});

const TWO_PI = 2 * Math.PI;

// Headings in [-PI, PI] and a few whole turns away, per the shared generator rules.
const anyHeadingArb = fc
  .tuple(headingArb, fc.integer({ min: -3, max: 3 }))
  .map(([h, turns]) => h + turns * TWO_PI + 0);

const caseArb = boundsArb.chain((bounds) =>
  fc.record({
    position: pointIn(bounds),
    heading: anyHeadingArb,
    point: fc.oneof(pointIn(bounds), freePointNear(bounds)),
  }),
);

// Filter tolerances. Both sides see the same offset `v = p - L`, and `dot(v, right) / |v|` and
// `pan` are both `sin(bearing)`, computed two ways. For offsets well above the subnormal range,
// their relative rounding differs by about 1e-14 at most (bearing error for headings up to 7 * PI
// in magnitude from the normalization and `atan2`, plus a few ulps from `sin`, `cos`, and the dot
// product), so the signs can only disagree when |sin(bearing)| is that small. Requiring
// |sin(bearing)| >= 1e-9 leaves a margin of 1e5 and excludes bearings at 0 and PI, where the pan
// is 0 by definition (this includes a point at the listener, whose bearing is 0).
const MIN_ABS_SIN_BEARING = 1e-9;

// The relative bound above fails for subnormal offsets: the products in the dot product can
// underflow to 0 while `pan` stays nonzero. Example: listener (0, 0), heading 0.3, point
// (Number.MIN_VALUE, 0) gives pan = -0.2955 but a dot product of 0. That is a floating-point
// limit, not a side inversion, so the design excludes points closer than 1e-150 m.
const MIN_DISTANCE_METERS = 1e-150;

// core-sdk Property 14: audio boundary keeps sides
test('the audio-space offset of a point is on the same side of the audio right vector as the pan says', () => {
  fc.assert(
    fc.property(caseArb, ({ position, heading, point }) => {
      const cue = spatialize({ position, heading }, point, 0);
      fc.pre(cue.distance >= MIN_DISTANCE_METERS);
      fc.pre(Math.abs(Math.sin(cue.bearing)) >= MIN_ABS_SIN_BEARING);

      const { forward, up } = listenerOrientation(heading);
      const v = sub(toAudioPosition(point), toAudioPosition(position));
      expect(Math.sign(dot(v, cross(forward, up)))).toBe(Math.sign(cue.pan));
    }),
  );
});
