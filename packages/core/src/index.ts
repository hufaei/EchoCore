/**
 * Public entry point of `@jltnoorg/echocore`. Everything not exported here is internal.
 *
 * @packageDocumentation
 */
export { normalizeAngle } from './angle.js';
export type { Emitter, Listener, Scene, SceneMeta, Vec2, Wall } from './scene.js';
export { SCENE_LIMITS, parseScene, serializeScene } from './scene-format.js';
export type { ParseSceneResult, SceneError } from './scene-format.js';
export { probe } from './probe.js';
export type { ProbeOptions, ProbeResult, ProbeRay, RayHit, RaySegment } from './probe.js';
export { wallsBetween } from './occlusion.js';
export { slideMove } from './movement.js';
export { DEFAULT_TUNING, createTuning, relativeBearing, spatialize } from './spatial.js';
export type { SpatialCue, Tuning } from './spatial.js';
export { createAudioEngine } from './audio-engine.js';
export type { AudioEngine, AudioEngineOptions } from './audio-engine.js';
export { createSonarRenderer } from './sonar-renderer.js';
export type { DirectionCue, SonarRenderer, SonarRendererOptions } from './sonar-renderer.js';
export { hitOpacity, revealTime } from './sonar-schedule.js';
export { worldToScreen } from './view.js';
export type { ScreenPoint } from './view.js';
