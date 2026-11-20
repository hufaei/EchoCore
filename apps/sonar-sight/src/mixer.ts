import { DUCK } from './config.js';

/** A ducking interval of the beacon bus, in app seconds, or `null` for none. */
export type Snapshot = { readonly startSeconds: number; readonly endSeconds: number } | null;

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
  const { factor, inSeconds, outSeconds } = DUCK;
  const into = Math.min(1, Math.max(0, (nowSeconds - snapshot.startSeconds) / inSeconds));
  const outOf = Math.min(1, Math.max(0, (nowSeconds - snapshot.endSeconds) / outSeconds));
  const down = into === 0 ? 1 : into === 1 ? factor : 1 - (1 - factor) * into;
  const up = outOf === 0 ? factor : outOf === 1 ? 1 : factor + (1 - factor) * outOf;
  return Math.max(down, up);
}
