import { expect, test } from 'vitest';
import { listenerOrientation, toAudioPosition } from '../src/audio-space.js';
import type { Vec3 } from '../src/audio-space.js';
import type { Vec2 } from '../src/index.js';

const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: Vec3, b: Vec3): Vec3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});

// World y grows south, so north is heading -PI / 2.
const NORTH = -Math.PI / 2;
const SOUTH = Math.PI / 2;

test('world (x, y) maps to audio (x, 0, y)', () => {
  expect(toAudioPosition({ x: 3, y: 4 })).toEqual({ x: 3, y: 0, z: 4 });
});

test('facing north, an emitter due east is on the audio right; facing south, on the audio left', () => {
  const listener: Vec2 = { x: 10, y: 20 };
  const emitter: Vec2 = { x: 15, y: 20 }; // 5 m east
  const v = sub(toAudioPosition(emitter), toAudioPosition(listener));
  expect(v.x).toBeGreaterThan(0);

  const north = listenerOrientation(NORTH);
  const right = cross(north.forward, north.up);
  // East lies along the audio right vector itself, not just on its side.
  expect(dot(v, right) / Math.hypot(v.x, v.y, v.z)).toBeCloseTo(1, 12);

  const south = listenerOrientation(SOUTH);
  expect(dot(v, cross(south.forward, south.up))).toBeLessThan(0);
});
