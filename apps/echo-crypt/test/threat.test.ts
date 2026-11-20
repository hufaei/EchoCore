import { describe, expect, it } from 'vitest';
import { threatCues } from '../src/threat';
import type { WraithMode } from '../src/wraith';

const NORTH = -Math.PI / 2;
const listener = { position: { x: 20, y: 20 }, heading: NORTH };
/** A wraith `d` m east of the listener (west when negative); the listener faces north, so east is on the right. */
const east = (d: number, mode: WraithMode) => ({ position: { x: 20 + d, y: 20 }, mode });

describe('threatCues', () => {
  it.each([
    ['a hunting wraith at 0 m', 0.55, 0, 'hunt'],
    ['a hunting wraith at 2.5 m', 0.55 * (0.25 + 0.75 * 0.75), 2.5, 'hunt'],
    ['an investigating wraith at 5 m', 0.55 * 0.75 * (0.25 + 0.75 * 0.5), 5, 'investigate'],
    ['a patrolling wraith at 10 m', 0.06875, 10, 'patrol'],
  ] as const)('gives %s a strength of %s', (_, strength, d, mode) => {
    const cues = threatCues(listener, [east(d, mode)]);
    expect(cues).toHaveLength(1);
    expect(cues[0]!.strength).toBeCloseTo(strength, 12);
    expect(cues[0]!.color).toBe('#b3122e');
  });

  it('gives no cue beyond 10 m or for a dormant wraith', () => {
    expect(threatCues(listener, [east(10.01, 'hunt'), east(1, 'dormant')])).toEqual([]);
  });

  it('points the cue at the wraith, with a positive bearing on the right', () => {
    const [right, left] = threatCues(listener, [east(3, 'patrol'), east(-3, 'patrol')]);
    expect(right!.bearing).toBeCloseTo(Math.PI / 2, 12);
    expect(left!.bearing).toBeCloseTo(-Math.PI / 2, 12);
  });
});
