import fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { relativeBearing } from '@jltnoorg/echocore';
import type { Listener } from '@jltnoorg/echocore';
import type { Landmark } from '../src/building.js';
import { listenerOf, turn } from '../src/motion.js';
import { compassAngle, faceSteps, placesClockwise, stepCursor } from '../src/study.js';
import { describeBearing } from '../src/words.js';
import { buildingWithPlacesArb, explorerNearPlacesIn, placesAndHeadingsArb } from './arbitraries.js';
/** Landmarks closer than this are "at the place": the listener is told so and does not turn (R17.6). */
const AT_PLACE_METERS = 0.01;
// sonar-sight Property 9: facing a place brings it ahead
describe('sonar-sight Property 9: facing a place brings it ahead', () => {
  test('turning by faceSteps leaves every place at least 0.01 m away within 2.5 degrees, and 0 steps for closer ones', () => {
    fc.assert(
      fc.property(buildingWithPlacesArb.chain(explorerNearPlacesIn), (explorer) => {
        const listener = listenerOf(explorer);
        for (const landmark of explorer.building.landmarks) {
          const steps = faceSteps(listener, landmark.position);
          const meters = Math.hypot(landmark.position.x - listener.position.x, landmark.position.y - listener.position.y);
          if (meters < AT_PLACE_METERS) {
            // `toBe` uses Object.is, so a `-0` fails too.
            expect(steps, `${landmark.emitterId} at ${meters} m`).toBe(0);
            continue;
          }
          expect(Number.isInteger(steps) && steps >= -36 && steps <= 36, `steps ${steps}`).toBe(true);
          expect(Object.is(steps, -0), 'steps is -0').toBe(false);
          const bearing = relativeBearing(listenerOf(turn(explorer, steps)), landmark.position);
          expect(Math.abs(bearing), `${landmark.emitterId} at ${meters} m`).toBeLessThanOrEqual(Math.PI / 72 + 1e-9);
          expect(describeBearing(bearing)).toBe('ahead');
        }
      }),
    );
  });
});
// sonar-sight Property 10: browsing visits every place in one cycle
describe('sonar-sight Property 10: browsing visits every place in one cycle', () => {
  test('both directions visit each place once and return, ± are inverses, and the cycle ignores the heading', () => {
    fc.assert(
      fc.property(placesAndHeadingsArb, ({ building, position, headings, cursorPick }) => {
        const { landmarks } = building;
        const n = landmarks.length;
        const at = (heading: number): Listener => ({ position, heading });
        const next = (listener: Listener, cursor: string | null, direction: 1 | -1): string => {
          const landmark = stepCursor(building, listener, cursor, direction);
          if (landmark === null) throw new Error(`stepCursor gave null in a building with ${n} landmarks`);
          return landmark.emitterId;
        };
        const walk = (listener: Listener, start: string | null, direction: 1 | -1, count: number): string[] => {
          const visited: string[] = [];
          let cursor = start;
          for (let i = 0; i < count; i++) {
            cursor = next(listener, cursor, direction);
            visited.push(cursor);
          }
          return visited;
        };
        // The cycle is placesClockwise: every landmark once, by compass angle, then distance, then file order.
        const cycle = placesClockwise(building, position);
        expect(cycle.map((l) => l.emitterId).sort()).toEqual(landmarks.map((l) => l.emitterId).sort());
        const meters = (l: Landmark): number => Math.hypot(l.position.x - position.x, l.position.y - position.y);
        for (let i = 1; i < n; i++) {
          const a = cycle[i - 1]!;
          const b = cycle[i]!;
          const order = compassAngle(position, a.position) - compassAngle(position, b.position) || meters(a) - meters(b) || a.index - b.index;
          expect(order, `${a.emitterId} before ${b.emitterId}`).toBeLessThan(0);
        }
        const [first, ...others] = headings.map(at);
        for (const direction of [1, -1] as const) {
          for (const listener of [first!, ...others]) {
            const visited = walk(listener, null, direction, n + 1);
            expect(new Set(visited.slice(0, n)).size, `direction ${direction}`).toBe(n);
            expect(visited[n]).toBe(visited[0]);
          }
        }
        for (const [i, landmark] of cycle.entries()) {
          const id = landmark.emitterId;
          for (const listener of [first!, ...others]) {
            expect(next(listener, next(listener, id, 1), -1)).toBe(id);
            expect(next(listener, id, 1)).toBe(cycle[(i + 1) % n]!.emitterId);
            expect(next(listener, id, -1)).toBe(cycle[(i + n - 1) % n]!.emitterId);
          }
        }
        const start = cycle[cursorPick % n]!.emitterId;
        for (const direction of [1, -1] as const) {
          const expected = walk(first!, start, direction, n);
          for (const listener of others) expect(walk(listener, start, direction, n)).toEqual(expected);
        }
      }),
    );
  });
});
