/**
 * Shared fast-check generators for the EchoCrypt tests (design "Correctness properties" >
 * "Shared generator rules"). The app writes its own generators; it never imports the core's test files.
 *
 * Sections:
 * - Level JSON shapes: loose types for the raw `echocrypt-level` files, so tests can inject faults.
 * - Walkable cells: an independent clearance check, deliberately not `src/geometry`.
 * - Levels: `shippedLevelJsons` and `levelJsonArb`.
 * - Parsed levels and test rooms: `levelFrom`, `simLevelArb`, `labLevel`.
 * - Input sequences and attempts: `inputSequenceArb`, `attemptArb`, `simRunArb`.
 * - Simulation runs: `deepFreeze`, `simulate`, `simulateFrom`.
 */
import fc from 'fast-check';
import antechamberText from '../src/levels/antechamber.echocrypt.json?raw';
import bellCryptText from '../src/levels/bell-crypt.echocrypt.json?raw';
import ossuaryText from '../src/levels/ossuary.echocrypt.json?raw';
import { STEP_SECONDS } from '../src/clock';
import type { InputFrame } from '../src/input';
import { parseLevel } from '../src/level';
import type { Level } from '../src/level';
import { createInitialState, step } from '../src/sim';
import type { SimEvent, SimState } from '../src/sim';

// ---------------------------------------------------------------------------
// Level JSON shapes
// ---------------------------------------------------------------------------

export interface PointJson { x: number; y: number }
export interface WallJson { id: string; a: PointJson; b: PointJson }
export interface SceneJson {
  format: string;
  version: number;
  bounds: { width: number; height: number };
  walls: WallJson[];
  emitters: unknown[];
  meta?: { name?: string; source?: string };
}
export interface WraithJson {
  id: string;
  activate: string;
  patrol: PointJson[];
  hearingThreshold?: number;
  speedScale?: number;
}
/** A level file as JSON data, typed loosely enough to be mutated by fault injection. */
export interface LevelJson {
  format: string;
  version: number;
  id: string;
  name: string;
  floor: string;
  seed: number;
  scene: SceneJson;
  player: { position: PointJson; heading: number };
  key: { position: PointJson };
  door: { wallId: string };
  exit: { position: PointJson; radius: number };
  stones: number;
  wraiths: WraithJson[];
}

// ---------------------------------------------------------------------------
// Walkable cells
// ---------------------------------------------------------------------------

/** Nav grid cell size in meters (R9.8). */
export const CELL_METERS = 0.5;
/** Player and wraith radii in meters: the clearances of the two grids. */
export const PLAYER_CLEARANCE_METERS = 0.3;
export const WRAITH_CLEARANCE_METERS = 0.35;

function distanceToWall(p: PointJson, w: WallJson): number {
  const dx = w.b.x - w.a.x;
  const dy = w.b.y - w.a.y;
  const t = Math.max(0, Math.min(1, ((p.x - w.a.x) * dx + (p.y - w.a.y) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(p.x - (w.a.x + t * dx), p.y - (w.a.y + t * dy));
}

/**
 * Centers `((c + 0.5) * 0.5, (r + 0.5) * 0.5)` of the cells inside the bounds whose center is at
 * least `clearanceMeters` from every wall. Walkable is a clearance test only: a cell inside a solid
 * block is walkable but unreachable, which is still a valid level position.
 */
export function walkableCellCenters(scene: SceneJson, clearanceMeters: number): PointJson[] {
  const columns = Math.floor(scene.bounds.width / CELL_METERS);
  const rows = Math.floor(scene.bounds.height / CELL_METERS);
  const centers: PointJson[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < columns; c++) {
      const p = { x: (c + 0.5) * CELL_METERS, y: (r + 0.5) * CELL_METERS };
      if (scene.walls.every((w) => distanceToWall(p, w) >= clearanceMeters)) centers.push(p);
    }
  }
  return centers;
}

// ---------------------------------------------------------------------------
// Levels
// ---------------------------------------------------------------------------

const SHIPPED_TEXTS = [antechamberText, ossuaryText, bellCryptText];

/** The three shipped level files as fresh JSON values, in play order. */
export function shippedLevelJsons(): LevelJson[] {
  return SHIPPED_TEXTS.map((text) => JSON.parse(text) as LevelJson);
}

const SHIPPED: readonly LevelJson[] = shippedLevelJsons();

function cellArb(cells: readonly PointJson[]): fc.Arbitrary<PointJson> {
  return fc.integer({ min: 0, max: cells.length - 1 }).map((i) => ({ ...cells[i]! }));
}

/** Any finite heading, with the normalization boundaries often. */
const headingArb = fc.oneof(
  fc.constantFrom(0, Math.PI, -Math.PI, 3 * Math.PI, -Math.PI / 2),
  fc.double({ min: -100, max: 100, noNaN: true }),
);

/** `(0, 1]`, with the shipped values 0.01 and 0.02 often. */
const hearingThresholdArb = fc.oneof(
  fc.constantFrom(0.01, 0.02),
  fc.double({ min: 0, max: 1, minExcluded: true, noNaN: true }),
);

function mutatedLevelArb(base: LevelJson): fc.Arbitrary<LevelJson> {
  const playerCells = walkableCellCenters(base.scene, PLAYER_CLEARANCE_METERS);
  const wraithCells = walkableCellCenters(base.scene, WRAITH_CLEARANCE_METERS);
  const wraithArbs = base.wraiths.map((w) =>
    fc.record({
      activate: fc.constantFrom('start', 'key'),
      patrol: fc.array(cellArb(wraithCells), { minLength: w.patrol.length, maxLength: w.patrol.length }),
      hearingThreshold: hearingThresholdArb,
      speedScale: fc.double({ min: 0.5, max: 1.5, noNaN: true }),
    }),
  );
  return fc
    .record({
      playerPosition: cellArb(playerCells),
      heading: headingArb,
      key: cellArb(playerCells),
      floor: fc.constantFrom('stone', 'bone', 'water'),
      stones: fc.integer({ min: 0, max: 5 }),
      seed: fc.integer({ min: 0, max: 0xffffffff }),
      wraiths: fc.tuple(...wraithArbs),
    })
    .map((m): LevelJson => {
      const level = structuredClone(base);
      level.player = { position: m.playerPosition, heading: m.heading };
      level.key = { position: m.key };
      level.floor = m.floor;
      level.stones = m.stones;
      level.seed = m.seed;
      level.wraiths = level.wraiths.map((w, i) => ({ ...w, ...m.wraiths[i]! }));
      return level;
    });
}

/**
 * Level candidates as JSON values, before the `parseLevel` filter: the shipped levels and mutated
 * copies of them (player start and key on player-grid cells, every patrol point on wraith-grid cells,
 * random `stones`, `floor`, `activate`, `hearingThreshold`, `speedScale`, `seed`, and `player.heading`).
 */
export const levelCandidateArb: fc.Arbitrary<LevelJson> = fc
  .oneof(
    fc.constantFrom(...SHIPPED).map((level) => structuredClone(level)),
    fc.oneof(...SHIPPED.map(mutatedLevelArb)),
  )
  .map((candidate) => JSON.parse(JSON.stringify(candidate)) as LevelJson);

/** Valid level files as JSON values: the candidates that `parseLevel` accepts. */
export const levelJsonArb: fc.Arbitrary<LevelJson> = levelCandidateArb.filter((candidate) => parseLevel(candidate).ok);

// ---------------------------------------------------------------------------
// Parsed levels and test rooms
// ---------------------------------------------------------------------------

/** A `Level` from JSON data, through the same `parseLevel` path as untrusted files. Throws on an invalid fixture. */
export function levelFrom(json: unknown): Level {
  const result = parseLevel(JSON.parse(JSON.stringify(json)));
  if (!result.ok) throw new Error(`test level is invalid: ${JSON.stringify(result.errors)}`);
  return result.level;
}

/** Valid levels for whole-run properties: the shipped levels and mutated copies, parsed. */
export const simLevelArb: fc.Arbitrary<Level> = levelJsonArb.map(levelFrom);

export function wallJson(id: string, ax: number, ay: number, bx: number, by: number): WallJson {
  return { id, a: { x: ax, y: ay }, b: { x: bx, y: by } };
}

/**
 * A 20 m x 10 m stone room for example tests. A partition at x = 14 has the door from y = 4 to 6;
 * the exit (17, 5), radius 1, is behind it. Player (2, 5) facing east, key (8, 2), 2 stones, no wraiths.
 */
export function labLevelJson(): LevelJson {
  return {
    format: 'echocrypt-level',
    version: 1,
    id: 'lab',
    name: 'Lab',
    floor: 'stone',
    seed: 1,
    scene: {
      format: 'echocore-scene',
      version: 1,
      bounds: { width: 20, height: 10 },
      walls: [
        wallJson('w-n', 0, 0, 20, 0),
        wallJson('w-e', 20, 0, 20, 10),
        wallJson('w-s', 20, 10, 0, 10),
        wallJson('w-w', 0, 10, 0, 0),
        wallJson('w-part-n', 14, 0, 14, 4),
        wallJson('door', 14, 4, 14, 6),
        wallJson('w-part-s', 14, 6, 14, 10),
      ],
      emitters: [],
    },
    player: { position: { x: 2, y: 5 }, heading: 0 },
    key: { position: { x: 8, y: 2 } },
    door: { wallId: 'door' },
    exit: { position: { x: 17, y: 5 }, radius: 1 },
    stones: 2,
    wraiths: [],
  };
}

/** The lab level after `patch` edits a fresh copy of its JSON. */
export function labLevel(patch: (json: LevelJson) => void = () => {}): Level {
  const json = labLevelJson();
  patch(json);
  return levelFrom(json);
}

// ---------------------------------------------------------------------------
// Input sequences and attempts
// ---------------------------------------------------------------------------

/** Longest generated input sequence, in frames (one frame per step). */
export const MAX_FRAMES = 900;

export interface InputSequenceOptions {
  /** Raises the run and clap rates, so wraiths hear the player and hunts happen. */
  readonly noiseBias?: boolean;
}

/** `true` with probability `p`. */
const chance = (p: number): fc.Arbitrary<boolean> => fc.integer({ min: 0, max: 9999 }).map((n) => n < p * 10000);

function weighted<T>(...entries: readonly (readonly [number, T])[]): fc.Arbitrary<T> {
  return fc.oneof(...entries.map(([weight, value]) => ({ weight, arbitrary: fc.constant(value) })));
}

/** 0 in 80 % of frames, else uniform in `[-0.05, 0.05]` radians. */
const mouseTurnArb = fc.oneof(
  { weight: 4, arbitrary: fc.constant(0) },
  { weight: 1, arbitrary: fc.double({ min: -0.05, max: 0.05, noNaN: true }) },
);

/** One run of 1 to 90 frames with the same held input and per-frame presses. */
function inputRunArb(noiseBias: boolean): fc.Arbitrary<InputFrame[]> {
  const held = fc.record({
    forward: noiseBias ? weighted<-1 | 0 | 1>([6, 1], [1, 0], [1, -1]) : weighted<-1 | 0 | 1>([3, 1], [2, 0], [1, -1]),
    strafe: weighted<-1 | 0 | 1>([3, 0], [1, 1], [1, -1]),
    turnAxis: weighted<-1 | 0 | 1>([3, 0], [1, 1], [1, -1]),
    run: chance(noiseBias ? 0.8 : 0.3),
    sneak: chance(noiseBias ? 0.05 : 0.2),
  });
  const presses = fc.record({
    clap: chance(noiseBias ? 0.1 : 0.03),
    throw: chance(0.02),
    mouseTurnRadians: mouseTurnArb,
  });
  return fc
    // `size: 'max'` makes the lengths span the whole range; the default size keeps arrays short.
    .tuple(held, fc.array(presses, { minLength: 1, maxLength: 90, size: 'max' }))
    .map(([h, perFrame]) => perFrame.map((p): InputFrame => ({ ...h, ...p })));
}

/**
 * Input sequences of 1 to 900 frames, built from runs of 1 to 90 identical held-input frames (so
 * movement and gaits persist), with `clap` pressed with probability 0.03 per frame, `throw` 0.02, and
 * `mouseTurnRadians` 0 in 80 % of frames. `noiseBias` raises the run and clap rates.
 */
export function inputSequenceArb(options: InputSequenceOptions = {}): fc.Arbitrary<InputFrame[]> {
  return fc
    .array(inputRunArb(options.noiseBias ?? false), { minLength: 1, maxLength: 40, size: 'max' })
    .map((runs) => runs.flat().slice(0, MAX_FRAMES));
}

/** Retry counts: integers in `[0, 20]`. */
export const attemptArb: fc.Arbitrary<number> = fc.integer({ min: 0, max: 20 });

export interface SimRunInput {
  readonly level: Level;
  readonly attempt: number;
  readonly frames: readonly InputFrame[];
  readonly noiseBias: boolean;
}

/** A level, an attempt, and an input sequence; the noise bias is on in half of the runs. */
export const simRunArb: fc.Arbitrary<SimRunInput> = fc.oneof(
  ...[false, true].map((noiseBias) =>
    fc.record({ level: simLevelArb, attempt: attemptArb, frames: inputSequenceArb({ noiseBias }), noiseBias: fc.constant(noiseBias) }),
  ),
);

// ---------------------------------------------------------------------------
// Simulation runs
// ---------------------------------------------------------------------------

const deeplyFrozen = new WeakSet<object>();

/** Freezes `value` and everything reachable from it, so a write anywhere throws (test files are strict ESM). */
export function deepFreeze<T>(value: T): T {
  if (typeof value !== 'object' || value === null || deeplyFrozen.has(value)) return value;
  deeplyFrozen.add(value);
  for (const child of Object.values(value)) deepFreeze(child);
  Object.freeze(value);
  return value;
}

export interface SimRun {
  /** `states[0]` is the start; `states[i + 1]` follows `frames[i]`. */
  readonly states: readonly SimState[];
  /** `events[i]` are the events of the step that produced `states[i + 1]`. */
  readonly events: readonly (readonly SimEvent[])[];
}

/**
 * Steps from `start` through `frames` with `dt = STEP_SECONDS`, deep-freezing every state and frame
 * before it is passed to `step`. Stops after the step that ends the level.
 */
export function simulateFrom(start: SimState, frames: readonly InputFrame[]): SimRun {
  const states: SimState[] = [deepFreeze(start)];
  const events: (readonly SimEvent[])[] = [];
  for (const frame of frames) {
    const prev = states[states.length - 1]!;
    if (prev.outcome !== 'playing') break;
    const result = step(prev, deepFreeze(frame), STEP_SECONDS);
    states.push(deepFreeze(result.state));
    events.push(result.events);
  }
  return { states, events };
}

/** A run from `createInitialState(level, attempt)`. */
export function simulate(level: Level, attempt: number, frames: readonly InputFrame[]): SimRun {
  return simulateFrom(createInitialState(level, attempt), frames);
}
