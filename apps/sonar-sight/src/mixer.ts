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
 * Beacon-bus duck factor at `nowSeconds` (implemented in group 4).
 *
 * @returns `1` without a snapshot, before its start, or after `endSeconds + DUCK.outSeconds`;
 *   a linear ramp to `DUCK.factor` over `DUCK.inSeconds`; `DUCK.factor` until `endSeconds`;
 *   a linear ramp back to `1` over `DUCK.outSeconds`.
 */
export function duckFactor(nowSeconds: number, snapshot: Snapshot): number {
  throw new Error('not implemented');
}
