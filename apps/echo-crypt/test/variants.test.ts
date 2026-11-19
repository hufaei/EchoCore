import { describe, expect, it } from 'vitest';
import { POOLS } from '../src/synth/recipes';
import { createVariantPicker, VARIANT_SEED } from '../src/variants';

describe('createVariantPicker', () => {
  it.each(Object.entries(POOLS).filter(([, pool]) => pool.variants > 1))(
    'plays every variant of %s over 1000 picks, never one twice in a row',
    (id, pool) => {
      const picker = createVariantPicker(VARIANT_SEED, POOLS);
      const seen = new Set<number>();
      let previous = -1;
      for (let i = 0; i < 1000; i++) {
        const { variant } = picker.next(id);
        expect(variant).not.toBe(previous);
        seen.add(variant);
        previous = variant;
      }
      expect([...seen].sort()).toEqual(Array.from({ length: pool.variants }, (_, v) => v));
    },
  );

  it('plays an unknown pool as one variant with no pitch offset', () => {
    const picker = createVariantPicker(VARIANT_SEED, POOLS);
    for (let i = 0; i < 3; i++) {
      const pick = picker.next('no-such-sound');
      expect(pick.variant).toBe(0);
      expect(pick.pitchFactor).toBe(1);
    }
  });
});
