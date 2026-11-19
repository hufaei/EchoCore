import { describe, expect, test } from 'vitest';
import {
  compassDegrees,
  compassName,
  describeBearing,
  formatDistance,
  formatHeading,
  formatPosition,
  occlusionWords,
} from '../src/words.js';
import type { BearingWord } from '../src/words.js';

const PI = Math.PI;

describe('describeBearing', () => {
  // R10.4: band edges, each with its negative mirror. "Just above" is 1e-12 past the edge.
  test.each<[string, number, BearingWord]>([
    ['0', 0, 'ahead'],
    ['PI / 12', PI / 12, 'ahead'],
    ['-PI / 12', -PI / 12, 'ahead'],
    ['just above PI / 12', PI / 12 + 1e-12, 'ahead right'],
    ['just above -PI / 12', -PI / 12 - 1e-12, 'ahead left'],
    ['3 * PI / 8', (3 * PI) / 8, 'right'],
    ['-3 * PI / 8', (-3 * PI) / 8, 'left'],
    ['5 * PI / 8', (5 * PI) / 8, 'right'],
    ['-5 * PI / 8', (-5 * PI) / 8, 'left'],
    ['just above 5 * PI / 8', (5 * PI) / 8 + 1e-12, 'behind right'],
    ['just above -5 * PI / 8', (-5 * PI) / 8 - 1e-12, 'behind left'],
    ['11 * PI / 12', (11 * PI) / 12, 'behind'],
    ['-11 * PI / 12', (-11 * PI) / 12, 'behind'],
    ['PI', PI, 'behind'],
    ['-PI', -PI, 'behind'],
  ])('%s (%s) is %s', (_name, bearing, word) => {
    expect(describeBearing(bearing)).toBe(word);
  });

  test.each([NaN, Infinity, -Infinity])('%s throws RangeError', (bearing) => {
    expect(() => describeBearing(bearing)).toThrow(RangeError);
  });
});

describe('formatDistance', () => {
  // R10.6: under 1 m, whole meters below 20 m, then about a multiple of 5 m.
  test.each<[number, string]>([
    [0, 'less than 1 meter'],
    [0.4, 'less than 1 meter'],
    [0.999, 'less than 1 meter'],
    [1, '1 meter'],
    [1.49, '1 meter'],
    [6.2, '6 meters'],
    [19.4, '19 meters'],
    [19.6, '20 meters'],
    [20, 'about 20 meters'],
    [22.4, 'about 20 meters'],
    [23, 'about 25 meters'],
  ])('%s m is %s', (meters, words) => {
    expect(formatDistance(meters)).toBe(words);
  });

  test.each([NaN, Infinity, -Infinity, -1, -1e-9])('%s throws RangeError', (meters) => {
    expect(() => formatDistance(meters)).toThrow(RangeError);
  });
});

describe('compass', () => {
  // R10.7: y grows south, so a world heading of -PI / 2 is north.
  test.each<[string, number, string, number]>([
    ['-PI / 2', -PI / 2, 'North', 0],
    ['0', 0, 'East', 90],
    ['PI / 2', PI / 2, 'South', 180],
    ['PI', PI, 'West', 270],
    ['-PI / 4', -PI / 4, 'North-east', 45],
  ])('heading %s (%s) is %s, %i degrees', (_name, heading, name, degrees) => {
    expect(compassName(heading)).toBe(name);
    expect(compassDegrees(heading)).toBe(degrees);
  });

  test('formatHeading joins the name and the whole degrees', () => {
    expect(formatHeading(-PI / 4)).toBe('North-east, 45 degrees');
  });
});

describe('formatPosition', () => {
  test.each<[{ x: number; y: number }, string]>([
    [{ x: 12, y: 8.5 }, '12.0, 8.5'],
    [{ x: 0, y: 17.96 }, '0.0, 18.0'],
  ])('%o is %s', (p, text) => {
    expect(formatPosition(p)).toBe(text);
  });
});

describe('occlusionWords', () => {
  // R10.3: no words for a clear line; singular for one wall.
  test.each<[number, string]>([
    [0, ''],
    [1, 'through a wall'],
    [3, 'through 3 walls'],
  ])('%i walls is "%s"', (walls, words) => {
    expect(occlusionWords(walls)).toBe(words);
  });
});
