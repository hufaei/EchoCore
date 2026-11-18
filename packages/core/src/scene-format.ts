import { normalizeAngle } from './angle.js';
import type { Emitter, Listener, Scene, SceneMeta, Vec2, Wall } from './scene.js';

/** One validation problem in an imported scene. */
export interface SceneError {
  /** Location in dot and bracket notation without a root prefix, for example `walls[3].b.x`. `""` is the root. */
  readonly path: string;
  /** A plain-English sentence that names the expected value. */
  readonly message: string;
}

/** Result of {@link parseScene}: a fresh scene, or the list of problems. Never a partial scene. */
export type ParseSceneResult =
  | { readonly ok: true; readonly scene: Scene }
  | { readonly ok: false; readonly errors: readonly SceneError[] };

/**
 * Validation limits for `.echocore.json` scenes.
 *
 * Lengths are in meters. String lengths are counted in UTF-16 code units (`String.prototype.length`).
 */
export const SCENE_LIMITS = Object.freeze({
  /** Largest allowed `bounds.width` and `bounds.height`, in meters. */
  maxBoundsSize: 1000,
  maxWalls: 2000,
  maxEmitters: 500,
  /** Shortest allowed wall, in meters. */
  minWallLength: 0.001,
  maxIdLength: 64,
  maxTags: 16,
  maxTagLength: 32,
  maxMetaLength: 200,
  /** The parser stops collecting errors at this count. */
  maxErrors: 50,
} as const);

const FORMAT = 'echocore-scene';
const ROOT_KEYS = ['format', 'version', 'bounds', 'walls', 'emitters', 'start', 'meta'];
const WALL_KEYS = ['id', 'a', 'b', 'tags'];
const EMITTER_KEYS = ['id', 'position', 'tags'];

type Bounds = Scene['bounds'];
type Json = Record<string, unknown>;
type Errors = SceneError[];

/**
 * Validates untrusted, already-parsed JSON as a scene.
 *
 * Collects up to `SCENE_LIMITS.maxErrors` errors in one pass. Never throws for JSON data, meaning any
 * value `JSON.parse` can produce; accessors, proxies, and other non-JSON objects are outside this contract.
 * Only own enumerable keys are read. Keys that do not match `/^[A-Za-z_$][\w$]*$/` appear in bracket form,
 * quoted and shortened to 20 characters like string values in messages, for example `walls[0]["b.x"]`.
 * Reading and size-limiting the file is the caller's job (refuse files above 5 MB before `JSON.parse`).
 *
 * @param input - The value returned by `JSON.parse`. Never trusted.
 * @returns `{ ok: true, scene }` with a freshly built scene (no input references, `-0` stored as `0`,
 *   `start.heading` normalized to `(-PI, PI]` radians), or `{ ok: false, errors }` with no scene.
 */
export function parseScene(input: unknown): ParseSceneResult {
  const errors: Errors = [];
  const root = readObject(errors, input, '', ROOT_KEYS, 'the scene must be a JSON object');
  if (root === undefined) return { ok: false, errors };

  if (own(root, 'format') !== FORMAT) report(errors, 'format', `format must be "${FORMAT}"`);
  const version = own(root, 'version');
  if (version !== 1) {
    report(errors, 'version', version === undefined
      ? 'version is missing; this build reads version 1'
      : `unsupported version ${describe(version)}; this build reads version 1`);
  }
  const bounds = readBounds(errors, own(root, 'bounds'));
  const walls = readList(errors, own(root, 'walls'), 'walls', SCENE_LIMITS.maxWalls,
    (value, path, ids) => readWall(errors, value, path, ids, bounds));
  const emitters = readList(errors, own(root, 'emitters'), 'emitters', SCENE_LIMITS.maxEmitters,
    (value, path, ids) => readEmitter(errors, value, path, ids, bounds));
  const rawStart = own(root, 'start');
  const start = rawStart === undefined ? undefined : readStart(errors, rawStart, bounds);
  const rawMeta = own(root, 'meta');
  const meta = rawMeta === undefined ? undefined : readMeta(errors, rawMeta);

  // Every reader returns undefined only after reporting, so no errors means every part is present.
  if (errors.length > 0 || bounds === undefined) return { ok: false, errors };
  return {
    ok: true,
    scene: {
      version: 1,
      bounds,
      walls,
      emitters,
      ...(start === undefined ? {} : { start }),
      ...(meta === undefined ? {} : { meta }),
    },
  };
}

/**
 * Writes a scene as canonical `.echocore.json` text.
 *
 * Keys follow a fixed order and absent optional keys are omitted, so files diff cleanly.
 * The scene is not validated; an invalid scene yields text that {@link parseScene} rejects.
 *
 * @param scene - The scene to write. Coordinates in meters, heading in radians.
 * @returns `JSON.stringify(canonical, null, 2)` followed by a newline.
 */
export function serializeScene(scene: Scene): string {
  const canonical = {
    format: FORMAT,
    version: scene.version,
    bounds: { width: scene.bounds.width, height: scene.bounds.height },
    walls: scene.walls.map((w) => withTags({ id: w.id, a: point(w.a), b: point(w.b) }, w.tags)),
    emitters: scene.emitters.map((e) => withTags({ id: e.id, position: point(e.position) }, e.tags)),
    ...(scene.start === undefined
      ? {}
      : { start: { position: point(scene.start.position), heading: scene.start.heading } }),
    ...(scene.meta === undefined ? {} : { meta: withMetaText(scene.meta) }),
  };
  return `${JSON.stringify(canonical, null, 2)}\n`;
}

function point(p: Vec2): Vec2 {
  return { x: p.x, y: p.y };
}

function withTags<T extends object>(entity: T, tags: readonly string[] | undefined): T & { readonly tags?: readonly string[] } {
  return tags === undefined ? entity : { ...entity, tags: [...tags] };
}

function withMetaText(meta: SceneMeta): SceneMeta {
  return {
    ...(meta.name === undefined ? {} : { name: meta.name }),
    ...(meta.source === undefined ? {} : { source: meta.source }),
  };
}

function report(errors: Errors, path: string, message: string): undefined {
  if (errors.length < SCENE_LIMITS.maxErrors) errors.push({ path, message });
  return undefined;
}

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

function join(path: string, key: string | number): string {
  if (typeof key === 'number') return `${path}[${key}]`;
  // Bracket form keeps a key such as "b.x" from reading as a nested path.
  if (!IDENTIFIER.test(key)) return `${path}[${describe(key)}]`;
  return path === '' ? key : `${path}.${key}`;
}

/** Reads an own enumerable property only, matching the keys `Object.keys` checks. */
function own(obj: Json, key: string): unknown {
  return Object.prototype.propertyIsEnumerable.call(obj, key) ? obj[key] : undefined;
}

function describe(value: unknown): string {
  if (typeof value === 'string') return JSON.stringify(value.length > 20 ? `${value.slice(0, 20)}...` : value);
  if (typeof value === 'object') return value === null ? 'null' : Array.isArray(value) ? 'an array' : 'an object';
  return typeof value === 'number' || typeof value === 'boolean' ? String(value) : `a ${typeof value}`;
}

function readObject(errors: Errors, value: unknown, path: string, keys: readonly string[], message: string): Json | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return report(errors, path, message);
  const obj = value as Json;
  for (const key of Object.keys(obj)) {
    if (!keys.includes(key)) report(errors, join(path, key), `unknown key ${describe(key)}; allowed keys are ${keys.join(', ')}`);
  }
  return obj;
}

function readFinite(errors: Errors, value: unknown, path: string, message: string): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return report(errors, path, message);
  return value === 0 ? 0 : value; // stores -0 as 0, which is what serialization writes
}

function readString(errors: Errors, value: unknown, path: string, min: number, max: number, message: string): string | undefined {
  if (typeof value !== 'string' || value.length < min || value.length > max) return report(errors, path, message);
  return value;
}

function readBounds(errors: Errors, value: unknown): Bounds | undefined {
  const obj = readObject(errors, value, 'bounds', ['width', 'height'], 'bounds must be an object with width and height');
  if (obj === undefined) return undefined;
  const size = (key: 'width' | 'height'): number | undefined => {
    const path = join('bounds', key);
    const message = `${key} must be a number greater than 0 and at most ${SCENE_LIMITS.maxBoundsSize}`;
    const n = readFinite(errors, own(obj, key), path, message);
    if (n === undefined || (n > 0 && n <= SCENE_LIMITS.maxBoundsSize)) return n;
    return report(errors, path, message);
  };
  const width = size('width');
  const height = size('height');
  return width === undefined || height === undefined ? undefined : { width, height };
}

/** Reads a point. Range checks need valid bounds; without them only finiteness is checked. */
function readPoint(errors: Errors, value: unknown, path: string, bounds: Bounds | undefined): Vec2 | undefined {
  const obj = readObject(errors, value, path, ['x', 'y'], `${path} must be an object with x and y`);
  if (obj === undefined) return undefined;
  const coordinate = (key: 'x' | 'y', max: number | undefined): number | undefined => {
    const coordPath = join(path, key);
    const message = max === undefined ? `${key} must be a finite number` : `${key} must be a number between 0 and ${max}`;
    const n = readFinite(errors, own(obj, key), coordPath, message);
    if (n === undefined || max === undefined || (n >= 0 && n <= max)) return n;
    return report(errors, coordPath, message);
  };
  const x = coordinate('x', bounds?.width);
  const y = coordinate('y', bounds?.height);
  return x === undefined || y === undefined ? undefined : { x, y };
}

function readList<T>(
  errors: Errors,
  value: unknown,
  path: 'walls' | 'emitters',
  max: number,
  readItem: (item: unknown, itemPath: string, ids: Set<string>) => T | undefined,
): T[] {
  const items: T[] = [];
  if (!Array.isArray(value)) {
    report(errors, path, `${path} must be an array`);
    return items;
  }
  if (value.length > max) {
    // Skipping the items keeps one oversized file from flooding the error list.
    report(errors, path, `${path} must have at most ${max} entries, found ${value.length}`);
    return items;
  }
  const ids = new Set<string>();
  for (let i = 0; i < value.length; i++) {
    const item = readItem(value[i], join(path, i), ids);
    if (item !== undefined) items.push(item);
  }
  return items;
}

function readId(errors: Errors, value: unknown, path: string, ids: Set<string>): string | undefined {
  const id = readString(errors, value, path, 1, SCENE_LIMITS.maxIdLength,
    `id must be a string of 1 to ${SCENE_LIMITS.maxIdLength} characters`);
  if (id === undefined) return undefined;
  if (ids.has(id)) return report(errors, path, `id ${describe(id)} is already used earlier in this list`);
  ids.add(id);
  return id;
}

function readTags(errors: Errors, obj: Json, path: string): readonly string[] | undefined {
  const value = own(obj, 'tags');
  if (value === undefined) return undefined;
  const tagsPath = join(path, 'tags');
  if (!Array.isArray(value)) return report(errors, tagsPath, 'tags must be an array of strings');
  if (value.length > SCENE_LIMITS.maxTags) {
    return report(errors, tagsPath, `tags must have at most ${SCENE_LIMITS.maxTags} entries`);
  }
  const tags: string[] = [];
  for (let i = 0; i < value.length; i++) {
    const tag = readString(errors, value[i], join(tagsPath, i), 1, SCENE_LIMITS.maxTagLength,
      `each tag must be a string of 1 to ${SCENE_LIMITS.maxTagLength} characters`);
    if (tag !== undefined) tags.push(tag);
  }
  return tags;
}

function readWall(errors: Errors, value: unknown, path: string, ids: Set<string>, bounds: Bounds | undefined): Wall | undefined {
  const obj = readObject(errors, value, path, WALL_KEYS, `${path} must be an object`);
  if (obj === undefined) return undefined;
  const id = readId(errors, own(obj, 'id'), join(path, 'id'), ids);
  const a = readPoint(errors, own(obj, 'a'), join(path, 'a'), bounds);
  const b = readPoint(errors, own(obj, 'b'), join(path, 'b'), bounds);
  const tags = readTags(errors, obj, path);
  if (a === undefined || b === undefined) return undefined;
  if (Math.hypot(b.x - a.x, b.y - a.y) < SCENE_LIMITS.minWallLength) {
    return report(errors, path, `degenerate wall; its endpoints must be at least ${SCENE_LIMITS.minWallLength} m apart`);
  }
  return id === undefined ? undefined : withTags({ id, a, b }, tags);
}

function readEmitter(errors: Errors, value: unknown, path: string, ids: Set<string>, bounds: Bounds | undefined): Emitter | undefined {
  const obj = readObject(errors, value, path, EMITTER_KEYS, `${path} must be an object`);
  if (obj === undefined) return undefined;
  const id = readId(errors, own(obj, 'id'), join(path, 'id'), ids);
  const position = readPoint(errors, own(obj, 'position'), join(path, 'position'), bounds);
  const tags = readTags(errors, obj, path);
  return id === undefined || position === undefined ? undefined : withTags({ id, position }, tags);
}

function readStart(errors: Errors, value: unknown, bounds: Bounds | undefined): Listener | undefined {
  const obj = readObject(errors, value, 'start', ['position', 'heading'], 'start must be an object with position and heading');
  if (obj === undefined) return undefined;
  const position = readPoint(errors, own(obj, 'position'), 'start.position', bounds);
  const heading = readFinite(errors, own(obj, 'heading'), 'start.heading', 'heading must be a finite number of radians');
  return position === undefined || heading === undefined ? undefined : { position, heading: normalizeAngle(heading) };
}

function readMeta(errors: Errors, value: unknown): SceneMeta | undefined {
  const obj = readObject(errors, value, 'meta', ['name', 'source'], 'meta must be an object');
  if (obj === undefined) return undefined;
  const text = (key: 'name' | 'source'): { readonly [K in typeof key]?: string } => {
    const raw = own(obj, key);
    if (raw === undefined) return {};
    const s = readString(errors, raw, join('meta', key), 0, SCENE_LIMITS.maxMetaLength,
      `${key} must be a string of at most ${SCENE_LIMITS.maxMetaLength} characters`);
    return s === undefined ? {} : { [key]: s };
  };
  return { ...text('name'), ...text('source') };
}
