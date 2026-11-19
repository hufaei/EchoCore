import { describe, expect, it } from 'vitest';
import { STEP_SECONDS, advanceClock, interpolateListener } from '../src/clock';

describe('advanceClock', () => {
  it('treats a frame longer than 0.25 s as 0.25 s, and a negative frame as 0', () => {
    expect(advanceClock(0, 3)).toEqual(advanceClock(0, 0.25));
    expect(advanceClock(0.005, -1)).toEqual(advanceClock(0.005, 0));
  });

  it('runs at most 5 steps per frame and drops the backlog', () => {
    const slow = advanceClock(0, 0.25);
    expect(slow.steps).toBe(5);
    expect(slow.accSeconds).toBeGreaterThanOrEqual(0);
    expect(slow.accSeconds).toBeLessThan(STEP_SECONDS);
    // The next ordinary frame runs one step, not the 10 left over from the slow frame.
    expect(advanceClock(slow.accSeconds, STEP_SECONDS).steps).toBe(1);
  });

  it('runs 60 steps per second at 144 Hz with alpha always in [0, 1)', () => {
    let acc = 0;
    let steps = 0;
    for (let frame = 0; frame < 144; frame++) {
      const result = advanceClock(acc, 1 / 144);
      expect(result.steps).toBeLessThanOrEqual(1);
      expect(result.alpha).toBeGreaterThanOrEqual(0);
      expect(result.alpha).toBeLessThan(1);
      acc = result.accSeconds;
      steps += result.steps;
    }
    expect(steps).toBeGreaterThanOrEqual(59);
    expect(steps).toBeLessThanOrEqual(60);
  });

  it.each([0, 1 / 120, STEP_SECONDS, 2.5 / 60, 0.1, 0.25])('keeps alpha in [0, 1) and equal to the leftover share of a step (frame %s s)', (frameSeconds) => {
    const { alpha, accSeconds } = advanceClock(0, frameSeconds);
    expect(alpha).toBeGreaterThanOrEqual(0);
    expect(alpha).toBeLessThan(1);
    expect(alpha).toBeCloseTo(accSeconds / STEP_SECONDS, 9);
  });

  it('gives alpha 0.5 after two and a half steps', () => {
    const result = advanceClock(0, 2.5 * STEP_SECONDS);
    expect(result.steps).toBe(2);
    expect(result.alpha).toBeCloseTo(0.5, 9);
  });
});

describe('interpolateListener', () => {
  it('interpolates positions linearly', () => {
    const at = interpolateListener({ position: { x: 0, y: 0 }, heading: 0 }, { position: { x: 4, y: 8 }, heading: 0 }, 0.25);
    expect(at.position.x).toBeCloseTo(1, 12);
    expect(at.position.y).toBeCloseTo(2, 12);
  });

  it('turns along the short arc across PI', () => {
    const prev = { position: { x: 0, y: 0 }, heading: Math.PI - 0.1 };
    const next = { position: { x: 0, y: 0 }, heading: -Math.PI + 0.1 };
    expect(interpolateListener(prev, next, 0.25).heading).toBeCloseTo(Math.PI - 0.05, 12);
    expect(interpolateListener(prev, next, 0.75).heading).toBeCloseTo(-Math.PI + 0.05, 12);
    const mid = interpolateListener(prev, next, 0.5).heading;
    expect(Math.abs(mid)).toBeCloseTo(Math.PI, 12);
    expect(mid).toBeGreaterThan(-Math.PI);
  });
});
