/**
 * The `echocrypt-level` format, version 1, and its validator. Level files are untrusted text even
 * though they ship with the game (R3.13): they pass through `JSON.parse` and `parseLevel` like an import.
 */
import { normalizeAngle, parseScene } from '@jltnoorg/echocore';
import type { Listener, Scene, Vec2 } from '@jltnoorg/echocore';
import { DEFAULT_HEARING_THRESHOLD, PLAYER_RADIUS_METERS, WRAITH_RADIUS_METERS } from './config';
import { nearestWall } from './geometry';

export const LEVEL_FORMAT = 'echocrypt-level';
export const LEVEL_VERSION = 1;

export type Floor = 'stone' | 'bone' | 'water';

export interface WraithSpec {
  readonly id: string;
  readonly activate: 'start' | 'key';
  /** Patrol points in meters; `patrol[0]` is the start. At least one point. */
  readonly patrol: readonly Vec2[];
  /** Perceived level the wraith must exceed to hear a sound, in `(0, 1]`. */
  readonly hearingThreshold: number;
  /** Multiplier on every wraith speed, in `[0.5, 1.5]`. */
  readonly speedScale: number;
}

export interface Level {
  readonly id: string;
  readonly name: string;
  readonly floor: Floor;
  /** uint32 seed; an attempt's RNG starts at `(seed + attempt) >>> 0`. */
  readonly seed: number;
  readonly scene: Scene;
  /** The player start; heading normalized to `(-PI, PI]` radians. */
  readonly player: Listener;
  readonly key: Vec2;
  readonly doorWallId: string;
  readonly exit: { readonly position: Vec2; readonly radiusMeters: number };
  readonly stones: number;
  readonly wraiths: readonly WraithSpec[];
}

export type LevelError = { readonly path: string; readonly message: string };
export type ParseLevelResult =
  | { readonly ok: true; readonly level: Level }
  | { readonly ok: false; readonly errors: readonly LevelError[] };

const MAX_ERRORS = 50;
const ROOT_KEYS = ['format', 'version', 'id', 'name', 'floor', 'seed', 'scene', 'player', 'key', 'door', 'exit', 'stones', 'wraiths'];
const WRAITH_KEYS = ['id', 'activate', 'patrol', 'hearingThreshold', 'speedScale'];
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;
// C0 and C1 controls, and bidirectional marks, embeddings, overrides, and isolates.
const UNSAFE_TEXT = /[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;

type Json = Record<string, unknown>;
type Bounds = Scene['bounds'];

class Errors {
  readonly list: LevelError[] = [];
  report(path: string, message: string): undefined {
    if (this.list.length < MAX_ERRORS) this.list.push({ path, message });
    return undefined;
  }
}

function join(path: string, key: string | number): string {
  if (typeof key === 'number') return `${path}[${key}]`;
  if (!IDENTIFIER.test(key)) return `${path}[${JSON.stringify(clean(key))}]`;
  return path === '' ? key : `${path}.${key}`;
}

function own(obj: Json, key: string): unknown {
  return Object.prototype.propertyIsEnumerable.call(obj, key) ? obj[key] : undefined;
}

/** Text safe to quote in a message: no control or bidirectional characters, at most 32 characters. */
function clean(text: string): string {
  return text.replace(UNSAFE_TEXT, '').slice(0, 32);
}

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Reads an object and reports each key it does not define. */
function readObject(errors: Errors, value: unknown, path: string, keys: readonly string[], message: string): Json | undefined {
  if (!isObject(value)) return errors.report(path, message);
  for (const key of Object.keys(value)) {
    if (!keys.includes(key)) errors.report(join(path, key), `unknown field ${JSON.stringify(clean(key))}`);
  }
  return value;
}

/** Reads a required field, reporting `<key> is required` when it is absent. */
function required(errors: Errors, obj: Json, path: string, key: string): unknown {
  const value = own(obj, key);
  if (value === undefined) errors.report(join(path, key), `${key} is required`);
  return value;
}

function finite(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  return value === 0 ? 0 : value;
}

function readPoint(errors: Errors, value: unknown, path: string, bounds: Bounds | undefined): Vec2 | undefined {
  const obj = readObject(errors, value, path, ['x', 'y'], `${path} must be an object with x and y`);
  if (obj === undefined) return undefined;
  const coordinate = (key: 'x' | 'y', max: number | undefined): number | undefined => {
    const raw = own(obj, key);
    const coordPath = join(path, key);
    if (raw === undefined) return errors.report(coordPath, `${key} is required`);
    const message = max === undefined ? `${key} must be a finite number` : `${key} must be a number between 0 and ${max}`;
    const n = finite(raw);
    if (n === undefined || (max !== undefined && (n < 0 || n > max))) return errors.report(coordPath, message);
    return n;
  };
  const x = coordinate('x', bounds?.width);
  const y = coordinate('y', bounds?.height);
  return x === undefined || y === undefined ? undefined : { x, y };
}

/** Reports a point closer than `clearance` to a wall; skipped without a valid scene. */
function checkClearance(
  errors: Errors,
  point: Vec2 | undefined,
  scene: Scene | undefined,
  path: string,
  what: string,
  clearance: number,
): boolean {
  if (point === undefined || scene === undefined) return point !== undefined;
  const near = nearestWall(scene, point);
  if (near !== null && near.distance < clearance) {
    errors.report(path, `${what} is ${near.distance.toFixed(2)} m from wall ${JSON.stringify(clean(near.wall.id))}; it must be at least ${clearance} m away`);
    return false;
  }
  return true;
}

function readNumberInRange(
  errors: Errors,
  obj: Json,
  path: string,
  key: string,
  test: (n: number) => boolean,
  message: string,
  fallback?: number,
): number | undefined {
  const raw = own(obj, key);
  if (raw === undefined) return fallback ?? errors.report(join(path, key), `${key} is required`);
  const n = finite(raw);
  if (n === undefined || !test(n)) return errors.report(join(path, key), message);
  return n;
}

function readWraith(
  errors: Errors,
  value: unknown,
  path: string,
  ids: Set<string>,
  scene: Scene | undefined,
  bounds: Bounds | undefined,
): WraithSpec | undefined {
  const obj = readObject(errors, value, path, WRAITH_KEYS, `${path} must be an object`);
  if (obj === undefined) return undefined;
  let ok = true;

  const rawId = required(errors, obj, path, 'id');
  let id: string | undefined;
  if (rawId !== undefined) {
    if (typeof rawId !== 'string' || rawId.length < 1 || rawId.length > 32) {
      errors.report(join(path, 'id'), 'wraith id must be text of 1 to 32 characters');
    } else if (ids.has(rawId)) {
      errors.report(join(path, 'id'), `wraith id ${JSON.stringify(clean(rawId))} is used more than once`);
    } else {
      ids.add(rawId);
      id = rawId;
    }
  }

  const rawActivate = required(errors, obj, path, 'activate');
  let activate: 'start' | 'key' | undefined;
  if (rawActivate !== undefined) {
    if (rawActivate === 'start' || rawActivate === 'key') activate = rawActivate;
    else errors.report(join(path, 'activate'), 'activate must be "start" or "key"');
  }

  const rawPatrol = required(errors, obj, path, 'patrol');
  const patrolPath = join(path, 'patrol');
  let patrol: Vec2[] | undefined;
  if (rawPatrol !== undefined) {
    if (!Array.isArray(rawPatrol) || rawPatrol.length < 1 || rawPatrol.length > 16) {
      errors.report(patrolPath, 'patrol must be a list of 1 to 16 points');
    } else {
      patrol = [];
      rawPatrol.forEach((raw: unknown, j) => {
        const pointPath = join(patrolPath, j);
        const p = readPoint(errors, raw, pointPath, bounds);
        if (p === undefined || !checkClearance(errors, p, scene, pointPath, 'patrol point', WRAITH_RADIUS_METERS)) ok = false;
        else patrol?.push(p);
      });
    }
  }

  const hearingThreshold = readNumberInRange(errors, obj, path, 'hearingThreshold', (n) => n > 0 && n <= 1,
    'hearingThreshold must be a number above 0 and at most 1', DEFAULT_HEARING_THRESHOLD);
  const speedScale = readNumberInRange(errors, obj, path, 'speedScale', (n) => n >= 0.5 && n <= 1.5,
    'speedScale must be a number from 0.5 to 1.5', 1);

  if (!ok || id === undefined || activate === undefined || patrol === undefined || hearingThreshold === undefined || speedScale === undefined) {
    return undefined;
  }
  return { id, activate, patrol, hearingThreshold, speedScale };
}

/**
 * Validates already-parsed JSON as a level. Never throws for JSON data. Collects at most 50 errors.
 * On success every object and array is built anew from validated values and the player heading is
 * normalized to `(-PI, PI]`; on failure the result has no `level`.
 */
export function parseLevel(input: unknown): ParseLevelResult {
  const errors = new Errors();
  const root = readObject(errors, input, '', ROOT_KEYS, 'a level must be a JSON object');
  if (root === undefined) return { ok: false, errors: errors.list };

  const format = required(errors, root, '', 'format');
  if (format !== undefined && format !== LEVEL_FORMAT) errors.report('format', `format must be "${LEVEL_FORMAT}"`);

  const version = required(errors, root, '', 'version');
  if (version !== undefined && version !== LEVEL_VERSION) {
    errors.report('version', typeof version === 'number'
      ? `unsupported version ${version}; this build reads version 1`
      : 'version must be the number 1');
  }

  const rawId = required(errors, root, '', 'id');
  let id: string | undefined;
  if (rawId !== undefined) {
    if (typeof rawId === 'string' && rawId.length <= 32 && SLUG.test(rawId)) id = rawId;
    else errors.report('id', 'id must be 1 to 32 lowercase letters, digits, and single hyphens');
  }

  const rawName = required(errors, root, '', 'name');
  let name: string | undefined;
  if (rawName !== undefined) {
    if (typeof rawName === 'string' && rawName.length >= 1 && rawName.length <= 60) name = rawName;
    else errors.report('name', 'name must be text of 1 to 60 characters');
  }

  const rawFloor = required(errors, root, '', 'floor');
  let floor: Floor | undefined;
  if (rawFloor !== undefined) {
    if (rawFloor === 'stone' || rawFloor === 'bone' || rawFloor === 'water') floor = rawFloor;
    else errors.report('floor', 'floor must be "stone", "bone", or "water"');
  }

  const seed = readNumberInRange(errors, root, '', 'seed', (n) => Number.isInteger(n) && n >= 0 && n <= 4294967295,
    'seed must be a whole number from 0 to 4294967295');

  const rawScene = required(errors, root, '', 'scene');
  let scene: Scene | undefined;
  if (rawScene !== undefined) {
    const result = parseScene(rawScene);
    if (result.ok) scene = result.scene;
    else {
      for (const e of result.errors) {
        const path = e.path === '' ? 'scene' : e.path.startsWith('[') ? `scene${e.path}` : `scene.${e.path}`;
        errors.report(path, e.message);
      }
    }
  }
  const bounds = scene?.bounds;

  // player
  let player: Listener | undefined;
  const rawPlayer = required(errors, root, '', 'player');
  if (rawPlayer !== undefined) {
    const obj = readObject(errors, rawPlayer, 'player', ['position', 'heading'], 'player must be an object with position and heading');
    if (obj !== undefined) {
      const rawPosition = required(errors, obj, 'player', 'position');
      const position = rawPosition === undefined ? undefined : readPoint(errors, rawPosition, 'player.position', bounds);
      const clear = checkClearance(errors, position, scene, 'player.position', 'the player start', PLAYER_RADIUS_METERS);
      const rawHeading = required(errors, obj, 'player', 'heading');
      let heading: number | undefined;
      if (rawHeading !== undefined) {
        heading = finite(rawHeading);
        if (heading === undefined) errors.report('player.heading', 'heading must be a finite number of radians');
      }
      if (position !== undefined && clear && heading !== undefined) player = { position, heading: normalizeAngle(heading) };
    }
  }

  // key
  let key: Vec2 | undefined;
  const rawKey = required(errors, root, '', 'key');
  if (rawKey !== undefined) {
    const obj = readObject(errors, rawKey, 'key', ['position'], 'key must be an object with position');
    if (obj !== undefined) {
      const rawPosition = required(errors, obj, 'key', 'position');
      const position = rawPosition === undefined ? undefined : readPoint(errors, rawPosition, 'key.position', bounds);
      if (checkClearance(errors, position, scene, 'key.position', 'the key', PLAYER_RADIUS_METERS)) key = position;
    }
  }

  // door
  let doorWallId: string | undefined;
  const rawDoor = required(errors, root, '', 'door');
  if (rawDoor !== undefined) {
    const obj = readObject(errors, rawDoor, 'door', ['wallId'], 'door must be an object with wallId');
    if (obj !== undefined) {
      const wallId = required(errors, obj, 'door', 'wallId');
      if (wallId !== undefined) {
        if (typeof wallId !== 'string') {
          errors.report('door.wallId', 'door.wallId must be the id of a wall of the scene');
        } else if (scene !== undefined && !scene.walls.some((w) => w.id === wallId)) {
          errors.report('door.wallId', `door.wallId ${JSON.stringify(clean(wallId))} does not name a wall of the scene`);
        } else {
          doorWallId = wallId;
        }
      }
    }
  }

  // exit
  let exit: Level['exit'] | undefined;
  const rawExit = required(errors, root, '', 'exit');
  if (rawExit !== undefined) {
    const obj = readObject(errors, rawExit, 'exit', ['position', 'radius'], 'exit must be an object with position and radius');
    if (obj !== undefined) {
      const rawPosition = required(errors, obj, 'exit', 'position');
      const position = rawPosition === undefined ? undefined : readPoint(errors, rawPosition, 'exit.position', bounds);
      const clear = checkClearance(errors, position, scene, 'exit.position', 'the exit', PLAYER_RADIUS_METERS);
      const radius = readNumberInRange(errors, obj, 'exit', 'radius', (n) => n >= 0.5 && n <= 3,
        'exit radius must be a number of meters from 0.5 to 3');
      if (position !== undefined && clear && radius !== undefined) exit = { position, radiusMeters: radius };
    }
  }

  const stones = readNumberInRange(errors, root, '', 'stones', (n) => Number.isInteger(n) && n >= 0 && n <= 5,
    'stones must be a whole number from 0 to 5');

  // wraiths
  let wraiths: WraithSpec[] | undefined;
  const rawWraiths = required(errors, root, '', 'wraiths');
  if (rawWraiths !== undefined) {
    if (!Array.isArray(rawWraiths) || rawWraiths.length > 3) {
      errors.report('wraiths', 'wraiths must be a list of at most 3 wraiths');
    } else {
      const ids = new Set<string>();
      const read = rawWraiths.map((raw: unknown, i) => readWraith(errors, raw, join('wraiths', i), ids, scene, bounds));
      if (read.every((w) => w !== undefined)) wraiths = read as WraithSpec[];
    }
  }

  if (
    errors.list.length > 0 || id === undefined || name === undefined || floor === undefined || seed === undefined ||
    scene === undefined || player === undefined || key === undefined || doorWallId === undefined ||
    exit === undefined || stones === undefined || wraiths === undefined
  ) {
    return { ok: false, errors: errors.list };
  }
  return { ok: true, level: { id, name, floor, seed, scene, player, key, doorWallId, exit, stones, wraiths } };
}
