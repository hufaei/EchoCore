/**
 * The game's key: D minor (R13.8). Pitched sounds use these notes, except the named exceptions
 * (`escape` ends on F-sharp, `deathSting` adds E-flat, the Shepard glide and whisper bends pass between notes).
 */
export const D_MINOR_HZ = {
  D2: 73.5, // 73.42 rounded so a 6 s loop holds 441 whole cycles
  A2: 110,
  D3: 146.83,
  F3: 174.61,
  A3: 220,
  D4: 293.66,
  F4: 349.23,
  A4: 440,
  D5: 587.33,
  F5: 698.46,
  A5: 880,
} as const;

export type Note = keyof typeof D_MINOR_HZ;

/** The named exceptions to the key, by note. */
export const KEY_EXCEPTIONS_HZ = { 'F#5': 739.99, Eb4: 311.13 } as const;

/** The frequency of a note of the key, in hertz. */
export function noteHz(note: Note): number {
  return D_MINOR_HZ[note];
}

/** A frequency ratio for `semitones` (positive is up). */
export function semitones(n: number): number {
  return 2 ** (n / 12);
}
