import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { STEP_SECONDS } from '../src/clock';
import { IDLE_FRAME } from '../src/input';
import { step } from '../src/sim';
import type { Outcome, SimState } from '../src/sim';
import { deepFreeze, simRunArb, simulate, simulateFrom } from './arbitraries';

/**
 * Strict structural equality (`Object.is` on leaves, same prototypes, same own keys). Pairs proven
 * equal are cached: states are deep-frozen, so a shared nav grid or scene is compared only once.
 */
function createDeepEqual(): (x: unknown, y: unknown) => boolean {
  const proven = new WeakMap<object, WeakSet<object>>();
  const equal = (x: unknown, y: unknown): boolean => {
    if (Object.is(x, y)) return true;
    if (typeof x !== 'object' || typeof y !== 'object' || x === null || y === null) return false;
    if (proven.get(x)?.has(y)) return true;
    if (Array.isArray(x) !== Array.isArray(y) || Object.getPrototypeOf(x) !== Object.getPrototypeOf(y)) return false;
    const keys = Object.keys(x);
    if (keys.length !== Object.keys(y).length) return false;
    for (const key of keys) {
      if (!Object.prototype.hasOwnProperty.call(y, key)) return false;
      if (!equal((x as Record<string, unknown>)[key], (y as Record<string, unknown>)[key])) return false;
    }
    let set = proven.get(x);
    if (set === undefined) proven.set(x, (set = new WeakSet()));
    set.add(y);
    return true;
  };
  return equal;
}

function expectSame(equal: (x: unknown, y: unknown) => boolean, actual: unknown, expected: unknown, what: string): void {
  if (equal(actual, expected)) return;
  // Show the diff; if `toEqual` sees none (for example 0 and -0), fail anyway.
  expect(actual, what).toEqual(expected);
  throw new Error(`${what}: values differ only in strict equality (for example 0 and -0)`);
}

describe('step', () => {
  // echo-crypt Property 2: the same seed and the same inputs give the same run
  it('reproduces a run from the same level, attempt, and inputs, from the start or any step, without mutating its arguments', () => {
    fc.assert(
      fc.property(simRunArb, fc.nat(), ({ level, attempt, frames }, kPick) => {
        // Every state and frame is deep-frozen before `step` sees it, so a write would throw.
        const a = simulate(level, attempt, frames);
        const b = simulate(level, attempt, frames);
        const equal = createDeepEqual();
        expect(b.states.length).toBe(a.states.length);
        a.states.forEach((s, i) => expectSame(equal, b.states[i], s, `state ${i}`));
        a.events.forEach((e, i) => expectSame(equal, b.events[i], e, `events of step ${i}`));

        // Restarting from the state of step k with the remaining inputs reproduces the rest.
        const k = kPick % a.states.length;
        const rest = simulateFrom(a.states[k]!, frames.slice(k));
        expect(rest.states.length).toBe(a.states.length - k);
        rest.states.forEach((s, j) => expectSame(equal, s, a.states[k + j], `restart from ${k}: state ${k + j}`));
        rest.events.forEach((e, j) => expectSame(equal, e, a.events[k + j], `restart from ${k}: events of step ${k + j}`));

        // After an outcome, `step` returns the same state object and no events.
        const frame = deepFreeze({ ...(frames[k] ?? IDLE_FRAME) });
        for (const outcome of ['won', 'lost'] satisfies Outcome[]) {
          const ended: SimState = deepFreeze({ ...a.states[k]!, outcome, endedAtTick: a.states[k]!.tick });
          const result = step(ended, frame, STEP_SECONDS);
          expect(result.state).toBe(ended);
          expect(result.events).toEqual([]);
        }
        const last = a.states[a.states.length - 1]!;
        if (last.outcome !== 'playing') {
          const result = step(last, frame, STEP_SECONDS);
          expect(result.state).toBe(last);
          expect(result.events).toEqual([]);
        }
      }),
    );
  }, 60_000);
});
