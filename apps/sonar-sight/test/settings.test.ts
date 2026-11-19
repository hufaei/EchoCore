import { describe, expect, test } from 'vitest';
import { parseStoredVolume, stepVolume } from '../src/settings.js';

// Property 8 (gains.property.test.ts) bounds parseStoredVolume for any string; these pin the design's cases.
describe('parseStoredVolume', () => {
  // `Number` reads null and blank strings as 0, which would mute a first visit.
  test.each([null, '', '  '])('nothing stored (%j) gives the default 0.8', (raw) => {
    expect(parseStoredVolume(raw)).toBe(0.8);
  });

  test.each(['abc', '-0.1', '1.2'])('an invalid or out-of-range value (%j) gives the default 0.8', (raw) => {
    expect(parseStoredVolume(raw)).toBe(0.8);
  });

  test.each([
    ['0.73', 0.75],
    ['0', 0],
    ['1', 1],
  ])('%j is read as %d, rounded to the nearest 0.05', (raw, volume) => {
    expect(parseStoredVolume(raw)).toBe(volume);
  });
});

describe('stepVolume', () => {
  test('a step past either end clamps to [0, 1]', () => {
    expect(stepVolume(0.95, 0.1)).toBe(1);
    expect(stepVolume(0.05, -0.1)).toBe(0);
  });
});
