/**
 * Variant pools played in shuffle order (R13.2): never the same variant twice in a row, with a
 * small random pitch offset and a downward-only level offset. The RNG is the audio one, never the
 * simulation's (R13.10).
 */
import { createRng } from './rng';

export interface Pool {
  /** Number of variants, at least 1. */
  readonly variants: number;
  /** Pitch offset range, as a fraction (0.03 is +/-3 %). */
  readonly pitchPercent: number;
}

export interface Pick {
  /** Integer in `[0, variants)`. */
  readonly variant: number;
  /** Uniform in `[1 - p, 1 + p]`. */
  readonly pitchFactor: number;
  /** `10 ** (-u * 1.5 / 20)` with `u` in `[0, 1]`: at most 1.5 dB down, never above 1. */
  readonly levelFactor: number;
}

export interface VariantPicker {
  next(pool: string): Pick;
}

/** The variant picker seed of EchoCrypt. */
export const VARIANT_SEED = 0xec40;

export function createVariantPicker(seed: number, pools: Readonly<Record<string, Pool>>): VariantPicker {
  const rng = createRng(seed);
  const last = new Map<string, number>();
  return {
    next(id) {
      const pool = pools[id] ?? { variants: 1, pitchPercent: 0 };
      const count = Math.max(1, Math.floor(pool.variants));
      let variant = 0;
      if (count > 1) {
        const previous = last.get(id);
        if (previous === undefined) variant = Math.min(count - 1, Math.floor(rng() * count));
        else {
          // Uniform among the variants other than the previous one.
          const k = Math.min(count - 2, Math.floor(rng() * (count - 1)));
          variant = k >= previous ? k + 1 : k;
        }
      }
      last.set(id, variant);
      const pitchFactor = 1 + pool.pitchPercent * (2 * rng() - 1);
      const levelFactor = 10 ** (-rng() * 1.5 / 20);
      return { variant, pitchFactor, levelFactor };
    },
  };
}
