import { normalizeAngle, slideMove } from '@jltnoorg/echocore';
import type { Listener, Vec2 } from '@jltnoorg/echocore';
import type { Building } from './building.js';
import { BODY_RADIUS_METERS, STEP_METERS, TURN_STEPS_PER_CIRCLE, TURN_STEP_RADIANS } from './config.js';

/** The user's virtual body in the loaded building. */
export interface Explorer {
  readonly building: Building;
  /** Meters. */
  readonly position: Vec2;
  /** Integer in `[0, 24)`: 15-degree steps clockwise from `building.start.heading`. */
  readonly headingSteps: number;
}

/** `moved`: exactly one step; `wall`: blocked or a slide was cancelled; `edge`: outside the inset bounds. */
export type StepOutcome = 'moved' | 'wall' | 'edge';

/** The explorer at the building's start, with `headingSteps: 0`. */
export function createExplorer(building: Building): Explorer {
  return { building, position: building.start.position, headingSteps: 0 };
}

/** World heading in radians, in `(-PI, PI]`: the start heading plus `headingSteps * TURN_STEP_RADIANS`. */
export function headingOf(explorer: Explorer): number {
  return normalizeAngle(explorer.building.start.heading + explorer.headingSteps * TURN_STEP_RADIANS);
}

/** The core listener for the explorer: its position and {@link headingOf}. */
export function listenerOf(explorer: Explorer): Listener {
  return { position: explorer.position, heading: headingOf(explorer) };
}

/**
 * Tries one `STEP_METERS` step straight ahead (`1`) or back (`-1`).
 *
 * @returns The outcome, the attempted target in meters, and the new explorer for `moved`,
 *   or the input explorer itself for `wall` and `edge`.
 */
export function step(
  explorer: Explorer,
  direction: 1 | -1,
): { readonly explorer: Explorer; readonly outcome: StepOutcome; readonly target: Vec2 } {
  const h = headingOf(explorer);
  const p = explorer.position;
  const target = { x: p.x + direction * STEP_METERS * Math.cos(h), y: p.y + direction * STEP_METERS * Math.sin(h) };
  const r = BODY_RADIUS_METERS;
  const { width, height } = explorer.building.scene.bounds;
  // The core has no bound walls, so the app keeps the body on the plan itself.
  if (target.x < r || target.x > width - r || target.y < r || target.y > height - r) {
    return { explorer, outcome: 'edge', target };
  }
  const next = slideMove(explorer.building.scene, p, target, r);
  // A slide is cancelled on purpose: a step is exactly 0.5 m along the facing, or nothing.
  if (next.x !== target.x || next.y !== target.y) return { explorer, outcome: 'wall', target };
  return { explorer: { ...explorer, position: target }, outcome: 'moved', target };
}

/**
 * Turns by whole 15-degree steps; negative is left (counterclockwise on screen).
 *
 * @param steps - An integer, typically -6, -1, 1, or 6.
 * @returns A new explorer with `headingSteps` wrapped into `[0, 24)`.
 */
export function turn(explorer: Explorer, steps: number): Explorer {
  const n = TURN_STEPS_PER_CIRCLE;
  return { ...explorer, headingSteps: (((explorer.headingSteps + steps) % n) + n) % n };
}
