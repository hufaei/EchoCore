import { describe, expect, test } from 'vitest';
import { assertCue } from '../src/audio-engine.js';
import { DEFAULT_TUNING, createAudioEngine, spatialize } from '../src/index.js';
import type { AudioEngineOptions, SpatialCue } from '../src/index.js';

// Node has no AudioContext; options are checked before one is created, so these run without mocks.
describe('createAudioEngine', () => {
  test.each<AudioEngineOptions>([
    { masterGain: -0.1 },
    { masterGain: 1.5 },
    { masterGain: Number.NaN },
    { maxVoices: 0 },
    { maxVoices: 1.5 },
  ])('rejects %o with a RangeError', (options) => {
    expect(() => createAudioEngine(options)).toThrow(RangeError);
  });
});

// R8.9: a hand-built cue must not reach a GainNode above 1 (limiter headroom) or Web Audio as NaN.
describe('assertCue', () => {
  const valid = spatialize({ position: { x: 10, y: 10 }, heading: 0 }, { x: 15, y: 10 }, 1, DEFAULT_TUNING);

  test('accepts a cue from spatialize', () => {
    expect(() => assertCue(valid)).not.toThrow();
  });

  // Pins the inclusive limits of R8.9.
  test.each<[keyof SpatialCue, number]>([
    ['gain', 0],
    ['gain', 1],
    ['delaySeconds', 0],
  ])('accepts boundary value %s = %s', (field, value) => {
    expect(() => assertCue({ ...valid, [field]: value })).not.toThrow();
  });

  test.each<[keyof SpatialCue, number]>([
    ['gain', 1.5],
    ['gain', -0.1],
    ['gain', Number.NaN],
    ['lowpassHz', 0],
    ['lowpassHz', Number.POSITIVE_INFINITY],
    ['pitchRatio', 0],
    ['pitchRatio', Number.NaN],
    ['delaySeconds', -1],
    ['delaySeconds', Number.NaN],
  ])('rejects %s = %s with a RangeError naming the field', (field, value) => {
    let thrown: unknown;
    try {
      assertCue({ ...valid, [field]: value });
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(RangeError);
    expect((thrown as RangeError).message).toContain(`cue.${field}`);
  });
});
