import { describe, expect, test } from 'vitest';
import { composeGain } from '../src/mixer.js';

// Property 8 (gains.property.test.ts) covers arbitrary factors; these pin the two clamping rules.
describe('composeGain', () => {
  test('a NaN factor counts as 0, so a broken input silences the voice', () => {
    expect(composeGain(0.5, NaN)).toBe(0);
  });

  test('a factor above 1 is clamped to 1 and cannot boost the others', () => {
    expect(composeGain(2, 0.5)).toBe(0.5);
  });
});
