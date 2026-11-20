/** `localStorage` key of the stored master volume. */
export const VOLUME_KEY = 'sonar-sight.volume';

/** Master volume used when nothing valid is stored, as a linear gain. */
export const DEFAULT_VOLUME = 0.8;

/**
 * Reads a stored master volume.
 *
 * @param raw - The stored string, or `null` when nothing is stored.
 * @returns `Number(raw)` rounded to the nearest 0.05 when it is a finite number in `[0, 1]`; otherwise
 *   `DEFAULT_VOLUME`, also for `null` and blank strings (which `Number` would turn into `0`).
 */
export function parseStoredVolume(raw: string | null): number {
  // `trim` strips exactly the characters `Number` ignores, so this catches every string `Number` reads as 0.
  if (raw === null || raw.trim() === '') return DEFAULT_VOLUME;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 && n <= 1 ? roundToStep(n) : DEFAULT_VOLUME;
}

const roundToStep = (volume: number): number => Math.round(volume * 20) / 20;

/**
 * Moves the master volume by one key step.
 *
 * @param current - Linear gain in `[0, 1]`.
 * @param delta - Signed change, for example `0.05` or `-0.05`.
 * @returns `current + delta` rounded to the nearest 0.05 and clamped to `[0, 1]`.
 */
export function stepVolume(current: number, delta: number): number {
  return Math.min(1, Math.max(0, roundToStep(current + delta)));
}
