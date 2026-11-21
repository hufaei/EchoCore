import { DUCK, REAR_FULL_RADIANS, REAR_MIN_FACTOR, REAR_START_RADIANS } from './config.js';

/**
 * Low-pass cutoff factor for a beacon loop whose source is at `bearingRadians` from straight ahead.
 *
 * It is `1` up to `REAR_START_RADIANS`, falls along a smoothstep to `REAR_MIN_FACTOR` at
 * `REAR_FULL_RADIANS`, and stays there behind. Turning therefore never makes a sustained loop jump,
 * which the core's hard step at 90 degrees did.
 *
 * @param bearingRadians - Relative bearing in radians; only its magnitude matters.
 * @returns A factor in `[REAR_MIN_FACTOR, 1]`.
 */
export function rearCutoffFactor(bearingRadians: number): number {
  const span = REAR_FULL_RADIANS - REAR_START_RADIANS;
  const t = Math.min(1, Math.max(0, (Math.abs(bearingRadians) - REAR_START_RADIANS) / span));
  return 1 - (1 - REAR_MIN_FACTOR) * (t * t * (3 - 2 * t));
}

/**
 * A ducking interval of the beacon bus, in app seconds, or `null` for none. `factor` is the depth of
 * the duck in `(0, 1]`; without it the ping and sweep duck of `DUCK.factor` applies.
 */
export type Snapshot = { readonly startSeconds: number; readonly endSeconds: number; readonly factor?: number } | null;

/**
 * Multiplies gain factors, each clamped to `[0, 1]` first (`NaN` counts as `0`).
 *
 * @returns Linear gain in `[0, 1]`; `1` for no factors.
 */
export function composeGain(...factors: number[]): number {
  let gain = 1;
  for (const factor of factors) gain *= Number.isNaN(factor) ? 0 : Math.min(1, Math.max(0, factor));
  return gain;
}

/**
 * Beacon-bus duck factor at `nowSeconds`.
 *
 * @returns `1` without a snapshot, before its start, or after `endSeconds + DUCK.outSeconds`;
 *   a linear ramp to `DUCK.factor` over `DUCK.inSeconds`; `DUCK.factor` until `endSeconds`;
 *   a linear ramp back to `1` over `DUCK.outSeconds`. Formally `max(down, up)`, which stays continuous
 *   and in `[DUCK.factor, 1]` for a snapshot shorter than the ramp-in (a cancelled sweep).
 */
export function duckFactor(nowSeconds: number, snapshot: Snapshot): number {
  if (snapshot === null) return 1;
  const { inSeconds, outSeconds } = DUCK;
  const factor = snapshot.factor ?? DUCK.factor;
  const into = Math.min(1, Math.max(0, (nowSeconds - snapshot.startSeconds) / inSeconds));
  const outOf = Math.min(1, Math.max(0, (nowSeconds - snapshot.endSeconds) / outSeconds));
  const down = into === 0 ? 1 : into === 1 ? factor : 1 - (1 - factor) * into;
  const up = outOf === 0 ? factor : outOf === 1 ? 1 : factor + (1 - factor) * outOf;
  return Math.max(down, up);
}
