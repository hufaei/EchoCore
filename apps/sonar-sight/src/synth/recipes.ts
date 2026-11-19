import type { BUS } from '../config.js';

/** Every sound of the design's sound table. */
export type SoundId =
  | 'ping'
  | 'echo'
  | 'sweepStart'
  | 'step'
  | 'bump'
  | 'uiTick'
  | 'toggleOn'
  | 'toggleOff'
  | 'whereAmI'
  | 'start'
  | 'error'
  | 'beaconEnter'
  | 'beaconExit'
  | 'loopExit'
  | 'loopEscalator'
  | 'loopHazard';

/** A mixing bus: `sonar`, `beacon`, or `ui`. */
export type Bus = keyof typeof BUS;

/** Play-time metadata of one sound. */
export interface SoundInfo {
  /** Number of synthesized variants. */
  readonly variants: number;
  /** Largest random pitch offset, as a fraction (0.01 is +/-1 %). */
  readonly pitchOffset: number;
  readonly bus: Bus;
  /** Linear gain in `[0, 1]`. */
  readonly level: number;
}

// Pitched sounds vary by +/-1 % so they stay in key; unpitched step and bump by +/-3 %.
// One-variant sounds are rare and get no randomization.
/** Variant count, pitch offset, bus, and level of every sound, from the sound table. */
export const SOUNDS: Readonly<Record<SoundId, SoundInfo>> = {
  ping: { variants: 3, pitchOffset: 0.01, bus: 'sonar', level: 0.35 },
  echo: { variants: 4, pitchOffset: 0.01, bus: 'sonar', level: 0.7 },
  sweepStart: { variants: 3, pitchOffset: 0.01, bus: 'sonar', level: 0.3 },
  step: { variants: 4, pitchOffset: 0.03, bus: 'ui', level: 0.25 },
  bump: { variants: 3, pitchOffset: 0.03, bus: 'ui', level: 0.5 },
  uiTick: { variants: 3, pitchOffset: 0.01, bus: 'ui', level: 0.2 },
  toggleOn: { variants: 3, pitchOffset: 0.01, bus: 'ui', level: 0.3 },
  toggleOff: { variants: 3, pitchOffset: 0.01, bus: 'ui', level: 0.3 },
  whereAmI: { variants: 3, pitchOffset: 0.01, bus: 'ui', level: 0.3 },
  start: { variants: 1, pitchOffset: 0, bus: 'ui', level: 0.25 },
  error: { variants: 1, pitchOffset: 0, bus: 'ui', level: 0.3 },
  beaconEnter: { variants: 3, pitchOffset: 0.01, bus: 'beacon', level: 0.4 },
  beaconExit: { variants: 3, pitchOffset: 0.01, bus: 'beacon', level: 0.35 },
  loopExit: { variants: 1, pitchOffset: 0, bus: 'beacon', level: 0.5 },
  loopEscalator: { variants: 1, pitchOffset: 0, bus: 'beacon', level: 0.6 },
  loopHazard: { variants: 1, pitchOffset: 0, bus: 'beacon', level: 0.45 },
};

// Task 4.2 adds the synthesis parameters of every sound as data (`RECIPES`).
