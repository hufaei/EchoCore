/**
 * The wraith state machine (R9). A wraith hears through `hearing.ts` (the core model), changes mode
 * at most once per step along five allowed edges, plans on the nav grid, and moves with `slideMove`.
 */
import { slideMove, wallsBetween } from '@jltnoorg/echocore';
import type { Scene, Vec2 } from '@jltnoorg/echocore';
import {
  GAME_TUNING, HUNT_AFTER_STEPS, HUNT_REPLAN_STEPS, LINGER_STEPS, LOSE_PLAYER_STEPS, PATROL_ARRIVAL_METERS,
  PATROL_PAUSE_SECONDS, STEPS_PER_SECOND, STUCK_PROGRESS_METERS, STUCK_STEPS, TARGET_REACHED_METERS,
  WAYPOINT_REACHED_METERS, WRAITH_RADIUS_METERS, WRAITH_SPEED_METERS_PER_SECOND, WRAITH_STRIDE_METERS,
} from './config';
import { distance } from './geometry';
import { hearSounds } from './hearing';
import type { HearingRecord, Sound } from './hearing';
import type { WraithSpec } from './level';
import { cellCenter, cellOf, findPath, nearestReachableCell } from './nav';
import type { NavGrid } from './nav';
import { nextRandom } from './rng';

export type WraithMode = 'dormant' | 'patrol' | 'investigate' | 'hunt';

export interface WraithState {
  readonly id: string;
  readonly position: Vec2;
  /** Direction of the last move, radians. */
  readonly heading: number;
  readonly mode: WraithMode;
  /** Patrol point being walked to. */
  readonly patrolIndex: number;
  /** Remaining pause at a patrol point. */
  readonly pauseSteps: number;
  /** Investigate target, or the player while hunting. */
  readonly target: Vec2 | null;
  /** Remaining nav cells to walk through. */
  readonly path: readonly number[];
  /** The goal cell the current path was planned for; -1 forces a replan. */
  readonly goalCell: number;
  /** Steps until a hunting wraith may replan again. */
  readonly replanSteps: number;
  /** Consecutive steps hearing the player's presence. */
  readonly heardPlayerSteps: number;
  /** Consecutive steps without the presence, while hunting. */
  readonly unheardPlayerSteps: number;
  /** Steps at the target hearing nothing. */
  readonly lingerSteps: number;
  readonly lastHeardPlayer: Vec2 | null;
  readonly strideMeters: number;
  readonly stuckSteps: number;
  /** The last attempted move made less than 1e-4 m of progress. */
  readonly lastMoveBlocked: boolean;
}

/** Exactly the five mode changes R9.1 allows. */
export const ALLOWED_TRANSITIONS: readonly (readonly [WraithMode, WraithMode])[] = [
  ['dormant', 'patrol'],
  ['patrol', 'investigate'],
  ['investigate', 'hunt'],
  ['investigate', 'patrol'],
  ['hunt', 'investigate'],
];

export type WraithEvent =
  | { readonly kind: 'wraithMode'; readonly id: string; readonly from: WraithMode; readonly to: WraithMode }
  | { readonly kind: 'wraithStep'; readonly id: string; readonly position: Vec2 };

/** A wraith at `patrol[0]`, facing `patrol[1]` (or north with one point). */
export function createWraith(spec: WraithSpec): WraithState {
  const start = spec.patrol[0]!;
  const next = spec.patrol[1];
  const heading = next === undefined ? -Math.PI / 2 : Math.atan2(next.y - start.y, next.x - start.x);
  return {
    id: spec.id,
    position: { x: start.x, y: start.y },
    heading,
    mode: spec.activate === 'start' ? 'patrol' : 'dormant',
    patrolIndex: 0,
    pauseSteps: 0,
    target: null,
    path: [],
    goalCell: -1,
    replanSteps: 0,
    heardPlayerSteps: 0,
    unheardPlayerSteps: 0,
    lingerSteps: 0,
    lastHeardPlayer: null,
    strideMeters: 0,
    stuckSteps: 0,
    lastMoveBlocked: false,
  };
}

export interface WraithContext {
  readonly scene: Scene;
  readonly nav: NavGrid;
  readonly player: Vec2;
  /** This step's sounds, presence first. */
  readonly sounds: readonly Sound[];
  /** True in the step the player takes the key. */
  readonly keyTaken: boolean;
  /** True in the step the door opened and the grid was rebuilt. */
  readonly navRebuilt: boolean;
  /** Simulation RNG state. */
  readonly rng: number;
  readonly dt: number;
}

export interface WraithStepResult {
  readonly wraith: WraithState;
  readonly rng: number;
  /** Hearing records of this step; empty for a dormant wraith. */
  readonly records: readonly HearingRecord[];
  readonly events: readonly WraithEvent[];
}

/** The loudest heard record; ties go to the earlier sound (the presence first). */
function loudest(records: readonly HearingRecord[]): HearingRecord | null {
  let best: HearingRecord | null = null;
  for (const r of records) if (r.heard && (best === null || r.perceived > best.perceived)) best = r;
  return best;
}

function nearestPatrolIndex(spec: WraithSpec, p: Vec2): number {
  let best = 0;
  spec.patrol.forEach((q, i) => {
    if (distance(p, q) < distance(p, spec.patrol[best]!)) best = i;
  });
  return best;
}

/** The wraith's own cell when walkable, else the nearest walkable cell in clear view of it. */
function startCell(nav: NavGrid, scene: Scene, p: Vec2): number {
  const own = cellOf(nav, p);
  if (nav.walkable[own]) return own;
  let best = own;
  let bestDistance = Infinity;
  const c0 = own % nav.cols;
  const r0 = Math.floor(own / nav.cols);
  for (let r = Math.max(0, r0 - 3); r <= Math.min(nav.rows - 1, r0 + 3); r++) {
    for (let c = Math.max(0, c0 - 3); c <= Math.min(nav.cols - 1, c0 + 3); c++) {
      const i = r * nav.cols + c;
      if (!nav.walkable[i]) continue;
      const center = cellCenter(nav, i);
      const d = distance(center, p);
      if (d < bestDistance && wallsBetween(scene, p, center) === 0) {
        best = i;
        bestDistance = d;
      }
    }
  }
  return best;
}

/** Cells to walk from `p` toward `goal`; the start cell itself is dropped. */
function plan(nav: NavGrid, scene: Scene, p: Vec2, goal: Vec2): number[] {
  const start = startCell(nav, scene, p);
  const goalCell = cellOf(nav, goal);
  let path = findPath(nav, start, goalCell);
  if (path === null) {
    const near = nearestReachableCell(nav, start, goal);
    path = near === null ? null : findPath(nav, start, near);
  }
  return path === null ? [] : path.slice(1);
}

/** Advances one active or dormant wraith by one step. Pure. */
export function stepWraith(spec: WraithSpec, w: WraithState, ctx: WraithContext): WraithStepResult {
  if (w.mode === 'dormant') {
    if (!ctx.keyTaken) return { wraith: w, rng: ctx.rng, records: [], events: [] };
    return {
      wraith: { ...w, mode: 'patrol' },
      rng: ctx.rng,
      records: [],
      events: [{ kind: 'wraithMode', id: w.id, from: 'dormant', to: 'patrol' }],
    };
  }

  const events: WraithEvent[] = [];
  const records = hearSounds({ id: w.id, position: w.position, heading: w.heading, threshold: spec.hearingThreshold }, ctx.sounds, ctx.scene, GAME_TUNING);
  const top = loudest(records);
  const presenceHeard = records.some((r) => r.heard && r.sound.kind === 'presence');
  let s: WraithState = w;
  let rng = ctx.rng;
  const change = (to: WraithMode, patch: Partial<WraithState>): void => {
    events.push({ kind: 'wraithMode', id: w.id, from: s.mode, to });
    s = { ...s, ...patch, mode: to, path: [], goalCell: -1, replanSteps: 0 };
  };

  // Hearing and at most one mode change.
  if (s.mode === 'patrol') {
    if (top !== null) {
      change('investigate', {
        target: top.sound.position, heardPlayerSteps: presenceHeard ? 1 : 0, lingerSteps: 0, pauseSteps: 0,
        lastHeardPlayer: presenceHeard ? ctx.player : s.lastHeardPlayer,
      });
    }
  } else if (s.mode === 'investigate') {
    const heardPlayerSteps = presenceHeard ? s.heardPlayerSteps + 1 : 0;
    if (top !== null) s = { ...s, target: top.sound.position, lingerSteps: 0, heardPlayerSteps };
    else s = { ...s, heardPlayerSteps };
    if (presenceHeard) s = { ...s, lastHeardPlayer: ctx.player };
    if (heardPlayerSteps >= HUNT_AFTER_STEPS) {
      change('hunt', { target: ctx.player, lastHeardPlayer: ctx.player, unheardPlayerSteps: 0 });
    } else if (top === null && s.target !== null && atTarget(s, s.target)) {
      const lingerSteps = s.lingerSteps + 1;
      s = { ...s, lingerSteps };
      if (lingerSteps >= LINGER_STEPS) {
        change('patrol', { target: null, lingerSteps: 0, heardPlayerSteps: 0, patrolIndex: nearestPatrolIndex(spec, s.position), pauseSteps: 0 });
      }
    }
  } else if (s.mode === 'hunt') {
    if (top !== null && top.sound.kind !== 'presence') {
      change('investigate', { target: top.sound.position, heardPlayerSteps: 0, lingerSteps: 0, unheardPlayerSteps: 0 });
    } else if (presenceHeard) {
      s = { ...s, target: ctx.player, lastHeardPlayer: ctx.player, unheardPlayerSteps: 0 };
    } else {
      const unheardPlayerSteps = s.unheardPlayerSteps + 1;
      s = { ...s, unheardPlayerSteps, target: s.lastHeardPlayer };
      if (unheardPlayerSteps >= LOSE_PLAYER_STEPS) {
        change('investigate', { target: s.lastHeardPlayer, heardPlayerSteps: 0, lingerSteps: 0, unheardPlayerSteps: 0 });
      }
    }
  }

  // Where to go this step.
  let goal: Vec2 | null = null;
  if (s.mode === 'patrol') {
    if (s.pauseSteps > 0) {
      const pauseSteps = s.pauseSteps - 1;
      s = pauseSteps === 0
        ? { ...s, pauseSteps, patrolIndex: (s.patrolIndex + 1) % spec.patrol.length, path: [], goalCell: -1 }
        : { ...s, pauseSteps };
    } else {
      const point = spec.patrol[s.patrolIndex]!;
      if (distance(s.position, point) <= PATROL_ARRIVAL_METERS) {
        const r = nextRandom(rng);
        rng = r.state;
        s = { ...s, pauseSteps: Math.floor((PATROL_PAUSE_SECONDS + r.value) * STEPS_PER_SECOND), stuckSteps: 0 };
      } else {
        goal = point;
      }
    }
  } else if (s.target !== null && !atTarget(s, s.target)) {
    goal = s.target;
  }

  if (goal === null) return { wraith: { ...s, stuckSteps: 0 }, rng, records, events };

  // Planning.
  const goalCell = cellOf(ctx.nav, goal);
  const replanSteps = Math.max(0, s.replanSteps - 1);
  const cellChanged = goalCell !== s.goalCell;
  const mayReplan = s.mode !== 'hunt' || replanSteps === 0 || s.goalCell === -1;
  if (ctx.navRebuilt || (cellChanged && mayReplan)) {
    s = { ...s, path: plan(ctx.nav, ctx.scene, s.position, goal), goalCell, replanSteps: s.mode === 'hunt' ? HUNT_REPLAN_STEPS : 0 };
  } else {
    s = { ...s, replanSteps };
  }

  // Movement toward the next waypoint.
  let path = s.path;
  let waypoint = path.length > 0 ? cellCenter(ctx.nav, path[0]!) : goal;
  while (path.length > 0 && distance(s.position, waypoint) <= WAYPOINT_REACHED_METERS) {
    path = path.slice(1);
    waypoint = path.length > 0 ? cellCenter(ctx.nav, path[0]!) : goal;
  }
  const speed = WRAITH_SPEED_METERS_PER_SECOND[s.mode as 'patrol' | 'investigate' | 'hunt'] * spec.speedScale;
  const gap = distance(s.position, waypoint);
  let next = s.position;
  if (gap > 0) {
    const stepLength = Math.min(speed * ctx.dt, gap);
    const wanted = {
      x: s.position.x + ((waypoint.x - s.position.x) / gap) * stepLength,
      y: s.position.y + ((waypoint.y - s.position.y) / gap) * stepLength,
    };
    next = slideMove(ctx.scene, s.position, wanted, WRAITH_RADIUS_METERS);
  }
  const travelled = distance(s.position, next);
  const heading = travelled > 0 ? Math.atan2(next.y - s.position.y, next.x - s.position.x) : s.heading;

  let strideMeters = s.strideMeters + travelled;
  if (strideMeters >= WRAITH_STRIDE_METERS) {
    strideMeters -= WRAITH_STRIDE_METERS;
    events.push({ kind: 'wraithStep', id: w.id, position: next });
  }

  let stuckSteps = travelled < STUCK_PROGRESS_METERS ? s.stuckSteps + 1 : 0;
  let patrolIndex = s.patrolIndex;
  let goalCellAfter = s.goalCell;
  if (stuckSteps >= STUCK_STEPS) {
    // Safety valve: drop the path and replan; a patrolling wraith also moves on to its next point.
    stuckSteps = 0;
    path = [];
    goalCellAfter = -1;
    if (s.mode === 'patrol') patrolIndex = (patrolIndex + 1) % spec.patrol.length;
  }

  return {
    wraith: {
      ...s, position: next, heading, path, goalCell: goalCellAfter, strideMeters, stuckSteps, patrolIndex,
      lastMoveBlocked: travelled < STUCK_PROGRESS_METERS,
    },
    rng,
    records,
    events,
  };
}

/** Within 0.3 m of the target, or the path is used up and the last move was blocked. */
function atTarget(s: WraithState, target: Vec2): boolean {
  if (distance(s.position, target) <= TARGET_REACHED_METERS) return true;
  return s.path.length === 0 && s.lastMoveBlocked && s.goalCell !== -1;
}
