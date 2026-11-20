import { createRng } from './rng.js';
import { SOUNDS } from './synth/recipes.js';
import type { SoundId } from './synth/recipes.js';

/** Largest random level cut, in dB. */
const LEVEL_RANGE_DB = 1.5;

/** One play of a sound: which variant, and its random pitch and level offsets. */
export interface VariantPick {
  /** Variant index in `[0, SOUNDS[sound].variants)`. */
  readonly variant: number;
  /** Playback-rate factor in `[1 - p, 1 + p]`, with `p = SOUNDS[sound].pitchOffset`. */
  readonly pitchFactor: number;
  /** Linear gain factor in `[10 ** (-1.5 / 20), 1]`: at most 1.5 dB down, never up. */
  readonly levelFactor: number;
}

/** Picks variants in shuffle order per sound: never the previous variant twice in a row. */
export interface VariantPicker {
  next(sound: SoundId): VariantPick;
}

/**
 * Creates a variant picker with its own seeded random source.
 *
 * @param seed - The app uses `VARIANT_PICKER_SEED`; the same seed gives the same sequence.
 */
export function createVariantPicker(seed: number): VariantPicker {
  const rng = createRng(seed);
  const previous = new Map<SoundId, number>();
  return {
    next(sound) {
      const { variants, pitchOffset } = SOUNDS[sound];
      // In the sound table, exactly the one-variant sounds (start, error, loops) have no randomization.
      if (variants <= 1) return { variant: 0, pitchFactor: 1, levelFactor: 1 };
      const last = previous.get(sound);
      let variant: number;
      if (last === undefined) variant = Math.floor(rng() * variants);
      else {
        // Uniform over the other variants: draw from n - 1 slots and skip the previous one.
        variant = Math.floor(rng() * (variants - 1));
        if (variant >= last) variant++;
      }
      previous.set(sound, variant);
      const pitchFactor = 1 - pitchOffset + rng() * 2 * pitchOffset;
      const levelFactor = 10 ** ((-rng() * LEVEL_RANGE_DB) / 20);
      return { variant, pitchFactor, levelFactor };
    },
  };
}
