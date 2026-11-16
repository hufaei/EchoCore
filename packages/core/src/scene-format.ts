import type { Scene } from './scene.js';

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

/**
 * Validates untrusted, already-parsed JSON as a scene.
 *
 * @param input - The value returned by `JSON.parse`. Never trusted.
 * @returns `{ ok: true, scene }` with a freshly built scene, or `{ ok: false, errors }`.
 */
export function parseScene(input: unknown): ParseSceneResult {
  void input;
  throw new Error('not implemented');
}

/**
 * Writes a scene as canonical `.echocore.json` text.
 *
 * @param scene - The scene to write.
 * @returns JSON text with a fixed key order and a trailing newline.
 */
export function serializeScene(scene: Scene): string {
  void scene;
  throw new Error('not implemented');
}
