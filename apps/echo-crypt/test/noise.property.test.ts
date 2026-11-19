import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { STEP_SECONDS } from '../src/clock';
import type { Floor } from '../src/level';
import type { Gait } from '../src/player';
import { simRunArb, simulate } from './arbitraries';

/** The design's "Noise meter" table, per second. */
const RATE: Readonly<Record<Floor, Readonly<Record<Gait, number>>>> = {
  stone: { still: 0, sneak: 0, walk: 0.05, run: 0.25 },
  bone: { still: 0, sneak: 0, walk: 0.05, run: 0.25 },
  water: { still: 0, sneak: 0.02, walk: 0.08, run: 0.3 },
};
const CLAP_NOISE = 0.35;
const DECAY_PER_SECOND = 0.15;

describe('noise meter', () => {
  // echo-crypt Property 1: the noise level is bounded and never rises without a noise source
  it('stays in [0, 1], rises only by movement and accepted claps, and otherwise decays', () => {
    fc.assert(
      fc.property(simRunArb, ({ level, attempt, frames }) => {
        const { states, events } = simulate(level, attempt, frames);
        const dt = STEP_SECONDS;
        for (let i = 0; i < events.length; i++) {
          const prev = states[i]!.player;
          const next = states[i + 1]!.player;
          expect(next.noise).toBeGreaterThanOrEqual(0);
          expect(next.noise).toBeLessThanOrEqual(1);
          const moved = Math.hypot(next.position.x - prev.position.x, next.position.y - prev.position.y) > 1e-6;
          const clapped = events[i]!.some((e) => e.kind === 'clap');
          // Stone impacts and the door opening are not sources: those steps follow the same rule.
          const added = (moved ? RATE[level.floor][next.gait] * dt : 0) + (clapped ? CLAP_NOISE : 0);
          const expected = added > 0 ? Math.min(1, prev.noise + added) : Math.max(0, prev.noise - DECAY_PER_SECOND * dt);
          expect(next.noise, `step ${i}`).toBe(expected);
        }
      }),
    );
  }, 60_000);
});
