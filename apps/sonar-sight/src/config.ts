import { createTuning } from '@jltnoorg/echocore';

// Movement and turning.

/** Length of one step, in meters. */
export const STEP_METERS = 0.5;
/** Radius of the listener's body for collisions and the bounds inset, in meters. */
export const BODY_RADIUS_METERS = 0.25;
/** One turn step, in radians (5 degrees). */
export const TURN_STEP_RADIANS = Math.PI / 36;
/** Turn steps in a full circle. */
export const TURN_STEPS_PER_CIRCLE = 72;
/** Turn steps of one Shift turn (90 degrees). */
export const SHIFT_TURN_STEPS = 18;
/** Shortest interval between accepted auto-repeated steps, in seconds (at most 2 m/s). */
export const STEP_REPEAT_SECONDS = 0.25;
/** Shortest interval between accepted auto-repeated turns, in seconds. */
export const TURN_REPEAT_SECONDS = 0.05;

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
/**
 * Tuning of a sustained beacon loop. The core dulls a source behind the listener with a hard step at
 * 90 degrees, which a loop turns into an audible jump while the user turns, so the step is off here
 * (`rearLowpassFactor: 1`) and `rearCutoffFactor` spreads the dulling over the turn instead.
 */
export const BEACON_LOOP_TUNING = createTuning({ ...BEACON_TUNING, rearLowpassFactor: 1 });
/** Bearing, in radians from straight ahead, up to which a beacon loop is not dulled (60 degrees). */
export const REAR_START_RADIANS = Math.PI / 3;
/** Bearing, in radians from straight ahead, from which a beacon loop is dulled as much as it gets (150 degrees). */
export const REAR_FULL_RADIANS = (5 * Math.PI) / 6;
/** Cutoff factor of a beacon loop directly behind the listener: 6 kHz from 20 kHz, in `(0, 1]`. */
export const REAR_MIN_FACTOR = 0.3;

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
/** Sonar accent color (amber, `--pulse`): renderer color, bump flash, and beacon dots. */
export const SONAR_COLOR = '#ffd23f';
/** Scope ink (`--scope-ink`): listener, landmark rings, pins, and beacon edge cues. */
export const SCOPE_INK = '#f3efe6';
/** Scope muted ink (`--scope-muted`): landmark names and the N indicator. */
export const SCOPE_MUTED = '#a9b4c6';
/** Scope background (`--scope`): the pin name chip fill. */
export const SCOPE_BACKGROUND = '#0b1220';
/**
 * Marker color of each beacon kind on the scope: the light version of the badge color in the places list
 * (exit green, escalator blue, hazard yellow), light enough to read on the dark scope.
 */
export const SCOPE_KIND_COLORS = { exit: '#4ade80', escalator: '#60a5fa', hazard: '#ffd23f' } as const;
/** Seconds one place sound is given before the next may start, so browsing never stacks place sounds. */
export const PLACE_GAP_SECONDS = 0.5;
/** Beacon-bus factor while a place sound plays (about -12 dB), so the continuous loops do not mask it. */
export const PLACE_DUCK_FACTOR = 0.25;

// Study.
/** Distance under which the listener counts as standing at a place, in meters. */
export const AT_PLACE_METERS = 0.01;
/** Time a pin ring and name chip stay at full strength, in seconds. */
export const PIN_HOLD_SECONDS = 1.5;
/** Fade of a pin after the hold, in seconds; halved under reduced motion. */
export const PIN_FADE_SECONDS = 0.5;
/** Time the pin's edge cue lasts, in seconds. */
export const PIN_CUE_SECONDS = 2.0;
/** Strength of the pin's edge cue, in [0, 1]. */
export const PIN_CUE_STRENGTH = 0.9;
// Sound variation.

/** Seed of the play-time variant picker, separate from the synthesis seeds. */
export const VARIANT_PICKER_SEED = 0x50a7;
// Practice.
/** Questions in one practice, at most. */
export const PRACTICE_ROUNDS = 5;
/** Largest bearing error that still counts as correct, in radians (45 degrees). */
export const PRACTICE_PASS_RADIANS = Math.PI / 4;
/** Nearest a place may be to the listener to be asked about, in meters. */
export const PRACTICE_MIN_DISTANCE_METERS = 1;
/**
 * How long a practice text keeps the announcement slot, in seconds. A practice text carries the question, so a
 * later polite message must not replace it while it waits for the announcement throttle.
 */
export const PRACTICE_TEXT_HOLD_SECONDS = 1.0;
