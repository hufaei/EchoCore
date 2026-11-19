/**
 * Buses, gain composition, and snapshots (R13.1, R13.6, R14.1). A snapshot is a timed set of bus
 * factors in `[0, 1]` multiplied into cue gains, so every gain stays in `[0, 1]`.
 */
import { DUCK_3DB, SNAPSHOT_IN_SECONDS, SNAPSHOT_OUT_SECONDS } from './config';

export type BusId = 'player' | 'threat' | 'ambience' | 'ui' | 'stinger';
export const BUS_IDS: readonly BusId[] = ['player', 'threat', 'ambience', 'ui', 'stinger'];

/** Clamps each factor to `[0, 1]` (`NaN` becomes 0) and multiplies them. */
export function composeGain(...factors: readonly number[]): number {
  let product = 1;
  for (const f of factors) product *= Number.isNaN(f) ? 0 : Math.min(1, Math.max(0, f));
  return product;
}

export interface Snapshot {
  readonly factors: Partial<Record<BusId, number>>;
  readonly lowpassHz?: Partial<Record<BusId, number>>;
  readonly inSeconds: number;
  readonly outSeconds: number;
  /** How long the snapshot holds after its ramp in, in seconds; `null` holds until released. */
  readonly holdSeconds: number | null;
}

export type SnapshotId = 'clapReveal' | 'keyPickup' | 'death' | 'pause';

const ramps = { inSeconds: SNAPSHOT_IN_SECONDS, outSeconds: SNAPSHOT_OUT_SECONDS } as const;

export const SNAPSHOTS: Readonly<Record<SnapshotId, Snapshot>> = {
  // Leaves the threat bus alone, so a clap never masks a wraith.
  clapReveal: { factors: { ambience: DUCK_3DB, ui: DUCK_3DB }, holdSeconds: 0.6, ...ramps },
  keyPickup: { factors: { player: DUCK_3DB, threat: DUCK_3DB, ambience: DUCK_3DB }, holdSeconds: 1.0, ...ramps },
  death: {
    factors: { player: DUCK_3DB, threat: DUCK_3DB, ambience: DUCK_3DB },
    lowpassHz: { player: 800, threat: 800, ambience: 800 },
    holdSeconds: null,
    ...ramps,
  },
  pause: {
    factors: { player: DUCK_3DB, threat: 0.5, ambience: 0.5 },
    lowpassHz: { threat: 600, ambience: 600 },
    holdSeconds: null,
    ...ramps,
  },
};

/** A snapshot started at `startSeconds`; `releaseSeconds` ends an open hold (or is `null`). */
export interface ActiveSnapshot {
  readonly id: SnapshotId;
  readonly startSeconds: number;
  readonly releaseSeconds: number | null;
}

/** When the snapshot starts ramping back out, or `Infinity` while it still holds. */
function rampOutStart(snapshot: Snapshot, active: ActiveSnapshot): number {
  const timed = snapshot.holdSeconds === null ? Infinity : active.startSeconds + snapshot.inSeconds + snapshot.holdSeconds;
  return Math.min(timed, active.releaseSeconds ?? Infinity);
}

/** How far the snapshot is applied at `now`, in `[0, 1]`. */
function weight(snapshot: Snapshot, active: ActiveSnapshot, now: number): number {
  if (!(now >= active.startSeconds)) return 0;
  const rampIn = snapshot.inSeconds > 0 ? Math.min(1, (now - active.startSeconds) / snapshot.inSeconds) : 1;
  const outStart = rampOutStart(snapshot, active);
  if (now <= outStart) return rampIn;
  const rampOut = snapshot.outSeconds > 0 ? 1 - (now - outStart) / snapshot.outSeconds : 0;
  return Math.max(0, Math.min(rampIn, rampOut));
}

/** True once the snapshot has fully recovered and can be dropped. */
export function snapshotEnded(active: ActiveSnapshot, now: number): boolean {
  const snapshot = SNAPSHOTS[active.id];
  return now > rampOutStart(snapshot, active) + snapshot.outSeconds;
}

/** The product over active snapshots of each one's ramped factor for `bus` at `now`, in `[0, 1]`. */
export function snapshotFactor(bus: BusId, now: number, active: readonly ActiveSnapshot[]): number {
  let product = 1;
  for (const a of active) {
    const snapshot = SNAPSHOTS[a.id];
    const factor = snapshot.factors[bus];
    if (factor === undefined) continue;
    const w = weight(snapshot, a, now);
    product *= 1 - w * (1 - composeGain(factor));
  }
  return composeGain(product);
}

/** The lowest low-pass cap on `bus` among snapshots that apply at `now`, or `Infinity`. */
export function lowpassCap(bus: BusId, now: number, active: readonly ActiveSnapshot[]): number {
  let cap = Infinity;
  for (const a of active) {
    const snapshot = SNAPSHOTS[a.id];
    const hz = snapshot.lowpassHz?.[bus];
    if (hz !== undefined && weight(snapshot, a, now) > 0) cap = Math.min(cap, hz);
  }
  return cap;
}
