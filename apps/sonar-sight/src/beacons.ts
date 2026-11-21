import { spatialize, wallsBetween } from '@jltnoorg/echocore';
import type { Listener, SpatialCue, Vec2 } from '@jltnoorg/echocore';
import type { Building, Landmark } from './building.js';
import { BEACON_BUDGET, BEACON_LOOP_TUNING, BEACON_RANGE_METERS, BEACON_RELEASE_SECONDS, BUS } from './config.js';
import { composeGain, rearCutoffFactor } from './mixer.js';
import { SOUNDS } from './synth/recipes.js';
import type { SoundId } from './synth/recipes.js';
import type { Kind } from './tags.js';

/** The state of one held beacon loop. */
export type BeaconPhase =
  | { readonly phase: 'playing' }
  | { readonly phase: 'releasing'; readonly stopAtSeconds: number };

/** The beacon loops held by the audio engine, by loop id. Immutable; every update returns a new driver. */
export interface BeaconDriver {
  readonly held: ReadonlyMap<string, BeaconPhase>;
}

/** One instruction for the audio adapter. */
export type BeaconAction =
  | { readonly type: 'start'; readonly id: string }
  | { readonly type: 'resume'; readonly id: string }
  | { readonly type: 'release'; readonly id: string }
  | { readonly type: 'stop'; readonly id: string };

const PLAYING: BeaconPhase = { phase: 'playing' };

const LOOP_SOUNDS: Readonly<Record<Kind, SoundId>> = {
  exit: 'loopExit',
  escalator: 'loopEscalator',
  hazard: 'loopHazard',
};

const TRANSPOSE: Readonly<Record<Kind, number>> = { exit: 1, escalator: 0.5, hazard: 0.75 };

/** The loop id of a landmark: `${building.serial}:${landmark.emitterId}`, so loops of two loads never collide. */
export function loopId(building: Building, landmark: Landmark): string {
  return `${building.serial}:${landmark.emitterId}`;
}

/**
 * The beacons that should play now.
 *
 * @returns `[]` when `enabled` is false. Otherwise the loop ids of the landmarks with a kind within
 *   `BEACON_RANGE_METERS` (Euclidean, inclusive) of the listener, nearest first with ties by `index`,
 *   cut to the first `BEACON_BUDGET`.
 */
export function selectBeacons(building: Building, listener: Listener, enabled: boolean): readonly string[] {
  if (!enabled) return [];
  const { x, y } = listener.position;
  return building.landmarks
    .filter((landmark) => landmark.kind !== null)
    .map((landmark) => ({ landmark, distance: Math.hypot(landmark.position.x - x, landmark.position.y - y) }))
    .filter(({ distance }) => distance <= BEACON_RANGE_METERS)
    .sort((a, b) => a.distance - b.distance || a.landmark.index - b.landmark.index)
    .slice(0, BEACON_BUDGET)
    .map(({ landmark }) => loopId(building, landmark));
}

/** A driver that holds no loops. */
export function createBeaconDriver(): BeaconDriver {
  return { held: new Map() };
}

/**
 * Moves the driver toward `desired`, in this order: stop every releasing id whose `stopAtSeconds <= nowSeconds`;
 * release every playing id that is not desired (stop at `nowSeconds + BEACON_RELEASE_SECONDS`); resume every
 * releasing id that is desired again; start desired ids that are not held, in desired order, while fewer than
 * `BEACON_BUDGET` ids are held (playing and releasing). The rest wait for a later call.
 *
 * @param nowSeconds - App time in seconds, non-decreasing between calls.
 * @param desired - Distinct loop ids, for example from `selectBeacons`; any length.
 */
export function updateBeacons(
  driver: BeaconDriver,
  nowSeconds: number,
  desired: readonly string[],
): { readonly driver: BeaconDriver; readonly actions: readonly BeaconAction[] } {
  const held = new Map(driver.held);
  const wanted = new Set(desired);
  const actions: BeaconAction[] = [];

  for (const [id, state] of held) {
    if (state.phase === 'releasing' && state.stopAtSeconds <= nowSeconds) {
      actions.push({ type: 'stop', id });
      held.delete(id);
    }
  }
  for (const [id, state] of held) {
    if (state.phase === 'playing' && !wanted.has(id)) {
      actions.push({ type: 'release', id });
      held.set(id, { phase: 'releasing', stopAtSeconds: nowSeconds + BEACON_RELEASE_SECONDS });
    }
  }
  for (const [id, state] of held) {
    if (state.phase === 'releasing' && wanted.has(id)) {
      actions.push({ type: 'resume', id });
      held.set(id, PLAYING);
    }
  }
  for (const id of desired) {
    if (held.size >= BEACON_BUDGET) break;
    if (held.has(id)) continue;
    actions.push({ type: 'start', id });
    held.set(id, PLAYING);
  }
  return { driver: { held }, actions };
}

/** Drops `id` without an action, for a loop the engine refused to start; it is started again by a later update. */
export function forgetBeacon(driver: BeaconDriver, id: string): BeaconDriver {
  const held = new Map(driver.held);
  held.delete(id);
  return { held };
}

/**
 * The loop cue of a beacon: `spatialize` with the walls between the listener and the landmark and
 * `BEACON_LOOP_TUNING` and a smooth rear cutoff (`rearCutoffFactor`), with gain
 * `composeGain(s.gain, LEVEL of the kind's loop, BUS.beacon, duck)`.
 *
 * @param landmark - A landmark with a kind.
 * @param duck - Beacon-bus duck factor from `duckFactor`, in `[0, 1]`.
 * @returns The landmark position in meters, the cue, and `spatialGain`, the linear gain from distance and walls
 *   alone (before level, bus, and duck), for the edge cue strength.
 * @throws Error when the landmark has no kind (a silent landmark is never a beacon).
 */
export function beaconCue(
  building: Building,
  landmark: Landmark,
  listener: Listener,
  duck: number,
): { readonly position: Vec2; readonly cue: SpatialCue; readonly spatialGain: number } {
  if (landmark.kind === null) throw new Error(`landmark ${landmark.emitterId} has no kind and is not a beacon`);
  const { position } = landmark;
  const s = spatialize(listener, position, wallsBetween(building.scene, listener.position, position), BEACON_LOOP_TUNING);
  // The core dulls a source behind the listener with a hard step at 90 degrees; for a sustained loop that
  // is an audible jump while turning, so the step is off in BEACON_LOOP_TUNING and the dulling follows the bearing.
  const lowpassHz = Math.max(BEACON_LOOP_TUNING.minLowpassHz, s.lowpassHz * rearCutoffFactor(s.bearing));
  const level = SOUNDS[loopSoundFor(landmark.kind)].level;
  return { position, cue: { ...s, lowpassHz, gain: composeGain(s.gain, level, BUS.beacon, duck) }, spatialGain: s.gain };
}

/** The loop sound of a kind: `loopExit`, `loopEscalator`, or `loopHazard`. */
export function loopSoundFor(kind: Kind): SoundId {
  return LOOP_SOUNDS[kind];
}

/** Playback-rate factor of the `beaconEnter` and `beaconExit` sounds for a kind: exit 1, escalator 0.5, hazard 0.75. */
export function beaconTranspose(kind: Kind): number {
  return TRANSPOSE[kind];
}
