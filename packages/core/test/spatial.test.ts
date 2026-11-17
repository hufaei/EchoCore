import { describe, expect, test } from 'vitest';
import { DEFAULT_TUNING, createTuning, spatialize } from '../src/index.js';
import type { Listener, Tuning, Vec2 } from '../src/index.js';

const p = (x: number, y: number): Vec2 => ({ x, y });

/** Calls `createTuning` and returns what it threw, failing if it did not throw a RangeError. */
function rangeErrorFrom(overrides: Partial<Tuning>): RangeError {
  let thrown: unknown;
  try {
    createTuning(overrides);
  } catch (error) {
    thrown = error;
  }
  expect(thrown, `createTuning(${String(JSON.stringify(overrides))}) should throw`).toBeInstanceOf(RangeError);
  return thrown as RangeError;
}

// Every Tuning field, listed from the design rather than read from DEFAULT_TUNING; the Record
// type makes the compiler reject a missing or unknown field.
const FIELD_SET: Record<keyof Tuning, true> = {
  maxGain: true,
  refDistance: true,
  rolloff: true,
  wallGain: true,
  maxLowpassHz: true,
  minLowpassHz: true,
  wallLowpassFactor: true,
  rearLowpassFactor: true,
  delayPerMeter: true,
  maxDelaySeconds: true,
  pitchNear: true,
  pitchFar: true,
  pitchDistance: true,
};
const FIELDS = Object.keys(FIELD_SET) as (keyof Tuning)[];

describe('createTuning', () => {
  // Values just outside each range in the Tuning TSDoc. Cross-field limits use the defaults
  // (maxLowpassHz 20000, minLowpassHz 300, pitchNear 1.5, pitchFar 0.75) and are listed below.
  test.each<[keyof Tuning, number]>([
    ['maxGain', -Number.MIN_VALUE],
    ['maxGain', 1 + Number.EPSILON],
    ['refDistance', 0],
    ['refDistance', -1],
    ['rolloff', -Number.MIN_VALUE],
    ['wallGain', -Number.MIN_VALUE],
    ['wallGain', 1 + Number.EPSILON],
    ['maxLowpassHz', 0],
    ['maxLowpassHz', -1],
    ['minLowpassHz', 0],
    ['minLowpassHz', -1],
    ['wallLowpassFactor', 0],
    ['wallLowpassFactor', 1 + Number.EPSILON],
    ['rearLowpassFactor', 0],
    ['rearLowpassFactor', 1 + Number.EPSILON],
    ['delayPerMeter', -Number.MIN_VALUE],
    ['maxDelaySeconds', -Number.MIN_VALUE],
    ['pitchNear', 0],
    ['pitchFar', 0],
    ['pitchDistance', 0],
  ])('rejects %s = %s with a RangeError naming the field', (field, value) => {
    expect(rangeErrorFrom({ [field]: value }).message).toContain(field);
  });

  test.each(FIELDS)('rejects a non-finite %s with a RangeError naming the field', (field) => {
    for (const value of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(rangeErrorFrom({ [field]: value }).message).toContain(field);
    }
  });

  // Either field of the violated pair may be named; the spec does not say which.
  test.each<[string, Partial<Tuning>, readonly string[]]>([
    ['minLowpassHz above the default maxLowpassHz', { minLowpassHz: 20001 }, ['minLowpassHz', 'maxLowpassHz']],
    ['maxLowpassHz below the default minLowpassHz', { maxLowpassHz: 299 }, ['minLowpassHz', 'maxLowpassHz']],
    ['minLowpassHz above maxLowpassHz, both given', { maxLowpassHz: 1000, minLowpassHz: 1001 }, ['minLowpassHz', 'maxLowpassHz']],
    ['pitchFar above the default pitchNear', { pitchFar: 1.6 }, ['pitchFar', 'pitchNear']],
    ['pitchNear below the default pitchFar', { pitchNear: 0.7 }, ['pitchFar', 'pitchNear']],
    ['pitchFar above pitchNear, both given', { pitchNear: 1, pitchFar: 1.01 }, ['pitchFar', 'pitchNear']],
  ])('rejects %s', (_name, overrides, fields) => {
    const { message } = rangeErrorFrom(overrides);
    expect(fields.some((field) => message.includes(field)), `"${message}" names ${fields.join(' or ')}`).toBe(true);
  });

  // The other side of each boundary above: closed ends of the ranges are accepted.
  test('accepts every inclusive range end', () => {
    const edges: Partial<Tuning> = {
      maxGain: 1,
      rolloff: 0,
      wallGain: 0,
      maxLowpassHz: 1000,
      minLowpassHz: 1000,
      wallLowpassFactor: 1,
      rearLowpassFactor: 1,
      delayPerMeter: 0,
      maxDelaySeconds: 0,
      pitchNear: 1,
      pitchFar: 1,
    };
    expect(createTuning(edges)).toEqual({ ...DEFAULT_TUNING, ...edges });
    expect(createTuning({ maxGain: 0, wallGain: 1 })).toEqual({ ...DEFAULT_TUNING, maxGain: 0, wallGain: 1 });
  });

  // A typo on a hearing-safety field must not leave the default in place unnoticed.
  test('rejects an unknown key with a RangeError naming it', () => {
    const typo: Record<string, number> = { maxgain: 0.5 };
    expect(rangeErrorFrom(typo as Partial<Tuning>).message).toContain('maxgain');
  });

  test('rejects a known key given as undefined instead of keeping the default', () => {
    expect(rangeErrorFrom({ maxGain: undefined }).message).toContain('maxGain');
  });

  test('merges overrides into the defaults and returns a frozen object', () => {
    expect(createTuning()).toEqual(DEFAULT_TUNING);
    const tuning = createTuning({ rolloff: 2 });
    expect(tuning).toEqual({ ...DEFAULT_TUNING, rolloff: 2 });
    expect(Object.isFrozen(tuning)).toBe(true);
    expect(Object.isFrozen(createTuning())).toBe(true);
  });
});

describe('spatialize', () => {
  const listener: Listener = { position: p(10, 10), heading: 0 };

  // Pins the design formulas with DEFAULT_TUNING; the properties only bound and order them.
  test.each([
    // d = 5, one wall: 0.8 * (1 / 5) * 0.4; 20000 * 0.2; 5 * 0.03; 1.5 - 0.75 * (5 / 20).
    { name: 'a point 5 m ahead behind one wall', point: p(15, 10), walls: 1, gain: 0.064, lowpassHz: 4000, delaySeconds: 0.15, pitchRatio: 1.3125 },
    // Inside refDistance the gain is maxGain; delay and pitch still follow the distance.
    { name: 'a point 0.5 m ahead in the open', point: p(10.5, 10), walls: 0, gain: 0.8, lowpassHz: 20000, delaySeconds: 0.015, pitchRatio: 1.48125 },
    // Far away: delay caps at maxDelaySeconds, pitch at pitchFar, three walls floor the cutoff.
    { name: 'a point 100 m ahead behind three walls', point: p(110, 10), walls: 3, gain: 0.8 * 0.01 * 0.064, lowpassHz: 300, delaySeconds: 1.2, pitchRatio: 0.75 },
  ])('maps $name as the design formulas say', ({ point, walls, gain, lowpassHz, delaySeconds, pitchRatio }) => {
    const cue = spatialize(listener, point, walls);
    expect(cue.gain).toBeCloseTo(gain, 12);
    expect(cue.lowpassHz).toBeCloseTo(lowpassHz, 6);
    expect(cue.delaySeconds).toBeCloseTo(delaySeconds, 12);
    expect(cue.pitchRatio).toBeCloseTo(pitchRatio, 12);
  });

  // Regression: `1 - 1e17` rounds to `-1e17`, so the interpolation alone gave 0, below pitchFar.
  test('pitch never drops below pitchFar for an extreme pitchNear / pitchFar ratio', () => {
    const tuning = createTuning({ pitchNear: 1e17, pitchFar: 1 });
    expect(spatialize(listener, p(10 + 2 * tuning.pitchDistance, 10), 0, tuning).pitchRatio).toBe(1);
  });

  // The world convention: y grows south, so north is heading -PI / 2 and east is on the right.
  test('facing north, an emitter to the east is on the right', () => {
    const cue = spatialize({ position: p(10, 10), heading: -Math.PI / 2 }, p(15, 10), 0);
    expect(cue.distance).toBe(5);
    expect(cue.bearing).toBeCloseTo(Math.PI / 2, 12);
    expect(cue.pan).toBeCloseTo(1, 12);
  });

  test('pan is exactly 0 for a point exactly ahead and exactly behind', () => {
    const ahead = spatialize(listener, p(20, 10), 0);
    const behind = spatialize(listener, p(0, 10), 0);
    expect(ahead.bearing).toBe(0);
    expect(ahead.pan).toBe(0);
    expect(behind.bearing).toBe(Math.PI);
    expect(behind.pan).toBe(0);
  });

  // R7.6: behind is |bearing| > PI / 2; mirroring across the listener's side axis keeps the distance.
  test.each([0, 1])('a point behind has a lower cutoff than its mirror ahead (%i walls)', (walls) => {
    const ahead = spatialize(listener, p(13, 14), walls);
    const behind = spatialize(listener, p(7, 14), walls);
    expect(behind.distance).toBe(ahead.distance);
    expect(behind.lowpassHz).toBeLessThan(ahead.lowpassHz);
    expect(behind.lowpassHz).toBeCloseTo(ahead.lowpassHz * DEFAULT_TUNING.rearLowpassFactor, 6);
    // Rear dulling changes only the cutoff, not the loudness.
    expect(behind.gain).toBe(ahead.gain);
  });

  test('a point exactly to the side is not dulled', () => {
    const side = spatialize(listener, p(10, 15), 0);
    expect(side.bearing).toBe(Math.PI / 2);
    expect(side.lowpassHz).toBe(DEFAULT_TUNING.maxLowpassHz);
  });

  test.each([-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    'rejects occludingWalls = %s with a RangeError',
    (walls) => {
      expect(() => spatialize(listener, p(15, 10), walls)).toThrow(RangeError);
    },
  );

  // "A point is not finite" is read as either point: the emitter's or the listener's position.
  test('rejects a non-finite point or listener position with a RangeError', () => {
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      for (const point of [p(bad, 10), p(10, bad)]) {
        expect(() => spatialize(listener, point, 0)).toThrow(RangeError);
        expect(() => spatialize({ position: point, heading: 0 }, p(15, 10), 0)).toThrow(RangeError);
      }
    }
  });

  // At the listener position the bearing is 0 without using the heading, so this case needs its own check.
  test('rejects a non-finite heading even for a point at the listener position', () => {
    for (const heading of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(() => spatialize({ position: p(10, 10), heading }, p(10, 10), 0)).toThrow(RangeError);
    }
  });
});
