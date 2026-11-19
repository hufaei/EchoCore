import { describe, expect, test } from 'vitest';
import { VARIANT_PICKER_SEED } from '../src/config.js';
import { SOUNDS } from '../src/synth/recipes.js';
import type { SoundId } from '../src/synth/recipes.js';
import { createVariantPicker } from '../src/variants.js';
import type { VariantPick } from '../src/variants.js';

const SOUND_IDS = Object.keys(SOUNDS) as SoundId[];
const PICKS_PER_POOL = 1000;
const MIN_LEVEL = 10 ** (-1.5 / 20);

/** `count` picks of every sound, interleaved, so that one pool's state cannot leak into another's. */
function pickAll(seed: number, count: number): Map<SoundId, VariantPick[]> {
  const picker = createVariantPicker(seed);
  const picks = new Map<SoundId, VariantPick[]>(SOUND_IDS.map((id) => [id, []]));
  for (let i = 0; i < count; i++) {
    for (const id of SOUND_IDS) picks.get(id)!.push(picker.next(id));
  }
  return picks;
}

describe('createVariantPicker', () => {
  // Computed on first use, so a failing picker fails the tests rather than test collection.
  let cached: Map<SoundId, VariantPick[]> | undefined;
  const picks = { get: (id: SoundId) => (cached ??= pickAll(VARIANT_PICKER_SEED, PICKS_PER_POOL)).get(id) };

  test.each(SOUND_IDS)('%s: no variant twice in a row, and every variant appears', (id) => {
    const { variants } = SOUNDS[id];
    const chosen = picks.get(id)!.map((p) => p.variant);
    for (const v of chosen) {
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(variants);
    }
    if (variants > 1) {
      for (let i = 1; i < chosen.length; i++) expect(chosen[i], `pick ${i}`).not.toBe(chosen[i - 1]);
    }
    expect(new Set(chosen).size).toBe(variants);
  });

  // Level offsets only ever cut (at most 1.5 dB), so they cannot push a gain above its level.
  test.each(SOUND_IDS)('%s: levelFactor in [10^(-1.5/20), 1] and pitchFactor within the pool percent', (id) => {
    const p = SOUNDS[id].pitchOffset;
    for (const { levelFactor, pitchFactor } of picks.get(id)!) {
      expect(levelFactor).toBeGreaterThanOrEqual(MIN_LEVEL);
      expect(levelFactor).toBeLessThanOrEqual(1);
      expect(pitchFactor).toBeGreaterThanOrEqual(1 - p);
      expect(pitchFactor).toBeLessThanOrEqual(1 + p);
    }
  });

  // The design's "none" randomization: rare sounds (start, error, loops) play unchanged, and the
  // loops must keep exactly the level and pitch the beacon cue sets.
  test.each(SOUND_IDS.filter((id) => SOUNDS[id].variants === 1))('%s: one variant, so no pitch or level offset', (id) => {
    for (const pick of picks.get(id)!) expect(pick).toEqual({ variant: 0, pitchFactor: 1, levelFactor: 1 });
  });

  test('the same seed gives the same sequence', () => {
    expect(pickAll(VARIANT_PICKER_SEED, 50)).toEqual(pickAll(VARIANT_PICKER_SEED, 50));
    expect(pickAll(7, 50)).toEqual(pickAll(7, 50));
  });
});
