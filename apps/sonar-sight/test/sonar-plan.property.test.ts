import fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { clockwiseOffset, planSweep } from '../src/sonar-plan.js';
import { createVariantPicker } from '../src/variants.js';
import { buildingAndListenerArb, pickerSeedArb } from './arbitraries.js';

const TWO_PI = 2 * Math.PI;

/** Difference of two angles reduced to `[-PI, PI)`, for comparing bearings modulo 2 * PI. */
const angleDifference = (a: number, b: number): number => ((((a - b) % TWO_PI) + 3 * Math.PI) % TWO_PI) - Math.PI;

// sonar-sight Property 6: the sweep runs clockwise from the front
describe('sonar-sight Property 6: the sweep runs clockwise from the front', () => {
  test('16 sectors clockwise from 0, evenly timed from 0.2 s, with undelayed echoes from the sector bearing', () => {
    fc.assert(
      fc.property(buildingAndListenerArb, pickerSeedArb, ({ building, listener }, seed) => {
        const { sectors } = planSweep(building, listener, createVariantPicker(seed));
        expect(sectors).toHaveLength(16);

        let previousOffset = -Infinity;
        for (const [j, sector] of sectors.entries()) {
          expect(sector.index).toBe(j);

          const offset = clockwiseOffset(sector.bearing);
          expect(offset).toBeGreaterThanOrEqual(0);
          expect(offset).toBeLessThan(TWO_PI);
          if (j === 0) expect(offset).toBe(0);
          else expect(offset).toBeGreaterThan(previousOffset);
          previousOffset = offset;

          if (j === 0) expect(Math.abs(sector.startOffsetSeconds - 0.2)).toBeLessThanOrEqual(1e-12);
          else {
            const gap = sector.startOffsetSeconds - sectors[j - 1]!.startOffsetSeconds;
            expect(gap).toBeGreaterThan(0);
            expect(Math.abs(gap - 0.125)).toBeLessThanOrEqual(1e-12);
          }

          if (sector.echo === null) continue;
          expect(sector.echo.cue.delaySeconds).toBe(0);
          // Hits closer than 1e-3 m have an ill-conditioned bearing (design, Property 6).
          if (sector.echo.cue.distance >= 1e-3) {
            expect(Math.abs(angleDifference(sector.echo.cue.bearing, sector.bearing))).toBeLessThanOrEqual(1e-6);
          }
        }
      }),
    );
  });
});
