/** The fixed-step clock and the interpolation between the last two simulation states (R4.1, R4.5, R4.6). */
import { normalizeAngle } from '@jltnoorg/echocore';
import type { Listener } from '@jltnoorg/echocore';
import { STEPS_PER_SECOND } from './config';

/** One simulation step, in seconds. */
export const STEP_SECONDS = 1 / STEPS_PER_SECOND;
/** Longest frame interval the clock accepts, in seconds. */
export const MAX_FRAME_SECONDS = 0.25;
/** Most steps run in one animation frame. */
export const MAX_STEPS_PER_FRAME = 5;

/**
 * Adds a frame interval to the accumulator and returns the steps to run now, the new accumulator,
 * and the interpolation factor `alpha` in `[0, 1)`. A backlog beyond 5 steps is dropped, so a slow
 * frame never causes a catch-up spiral.
 */
export function advanceClock(accSeconds: number, frameSeconds: number): { readonly steps: number; readonly accSeconds: number; readonly alpha: number } {
  const frame = Number.isFinite(frameSeconds) ? Math.min(MAX_FRAME_SECONDS, Math.max(0, frameSeconds)) : 0;
  let acc = Math.max(0, accSeconds) + frame;
  const steps = Math.min(MAX_STEPS_PER_FRAME, Math.floor(acc / STEP_SECONDS));
  acc -= steps * STEP_SECONDS;
  if (acc >= STEP_SECONDS) acc %= STEP_SECONDS;
  const alpha = Math.min(acc / STEP_SECONDS, 1 - Number.EPSILON);
  return { steps, accSeconds: acc, alpha: Math.max(0, alpha) };
}

/** Linear position and short-arc heading interpolation between two listeners, `alpha` in `[0, 1]`. */
export function interpolateListener(prev: Listener, next: Listener, alpha: number): Listener {
  return {
    position: {
      x: prev.position.x + (next.position.x - prev.position.x) * alpha,
      y: prev.position.y + (next.position.y - prev.position.y) * alpha,
    },
    heading: normalizeAngle(prev.heading + alpha * normalizeAngle(next.heading - prev.heading)),
  };
}
