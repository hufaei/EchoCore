import { expect, test } from 'vitest';
import { normalizeAngle } from '../src/index.js';

// A non-finite heading must fail loudly instead of turning every later bearing into NaN.
test('normalizeAngle rejects non-finite input with RangeError', () => {
  for (const value of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    expect(() => normalizeAngle(value)).toThrow(RangeError);
  }
});
