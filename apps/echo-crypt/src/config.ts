/**
 * The tuning module (R4.9): every gameplay starting value, the one core `Tuning`, mix levels, and
 * palette constants used by canvases. Playtest changes go here (and into `synth/recipes.ts`).
 *
 * Units are in the names: meters, seconds, steps (1/60 s), radians, linear gain.
 */
import { createTuning } from '@jltnoorg/echocore';

/**
 * The one core tuning passed to every `spatialize` call in the app, for wraith hearing and for the
 * player's audio alike. Only the rear low-pass differs from the core default, to make "behind"
 * duller (turn to resolve); hearing reads only the gain fields.
 */
export const GAME_TUNING = createTuning({ rearLowpassFactor: 0.35 });

/** Simulation steps per second. */
export const STEPS_PER_SECOND = 60;

/** Converts a starting value in seconds to an integer step count. */
export const toSteps = (seconds: number): number => Math.round(seconds * STEPS_PER_SECOND);

// Player
export const PLAYER_RADIUS_METERS = 0.3;
export const SPEED_METERS_PER_SECOND = { sneak: 0.8, walk: 1.5, run: 3.0 } as const;
export const STRIDE_METERS = { sneak: 0.55, walk: 0.75, run: 1.0 } as const;
export const TURN_RADIANS_PER_SECOND = 2.6;
export const MOUSE_RADIANS_PER_PIXEL = 0.0025;
/** Largest mouse turn applied in one step. */
export const MAX_MOUSE_TURN_RADIANS = Math.PI / 2;
/** A move shorter than this is not a move (no noise, no stride). */
export const MOVE_EPSILON_METERS = 1e-6;
/** Sneaking within this distance of contact with a wall scrapes it. */
export const SCRAPE_CONTACT_METERS = 0.12;

// Clap
export const CLAP_RAY_COUNT = 360;
export const CLAP_MAX_DISTANCE_METERS = 30;
export const CLAP_COOLDOWN_STEPS = toSteps(2.0);
export const CLAP_NOISE = 0.35;
export const MAX_ECHOES = 6;
/** Opacity factor of a marker that a wall hides from the clap origin. */
export const HIDDEN_MARKER_FACTOR = 0.35;

// Noise meter, per second
export const NOISE_RATE_PER_SECOND = {
  stone: { still: 0, sneak: 0, walk: 0.05, run: 0.25 },
  bone: { still: 0, sneak: 0, walk: 0.05, run: 0.25 },
  water: { still: 0, sneak: 0.02, walk: 0.08, run: 0.3 },
} as const;
export const NOISE_DECAY_PER_SECOND = 0.15;

// Stones
export const THROW_MAX_DISTANCE_METERS = 8;
export const THROW_PULL_BACK_METERS = 0.05;
export const STONE_SPEED_METERS_PER_SECOND = 12;
export const STONE_LOUDNESS = 0.4;
export const STONE_PULSE_RAY_COUNT = 90;
export const STONE_PULSE_MAX_DISTANCE_METERS = 3;

// Key, door, exit
export const KEY_PICKUP_METERS = 0.6;
export const DOOR_REACH_METERS = 0.9;
export const DOOR_OPENING_STEPS = toSteps(1.2);
export const DOOR_LOCKED_THROTTLE_STEPS = toSteps(3.0);
export const DOOR_LOUDNESS = 0.3;

// Wraiths
export const WRAITH_RADIUS_METERS = 0.35;
export const DEFAULT_HEARING_THRESHOLD = 0.02;
export const WRAITH_SPEED_METERS_PER_SECOND = { patrol: 1.0, investigate: 1.6, hunt: 2.5 } as const;
export const PATROL_PAUSE_SECONDS = 1.5;
export const PATROL_ARRIVAL_METERS = 0.05;
export const TARGET_REACHED_METERS = 0.3;
export const WAYPOINT_REACHED_METERS = 0.1;
export const HUNT_AFTER_STEPS = toSteps(0.75);
export const LINGER_STEPS = toSteps(3.0);
export const LOSE_PLAYER_STEPS = toSteps(1.0);
export const HUNT_REPLAN_STEPS = toSteps(0.25);
export const WRAITH_STRIDE_METERS = 0.8;
export const STUCK_STEPS = 120;
export const STUCK_PROGRESS_METERS = 1e-4;
export const CATCH_METERS = 0.6;

// Navigation
export const CELL_METERS = 0.5;

// Threat cue (R12.2, R12.6)
export const THREAT_RANGE_METERS = 10;
/** Strength a wraith at the range edge would have without the fade-in; it grows linearly to 1 at 0 m. */
export const THREAT_STRENGTH_FLOOR = 0.45;
/** Length of the fade-in from strength 0 at the range edge, so a wraith crossing 10 m does not pop in. */
export const THREAT_FADE_IN_METERS = 1.5;
/** Color stops from far to near; the cue color blends linearly per channel between neighbours. */
export const THREAT_COLOR_STOPS = [
  { distanceMeters: THREAT_RANGE_METERS, color: '#7d1228' },
  { distanceMeters: 5, color: '#b3122e' },
  { distanceMeters: 0, color: '#ff4a3a' },
] as const;
/** The hunt pulse swings `HUNT_PULSE_SWING` either side of `HUNT_PULSE_MID`: 0.6 to 1 of the steady strength. */
export const HUNT_PULSE_MID = 0.8;
export const HUNT_PULSE_SWING = 0.2;
export const HUNT_PULSE_HZ = 1.5;

// Guide (R20)
/** The noise meter value at which the noise hint starts. */
export const GUIDE_NOISE_HINT_AT = 0.15;
/** How long the noise hint shows, in seconds of play. */
export const GUIDE_NOISE_HINT_SECONDS = 8;
/** How long the sound-wave hint shows after the first wave appears, in seconds of play. */
export const GUIDE_WAVE_HINT_SECONDS = 8;
/** Play time in level 1 before the controls hint appears. */
export const GUIDE_HINT_DELAY_SECONDS = 2;
/** Distance moved after the first clap that ends the controls hint. */
export const GUIDE_MOVED_METERS = 3;

// View
export const PIXELS_PER_METER_CSS = 28;
export const SONAR_HOLD_SECONDS = 0.3;
export const SONAR_FADE_SECONDS = 1.2;
/**
 * A guide card waits this long after the last clap (R20.4): the ring needs `CLAP_MAX_DISTANCE_METERS * delayPerMeter`
 * to reach the farthest hit, which then holds and fades, so the reveal has ended everywhere. Reduced motion halves
 * the fade, so this is an upper bound.
 */
export const GUIDE_CARD_AFTER_CLAP_SECONDS = CLAP_MAX_DISTANCE_METERS * GAME_TUNING.delayPerMeter + SONAR_HOLD_SECONDS + SONAR_FADE_SECONDS;

// Palette (canvas drawing; CSS tokens mirror these in style.css)
export const COLOR = {
  void: '#030305',
  bone: '#e8dfc8',
  ash: '#9c9484',
  sonar: '#00e5ff',
  blood: '#b3122e',
  door: '#c8b68e',
} as const;

// Mix (R13.1, R13.6)
export const BUS = { player: 0.9, threat: 1, ambience: 0.5, ui: 0.6, stinger: 0.8 } as const;
/** -3 dB as a linear gain factor. */
export const DUCK_3DB = 0.708;
export const SNAPSHOT_IN_SECONDS = 0.08;
export const SNAPSHOT_OUT_SECONDS = 0.3;
/** Gain factor on the stinger bus and the hunt sounds under reduced intensity (R14.4). */
export const REDUCED_INTENSITY_FACTOR = 0.5;
/** The engine's voice pool: a CPU cap, not a loudness control. A starting value to measure. */
export const MAX_VOICES = 24;
export const MAX_LOOPS = 8;
/** Release time from a loop's fade to gain 0 until `stopLoop`. */
export const LOOP_RELEASE_SECONDS = 0.3;
export const AMBIENCE_FADE_IN_SECONDS = 2;
export const DEFAULT_VOLUME = 0.8;

// Captions
export const CAPTION_SECONDS = 2.5;
export const MAX_CAPTIONS = 3;
export const WRAITH_CAPTION_THROTTLE_SECONDS = 4;
