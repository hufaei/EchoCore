import { describe, expect, it } from 'vitest';
import { composeGain, lowpassCap, snapshotEnded, snapshotFactor } from '../src/mixer';
import type { ActiveSnapshot, SnapshotId } from '../src/mixer';

// Design "Buses, levels, snapshots": -3 dB duck, 0.08 s linear ramp in, 0.3 s linear ramp out.
const DUCK = 0.708;
const T0 = 10;

const active = (id: SnapshotId, startSeconds = T0, releaseSeconds: number | null = null): ActiveSnapshot => ({ id, startSeconds, releaseSeconds });

describe('composeGain', () => {
  it('treats NaN as 0', () => {
    expect(composeGain(0.5, Number.NaN)).toBe(0);
  });
});

describe('snapshotFactor', () => {
  // clapReveal: ambience 0.708, held 0.6 s after its 0.08 s ramp in, then 0.3 s back to 1.
  it.each([
    ['at its start', T0, 1],
    ['halfway through the ramp in', T0 + 0.04, (1 + DUCK) / 2],
    ['at the end of the ramp in', T0 + 0.08, DUCK],
    ['while it holds', T0 + 0.5, DUCK],
    ['at the end of the hold', T0 + 0.68, DUCK],
    ['halfway through the recovery', T0 + 0.83, (1 + DUCK) / 2],
    ['after the recovery', T0 + 0.98, 1],
    ['before it starts', T0 - 1, 1],
  ])('ramps the clap duck on the ambience bus: %s', (_, now, expected) => {
    expect(snapshotFactor('ambience', now, [active('clapReveal')])).toBeCloseTo(expected, 12);
  });

  it('leaves the threat bus alone during a clap, so a clap never masks a wraith', () => {
    expect(snapshotFactor('threat', T0 + 0.3, [active('clapReveal')])).toBe(1);
  });

  it('holds an open snapshot until it is released, then recovers over 0.3 s', () => {
    expect(snapshotFactor('threat', T0 + 100, [active('pause')])).toBeCloseTo(0.5, 12);
    expect(snapshotEnded(active('pause'), T0 + 100)).toBe(false);

    const released = active('pause', T0, T0 + 5);
    expect(snapshotFactor('threat', T0 + 5, [released])).toBeCloseTo(0.5, 12);
    expect(snapshotFactor('threat', T0 + 5.15, [released])).toBeCloseTo(0.75, 12);
    expect(snapshotFactor('threat', T0 + 5.31, [released])).toBe(1);
    expect(snapshotEnded(released, T0 + 5.31)).toBe(true);
  });

  it('multiplies the factors of several snapshots', () => {
    const both = [active('clapReveal'), active('keyPickup')];
    const now = T0 + 0.4;
    expect(snapshotFactor('ambience', now, both)).toBeCloseTo(DUCK * DUCK, 12);
    expect(snapshotFactor('player', now, both)).toBeCloseTo(DUCK, 12);
    expect(snapshotFactor('stinger', now, both)).toBe(1);
  });
});

describe('lowpassCap', () => {
  it('takes the lowest cap among holding snapshots, and is Infinity without one', () => {
    const both = [active('death'), active('pause')];
    const now = T0 + 1;
    expect(lowpassCap('threat', now, both)).toBe(600);
    expect(lowpassCap('player', now, both)).toBe(800);
    expect(lowpassCap('ui', now, both)).toBe(Infinity);
    expect(lowpassCap('threat', now, [])).toBe(Infinity);
  });

  it('drops a cap once its snapshot has recovered', () => {
    const pauseReleased = active('pause', T0, T0 + 2);
    expect(lowpassCap('threat', T0 + 3, [active('death'), pauseReleased])).toBe(800);
  });
});
