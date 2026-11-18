import { describe, expect, test } from 'vitest';
import { assertCue, assertMasterGain } from '../src/audio-engine.js';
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

// R8.10: the master gain feeds the limiter, so a value above 1 would void its headroom analysis.
// The same check guards `options.masterGain` and `setMasterGain`.
describe('assertMasterGain', () => {
  test.each([0, 0.5, 1])('accepts %s', (gain) => {
    expect(() => assertMasterGain(gain, 'gain')).not.toThrow();
  });

  test.each<unknown>([-0.0001, 1.0001, Number.NaN, Number.POSITIVE_INFINITY, '0.5', undefined])('rejects %s with a RangeError naming the argument', (gain) => {
    expect(() => assertMasterGain(gain, 'setMasterGain gain')).toThrow(/setMasterGain gain/);
    expect(() => assertMasterGain(gain, 'setMasterGain gain')).toThrow(RangeError);
  });
});

// R8.9: a hand-built cue must not reach a GainNode above 1 (limiter headroom) or Web Audio as NaN.
describe('assertCue', () => {
  const valid = spatialize({ position: { x: 10, y: 10 }, heading: 0 }, { x: 15, y: 10 }, 1, DEFAULT_TUNING);

  test('accepts a cue from spatialize', () => {
    expect(() => assertCue(valid)).not.toThrow();
  });

  // Pins the inclusive limits of R8.9, and the largest float32 as the top of the float32 range.
  test.each<[keyof SpatialCue, number]>([
    ['gain', 0],
    ['gain', 1],
    ['delaySeconds', 0],
    ['lowpassHz', 3.4028234663852886e38],
  ])('accepts boundary value %s = %s', (field, value) => {
    expect(() => assertCue({ ...valid, [field]: value })).not.toThrow();
  });

  // `1e39` is a finite double but `Infinity` as a float32, the type Web Audio params hold.
  // The string gain would pass a numeric range comparison through coercion.
  test.each<[keyof SpatialCue, unknown]>([
    ['gain', 1.5],
    ['gain', -0.1],
    ['gain', Number.NaN],
    ['gain', '0.5'],
    ['lowpassHz', 0],
    ['lowpassHz', Number.POSITIVE_INFINITY],
    ['lowpassHz', 1e39],
    ['pitchRatio', 0],
    ['pitchRatio', Number.NaN],
    ['pitchRatio', 1e39],
    ['delaySeconds', -1],
    ['delaySeconds', Number.NaN],
    ['delaySeconds', 1e39],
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
