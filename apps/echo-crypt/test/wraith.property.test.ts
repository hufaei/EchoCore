import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ALLOWED_TRANSITIONS } from '../src/wraith';
import type { WraithMode } from '../src/wraith';
import { simRunArb, simulate } from './arbitraries';

/** The five edges of the design's "Wraith state machine" table. */
const DESIGN_EDGES: readonly string[] = [
  'dormant->patrol',
  'patrol->investigate',
  'investigate->hunt',
  'investigate->patrol',
  'hunt->investigate',
];
const edge = (from: WraithMode, to: WraithMode): string => `${from}->${to}`;

describe('wraith modes', () => {
  // echo-crypt Property 9: wraiths change mode only along allowed edges
  it('changes mode only along an allowed edge, with exactly one matching event, and wakes only on the key', () => {
    expect(ALLOWED_TRANSITIONS.map(([from, to]) => edge(from, to)).sort()).toEqual([...DESIGN_EDGES].sort());
    fc.assert(
      fc.property(simRunArb, ({ level, attempt, frames }) => {
        const { states, events } = simulate(level, attempt, frames);
        for (let i = 0; i < events.length; i++) {
          const stepEvents = events[i]!;
          const keyTaken = stepEvents.some((e) => e.kind === 'key');
          states[i + 1]!.wraiths.forEach((next, j) => {
            const prev = states[i]!.wraiths[j]!;
            const where = `${next.id} at step ${i}`;
            const modeEvents = stepEvents.filter((e) => e.kind === 'wraithMode' && e.id === next.id);
            if (prev.mode === next.mode) {
              expect(modeEvents, where).toEqual([]);
            } else {
              expect(DESIGN_EDGES, where).toContain(edge(prev.mode, next.mode));
              expect(modeEvents, where).toEqual([{ kind: 'wraithMode', id: next.id, from: prev.mode, to: next.mode }]);
            }
            if (prev.mode === 'dormant' && next.mode === 'patrol') expect(keyTaken, where).toBe(true);
            if (prev.mode === 'dormant') {
              const timers = (w: typeof prev) => ({
                position: w.position, heading: w.heading, pauseSteps: w.pauseSteps, replanSteps: w.replanSteps,
                heardPlayerSteps: w.heardPlayerSteps, unheardPlayerSteps: w.unheardPlayerSteps,
                lingerSteps: w.lingerSteps, strideMeters: w.strideMeters, stuckSteps: w.stuckSteps,
              });
              expect(timers(next), where).toEqual(timers(prev));
            }
          });
        }
      }),
    );
  }, 60_000);
});
