import fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import type { SpatialCue } from '@jltnoorg/echocore';
import { stepSounds } from '../src/cues.js';
import type { SoundRequest } from '../src/cues.js';
import { composeGain } from '../src/mixer.js';
import { listenerOf, step } from '../src/motion.js';
import { planPing, planSweep } from '../src/sonar-plan.js';
import { createVariantPicker } from '../src/variants.js';
import { buildingAndListenerArb, pickerSeedArb, stepExplorerArb } from './arbitraries.js';

// This file is the one Property 8 test (tasks.md, group 3 notes). Group 3 covers the sonar plans,
// step outcomes, and composeGain. Group 4 adds, as further tests in the same describe block:
// headLockedSound for every UI sound id (4.1), parseStoredVolume of any string or null (4.1),
// beaconCue with duckFactor(time, snapshot) and directSound for beaconEnter and beaconExit (4.5).

/** Web Audio params are 32-bit floats: a finite double such as 1e39 becomes Infinity there. */
const isFiniteFloat32 = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(Math.fround(v));

/**
 * Mirrors the core engine's cue rule (`assertCue` in packages/core/src/audio-engine.ts), which
 * `playOneShot`, `startLoop`, and `updateLoop` apply and which throws a RangeError at play time.
 */
function assertCueRule(cue: SpatialCue, what: string): void {
  const { gain, lowpassHz, pitchRatio, delaySeconds } = cue;
  expect(typeof gain === 'number' && gain >= 0 && gain <= 1, `${what}: gain ${String(gain)}`).toBe(true);
  expect(isFiniteFloat32(lowpassHz) && lowpassHz > 0, `${what}: lowpassHz ${lowpassHz}`).toBe(true);
  expect(isFiniteFloat32(pitchRatio) && pitchRatio > 0, `${what}: pitchRatio ${pitchRatio}`).toBe(true);
  expect(isFiniteFloat32(delaySeconds) && delaySeconds >= 0, `${what}: delaySeconds ${delaySeconds}`).toBe(true);
}

const assertRequests = (requests: readonly SoundRequest[]): void => {
  for (const request of requests) assertCueRule(request.cue, request.sound);
};

/** Any double, with the special values the clamp must handle drawn often. */
const anyFactorArb = fc.oneof(
  fc.double(),
  fc.constantFrom(NaN, Infinity, -Infinity, -0, 0, 1, -1, 2, Number.MAX_VALUE, -Number.MIN_VALUE),
);
const unitFactorArb = fc.double({ min: 0, max: 1, noNaN: true });

// sonar-sight Property 8: every gain sent to the engine is in [0, 1]
describe('sonar-sight Property 8: every gain sent to the engine is in [0, 1]', () => {
  test('ping plans: the ping sound and every echo', () => {
    fc.assert(
      fc.property(buildingAndListenerArb, pickerSeedArb, ({ building, listener }, seed) => {
        assertRequests(planPing(building, listener, createVariantPicker(seed)).sounds);
      }),
    );
  });

  test('sweep plans: the start sound and every sector echo', () => {
    fc.assert(
      fc.property(buildingAndListenerArb, pickerSeedArb, ({ building, listener }, seed) => {
        const plan = planSweep(building, listener, createVariantPicker(seed));
        assertRequests([plan.start, ...plan.sectors.flatMap((s) => (s.echo === null ? [] : [s.echo]))]);
      }),
    );
  });

  test('step outcomes: the step sound when moved, the bump from the target when blocked', () => {
    fc.assert(
      fc.property(stepExplorerArb, fc.constantFrom<1 | -1>(1, -1), pickerSeedArb, (explorer, direction, seed) => {
        const result = step(explorer, direction);
        const sounds = stepSounds(listenerOf(result.explorer), result.outcome, result.target, createVariantPicker(seed));
        expect(sounds.length).toBeGreaterThanOrEqual(1);
        assertRequests(sounds);
      }),
    );
  });

  test('composeGain of up to 6 arbitrary doubles is in [0, 1], and the plain product for factors in [0, 1]', () => {
    fc.assert(
      fc.property(fc.array(fc.oneof(anyFactorArb, unitFactorArb), { maxLength: 6 }), (factors) => {
        const gain = composeGain(...factors);
        expect(typeof gain === 'number' && gain >= 0 && gain <= 1, `gain ${gain}`).toBe(true);
      }),
    );
    fc.assert(
      fc.property(fc.array(unitFactorArb, { maxLength: 6 }), (factors) => {
        const product = factors.reduce((p, f) => p * f, 1);
        // `===` so that a `-0` factor and a `0` result count as equal.
        const gain = composeGain(...factors);
        expect(gain === product, `composeGain ${gain}, product ${product}`).toBe(true);
      }),
    );
  });
});
