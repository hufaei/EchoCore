/** Player movement relative to facing, with the core `slideMove` (R5.3 to R5.6, R5.9, R5.10). */
import { normalizeAngle, slideMove } from '@jltnoorg/echocore';
import type { Scene, Vec2 } from '@jltnoorg/echocore';
import {
  MOVE_EPSILON_METERS, PLAYER_RADIUS_METERS, SCRAPE_CONTACT_METERS, SPEED_METERS_PER_SECOND,
  STRIDE_METERS, TURN_RADIANS_PER_SECOND,
} from './config';
import { nearestWall } from './geometry';
import type { InputFrame } from './input';

export type Gait = 'still' | 'sneak' | 'walk' | 'run';

export interface PlayerState {
  readonly position: Vec2;
  /** Radians, `(-PI, PI]`. */
  readonly heading: number;
  readonly gait: Gait;
  /** Distance since the last footstep, in meters. */
  readonly strideMeters: number;
  /** The noise meter, in `[0, 1]`. */
  readonly noise: number;
  readonly stones: number;
  readonly hasKey: boolean;
  /** 0 when a clap is ready. */
  readonly clapCooldownSteps: number;
  /** Throttle of the locked-door feedback. */
  readonly lockedCooldownSteps: number;
  readonly noStonesAnnounced: boolean;
}

export interface Footstep {
  readonly gait: Exclude<Gait, 'still'>;
  readonly position: Vec2;
  readonly scrape: { readonly wallId: string; readonly point: Vec2 } | null;
}

/** Sneak wins over run (R5.4). */
export function gaitOf(input: InputFrame): Gait {
  if (input.forward === 0 && input.strafe === 0) return 'still';
  if (input.sneak) return 'sneak';
  return input.run ? 'run' : 'walk';
}

/** The wall a body at `position` touches within the scrape distance, or `null`. */
export function wallContact(scene: Scene, position: Vec2): { readonly wallId: string; readonly point: Vec2 } | null {
  const near = nearestWall(scene, position);
  if (near === null || near.distance > PLAYER_RADIUS_METERS + SCRAPE_CONTACT_METERS) return null;
  return { wallId: near.wall.id, point: near.point };
}

/**
 * Turns, then moves the player for one step. `moved` is true when the body moved more than 1e-6 m,
 * so pushing into a wall without sliding is not a move and makes no noise. At most one footstep per step.
 */
export function movePlayer(
  scene: Scene,
  player: PlayerState,
  input: InputFrame,
  dt: number,
): { readonly player: PlayerState; readonly moved: boolean; readonly footstep: Footstep | null } {
  const heading = normalizeAngle(player.heading + input.turnAxis * TURN_RADIANS_PER_SECOND * dt + input.mouseTurnRadians);
  const gait = gaitOf(input);
  if (gait === 'still') return { player: { ...player, heading, gait }, moved: false, footstep: null };

  const side = heading + Math.PI / 2;
  let vx = input.forward * Math.cos(heading) + input.strafe * Math.cos(side);
  let vy = input.forward * Math.sin(heading) + input.strafe * Math.sin(side);
  const length = Math.hypot(vx, vy);
  if (length === 0) return { player: { ...player, heading, gait }, moved: false, footstep: null };
  vx /= length;
  vy /= length;

  const step = SPEED_METERS_PER_SECOND[gait] * dt;
  const wanted = { x: player.position.x + vx * step, y: player.position.y + vy * step };
  const next = slideMove(scene, player.position, wanted, PLAYER_RADIUS_METERS);
  const travelled = Math.hypot(next.x - player.position.x, next.y - player.position.y);
  const moved = travelled > MOVE_EPSILON_METERS;
  if (!moved) return { player: { ...player, heading, gait }, moved: false, footstep: null };

  let strideMeters = player.strideMeters + travelled;
  let footstep: Footstep | null = null;
  const stride = STRIDE_METERS[gait];
  if (strideMeters >= stride) {
    strideMeters -= stride;
    footstep = { gait, position: next, scrape: gait === 'sneak' ? wallContact(scene, next) : null };
  }
  return { player: { ...player, position: next, heading, gait, strideMeters }, moved, footstep };
}
