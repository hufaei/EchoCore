import { wallsBetween } from '@jltnoorg/echocore';
import type { Vec2 } from '@jltnoorg/echocore';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { simRunArb, simulate } from './arbitraries';

const isFinitePoint = (p: Vec2): boolean => Number.isFinite(p.x) && Number.isFinite(p.y);

describe('movers', () => {
  // echo-crypt Property 5: no mover ends a step across a wall
  it('never moves the player or a wraith across a wall in one step, and keeps every position finite', () => {
    fc.assert(
      fc.property(simRunArb, ({ level, attempt, frames }) => {
        const { states, events } = simulate(level, attempt, frames);
        for (let i = 0; i < events.length; i++) {
          const prev = states[i]!;
          const next = states[i + 1]!;
          expect(isFinitePoint(next.player.position), `player at step ${i}`).toBe(true);
          // The player moves before the door can open in this step, so the previous scene applies.
          expect(wallsBetween(prev.scene, prev.player.position, next.player.position), `player at step ${i}`).toBe(0);
          expect(next.wraiths.map((w) => w.id)).toEqual(prev.wraiths.map((w) => w.id));
          next.wraiths.forEach((w, j) => {
            const before = prev.wraiths[j]!;
            expect(isFinitePoint(w.position), `${w.id} at step ${i}`).toBe(true);
            // Wraiths move after the door update, so the new scene applies.
            expect(wallsBetween(next.scene, before.position, w.position), `${w.id} at step ${i}`).toBe(0);
          });
        }
      }),
    );
  }, 60_000);
});
