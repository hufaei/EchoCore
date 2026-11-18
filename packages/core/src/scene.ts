/**
 * Scene model: walls, emitters, and a listener in a 2D world.
 *
 * World space is measured in meters. `x` grows east (right) and `y` grows south (down),
 * matching canvas space. Angles are world angles in radians, measured from `+x` toward `+y`.
 *
 * @packageDocumentation
 */

/** A point or vector in world space. Both components are in meters. */
export type Vec2 = { readonly x: number; readonly y: number };

/**
 * A static line-segment obstacle that reflects rays and occludes sound.
 *
 * `tags` are opaque to the core: it stores and returns them but never branches on them.
 */
export interface Wall {
  /** Unique within the scene's walls. */
  readonly id: string;
  /** First endpoint, in meters. */
  readonly a: Vec2;
  /** Second endpoint, in meters. */
  readonly b: Vec2;
  /** Opaque labels for apps; never interpreted by the core. */
  readonly tags?: readonly string[];
}

/**
 * A positioned sound source.
 *
 * `tags` are opaque to the core: it stores and returns them but never branches on them.
 */
export interface Emitter {
  /** Unique within the scene's emitters. */
  readonly id: string;
  /** Position, in meters. */
  readonly position: Vec2;
  /** Opaque labels for apps; never interpreted by the core. */
  readonly tags?: readonly string[];
}

/**
 * Anything that hears: a position and a facing direction.
 *
 * The forward vector is `(cos heading, sin heading)`.
 */
export interface Listener {
  /** Position, in meters. */
  readonly position: Vec2;
  /** Facing direction as a world angle, in radians. */
  readonly heading: number;
}

/** Optional descriptive metadata. Neither field affects geometry or sound. */
export interface SceneMeta {
  /** Human-readable scene name. */
  readonly name?: string;
  /** Where the scene came from, for example a tool name or "hand-drawn". */
  readonly source?: string;
}

/** A complete scene: bounds, walls, emitters, an optional start listener, and optional metadata. */
export interface Scene {
  /** Scene format version. This build reads and writes version 1. */
  readonly version: 1;
  /** Size of the scene rectangle, in meters. Valid coordinates lie in `[0, width] x [0, height]`. */
  readonly bounds: { readonly width: number; readonly height: number };
  /**
   * Static obstacles. For scenes accepted by `parseScene`: at most `SCENE_LIMITS.maxWalls`, and ids are
   * unique within the list.
   */
  readonly walls: readonly Wall[];
  /**
   * Sound sources. For scenes accepted by `parseScene`: at most `SCENE_LIMITS.maxEmitters`, and ids are
   * unique within the list.
   */
  readonly emitters: readonly Emitter[];
  /** Suggested initial listener. */
  readonly start?: Listener;
  /** Descriptive metadata; never affects geometry or sound. */
  readonly meta?: SceneMeta;
}
