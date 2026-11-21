import fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import type { SpatialCue } from '@jltnoorg/echocore';
import { wallsBetween } from '@jltnoorg/echocore';
import { beaconCue, beaconTranspose } from '../src/beacons.js';
import type { Building, Landmark } from '../src/building.js';
import { BEACON_TUNING } from '../src/config.js';
import { directSound, headLockedSound, stepSounds } from '../src/cues.js';
import type { SoundRequest } from '../src/cues.js';
import { composeGain, duckFactor } from '../src/mixer.js';
import { listenerOf, step } from '../src/motion.js';
import { parseStoredVolume } from '../src/settings.js';
import { planPing, planSweep } from '../src/sonar-plan.js';
import { landmarkSound } from '../src/study.js';
import type { SoundId } from '../src/synth/recipes.js';
import type { Kind } from '../src/tags.js';
import { createVariantPicker } from '../src/variants.js';
import {
  boundsArb,
  buildingAndBeaconListenerArb,
  buildingAndListenerArb,
  listenerIn,
  pickerSeedArb,
  snapshotAndTimeArb,
  stepExplorerArb,
} from './arbitraries.js';

// This file is the one Property 8 test (tasks.md notes): one describe block with a test per source
// of gains. Group 3: the sonar plans, step outcomes, and composeGain. Group 4: head-locked sounds,
// parseStoredVolume, beacon loop cues with the duck, and the beacon enter and exit sounds. Group 8: the sound of a
// browsed or practiced place (`landmarkSound`), for silent landmarks and beacons alike.

/** The sounds the sound table plays head-locked: the UI sounds, the step, and the ping. */
const HEAD_LOCKED_SOUNDS: readonly SoundId[] = [
  'ping', 'sweepStart', 'step', 'uiTick', 'toggleOn', 'toggleOff', 'whereAmI', 'start', 'error',
];

/** Plays per sound in a row, so later shuffle states of the picker are covered as well as the first. */
const playsArb = fc.integer({ min: 1, max: 4 });

const beaconsOf = (building: Building): (Landmark & { kind: Kind })[] =>
  building.landmarks.filter((l): l is Landmark & { kind: Kind } => l.kind !== null);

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

  test('head-locked sounds: every UI sound id, the step, and the ping', () => {
    fc.assert(
      fc.property(boundsArb.chain(listenerIn), pickerSeedArb, playsArb, (listener, seed, plays) => {
        const picker = createVariantPicker(seed);
        for (let i = 0; i < plays; i++) {
          for (const sound of HEAD_LOCKED_SOUNDS) assertRequests([headLockedSound(listener, sound, picker)]);
        }
      }),
    );
  });

  // The stored volume becomes the engine's master gain.
  test('parseStoredVolume of any string or null is in [0, 1]', () => {
    const storedArb = fc.oneof(
      fc.constant(null),
      fc.string(),
      fc.string({ unit: 'binary' }),
      fc.double().map(String),
      fc.double({ min: -2, max: 2 }).map((v) => ` ${v}\n`),
      fc.constantFrom('', ' ', '\u00a0', 'NaN', 'Infinity', '-Infinity', '-0', '1e-400', '1e400', '0x1', '0b1', '1.0000001', '.5', '5e-1'),
    );
    fc.assert(
      fc.property(storedArb, (raw) => {
        const volume = parseStoredVolume(raw);
        expect(typeof volume === 'number' && volume >= 0 && volume <= 1, `${JSON.stringify(raw)} gives ${volume}`).toBe(true);
      }),
    );
  });

  test('beacon loop cues: every beacon with the duck at any time and snapshot', () => {
    fc.assert(
      fc.property(buildingAndBeaconListenerArb, snapshotAndTimeArb, ({ building, listener }, { snapshot, time }) => {
        const duck = duckFactor(time, snapshot);
        for (const landmark of beaconsOf(building)) {
          assertCueRule(beaconCue(building, landmark, listener, duck).cue, `loop of ${landmark.emitterId}`);
        }
      }),
    );
  });

  test('beacon enter and exit sounds: every beacon, with its walls and its kind transpose', () => {
    fc.assert(
      fc.property(buildingAndBeaconListenerArb, pickerSeedArb, playsArb, ({ building, listener }, seed, plays) => {
        const picker = createVariantPicker(seed);
        for (const landmark of beaconsOf(building)) {
          const walls = wallsBetween(building.scene, listener.position, landmark.position);
          const transpose = beaconTranspose(landmark.kind);
          for (let i = 0; i < plays; i++) {
            for (const sound of ['beaconEnter', 'beaconExit'] as const) {
              assertRequests([directSound(listener, landmark.position, walls, sound, BEACON_TUNING, picker, transpose)]);
            }
          }
        }
      }),
    );
  });

  // R17.4: a browsed place plays `landmark` or its kind's `beaconEnter`; every landmark, not only beacons.
  test('landmark sounds: every landmark, silent or a beacon, with its walls', () => {
    fc.assert(
      fc.property(buildingAndBeaconListenerArb, pickerSeedArb, playsArb, ({ building, listener }, seed, plays) => {
        const picker = createVariantPicker(seed);
        for (const landmark of building.landmarks) {
          for (let i = 0; i < plays; i++) assertRequests([landmarkSound(building, listener, landmark, picker)]);
        }
      }),
    );
  });
});
