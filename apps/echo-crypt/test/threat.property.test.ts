import { relativeBearing } from '@jltnoorg/echocore';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { huntPulse, threatColor, threatCues, threatStrength } from '../src/threat';
import type { WraithMode } from '../src/wraith';

const MODES: readonly WraithMode[] = ['dormant', 'patrol', 'investigate', 'hunt'];
/** Slack for a product of two doubles and for a distance recomputed from rounded positions. */
const EPS = 1e-12;

/** WCAG relative luminance of a `#rrggbb` color. */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

// Everything stays inside [-50, 50] m: the listener in [-25, 25], the wraith up to 25 m from it.
// Whole multiples of a small step: uniform over the range, unlike fc.double (see tenthsOfMillimeter below).
const coordinate = fc.integer({ min: -25_000, max: 25_000 }).map((n) => n / 1000);
const radians = fc.integer({ min: -31_415, max: 31_415 }).map((n) => n / 10_000);
const listenerArb = fc.record({
  position: fc.record({ x: coordinate, y: coordinate }),
  heading: radians,
});

/**
 * Distances are whole multiples of 0.1 mm, which makes them uniform over their range. `fc.double`
 * is uniform over the double lattice instead, which crowds its values toward 0 and would rarely
 * produce the pairs of nearby, mid-range distances that the color check is about.
 */
const tenthsOfMillimeter = (min: number, max: number) => fc.integer({ min, max }).map((n) => n / 10_000);

/**
 * Wraiths are placed by distance and angle. The distances stay 1 cm clear of the 10 m edge, so
 * rounding in the position cannot flip the inclusion rule; some wraiths sit inside it, some beyond.
 */
const wraithArb = fc.record({
  distance: fc.oneof(
    { weight: 1, arbitrary: fc.constant(0) },
    { weight: 6, arbitrary: tenthsOfMillimeter(0, 99_900) },
    { weight: 3, arbitrary: tenthsOfMillimeter(100_100, 250_000) },
  ),
  angle: radians,
  mode: fc.constantFrom(...MODES),
});

/** 0 to 10 m. */
const meters = tenthsOfMillimeter(0, 100_000);
/**
 * Two distances d1 < d2 <= 10. Half of the pairs lie 0.1 mm to 5 cm apart, because that is where the
 * rounding of the color channels can reorder two nearby colors.
 */
const orderedPairArb = fc
  .oneof(
    fc.tuple(meters, meters),
    fc.tuple(meters, tenthsOfMillimeter(1, 500)).map(([d, gap]): [number, number] => [d, Math.min(10, d + gap)]),
  )
  .map(([a, b]): [number, number] => (a <= b ? [a, b] : [b, a]))
  .filter(([a, b]) => a < b);

describe('threat cues', () => {
  // echo-crypt Property 10: a closer wraith never gives a dimmer or cooler threat cue
  it('never dims or cools the cue as a wraith nears, and gives one cue per active wraith within 10 m', () => {
    // The anchors of the fade: nothing at 10 m, full on top of the listener.
    expect(threatStrength(10)).toBeCloseTo(0, 12);
    expect(threatStrength(0)).toBeCloseTo(1, 12);

    fc.assert(
      fc.property(
        listenerArb,
        fc.array(wraithArb, { maxLength: 4 }),
        fc.integer({ min: 0, max: 1_000_000 }).map((n) => n / 1000),
        orderedPairArb,
        (listener, placed, now, [d1, d2]) => {
          const wraiths = placed.map((w) => ({
            position: { x: listener.position.x + w.distance * Math.cos(w.angle), y: listener.position.y + w.distance * Math.sin(w.angle) },
            mode: w.mode,
          }));
          const distances = wraiths.map((w) => Math.hypot(w.position.x - listener.position.x, w.position.y - listener.position.y));
          const isActive = (i: number): boolean => wraiths[i]!.mode !== 'dormant' && distances[i]! <= 10;

          // One cue per active wraith within 10 m, none for a dormant or a far one.
          const all = threatCues(listener, wraiths, now);
          expect(all, 'cue count for the whole list').toHaveLength(wraiths.filter((_, i) => isActive(i)).length);

          // Each wraith alone, so that the checks below do not depend on the order of the list.
          wraiths.forEach((w, i) => {
            const d = distances[i]!;
            const where = `${w.mode} wraith at ${d} m`;
            const cues = threatCues(listener, [w], now);
            expect(cues, `${where}: cue count`).toHaveLength(isActive(i) ? 1 : 0);
            if (!isActive(i)) return;
            const cue = cues[0]!;
            const steady = threatStrength(d);

            expect(cue.strength >= 0 && cue.strength <= 1, `${where}: strength ${cue.strength}`).toBe(true);
            expect(cue.color, `${where}: color`).toMatch(/^#[0-9a-f]{6}$/);
            expect(cue.bearing, `${where}: bearing`).toBe(relativeBearing(listener, w.position));
            // Distance alone sets the color, whatever the mode.
            expect(cue.color, `${where}: color by distance`).toBe(threatColor(d));
            if (w.mode === 'hunt') {
              // The pulse only dims a hunting cue, down to 60 %.
              expect(cue.strength, `${where}: hunting strength ${cue.strength} of steady ${steady}`).toBeGreaterThanOrEqual(0.6 * steady - EPS);
              expect(cue.strength, `${where}: hunting strength ${cue.strength} of steady ${steady}`).toBeLessThanOrEqual(steady + EPS);
            } else {
              expect(Math.abs(cue.strength - steady), `${where}: strength ${cue.strength} against steady ${steady}`).toBeLessThanOrEqual(EPS);
            }
          });

          // A closer wraith is never dimmer or cooler (relative luminance of the color).
          const s1 = threatStrength(d1);
          const s2 = threatStrength(d2);
          expect(s1 >= s2, `threatStrength(${d1}) = ${s1} < threatStrength(${d2}) = ${s2}`).toBe(true);
          for (const s of [s1, s2]) expect(s >= 0 && s <= 1, `threatStrength out of range: ${s}`).toBe(true);
          const c1 = threatColor(d1);
          const c2 = threatColor(d2);
          expect(c1, 'threatColor format').toMatch(/^#[0-9a-f]{6}$/);
          expect(c2, 'threatColor format').toMatch(/^#[0-9a-f]{6}$/);
          expect(luminance(c1) >= luminance(c2), `luminance(threatColor(${d1}) = ${c1}) < luminance(threatColor(${d2}) = ${c2})`).toBe(true);

          // The hunt pulse stays within 60 % to 100 % and repeats every 2/3 s.
          const pulse = huntPulse(now);
          expect(pulse >= 0.6 - EPS && pulse <= 1 + EPS, `huntPulse(${now}) = ${pulse}`).toBe(true);
          expect(Math.abs(pulse - huntPulse(now + 2 / 3)), `huntPulse(${now}) against one period later`).toBeLessThanOrEqual(1e-9);
        },
      ),
    );
  });
});
