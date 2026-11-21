import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { guideStep, NOISE_HINT, WAVE_HINT } from '../src/guide';
import type { CardId, GuideObservation, GuideState } from '../src/guide';

/** The design's length of a timed light hint, written out so a changed constant in `config.ts` is noticed. */
const HINT_SECONDS = 8;

/** A boolean that is `true` once in `outOf`, so triggers overlap often but not always. */
const rareTrue = (outOf: number): fc.Arbitrary<boolean> =>
  fc.oneof({ weight: 1, arbitrary: fc.constant(true) }, { weight: outOf - 1, arbitrary: fc.constant(false) });

/** Seconds since a timed hint started: not yet, or a time on both sides of the 8 s end, including its edges. */
const startedArb: fc.Arbitrary<number | null> = fc.oneof(
  { weight: 2, arbitrary: fc.constant(null) },
  { weight: 4, arbitrary: fc.double({ min: 0, max: 20, noNaN: true }) },
  { weight: 1, arbitrary: fc.constantFrom(0, 7.99, 8) },
);

interface Step {
  readonly dSeconds: number;
  readonly dMeters: number;
  readonly levelIndex: number;
  readonly outcome: GuideObservation['outcome'];
  readonly clapped: boolean;
  readonly noiseRaisedSeconds: number | null;
  readonly waveSeenSeconds: number | null;
  readonly keyTakenNow: boolean;
}

interface Run {
  readonly doneAt: number;
  readonly steps: readonly Step[];
}

const stepArb: fc.Arbitrary<Step> = fc.record({
  dSeconds: fc.double({ min: 0, max: 3, noNaN: true }),
  dMeters: fc.double({ min: 0, max: 1.5, noNaN: true }),
  levelIndex: fc.oneof({ weight: 6, arbitrary: fc.constant(0) }, { weight: 1, arbitrary: fc.constantFrom(1, 2) }),
  outcome: fc.oneof(
    { weight: 8, arbitrary: fc.constant<GuideObservation['outcome']>('playing') },
    { weight: 1, arbitrary: fc.constantFrom<GuideObservation['outcome'][]>('won', 'lost') },
  ),
  clapped: rareTrue(2),
  noiseRaisedSeconds: startedArb,
  waveSeenSeconds: startedArb,
  keyTakenNow: rareTrue(3),
});

const runArb: fc.Arbitrary<Run> = fc.record({
  // The first call index at which `done` is true: never, from the start, or flipping mid-run.
  doneAt: fc.oneof(
    { weight: 3, arbitrary: fc.constant(Infinity) },
    { weight: 1, arbitrary: fc.constant(0) },
    { weight: 2, arbitrary: fc.integer({ min: 1, max: 199 }) },
  ),
  steps: fc.array(stepArb, { minLength: 1, maxLength: 200 }),
});

/** Cumulative sums keep `playSeconds` and `movedMeters` non-decreasing. */
function toObservations(run: Run): GuideObservation[] {
  let playSeconds = 0;
  let movedMeters = 0;
  return run.steps.map((s, i) => {
    playSeconds += s.dSeconds;
    movedMeters += s.dMeters;
    return {
      done: i >= run.doneAt,
      levelIndex: s.levelIndex,
      outcome: s.outcome,
      playSeconds,
      movedMeters,
      clapped: s.clapped,
      noiseRaisedSeconds: s.noiseRaisedSeconds,
      waveSeenSeconds: s.waveSeenSeconds,
      keyTakenNow: s.keyTakenNow,
    };
  });
}

describe('guide', () => {
  // echo-crypt Property 11: the guide shows each card once, in level 1 only, and only when its trigger holds
  it('shows each card once, in level 1 only, and only when its trigger holds', () => {
    fc.assert(
      fc.property(runArb, (run) => {
        let state: GuideState = Object.freeze({ shown: new Set<CardId>(), noiseHintDone: false, waveHintDone: false });
        // Tracked here, not read from the returned state, so a state that forgets or invents something is caught.
        const seen = new Set<CardId>();
        let noiseDone = false;
        let waveDone = false;

        for (const [i, o] of toObservations(run).entries()) {
          const input = Object.freeze({ ...o });
          const shownBefore = [...state.shown];
          const result = guideStep(state, input);

          // Never mutates its arguments (a frozen object cannot stop `Set.add`, hence the snapshot) and is deterministic.
          expect([...state.shown], `step ${i}: the input state was mutated`).toEqual(shownBefore);
          const again = guideStep(state, input);
          expect(again.card, `step ${i}: same input, different card`).toBe(result.card);
          expect(again.hint, `step ${i}: same input, different hint`).toBe(result.hint);
          expect(again.noiseHint, `step ${i}: same input, different noise hint`).toBe(result.noiseHint);
          expect(again.state, `step ${i}: same input, different state`).toEqual(result.state);

          const applies = !o.done && o.levelIndex === 0 && o.outcome === 'playing';
          if (!applies) {
            expect(result.hint, `step ${i}: hint outside level 1, when done, or after the attempt ended`).toBe('');
            expect(result.noiseHint, `step ${i}: noise hint outside level 1, when done, or after the attempt ended`).toBe('');
            expect(result.state, `step ${i}: a call that does not apply changed the state`).toBe(state);
          } else {
            // A timed hint shows exactly while it is under 8 s old and has not run its full time before.
            const noiseOn = !noiseDone && o.noiseRaisedSeconds !== null && o.noiseRaisedSeconds < HINT_SECONDS;
            const waveOn = !waveDone && o.waveSeenSeconds !== null && o.waveSeenSeconds < HINT_SECONDS;
            expect(result.noiseHint, `step ${i}: noise hint`).toBe(noiseOn ? NOISE_HINT : '');
            expect(result.hint === WAVE_HINT, `step ${i}: wave hint`).toBe(waveOn);
            if (o.noiseRaisedSeconds !== null && o.noiseRaisedSeconds >= HINT_SECONDS) noiseDone = true;
            if (o.waveSeenSeconds !== null && o.waveSeenSeconds >= HINT_SECONDS) waveDone = true;
          }

          // The wake card comes once, when the key is taken in level 1, and never otherwise.
          const expected: CardId | null = applies && o.keyTakenNow && !seen.has('wake') ? 'wake' : null;
          expect(result.card, `step ${i}: wrong card`).toBe(expected);
          if (result.card !== null) {
            expect(seen.has(result.card), `step ${i}: ${result.card} shown twice`).toBe(false);
            seen.add(result.card);
          }
          expect(result.state.shown, `step ${i}: the returned state does not list the shown cards`).toEqual(seen);
          expect(result.state.noiseHintDone, `step ${i}: noiseHintDone`).toBe(noiseDone);
          expect(result.state.waveHintDone, `step ${i}: waveHintDone`).toBe(waveDone);

          state = Object.freeze(result.state);
        }
      }),
    );
  }, 30_000);
});
