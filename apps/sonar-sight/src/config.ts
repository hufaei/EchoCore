import { createTuning } from '@jltnoorg/echocore';

// Movement and turning.

/** Length of one step, in meters. */
export const STEP_METERS = 0.5;
/** Radius of the listener's body for collisions and the bounds inset, in meters. */
export const BODY_RADIUS_METERS = 0.25;
/** One turn step, in radians (15 degrees). */
export const TURN_STEP_RADIANS = Math.PI / 12;
/** Turn steps in a full circle. */
export const TURN_STEPS_PER_CIRCLE = 24;
/** Turn steps of one Shift turn (90 degrees). */
export const SHIFT_TURN_STEPS = 6;
/** Shortest interval between accepted auto-repeated steps, in seconds (at most 2 m/s). */
export const STEP_REPEAT_SECONDS = 0.25;
/** Shortest interval between accepted auto-repeated turns, in seconds. */
export const TURN_REPEAT_SECONDS = 0.15;

// Tunings, buses, and the snapshot.

/** Echo and bump tuning: gentle rolloff so far walls stay audible, and clearly duller behind. */
export const ECHO_TUNING = createTuning({ rolloff: 0.5, rearLowpassFactor: 0.1 });

/**
 * Beacon tuning. The pitch is fixed because `updateLoop` does not change the playback rate;
 * one wall drops a beacon to a 2 kHz cutoff and 0.4 gain.
 */
export const BEACON_TUNING = createTuning({
  refDistance: 2,
  rolloff: 0.5,
  wallLowpassFactor: 0.1,
  rearLowpassFactor: 0.1,
  pitchNear: 1,
  pitchFar: 1,
});

/** Linear gain of each bus, in `[0, 1]`. */
export const BUS = { sonar: 1, beacon: 0.6, ui: 0.7 } as const;

/** Beacon-bus ducking during a ping or sweep: linear factor (-3 dB), ramp in and ramp out in seconds. */
export const DUCK = { factor: 0.708, inSeconds: 0.08, outSeconds: 0.3 } as const;

// Beacons.

/** Most beacon loops held at once, playing and releasing together. */
export const BEACON_BUDGET = 6;
/** Farthest Euclidean distance of a selected beacon, in meters. */
export const BEACON_RANGE_METERS = 30;
/** Time from a beacon's release to its stop, in seconds. */
export const BEACON_RELEASE_SECONDS = 0.3;

// Ping and sweep.

/** Reach of pings and sweeps, in meters. */
export const SONAR_RANGE_METERS = 20;
/** Width of the ping fan, in radians (90 degrees). */
export const PING_SPREAD_RADIANS = Math.PI / 2;
/** Rays in the ping fan, about 1 degree apart. */
export const PING_RAY_COUNT = 91;
/** Every this many ping rays one gets an echo: rays 0, 15, ..., 90. */
export const PING_AUDIO_RAY_STRIDE = 15;
/** Sectors of a sweep. */
export const SWEEP_SECTORS = 16;
/** Width of one sweep sector, in radians (22.5 degrees). */
export const SWEEP_SECTOR_RADIANS = (2 * Math.PI) / SWEEP_SECTORS;
/** Rays in one sweep sector; the echo comes from the center ray. */
export const SWEEP_SECTOR_RAYS = 23;
/** Delay from the Enter press to sector 0, in seconds. */
export const SWEEP_LEAD_SECONDS = 0.2;
/** Interval between sweep sectors, in seconds. */
export const SWEEP_SPACING_SECONDS = 0.125;
/** Time a ping or sweep stays busy after its last sound starts, in seconds. */
export const SONAR_TAIL_SECONDS = 0.15;
/** Lead time for handing a sweep echo to the engine before its start, in seconds. */
export const SWEEP_HANDOFF_SECONDS = 0.05;
/**
 * Sonar pulse speed, in meters per second (about 33.3). The inverse of the echo delay per meter,
 * so a wall lights up when its echo starts.
 */
export const PULSE_SPEED = 1 / ECHO_TUNING.delayPerMeter;

// Visuals.

/** Duration of the bump flash, in seconds. */
export const BUMP_FLASH_SECONDS = 0.4;
/** Time a revealed marker stays at full opacity, in seconds. */
export const REVEAL_HOLD_SECONDS = 0.3;
/** Fade of a revealed marker after the hold, in seconds; halved under reduced motion. */
export const REVEAL_FADE_SECONDS = 1.2;
/** Opacity of a remembered marker, in `[0, 1]`. */
export const REMEMBERED_OPACITY = 0.35;
/** Scale of the sonar and overlay canvases, in CSS pixels per meter (multiply by the device pixel ratio). */
export const PIXELS_PER_METER_CSS = 24;
/** Sonar accent color, the core renderer's default cyan. */
export const SONAR_COLOR = '#00e5ff';

// Sound variation.

/** Seed of the play-time variant picker, separate from the synthesis seeds. */
export const VARIANT_PICKER_SEED = 0x50a7;
