import { describe, expect, it } from 'vitest';
import { huntPulse, threatColor, threatCues, threatStrength } from '../src/threat';
import type { WraithMode } from '../src/wraith';

// Heading 0 faces +x. Core convention: x grows east, y grows south, so the listener's right is +y.
const listener = { position: { x: 20, y: 20 }, heading: 0 };
/** A wraith `d` m straight ahead of the listener. */
const ahead = (d: number, mode: WraithMode) => ({ position: { x: 20 + d, y: 20 }, mode });
/** A wraith `d` m to the listener's right (to the left when `d` is negative). */
const right = (d: number, mode: WraithMode) => ({ position: { x: 20, y: 20 + d }, mode });

describe('threatStrength', () => {
  // The expected numbers come from the design's formula, worked by hand:
  // (0.45 + 0.55 * (1 - d / 10)) * clamp((10 - d) / 1.5, 0, 1).
  it.each([
    ['fades out completely at the 10 m edge', 10, 0],
    ['is halfway up the 1.5 m fade-in at 9.25 m', 9.25, 0.245625],
    ['reaches the steady curve where the fade-in ends, at 8.5 m', 8.5, 0.5325],
    ['follows the steady curve at 5 m', 5, 0.725],
    ['is full on top of the listener', 0, 1],
  ] as const)('%s', (_, d, strength) => {
    expect(threatStrength(d)).toBeCloseTo(strength, 12);
  });
});

describe('threatColor', () => {
  // Midpoints are blended per channel: 7.5 m is halfway from the 10 m stop to the 5 m stop, 2.5 m halfway from 5 m to 0 m.
  it.each([
    [10, '#7d1228'],
    [5, '#b3122e'],
    [0, '#ff4a3a'],
    [7.5, '#98122b'],
    [2.5, '#d92e34'],
  ] as const)('at %s m is %s', (d, color) => {
    expect(threatColor(d)).toBe(color);
  });
});

describe('huntPulse', () => {
  it.each([
    ['starts at 0.8 on the rising edge of the sine', 0, 0.8],
    ['peaks at 1 a quarter period in', 1 / 6, 1],
    ['bottoms out at 0.6 three quarters in', 0.5, 0.6],
  ] as const)('%s', (_, now, pulse) => {
    expect(huntPulse(now)).toBeCloseTo(pulse, 12);
  });
});

describe('threatCues', () => {
  it('gives patrolling and investigating wraiths at the same distance the same cue, and pulses only the hunting one', () => {
    // now = 0.5 s is the pulse trough (0.6), so a cue that ignored the mode or the clock would show.
    const now = 0.5;
    const cues = threatCues(listener, [ahead(3, 'patrol'), ahead(3, 'investigate'), ahead(3, 'hunt')], now);
    expect(cues).toHaveLength(3);
    const [patrol, investigate, hunt] = cues;
    // 0.45 + 0.55 * 0.7 = 0.835 at 3 m, then x 0.6 at the pulse trough for the hunter.
    expect(patrol!.strength).toBeCloseTo(0.835, 12);
    expect(investigate!.strength).toBeCloseTo(0.835, 12);
    expect(hunt!.strength).toBeCloseTo(0.501, 12);
    // Distance alone sets the color.
    for (const cue of cues) expect(cue.color).toBe(threatColor(3));
  });

  it('gives no cue to a dormant wraith or to one beyond 10 m', () => {
    expect(threatCues(listener, [ahead(10.01, 'hunt'), ahead(1, 'dormant')], 0)).toEqual([]);
  });

  it('keeps an invisible, strength 0 cue for a wraith exactly 10 m away', () => {
    const cues = threatCues(listener, [ahead(10, 'patrol')], 0);
    expect(cues).toHaveLength(1);
    expect(cues[0]!.strength).toBeCloseTo(0, 12);
  });

  it('points the cue at the wraith, with a positive bearing on the right', () => {
    const [front, onRight, onLeft] = threatCues(listener, [ahead(3, 'patrol'), right(3, 'patrol'), right(-3, 'patrol')], 0);
    expect(front!.bearing).toBeCloseTo(0, 12);
    expect(onRight!.bearing).toBeCloseTo(Math.PI / 2, 12);
    expect(onLeft!.bearing).toBeCloseTo(-Math.PI / 2, 12);
  });

  it('gives a wraith on top of the listener a full-strength cue straight ahead', () => {
    // At 0 m the bearing is undefined, so a naive atan2 would produce NaN or +/-PI.
    const [cue] = threatCues(listener, [{ position: listener.position, mode: 'patrol' }], 0);
    expect(cue!.bearing).toBeCloseTo(0, 12);
    expect(cue!.strength).toBeCloseTo(1, 12);
    expect(cue!.color).toBe('#ff4a3a');
  });
});
