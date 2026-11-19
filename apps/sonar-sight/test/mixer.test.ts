import { describe, expect, test } from 'vitest';
import { DUCK } from '../src/config.js';
import { composeGain, duckFactor } from '../src/mixer.js';

// Property 8 (gains.property.test.ts) covers arbitrary factors; these pin the two clamping rules.
describe('composeGain', () => {
  test('a NaN factor counts as 0, so a broken input silences the voice', () => {
    expect(composeGain(0.5, NaN)).toBe(0);
  });

  test('a factor above 1 is clamped to 1 and cannot boost the others', () => {
    expect(composeGain(2, 0.5)).toBe(0.5);
  });
});

// The duck depth and times are tuned in the listening pass, so the expectations use DUCK;
// the shape (ramp in, hold, ramp out, then no duck) is the contract.
describe('duckFactor', () => {
  const snapshot = { startSeconds: 10, endSeconds: 11 } as const;
  const halfway = 1 - (1 - DUCK.factor) / 2;
  const recovered = snapshot.endSeconds + DUCK.outSeconds;

  test('without a snapshot the beacons are not ducked', () => {
    expect(duckFactor(10.5, null)).toBe(1);
  });

  test('before the snapshot starts, and at its start, the factor is 1', () => {
    expect(duckFactor(9.99, snapshot)).toBe(1);
    expect(duckFactor(snapshot.startSeconds, snapshot)).toBeCloseTo(1, 12);
  });

  test('it ramps linearly down over the ramp-in time', () => {
    expect(duckFactor(snapshot.startSeconds + DUCK.inSeconds / 2, snapshot)).toBeCloseTo(halfway, 12);
  });

  test('it holds the duck factor from the end of the ramp-in to the end of the snapshot', () => {
    expect(duckFactor(snapshot.startSeconds + DUCK.inSeconds, snapshot)).toBeCloseTo(DUCK.factor, 12);
    expect(duckFactor(10.5, snapshot)).toBeCloseTo(DUCK.factor, 12);
    expect(duckFactor(snapshot.endSeconds, snapshot)).toBeCloseTo(DUCK.factor, 12);
  });

  test('it ramps linearly back to 1 over the ramp-out time', () => {
    expect(duckFactor(snapshot.endSeconds + DUCK.outSeconds / 2, snapshot)).toBeCloseTo(halfway, 12);
    expect(duckFactor(recovered, snapshot)).toBeCloseTo(1, 12);
  });

  test('after the ramp-out the factor is exactly 1', () => {
    expect(duckFactor(recovered + 0.01, snapshot)).toBe(1);
    expect(duckFactor(1000, snapshot)).toBe(1);
  });
});

// A snapshot that ends halfway through the ramp-in (a cancelled sweep). The design defines the factor
// as max(down, up); the reference below is written from that definition, not from src/mixer.ts.
describe('duckFactor with a snapshot shorter than the ramp-in', () => {
  const start = 10;
  const short = { startSeconds: start, endSeconds: start + DUCK.inSeconds / 2 } as const; // 10.04 at the current tuning
  const lerp = (from: number, to: number, f: number) => from + (to - from) * Math.min(1, Math.max(0, f));
  const down = (t: number) => lerp(1, DUCK.factor, (t - short.startSeconds) / DUCK.inSeconds);
  const up = (t: number) => lerp(DUCK.factor, 1, (t - short.endSeconds) / DUCK.outSeconds);
  const expected = (t: number) => Math.max(down(t), up(t));

  test('at its end the factor is halfway down: the ramp-in stops where it reached', () => {
    expect(duckFactor(short.endSeconds, short)).toBeCloseTo(1 - (1 - DUCK.factor) * 0.5, 12);
  });

  // 10.02, 10.04, 10.06, 10.1, 10.3, 10.34, 10.4 at the current tuning: ramp-in, the end, the still-falling
  // ramp-in beating the ramp-out, the ramp-out taking over, its end, and after it.
  test.each([
    short.startSeconds + DUCK.inSeconds / 4,
    short.endSeconds,
    short.startSeconds + DUCK.inSeconds * 0.75,
    short.endSeconds + 0.06,
    short.endSeconds + 0.26,
    short.endSeconds + DUCK.outSeconds,
    short.endSeconds + 0.36,
  ])('at %s s it is max(down, up)', (t) => {
    expect(duckFactor(t, short)).toBeCloseTo(expected(t), 12);
  });

  test('it stays inside [DUCK.factor, 1] and is continuous at the snapshot end', () => {
    for (let t = start - 0.1; t <= short.endSeconds + DUCK.outSeconds + 0.1; t += 0.001) {
      const value = duckFactor(t, short);
      expect(value, `at ${t} s`).toBeGreaterThanOrEqual(DUCK.factor);
      expect(value, `at ${t} s`).toBeLessThanOrEqual(1);
    }
    const jump = Math.abs(duckFactor(short.endSeconds + 1e-9, short) - duckFactor(short.endSeconds - 1e-9, short));
    expect(jump).toBeLessThan(1e-6);
  });
});
