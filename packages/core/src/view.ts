/**
 * View transform: places world points and direction cues on a listener-centered canvas.
 *
 * The listener sits at the canvas center and the view turns with it: "ahead" is up and "right"
 * (positive bearing, positive pan) is right on screen, so the picture agrees with what is heard.
 *
 * @packageDocumentation
 */
import type { Listener, Vec2 } from './scene.js';

/** A point in canvas space. Both components are in pixels; `y` grows downward. */
export type ScreenPoint = { readonly x: number; readonly y: number };

/**
 * Maps a world point to canvas pixels in the listener's view.
 *
 * @param listener - Position in meters and heading in radians.
 * @param point - World position, in meters.
 * @param width - Canvas width, in pixels.
 * @param height - Canvas height, in pixels.
 * @param pixelsPerMeter - Scale, in pixels per meter.
 * @returns The canvas point, in pixels.
 */
export function worldToScreen(
  listener: Listener,
  point: Vec2,
  width: number,
  height: number,
  pixelsPerMeter: number,
): ScreenPoint {
  const vx = point.x - listener.position.x;
  const vy = point.y - listener.position.y;
  const cos = Math.cos(listener.heading);
  const sin = Math.sin(listener.heading);
  const forward = vx * cos + vy * sin;
  const right = -vx * sin + vy * cos;
  return { x: width / 2 + right * pixelsPerMeter, y: height / 2 - forward * pixelsPerMeter };
}

/**
 * Canvas angle of the outward screen direction of a relative bearing, for drawing edge cue arcs.
 *
 * Canvas convention: angle `θ` points along `(cos θ, sin θ)` with `y` down, so the result points
 * along the screen direction `(sin b, -cos b)` used by {@link edgeCuePoint}.
 *
 * @param bearingRadians - Relative bearing, in radians; positive is to the listener's right.
 * @returns The canvas angle, in radians, `b - PI / 2` (not normalized).
 */
export function edgeCueAngle(bearingRadians: number): number {
  return bearingRadians - Math.PI / 2;
}

/**
 * Where a direction cue for a relative bearing sits on the canvas border.
 *
 * @param bearingRadians - Relative bearing, in radians; positive is to the listener's right.
 * @param width - Canvas width, in pixels, `> 0`.
 * @param height - Canvas height, in pixels, `> 0`.
 * @returns The point, in pixels, where the ray from the canvas center in screen direction
 *   `(sin b, -cos b)` meets the canvas border.
 */
export function edgeCuePoint(bearingRadians: number, width: number, height: number): ScreenPoint {
  const dx = Math.sin(bearingRadians);
  const dy = -Math.cos(bearingRadians);
  // A zero component gives an Infinity scale for that border, so `min` picks the other one.
  const scale = Math.min(width / 2 / Math.abs(dx), height / 2 / Math.abs(dy));
  return { x: width / 2 + dx * scale, y: height / 2 + dy * scale };
}
