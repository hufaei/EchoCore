import { describe, expect, it } from 'vitest';
import { parseFlag, parseVolume, STORAGE_KEYS, stepVolume } from '../src/settings';

describe('STORAGE_KEYS', () => {
  it('uses the design keys, so settings saved by an earlier build are read back', () => {
    expect(STORAGE_KEYS).toEqual({
      volume: 'echo-crypt.volume',
      reducedIntensity: 'echo-crypt.reducedIntensity',
      captions: 'echo-crypt.captions',
      progress: 'echo-crypt.progress',
      guideDone: 'echo-crypt.guideDone',
      devSoundSet: 'echo-crypt.dev.soundSet',
    });
  });
});

describe('parseVolume', () => {
  it.each([null, '', '  ', 'abc', '-0.1', '1.2', '.5', '1e-1', '0x1', 'Infinity', 'NaN', '0.5abc'])('falls back to 0.8 for %j', (raw) => {
    expect(parseVolume(raw)).toBe(0.8);
  });

  it.each([
    ['0.73', 0.75],
    ['0', 0],
    ['1', 1],
    ['1.0', 1],
    [' 0.5 ', 0.5],
    ['0.02', 0],
    ['0.98', 1],
  ])('reads %j as %s (trimmed, rounded to 0.05)', (raw, expected) => {
    expect(parseVolume(raw)).toBe(expected);
  });

  it('reads back what the volume slider stores (String(value / 100))', () => {
    for (let value = 0; value <= 100; value += 5) expect(parseVolume(String(value / 100))).toBeCloseTo(value / 100, 12);
  });
});

describe('parseFlag', () => {
  it.each([
    ['true', false, true],
    ['false', true, false],
    [null, true, true],
    [null, false, false],
    ['TRUE', false, false],
    ['1', false, false],
    [' true', false, false],
  ] as const)('reads %j with fallback %s as %s', (raw, fallback, expected) => {
    expect(parseFlag(raw, fallback)).toBe(expected);
  });

  // R20.1: a missing, invalid, or unreadable value means "not done".
  it.each([
    ['true', true],
    ['false', false],
    [null, false],
    ['yes', false],
    ['', false],
  ] as const)('reads a stored guideDone %j as %s', (raw, expected) => {
    expect(parseFlag(raw, false)).toBe(expected);
  });
});

describe('stepVolume', () => {
  it.each([
    [0.8, 0.05, 0.85],
    [0.1, 0.05, 0.15],
    [0.95, 0.05, 1],
    [1, 0.05, 1],
    [0, -0.05, 0],
    [0.05, -0.05, 0],
  ])('steps %s by %s to %s, clamped to [0, 1]', (volume, delta, expected) => {
    expect(stepVolume(volume, delta)).toBe(expected);
  });
});
