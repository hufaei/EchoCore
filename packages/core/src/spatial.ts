/**
 * Spatial mapping: turns a listener and a point into sound cues (pan, gain, low-pass cutoff,
 * echo delay, pitch).
 *
 * The geometry is exact; the mapping to sound is stylized (ADR-0001, `docs/adr/0001-stylized-acoustics-on-true-geometry.md`).
 * Every cue is perceptual, monotonic in distance and in occluding walls, and tunable through
 * {@link Tuning}. Nothing here models real acoustics.
 *
 * @packageDocumentation
 */
import { normalizeAngle } from './angle.js';
import { assertFinitePoint } from './geometry.js';
import type { Listener, Vec2 } from './scene.js';

/** Knobs for {@link spatialize}. Build one with {@link createTuning} so the ranges are checked. */
export interface Tuning {
  /** Loudest gain the mapping returns, as linear gain in `[0, 1]`. */
  readonly maxGain: number;
  /** Distance in meters, `> 0`, up to which the gain stays at `maxGain`. */
  readonly refDistance: number;
  /** Exponent of the inverse-distance loudness curve, `>= 0`. `0` disables distance falloff. */
  readonly rolloff: number;
  /** Linear gain factor applied once per occluding wall, in `[0, 1]`. */
  readonly wallGain: number;
  /** Low-pass cutoff for an open path ahead, in hertz, `> 0`. */
  readonly maxLowpassHz: number;
  /** Lowest low-pass cutoff, in hertz, in `(0, maxLowpassHz]`. */
  readonly minLowpassHz: number;
  /** Cutoff factor applied once per occluding wall, in `(0, 1]`. */
  readonly wallLowpassFactor: number;
  /** Cutoff factor for points behind the listener, in `(0, 1]`. */
  readonly rearLowpassFactor: number;
  /** Echo delay per meter of distance, in seconds per meter, `>= 0`. */
  readonly delayPerMeter: number;
  /** Longest echo delay, in seconds, `>= 0`. */
  readonly maxDelaySeconds: number;
  /** Playback-rate ratio at distance `0`, `> 0`. */
  readonly pitchNear: number;
  /** Playback-rate ratio at and beyond `pitchDistance`, in `(0, pitchNear]`. */
  readonly pitchFar: number;
  /** Distance in meters, `> 0`, at which the pitch reaches `pitchFar`. */
  readonly pitchDistance: number;
}

/** Sound cues for one point, as heard by one listener. */
export interface SpatialCue {
  /** Distance from the listener to the point, in meters. */
  readonly distance: number;
  /** Relative bearing in radians, in `(-PI, PI]`; positive is to the listener's right. `0` at distance `0`. */
  readonly bearing: number;
  /**
   * Stereo pan in `[-1, 1]`; positive is right. Exactly `0` straight ahead and straight behind.
   * The sign is a geometric guarantee only: whether a listener can tell front from back depends
   * on the browser's HRTF and is not promised. Rear low-pass dulling and turning are the aids.
   */
  readonly pan: number;
  /** Linear gain in `[0, maxGain]`. */
  readonly gain: number;
  /** Low-pass cutoff, in hertz. */
  readonly lowpassHz: number;
  /** Echo delay, in seconds. */
  readonly delaySeconds: number;
  /** Playback-rate ratio in `[pitchFar, pitchNear]`. */
  readonly pitchRatio: number;
}

/**
 * Default tuning. Frozen.
 *
 * - `maxGain` 0.8: headroom below full scale.
 * - `refDistance` 1 m: full gain within arm's reach.
 * - `rolloff` 1: inverse-distance loudness.
 * - `wallGain` 0.4: each wall about -8 dB, clearly audible.
 * - `maxLowpassHz` 20000: an open path is unfiltered.
 * - `minLowpassHz` 300: muffled but still audible.
 * - `wallLowpassFactor` 0.2: one wall drops the cutoff to 4 kHz.
 * - `rearLowpassFactor` 0.6: behind sounds slightly duller.
 * - `delayPerMeter` 0.03 s/m: about five times the physical round trip, so echoes are heard as echoes.
 * - `maxDelaySeconds` 1.2: caps the delay for far hits.
 * - `pitchNear` 1.5, `pitchFar` 0.75: near hits sound higher, like a parking sensor.
 * - `pitchDistance` 20 m: pitch stops falling beyond 20 m.
 */
export const DEFAULT_TUNING: Tuning = Object.freeze({
  maxGain: 0.8,
  refDistance: 1,
  rolloff: 1,
  wallGain: 0.4,
  maxLowpassHz: 20000,
  minLowpassHz: 300,
  wallLowpassFactor: 0.2,
  rearLowpassFactor: 0.6,
  delayPerMeter: 0.03,
  maxDelaySeconds: 1.2,
  pitchNear: 1.5,
  pitchFar: 0.75,
  pitchDistance: 20,
});

const positive = (v: number): boolean => v > 0;
const nonNegative = (v: number): boolean => v >= 0;
const inClosedUnit = (v: number): boolean => v >= 0 && v <= 1;
const inHalfOpenUnit = (v: number): boolean => v > 0 && v <= 1;

/** Per-field range check and its wording for error messages. Finiteness is checked separately. */
const FIELD_RANGES: Readonly<Record<keyof Tuning, readonly [check: (v: number) => boolean, range: string]>> = {
  maxGain: [inClosedUnit, 'in [0, 1]'],
  refDistance: [positive, '> 0'],
  rolloff: [nonNegative, '>= 0'],
  wallGain: [inClosedUnit, 'in [0, 1]'],
  maxLowpassHz: [positive, '> 0'],
  minLowpassHz: [positive, '> 0'],
  wallLowpassFactor: [inHalfOpenUnit, 'in (0, 1]'],
  rearLowpassFactor: [inHalfOpenUnit, 'in (0, 1]'],
  delayPerMeter: [nonNegative, '>= 0'],
  maxDelaySeconds: [nonNegative, '>= 0'],
  pitchNear: [positive, '> 0'],
  pitchFar: [positive, '> 0'],
  pitchDistance: [positive, '> 0'],
};

/**
 * Builds a validated tuning by merging `overrides` into {@link DEFAULT_TUNING}.
 *
 * @param overrides - Fields to change. Each must be finite and inside the range in its {@link Tuning} TSDoc.
 * @returns A new frozen tuning.
 * @throws RangeError naming the key when an own enumerable string key of `overrides` is not a
 *   {@link Tuning} field; naming the field when a value is out of range or not finite
 *   (including an explicit `undefined`), or when `minLowpassHz > maxLowpassHz` or
 *   `pitchFar > pitchNear`.
 */
export function createTuning(overrides?: Partial<Tuning>): Tuning {
  for (const key of Object.keys(overrides ?? {})) {
    // A typo such as `maxgain` must not silently leave a hearing-safety default in place.
    if (!Object.hasOwn(FIELD_RANGES, key)) throw new RangeError(`Tuning has no field named ${key}`);
  }
  const tuning: Tuning = { ...DEFAULT_TUNING, ...overrides };
  for (const field of Object.keys(FIELD_RANGES) as (keyof Tuning)[]) {
    const value = tuning[field];
    const [check, range] = FIELD_RANGES[field];
    if (!Number.isFinite(value) || !check(value)) {
      throw new RangeError(`Tuning ${field} must be a finite number ${range}, got ${value}`);
    }
  }
  if (tuning.minLowpassHz > tuning.maxLowpassHz) {
    throw new RangeError(
      `Tuning minLowpassHz (${tuning.minLowpassHz}) must not exceed maxLowpassHz (${tuning.maxLowpassHz})`,
    );
  }
  if (tuning.pitchFar > tuning.pitchNear) {
    throw new RangeError(`Tuning pitchFar (${tuning.pitchFar}) must not exceed pitchNear (${tuning.pitchNear})`);
  }
  return Object.freeze(tuning);
}

/**
 * Relative bearing of `point` as seen by `listener`.
 *
 * @param listener - Position in meters and heading in radians.
 * @param point - Position in meters.
 * @returns Radians in `(-PI, PI]`; positive means the point is on the listener's right.
 *   `0` when the point equals the listener position. Never `-0`.
 * @throws RangeError when `point`, `listener.position`, or `listener.heading` is not finite.
 */
export function relativeBearing(listener: Listener, point: Vec2): number {
  if (!Number.isFinite(listener.heading)) {
    throw new RangeError(`listener heading must be a finite number, got ${listener.heading}`);
  }
  assertFinitePoint(point, 'point');
  assertFinitePoint(listener.position, 'listener position');
  const dx = point.x - listener.position.x;
  const dy = point.y - listener.position.y;
  // `atan2(-0, -0)` is `-PI`, so coincident points need an explicit answer.
  if (dx === 0 && dy === 0) return 0;
  return normalizeAngle(Math.atan2(dy, dx) - listener.heading);
}

/**
 * Maps a point to stylized sound cues for a listener (ADR-0001).
 *
 * @param listener - Position in meters and heading in radians.
 * @param point - Sound position in meters. Any finite point, inside the scene bounds or not.
 * @param occludingWalls - Number of walls between the listener and the point, for example from `wallsBetween`.
 * @param tuning - From {@link DEFAULT_TUNING} or {@link createTuning}; not revalidated here.
 * @returns The cues; all fields are finite for valid input.
 * @throws RangeError when `occludingWalls` is not a non-negative integer, or when `point`,
 *   `listener.position`, or `listener.heading` is not finite.
 */
export function spatialize(
  listener: Listener,
  point: Vec2,
  occludingWalls: number,
  tuning: Tuning = DEFAULT_TUNING,
): SpatialCue {
  if (!Number.isInteger(occludingWalls) || occludingWalls < 0) {
    throw new RangeError(`spatialize occludingWalls must be a non-negative integer, got ${occludingWalls}`);
  }
  const bearing = relativeBearing(listener, point); // validates both points and the heading
  const t = tuning;
  const w = occludingWalls;
  const distance = Math.hypot(point.x - listener.position.x, point.y - listener.position.y);
  // `Math.sin(Math.PI)` is about 1.2e-16, not 0.
  const pan = bearing === 0 || bearing === Math.PI ? 0 : Math.sin(bearing);
  // Both bases are in [0, 1] and `0 ** 0` is 1, so neither power can overflow or yield NaN.
  const gain = t.maxGain * (t.refDistance / Math.max(distance, t.refDistance)) ** t.rolloff * t.wallGain ** w;
  const rear = Math.abs(bearing) > Math.PI / 2 ? t.rearLowpassFactor : 1;
  const lowpassHz = Math.max(t.minLowpassHz, t.maxLowpassHz * t.wallLowpassFactor ** w * rear);
  // An overflowing product becomes Infinity, which `min` caps.
  const delaySeconds = Math.min(t.maxDelaySeconds, distance * t.delayPerMeter);
  // Rounding can land below pitchFar for extreme pitchNear / pitchFar ratios.
  const pitchRatio = Math.max(
    t.pitchFar,
    t.pitchNear + (t.pitchFar - t.pitchNear) * Math.min(1, distance / t.pitchDistance),
  );
  return { distance, bearing, pan, gain, lowpassHz, delaySeconds, pitchRatio };
}
