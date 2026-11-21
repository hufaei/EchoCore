import { describe, expect, test } from 'vitest';
import { hashSeed } from '../src/rng.js';
import { SOUNDS, recipeFor } from '../src/synth/recipes.js';
import type { Recipe, SoundId, SoundInfo, StruckNoise, StruckVoice } from '../src/synth/recipes.js';

// The design's sound table: variants, randomization (pitch percent), bus, and level per sound.
const SOUND_TABLE: Readonly<Record<SoundId, SoundInfo>> = {
  ping: { variants: 3, pitchOffset: 0.01, bus: 'sonar', level: 0.35 },
  echo: { variants: 4, pitchOffset: 0.01, bus: 'sonar', level: 0.7 },
  sweepStart: { variants: 3, pitchOffset: 0.01, bus: 'sonar', level: 0.3 },
  step: { variants: 4, pitchOffset: 0.03, bus: 'ui', level: 0.25 },
  bump: { variants: 3, pitchOffset: 0.03, bus: 'ui', level: 0.5 },
  uiTick: { variants: 3, pitchOffset: 0.01, bus: 'ui', level: 0.2 },
  toggleOn: { variants: 3, pitchOffset: 0.01, bus: 'ui', level: 0.3 },
  toggleOff: { variants: 3, pitchOffset: 0.01, bus: 'ui', level: 0.3 },
  whereAmI: { variants: 3, pitchOffset: 0.01, bus: 'ui', level: 0.3 },
  landmark: { variants: 3, pitchOffset: 0.01, bus: 'beacon', level: 0.45 },
  start: { variants: 1, pitchOffset: 0, bus: 'ui', level: 0.25 },
  error: { variants: 1, pitchOffset: 0, bus: 'ui', level: 0.3 },
  beaconEnter: { variants: 3, pitchOffset: 0.01, bus: 'beacon', level: 0.4 },
  beaconExit: { variants: 3, pitchOffset: 0.01, bus: 'beacon', level: 0.35 },
  loopExit: { variants: 1, pitchOffset: 0, bus: 'beacon', level: 0.5 },
  loopEscalator: { variants: 1, pitchOffset: 0, bus: 'beacon', level: 0.6 },
  loopHazard: { variants: 1, pitchOffset: 0, bus: 'beacon', level: 0.45 },
};

const SOUND_IDS = Object.keys(SOUND_TABLE) as SoundId[];
const LOOP_IDS: readonly SoundId[] = ['loopExit', 'loopEscalator', 'loopHazard'];
const MIN_ATTACK_SECONDS = 0.002;
// The renderer's closing linear fade (END_FADE_SECONDS in src/synth/render.ts); it lengthens any
// struck envelope shorter than attack + fade, so such a recipe would not describe what plays.
const END_FADE_SECONDS = 0.005;
// Rounding slack for summed offsets such as 0.16 + 0.34; far below one 48 kHz sample (2e-5 s).
const TIME_SLACK_SECONDS = 1e-9;

/** Every `(sound, variant)` the renderer will ask for. */
const ALL_VARIANTS = SOUND_IDS.flatMap((sound) =>
  Array.from({ length: SOUND_TABLE[sound].variants }, (_, variant) => ({ sound, variant })),
);

/** A recipe without its seed and its voice pitches: what must differ between variants of a pool. */
const timbreOf = (recipe: Recipe) => ({
  ...recipe,
  seed: undefined,
  voices: recipe.voices.map((voice) => ({
    ...voice,
    frequencyHz: undefined,
    glide: voice.sustain || voice.glide === undefined ? undefined : { ...voice.glide, toHz: undefined },
  })),
});

describe('SOUNDS', () => {
  test('matches the sound table: variants, pitch offset, bus, and level of every sound', () => {
    expect(SOUNDS).toEqual(SOUND_TABLE);
  });
});

describe('recipeFor', () => {
  test.each(ALL_VARIANTS)('$sound variant $variant: struck parts attack in at least 2 ms; one-shots end inside the buffer', ({ sound, variant }) => {
    const recipe = recipeFor(sound, variant);
    expect(recipe.loop).toBe(LOOP_IDS.includes(sound));
    const parts = [...recipe.voices, ...(recipe.noise === undefined ? [] : [recipe.noise])];
    expect(parts.length).toBeGreaterThan(0);
    parts.forEach((part, i) => {
      if (part.sustain) {
        // Only a loop can hold a part that never decays.
        expect(recipe.loop, `part ${i} is sustained`).toBe(true);
        return;
      }
      expect(part.envelope.attackSeconds, `part ${i} attack`).toBeGreaterThanOrEqual(MIN_ATTACK_SECONDS);
      // A one-shot cut before its parts reach silence ends in a click (R15.4).
      if (!recipe.loop) {
        expect(part.startSeconds + part.envelope.durationSeconds, `part ${i} end`).toBeLessThanOrEqual(
          recipe.durationSeconds + TIME_SLACK_SECONDS,
        );
      }
    });
  });

  test.each(ALL_VARIANTS)('$sound variant $variant: no struck envelope is shorter than its attack plus the end fade', ({ sound, variant }) => {
    const recipe = recipeFor(sound, variant);
    const parts = [...recipe.voices, ...(recipe.noise === undefined ? [] : [recipe.noise])];
    parts.forEach((part, i) => {
      if (part.sustain) return;
      expect(part.envelope.durationSeconds, `part ${i} duration`).toBeGreaterThanOrEqual(
        part.envelope.attackSeconds + END_FADE_SECONDS - TIME_SLACK_SECONDS,
      );
    });
  });

  test.each(LOOP_IDS)('%s: struck parts start inside the loop and last at most one loop; sustained partials and wobbles complete whole cycles; pulses end inside it', (sound) => {
    const recipe = recipeFor(sound, 0);
    const loopSeconds = recipe.durationSeconds;
    // The renderer plays two loop lengths and keeps the second, so a struck tail wraps into the
    // loop start only if the part starts inside the first loop and lasts at most one loop.
    const struckParts = [...recipe.voices, ...(recipe.noise === undefined ? [] : [recipe.noise])].filter(
      (part): part is StruckVoice | StruckNoise => !part.sustain,
    );
    struckParts.forEach((part, i) => {
      expect(part.startSeconds, `struck part ${i} start`).toBeLessThan(loopSeconds);
      expect(part.envelope.durationSeconds, `struck part ${i} duration`).toBeLessThanOrEqual(loopSeconds);
    });
    for (const voice of recipe.voices) {
      if (!voice.sustain) continue;
      for (const partial of voice.partials) {
        const cycles = voice.frequencyHz * partial.ratio * loopSeconds;
        expect(Number.isInteger(cycles), `${voice.frequencyHz} Hz x ${partial.ratio}: ${cycles} cycles`).toBe(true);
      }
      const modulation = voice.modulation;
      if (modulation?.type === 'wobble') {
        const cycles = modulation.rateHz * loopSeconds;
        expect(Number.isInteger(cycles), `wobble ${modulation.rateHz} Hz: ${cycles} cycles`).toBe(true);
      }
      if (modulation?.type === 'pulses') {
        for (const s of modulation.startsSeconds) {
          expect(s).toBeGreaterThanOrEqual(0);
          expect(s + modulation.widthSeconds).toBeLessThanOrEqual(loopSeconds + TIME_SLACK_SECONDS);
        }
      }
    }
  });

  // Variants are different seeds that change partial weights, decay, or noise, never one sound at
  // different pitches (shared rule 1), so they must differ with the seed and pitches set aside.
  test.each(SOUND_IDS.filter((sound) => SOUND_TABLE[sound].variants > 1))('%s: every two variants differ in more than seed and pitch', (sound) => {
    const timbres = Array.from({ length: SOUND_TABLE[sound].variants }, (_, v) => timbreOf(recipeFor(sound, v)));
    for (let a = 0; a < timbres.length; a++) {
      for (let b = a + 1; b < timbres.length; b++) expect(timbres[a], `variants ${a} and ${b}`).not.toEqual(timbres[b]);
    }
  });

  // Every load must render the same buffers.
  test.each(ALL_VARIANTS)('$sound variant $variant: deterministic, seeded with hashSeed(sound) + variant', ({ sound, variant }) => {
    const recipe = recipeFor(sound, variant);
    expect(recipeFor(sound, variant)).toEqual(recipe);
    expect(recipe.seed).toBe(hashSeed(sound) + variant);
  });

  test.each(SOUND_IDS)('%s: a variant outside [0, variants) is a RangeError', (sound) => {
    expect(() => recipeFor(sound, -1)).toThrow(RangeError);
    expect(() => recipeFor(sound, SOUND_TABLE[sound].variants)).toThrow(RangeError);
  });
});
