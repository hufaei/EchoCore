import { describe, expect, test } from 'vitest';
import { probe } from '../src/index.js';
import type { ProbeOptions, Scene } from '../src/index.js';
import {
  hitOpacity,
  pulseEndTime,
  raysCloseCircle,
  revealTime,
  ringOpacity,
  ringRadius,
  trailPairs,
} from '../src/sonar-schedule.js';

// Times are seconds, distances meters, speeds meters per second.
const T0 = 100;
const SPEED = 12;
const HOLD = 0.3;
const FADE = 1.2;

describe('revealTime and ringRadius', () => {
  test.each([0, 1.5, 6, 37.25])('a hit %s m away is revealed at t0 + distance / speed, when the ring reaches it', (distance) => {
    const revealAt = revealTime(T0, distance, SPEED);
    expect(revealAt).toBeCloseTo(T0 + distance / SPEED, 12);
    expect(ringRadius(revealAt, T0, SPEED)).toBeCloseTo(distance, 9);
  });

  test('the ring grows linearly from zero at t0', () => {
    expect(ringRadius(T0, T0, SPEED)).toBe(0);
    expect(ringRadius(T0 + 0.5, T0, SPEED)).toBeCloseTo(6, 12);
  });

  // A frame timestamp can precede the pulse start by a little; the ring must not get a negative radius.
  test('the ring radius is 0 before t0', () => {
    expect(ringRadius(T0 - 1, T0, SPEED)).toBe(0);
  });
});

describe('ringOpacity', () => {
  const END = T0 + 2;
  test('the ring is fully opaque at t0, half at the midpoint, and gone at the pulse end', () => {
    expect(ringOpacity(T0, T0, END)).toBe(1);
    expect(ringOpacity(T0 + 1, T0, END)).toBeCloseTo(0.5, 12);
    expect(ringOpacity(END, T0, END)).toBe(0);
  });
  // A frame timestamp can precede the pulse start, and a pulse can outlive its end until pruned.
  test('the opacity is clamped to 1 before t0 and to 0 after the end', () => {
    expect(ringOpacity(T0 - 1, T0, END)).toBe(1);
    expect(ringOpacity(END + 1, T0, END)).toBe(0);
  });
  test('a zero-length pulse gives a finite opacity of 0, not NaN', () => {
    expect(ringOpacity(T0, T0, T0)).toBe(0);
  });
});
describe('hitOpacity', () => {
  const revealAt = revealTime(T0, 6, SPEED); // T0 + 0.5

  test.each([
    ['well before the reveal', revealAt - 1, 0],
    ['just before the reveal', revealAt - 1e-9, 0],
    ['at the reveal', revealAt, 1],
    ['inside the hold', revealAt + HOLD / 2, 1],
    ['at the end of the hold', revealAt + HOLD, 1],
    ['a quarter into the fade', revealAt + HOLD + FADE / 4, 0.75],
    ['halfway through the fade', revealAt + HOLD + FADE / 2, 0.5],
    ['at the end of the fade', revealAt + HOLD + FADE, 0],
    ['long after the fade', revealAt + 60, 0],
  ])('is as the timing model says %s', (_name, t, expected) => {
    expect(hitOpacity(t, revealAt, HOLD, FADE)).toBeCloseTo(expected, 9);
  });

  test.each([
    [0.3, 1.2],
    [0, 1.2],
    [0.3, 0],
    [0, 1e-12],
  ])('with hold %s s and fade %s s, stays in [0, 1] and never rises again after the hold', (hold, fade) => {
    const from = T0 - 1;
    const to = revealAt + hold + fade + 1;
    const steps = 2000;
    let previous = Number.NaN;
    let previousT = Number.NaN;
    for (let i = 0; i <= steps; i += 1) {
      const t = from + ((to - from) * i) / steps;
      const opacity = hitOpacity(t, revealAt, hold, fade);
      expect(opacity).toBeGreaterThanOrEqual(0);
      expect(opacity).toBeLessThanOrEqual(1);
      // Compare only samples that are both past the hold end; the sample before it may precede the reveal.
      if (previousT > revealAt + hold) expect(opacity).toBeLessThanOrEqual(previous);
      previous = opacity;
      previousT = t;
    }
  });

  // `fadeSeconds: 0` is a valid option, and reduced motion halves short fades further; neither may divide by zero.
  test('a zero fade holds at 1 and then drops straight to 0', () => {
    expect(hitOpacity(revealAt - 0.01, revealAt, HOLD, 0)).toBe(0);
    expect(hitOpacity(revealAt, revealAt, HOLD, 0)).toBe(1);
    expect(hitOpacity(revealAt + HOLD, revealAt, HOLD, 0)).toBe(1);
    expect(hitOpacity(revealAt + HOLD + 1e-6, revealAt, HOLD, 0)).toBe(0);
    expect(hitOpacity(revealAt + 10, revealAt, HOLD, 0)).toBe(0);
  });

  test('a zero hold starts fading at the reveal', () => {
    expect(hitOpacity(revealAt, revealAt, 0, FADE)).toBe(1);
    expect(hitOpacity(revealAt + FADE / 2, revealAt, 0, FADE)).toBeCloseTo(0.5, 9);
  });
});

describe('pulseEndTime', () => {
  test('is t0 + maxHitDistance / speed + hold + fade', () => {
    // The farthest hit is 18 m away: 18 / 12 = 1.5 s until its reveal.
    expect(pulseEndTime(T0, 18, SPEED, HOLD, FADE)).toBeCloseTo(T0 + 1.5 + HOLD + FADE, 12);
  });

  // Dropping a pulse at its end time must not cut off the farthest hit while it is still visible.
  test('the farthest hit has faded to 0 exactly at the pulse end and is visible just before it', () => {
    const end = pulseEndTime(T0, 18, SPEED, HOLD, FADE);
    const farthest = revealTime(T0, 18, SPEED);
    expect(hitOpacity(end, farthest, HOLD, FADE)).toBeCloseTo(0, 9);
    expect(hitOpacity(end - 0.01, farthest, HOLD, FADE)).toBeGreaterThan(0);
  });
});

// The renderer joins the last and first rays only for a closed circle; a fan must never get a trail across its gap.
describe('raysCloseCircle', () => {
  const empty: Scene = { version: 1, bounds: { width: 10, height: 10 }, walls: [], emitters: [] };
  const rays = (options: Omit<ProbeOptions, 'maxDistance'>) => probe(empty, { x: 5, y: 5 }, { ...options, maxDistance: 5 }).rays;

  test.each([3, 4, 7, 360, 4096])('is true for a full-circle probe with %s rays', (rayCount) => {
    expect(raysCloseCircle(rays({ rayCount }))).toBe(true);
  });

  test.each([
    [8, Math.PI / 2, 0],
    [8, Math.PI, 2],
    [64, 1.9 * Math.PI, -3],
  ])('is false for a fan of %s rays with spread %s rad', (rayCount, spread, heading) => {
    expect(raysCloseCircle(rays({ rayCount, fan: { heading, spread } }))).toBe(false);
  });

  // With 1 or 2 rays the pair is already joined as rays 0 and 1, so a wrap join would draw it twice.
  test.each([1, 2])('is false for a full circle of only %s rays', (rayCount) => {
    expect(raysCloseCircle(rays({ rayCount }))).toBe(false);
  });

  test('is true for a fan whose rays are spaced evenly around the whole circle', () => {
    expect(raysCloseCircle(rays({ rayCount: 8, fan: { heading: 1, spread: (2 * Math.PI * 7) / 8 } }))).toBe(true);
  });
});

// A wrong pair draws a line across open space, so the join rule is checked case by case.
describe('trailPairs', () => {
  test.each<[string, (string | null)[], boolean, [number, number][]]>([
    ['adjacent hits on the same wall join', ['a', 'a', 'a'], false, [[0, 1], [1, 2]]],
    ['a missed ray breaks the trail', ['a', null, 'a'], false, []],
    ['a hit on a different wall breaks the trail', ['a', 'a', 'b', 'b'], false, [[0, 1], [2, 3]]],
    ['a closed circle joins the last and first rays', ['a', 'a', 'b', 'a'], true, [[0, 1], [3, 0]]],
    ['a fan does not join the last and first rays', ['a', 'a', 'b', 'a'], false, [[0, 1]]],
    ['a closed circle does not join across a missed last ray', ['a', 'a', 'b', null], true, [[0, 1]]],
  ])('%s', (_name, wallIds, closed, expected) => {
    expect(trailPairs(wallIds, closed)).toEqual(expected);
  });
});
