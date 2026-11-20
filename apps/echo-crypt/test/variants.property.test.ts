import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { POOLS } from '../src/synth/recipes';
import { createVariantPicker } from '../src/variants';
import type { Pick, Pool } from '../src/variants';

/** The lowest level factor: 1.5 dB down. */
const MIN_LEVEL_FACTOR = 10 ** (-1.5 / 20);

const poolArb: fc.Arbitrary<Pool> = fc.record({
  variants: fc.integer({ min: 1, max: 4 }),
  pitchPercent: fc.oneof(fc.constantFrom(0, 0.01, 0.03), fc.double({ min: 0, max: 0.1, noNaN: true })),
});

/** Generated pools next to every pool of `RECIPES`, and a pick sequence over all of their ids. */
const scenarioArb = fc
  .array(poolArb, { minLength: 1, maxLength: 6 })
  .chain((generated) => {
    const pools: Record<string, Pool> = { ...POOLS };
    generated.forEach((pool, i) => { pools[`generated-${i}`] = pool; });
    const ids = Object.keys(pools);
    return fc.record({
      pools: fc.constant(pools),
      sequence: fc.array(fc.constantFrom(...ids), { maxLength: 500 }),
    });
  });

describe('createVariantPicker', () => {
  // echo-crypt Property 8: the variant picker never plays a variant twice in a row
  it('never repeats a variant of a multi-variant pool, stays in range, and is reproducible from its seed', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 0xffffffff }), scenarioArb, (seed, { pools, sequence }) => {
        const picker = createVariantPicker(seed, pools);
        const picks: Pick[] = [];
        const last = new Map<string, number>();
        for (const id of sequence) {
          const pool = pools[id]!;
          const pick = picker.next(id);
          picks.push(pick);
          if (pool.variants >= 2) expect(pick.variant, `repeat in ${id}`).not.toBe(last.get(id));
          last.set(id, pick.variant);
          expect(Number.isInteger(pick.variant) && pick.variant >= 0 && pick.variant < pool.variants, `variant ${pick.variant} of ${id}`).toBe(true);
          // One rounding step of `1 + x` is allowed on top of the pool's percent.
          expect(Math.abs(pick.pitchFactor - 1)).toBeLessThanOrEqual(pool.pitchPercent + Number.EPSILON);
          expect(pick.levelFactor).toBeGreaterThanOrEqual(MIN_LEVEL_FACTOR);
          expect(pick.levelFactor).toBeLessThanOrEqual(1);
        }
        const again = createVariantPicker(seed, pools);
        expect(sequence.map((id) => again.next(id))).toEqual(picks);
      }),
    );
  });
});
