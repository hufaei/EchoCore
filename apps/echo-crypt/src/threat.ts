/**
 * The faint red edge arc toward each active wraith within 10 m, through walls or not (R12.2).
 * This and the opt-in hearing overlay are the only visual signs of a wraith (R12.5).
 */
import { relativeBearing } from '@jltnoorg/echocore';
import type { DirectionCue, Listener, Vec2 } from '@jltnoorg/echocore';
import { COLOR, THREAT_MAX_STRENGTH, THREAT_MODE_WEIGHT, THREAT_RANGE_METERS } from './config';
import { distance } from './geometry';
import type { WraithMode } from './wraith';

export function threatCues(
  listener: Listener,
  wraiths: readonly { readonly position: Vec2; readonly mode: WraithMode }[],
): DirectionCue[] {
  const cues: DirectionCue[] = [];
  for (const w of wraiths) {
    if (w.mode === 'dormant') continue;
    const d = distance(listener.position, w.position);
    if (d > THREAT_RANGE_METERS) continue;
    const proximity = 1 - d / THREAT_RANGE_METERS;
    const strength = THREAT_MAX_STRENGTH * THREAT_MODE_WEIGHT[w.mode] * (0.25 + 0.75 * proximity);
    // At 0 m the bearing is undefined; the core returns 0 (ahead).
    cues.push({ bearing: d === 0 ? 0 : relativeBearing(listener, w.position), strength, color: COLOR.blood });
  }
  return cues;
}
