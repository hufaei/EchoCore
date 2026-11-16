/**
 * Public entry point of `@echocore/core`. Everything not exported here is internal.
 *
 * @packageDocumentation
 */
export { normalizeAngle } from './angle.js';
export type { Emitter, Listener, Scene, SceneMeta, Vec2, Wall } from './scene.js';
export { SCENE_LIMITS, parseScene, serializeScene } from './scene-format.js';
export type { ParseSceneResult, SceneError } from './scene-format.js';
