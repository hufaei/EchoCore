/** D major pentatonic offsets from D5 (587.33 Hz), in semitones, from -12 to +12, ascending. */
export const SCALE_SEMITONES: readonly number[] = [-12, -10, -8, -5, -3, 0, 2, 4, 7, 9, 12];

/**
 * Snaps a playback-rate ratio to the nearest note of {@link SCALE_SEMITONES}.
 *
 * @param ratio - Playback-rate ratio, `> 0`.
 * @returns `2 ** (degree / 12)` for the nearest degree (the lower one on a tie, clamped to the
 *   ends). Non-decreasing in `ratio`.
 */
export function quantizeToScale(ratio: number): number {
  const semitones = 12 * Math.log2(ratio);
  let degree = SCALE_SEMITONES[0]!;
  // Ascending scan with a strict comparison keeps the lower degree on a tie.
  for (const candidate of SCALE_SEMITONES) {
    if (Math.abs(candidate - semitones) < Math.abs(degree - semitones)) degree = candidate;
  }
  return 2 ** (degree / 12);
}
