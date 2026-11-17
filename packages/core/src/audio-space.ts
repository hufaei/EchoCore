import type { Vec2 } from './scene.js';

/** A point or vector in Web Audio space. Position components are in meters; direction vectors are unitless. */
export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/**
 * Maps a world point to Web Audio space: world `(x, y)` becomes audio `(x, 0, y)`.
 *
 * Together with {@link listenerOrientation}, this keeps world right on the audio right.
 *
 * @param p - A world point, in meters.
 * @returns The audio-space point, in meters.
 */
export function toAudioPosition(p: Vec2): Vec3 {
  return { x: p.x, y: 0, z: p.y };
}

/**
 * Returns the Web Audio listener orientation for a world heading.
 *
 * Forward is `(cos h, 0, sin h)` and up is `(0, 1, 0)`, so audio right
 * (`forward x up = (-sin h, 0, cos h)`) is world right mapped by {@link toAudioPosition}.
 *
 * @param heading - The listener heading as a world angle, in radians.
 * @returns Unit forward and up vectors in audio space.
 */
export function listenerOrientation(heading: number): { readonly forward: Vec3; readonly up: Vec3 } {
  return {
    forward: { x: Math.cos(heading), y: 0, z: Math.sin(heading) },
    up: { x: 0, y: 1, z: 0 },
  };
}
