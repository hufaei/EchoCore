/**
 * The simulation: a pure fixed-step state transition (R4). `step` never mutates its arguments and
 * reads no clock, DOM, Web Audio, or `Math.random`; every random number comes from `state.rng`.
 */
import { probe, wallsBetween } from '@jltnoorg/echocore';
import type { Listener, ProbeResult, Scene, Vec2 } from '@jltnoorg/echocore';
import {
  CATCH_METERS, CLAP_COOLDOWN_STEPS, CLAP_MAX_DISTANCE_METERS, CLAP_NOISE, CLAP_RAY_COUNT, DOOR_LOCKED_THROTTLE_STEPS,
  DOOR_LOUDNESS, DOOR_OPENING_STEPS, DOOR_REACH_METERS, KEY_PICKUP_METERS, NOISE_DECAY_PER_SECOND, NOISE_RATE_PER_SECOND,
  STEPS_PER_SECOND, STONE_LOUDNESS, STONE_SPEED_METERS_PER_SECOND, THROW_MAX_DISTANCE_METERS, THROW_PULL_BACK_METERS,
  WRAITH_RADIUS_METERS,
} from './config';
import { distance, pointSegmentDistance } from './geometry';
import type { HearingRecord, Sound } from './hearing';
import type { InputFrame } from './input';
import type { Level } from './level';
import { buildNavGrid } from './nav';
import type { NavGrid } from './nav';
import { movePlayer } from './player';
import type { Gait, PlayerState } from './player';
import { createWraith, stepWraith } from './wraith';
import type { WraithMode, WraithState } from './wraith';

export type Outcome = 'playing' | 'won' | 'lost';
export type DoorState = 'closed' | 'opening' | 'open';

export interface StoneInFlight {
  readonly landing: Vec2;
  readonly remainingSteps: number;
}

export interface SimState {
  readonly level: Level;
  /** The active scene: the level scene, minus the door wall once the door is open. */
  readonly scene: Scene;
  /** Built from `scene` with the wraith clearance. */
  readonly nav: NavGrid;
  /** Steps taken. */
  readonly tick: number;
  /** uint32 RNG state. */
  readonly rng: number;
  readonly player: PlayerState;
  readonly door: { readonly state: DoorState; readonly remainingSteps: number };
  readonly stones: readonly StoneInFlight[];
  readonly wraiths: readonly WraithState[];
  /** Read by the hearing overlay only. */
  readonly lastHearing: readonly HearingRecord[];
  readonly outcome: Outcome;
  readonly endedAtTick: number | null;
}

export type SimEvent =
  | { readonly kind: 'footstep'; readonly gait: Exclude<Gait, 'still'>; readonly position: Vec2; readonly scrape: { readonly wallId: string; readonly point: Vec2 } | null }
  | { readonly kind: 'clap'; readonly listener: Listener; readonly probe: ProbeResult }
  | { readonly kind: 'clapDenied'; readonly remainingSeconds: number }
  | { readonly kind: 'throw'; readonly from: Vec2; readonly landing: Vec2; readonly flightSeconds: number }
  | { readonly kind: 'throwDenied'; readonly first: boolean }
  | { readonly kind: 'stoneImpact'; readonly position: Vec2 }
  | { readonly kind: 'key'; readonly position: Vec2 }
  | { readonly kind: 'doorLocked' }
  | { readonly kind: 'doorOpening' }
  | { readonly kind: 'doorOpen' }
  | { readonly kind: 'wraithMode'; readonly id: string; readonly from: WraithMode; readonly to: WraithMode }
  | { readonly kind: 'wraithStep'; readonly id: string; readonly position: Vec2 }
  | { readonly kind: 'won'; readonly seconds: number }
  | { readonly kind: 'lost'; readonly wraithId: string; readonly seconds: number };

export interface StepResult {
  readonly state: SimState;
  readonly events: readonly SimEvent[];
}

/** A new scene object without wall `id`; the input scene is unchanged. */
export function sceneWithoutWall(scene: Scene, id: string): Scene {
  return { ...scene, walls: scene.walls.filter((w) => w.id !== id) };
}

/** The door wall of the level scene. `parseLevel` guarantees it exists. */
export function doorWall(level: Level): Scene['walls'][number] {
  return level.scene.walls.find((w) => w.id === level.doorWallId)!;
}

/** The start of an attempt; the RNG state is `(level.seed + attempt) >>> 0` (R4.3). */
export function createInitialState(level: Level, attempt: number): SimState {
  return {
    level,
    scene: level.scene,
    nav: buildNavGrid(level.scene, WRAITH_RADIUS_METERS),
    tick: 0,
    rng: (level.seed + attempt) >>> 0,
    player: {
      position: level.player.position,
      heading: level.player.heading,
      gait: 'still',
      strideMeters: 0,
      noise: 0,
      stones: level.stones,
      hasKey: false,
      clapCooldownSteps: 0,
      lockedCooldownSteps: 0,
      noStonesAnnounced: false,
    },
    door: { state: 'closed', remainingSteps: 0 },
    stones: [],
    wraiths: level.wraiths.map(createWraith),
    lastHearing: [],
    outcome: 'playing',
    endedAtTick: null,
  };
}

/** Advances the simulation by one step of `dt` seconds (always `STEP_SECONDS` in the game). */
export function step(state: SimState, input: InputFrame, dt: number): StepResult {
  if (state.outcome !== 'playing') return { state, events: [] };
  const events: SimEvent[] = [];
  const level = state.level;
  let scene = state.scene;
  let nav = state.nav;

  // Cooldowns.
  let player: PlayerState = {
    ...state.player,
    clapCooldownSteps: Math.max(0, state.player.clapCooldownSteps - 1),
    lockedCooldownSteps: Math.max(0, state.player.lockedCooldownSteps - 1),
  };

  // Player.
  const move = movePlayer(scene, player, input, dt);
  player = move.player;
  if (move.footstep !== null) events.push({ kind: 'footstep', ...move.footstep });

  // Clap.
  let clapAccepted = false;
  if (input.clap) {
    if (player.clapCooldownSteps === 0) {
      clapAccepted = true;
      const listener = { position: player.position, heading: player.heading };
      events.push({ kind: 'clap', listener, probe: probe(scene, player.position, { rayCount: CLAP_RAY_COUNT, maxDistance: CLAP_MAX_DISTANCE_METERS }) });
      player = { ...player, clapCooldownSteps: CLAP_COOLDOWN_STEPS };
    } else {
      events.push({ kind: 'clapDenied', remainingSeconds: player.clapCooldownSteps / STEPS_PER_SECOND });
    }
  }

  // Throw. The new stone joins the flight list after this step's countdown.
  let thrown: StoneInFlight | null = null;
  if (input.throw) {
    if (player.stones > 0) {
      const origin = player.position;
      const result = probe(scene, origin, { rayCount: 1, maxDistance: THROW_MAX_DISTANCE_METERS, fan: { heading: player.heading, spread: 1e-3 } });
      const hit = result.rays[0]?.hit ?? null;
      const flight = hit === null ? THROW_MAX_DISTANCE_METERS : Math.max(0, hit.distance - THROW_PULL_BACK_METERS);
      const landing = { x: origin.x + Math.cos(player.heading) * flight, y: origin.y + Math.sin(player.heading) * flight };
      const remainingSteps = Math.max(1, Math.round((flight / STONE_SPEED_METERS_PER_SECOND) * STEPS_PER_SECOND));
      thrown = { landing, remainingSteps };
      player = { ...player, stones: player.stones - 1 };
      events.push({ kind: 'throw', from: origin, landing, flightSeconds: remainingSteps / STEPS_PER_SECOND });
    } else {
      events.push({ kind: 'throwDenied', first: !player.noStonesAnnounced });
      player = { ...player, noStonesAnnounced: true };
    }
  }

  // Noise (R7.2, R7.3). Impacts and the door are separate sounds and never change it.
  const added = (move.moved ? NOISE_RATE_PER_SECOND[level.floor][player.gait] * dt : 0) + (clapAccepted ? CLAP_NOISE : 0);
  const noise = added > 0 ? Math.min(1, player.noise + added) : Math.max(0, player.noise - NOISE_DECAY_PER_SECOND * dt);
  player = { ...player, noise };

  // Stones in flight.
  const impacts: Vec2[] = [];
  const stones: StoneInFlight[] = [];
  for (const stone of state.stones) {
    const remainingSteps = stone.remainingSteps - 1;
    if (remainingSteps <= 0) {
      impacts.push(stone.landing);
      events.push({ kind: 'stoneImpact', position: stone.landing });
    } else {
      stones.push({ landing: stone.landing, remainingSteps });
    }
  }
  if (thrown !== null) stones.push(thrown);

  // Key.
  let keyTaken = false;
  if (!player.hasKey && distance(player.position, level.key) <= KEY_PICKUP_METERS) {
    keyTaken = true;
    player = { ...player, hasKey: true };
    events.push({ kind: 'key', position: level.key });
  }

  // Door.
  let door = state.door;
  let doorSound: Sound | null = null;
  let navRebuilt = false;
  const wall = doorWall(level);
  if (door.state === 'opening') {
    const remainingSteps = door.remainingSteps - 1;
    if (remainingSteps <= 0) {
      scene = sceneWithoutWall(scene, level.doorWallId);
      nav = buildNavGrid(scene, WRAITH_RADIUS_METERS);
      navRebuilt = true;
      door = { state: 'open', remainingSteps: 0 };
      events.push({ kind: 'doorOpen' });
    } else {
      door = { state: 'opening', remainingSteps };
    }
  } else if (door.state === 'closed' && pointSegmentDistance(player.position, wall) <= DOOR_REACH_METERS) {
    if (player.hasKey) {
      door = { state: 'opening', remainingSteps: DOOR_OPENING_STEPS };
      doorSound = { kind: 'door', position: { x: (wall.a.x + wall.b.x) / 2, y: (wall.a.y + wall.b.y) / 2 }, loudness: DOOR_LOUDNESS };
      events.push({ kind: 'doorOpening' });
    } else if (player.lockedCooldownSteps === 0) {
      player = { ...player, lockedCooldownSteps: DOOR_LOCKED_THROTTLE_STEPS };
      events.push({ kind: 'doorLocked' });
    }
  }

  // Sounds of this step, in collection order.
  const sounds: Sound[] = [
    { kind: 'presence', position: player.position, loudness: player.noise },
    ...impacts.map((position): Sound => ({ kind: 'impact', position, loudness: STONE_LOUDNESS })),
    ...(doorSound === null ? [] : [doorSound]),
  ];

  // Wraiths, in level order.
  let rng = state.rng;
  const lastHearing: HearingRecord[] = [];
  const wraiths = state.wraiths.map((w, i) => {
    const result = stepWraith(level.wraiths[i]!, w, { scene, nav, player: player.position, sounds, keyTaken, navRebuilt, rng, dt });
    rng = result.rng;
    lastHearing.push(...result.records);
    events.push(...result.events);
    return result.wraith;
  });

  // Outcome: won is checked first (R11.5).
  const tick = state.tick + 1;
  const seconds = tick / STEPS_PER_SECOND;
  let outcome: Outcome = 'playing';
  if (player.hasKey && door.state === 'open' && distance(player.position, level.exit.position) <= level.exit.radiusMeters) {
    outcome = 'won';
    events.push({ kind: 'won', seconds });
  } else {
    const catcher = wraiths.find((w) => w.mode !== 'dormant' && distance(w.position, player.position) < CATCH_METERS &&
      wallsBetween(scene, w.position, player.position) === 0);
    if (catcher !== undefined) {
      outcome = 'lost';
      events.push({ kind: 'lost', wraithId: catcher.id, seconds });
    }
  }

  return {
    state: {
      level, scene, nav, tick, rng, player, door, stones, wraiths, lastHearing, outcome,
      endedAtTick: outcome === 'playing' ? null : tick,
    },
    events,
  };
}
