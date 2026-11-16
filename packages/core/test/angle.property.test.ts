import fc from 'fast-check';
import { expect, test } from 'vitest';
import { normalizeAngle } from '../src/index.js';

const TWO_PI = 2 * Math.PI;

const angles = fc.oneof(
  fc.double({ noNaN: true, noDefaultInfinity: true }),
  fc.double({ min: -100, max: 100, noNaN: true }),
  fc.constantFrom(0, Math.PI, -Math.PI, 3 * Math.PI, -3 * Math.PI),
);

// core-sdk Property 1: angle normalization
test('normalizeAngle lands in (-PI, PI] and differs from its input by whole turns', () => {
  fc.assert(
    fc.property(angles, (x) => {
      const r = normalizeAngle(x);
      expect(r).toBeGreaterThan(-Math.PI);
      expect(r).toBeLessThanOrEqual(Math.PI);
      expect(Object.is(r, -0)).toBe(false);

      // Distance from (x - r) to the nearest whole multiple of TWO_PI. `%` avoids the
      // overflow that `turns * TWO_PI` can hit near Number.MAX_VALUE.
      const rest = Math.abs((x - r) % TWO_PI);
      const tolerance = 8 * Number.EPSILON * (Math.abs(x) + Math.PI);
      expect(Math.min(rest, TWO_PI - rest)).toBeLessThanOrEqual(tolerance);
    }),
  );
});
