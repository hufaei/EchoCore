/**
 * The red edge arc toward each active wraith within 10 m, through walls or not (R12.2). The arc gets
 * brighter and hotter in color as the wraith nears, and pulses while the wraith hunts (R12.6).
 * This and the opt-in hearing overlay are the only visual signs of a wraith (R12.5).
 */
import { relativeBearing } from '@jltnoorg/echocore';
import type { DirectionCue, Listener, Vec2 } from '@jltnoorg/echocore';
import {
  HUNT_PULSE_HZ,
  HUNT_PULSE_MID,
  HUNT_PULSE_SWING,
  THREAT_COLOR_STOPS,
  THREAT_FADE_IN_METERS,
  THREAT_RANGE_METERS,
  THREAT_STRENGTH_FLOOR,
} from './config';
import { distance } from './geometry';
import type { WraithMode } from './wraith';

/**
 * Steady cue strength in `[0, 1]` for a wraith `distanceMeters` from the listener: 0 at the range
 * edge, a fade-in over the outermost `THREAT_FADE_IN_METERS`, then growing to 1 at 0 m. Distance
 * alone decides it, so a brighter cue always means a closer wraith. A negative distance counts as 0.
 */
export function threatStrength(distanceMeters: number): number {
  if (distanceMeters >= THREAT_RANGE_METERS) return 0;
  const d = Math.max(distanceMeters, 0);
  const proximity = 1 - d / THREAT_RANGE_METERS;
  const fadeIn = Math.min(Math.max((THREAT_RANGE_METERS - d) / THREAT_FADE_IN_METERS, 0), 1);
  return (THREAT_STRENGTH_FLOOR + (1 - THREAT_STRENGTH_FLOOR) * proximity) * fadeIn;
}

const channel = (hex: string, index: number): number => Number.parseInt(hex.slice(1 + 2 * index, 3 + 2 * index), 16);

/**
 * Cue color as lowercase `#rrggbb` for a wraith `distanceMeters` away: a per-channel linear blend
 * between the `THREAT_COLOR_STOPS`, with the distance clamped to `[0, THREAT_RANGE_METERS]`.
 */
export function threatColor(distanceMeters: number): string {
  const d = Math.min(Math.max(distanceMeters, 0), THREAT_RANGE_METERS);
  // Stops run far to near, so the first stop at or beyond d is the near end of d's segment.
  const nearIndex = Math.max(1, THREAT_COLOR_STOPS.findIndex((s) => d >= s.distanceMeters));
  const far = THREAT_COLOR_STOPS[nearIndex - 1]!;
  const near = THREAT_COLOR_STOPS[nearIndex]!;
  const t = (far.distanceMeters - d) / (far.distanceMeters - near.distanceMeters);
  const hex = [0, 1, 2].map((i) => {
    const value = Math.round(channel(far.color, i) + (channel(near.color, i) - channel(far.color, i)) * t);
    return value.toString(16).padStart(2, '0');
  });
  return `#${hex.join('')}`;
}

/** Factor in `[0.6, 1]` that dims a hunting wraith's cue, repeating at `HUNT_PULSE_HZ`. `nowSeconds` is the frame time. */
export function huntPulse(nowSeconds: number): number {
  return HUNT_PULSE_MID + HUNT_PULSE_SWING * Math.sin(2 * Math.PI * HUNT_PULSE_HZ * nowSeconds);
}

/**
 * One cue per non-dormant wraith within `THREAT_RANGE_METERS` of the listener, walls ignored.
 * Distance sets the steady strength and the color; the mode only adds the pulse while hunting.
 * `nowSeconds` is the frame time that drives the pulse.
 */
export function threatCues(
  listener: Listener,
  wraiths: readonly { readonly position: Vec2; readonly mode: WraithMode }[],
  nowSeconds: number,
): DirectionCue[] {
  const cues: DirectionCue[] = [];
  for (const w of wraiths) {
    if (w.mode === 'dormant') continue;
    const d = distance(listener.position, w.position);
    if (d > THREAT_RANGE_METERS) continue;
    const strength = threatStrength(d) * (w.mode === 'hunt' ? huntPulse(nowSeconds) : 1);
    // At 0 m the bearing is undefined; the core returns 0 (ahead).
    cues.push({ bearing: d === 0 ? 0 : relativeBearing(listener, w.position), strength, color: threatColor(d) });
  }
  return cues;
}

/** What the screen needs to draw one wraith's sound waves. */
export interface ThreatWave {
  /** Relative bearing in radians; positive is to the player's right and 0 is straight ahead. */
  readonly bearing: number;
  /** Closeness in `(0, 1]`: `threatStrength` of the distance. Drives clarity, thickness, reach, and spread. */
  readonly closeness: number;
  /** `#rrggbb`, from `threatColor` of the distance. */
  readonly color: string;
  /** True while the wraith hunts: its waves come twice as fast. */
  readonly hunting: boolean;
}

/**
 * One `ThreatWave` per non-dormant wraith that is closer than `THREAT_RANGE_METERS`, walls ignored.
 * Like `threatCues`, but it keeps the closeness and the hunting flag so the view can animate the
 * waves itself instead of dimming a static arc.
 */
export function threatWaves(
  listener: Listener,
  wraiths: readonly { readonly position: Vec2; readonly mode: WraithMode }[],
): ThreatWave[] {
  const waves: ThreatWave[] = [];
  for (const w of wraiths) {
    if (w.mode === 'dormant') continue;
    const d = distance(listener.position, w.position);
    const closeness = threatStrength(d);
    if (closeness <= 0) continue;
    // At 0 m the bearing is undefined; the core returns 0 (ahead).
    waves.push({ bearing: d === 0 ? 0 : relativeBearing(listener, w.position), closeness, color: threatColor(d), hunting: w.mode === 'hunt' });
  }
  return waves;
}