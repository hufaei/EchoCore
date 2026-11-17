import { describe, expect, test } from 'vitest';
import { wallsBetween } from '../src/index.js';
import type { Scene, Vec2 } from '../src/index.js';

type WallSpec = readonly [ax: number, ay: number, bx: number, by: number];

const sceneOf = (...walls: WallSpec[]): Scene => ({
  version: 1,
  bounds: { width: 20, height: 20 },
  walls: walls.map(([ax, ay, bx, by], i) => ({ id: `w${i}`, a: { x: ax, y: ay }, b: { x: bx, y: by } })),
  emitters: [],
});

const p = (x: number, y: number): Vec2 => ({ x, y });

describe('wallsBetween', () => {
  // Closed rooms must not leak sound through an exact corner.
  test('a path through a corner shared by two walls counts both walls', () => {
    const corner = sceneOf([0, 0, 10, 0], [0, 0, 0, 10]);
    expect(wallsBetween(corner, p(-1, -1), p(1, 1))).toBe(2);
  });

  // R6.3: a wall whose line holds an endpoint is not counted, but other walls on the path still are.
  // The floor wall runs along y = 0; the middle wall along y = 3 is crossed by every path here.
  test.each([
    { name: 'from on the floor segment', from: p(5, 0), to: p(5, 5) },
    { name: 'from on a floor endpoint', from: p(0, 0), to: p(5, 5) },
    { name: "from on the floor line's extension", from: p(15, 0), to: p(5, 5) },
    { name: 'to on the floor segment', from: p(5, 5), to: p(5, 0) },
    { name: "to on the floor line's extension", from: p(5, 5), to: p(15, 0) },
  ])('an endpoint on a wall line does not count that wall: $name', ({ from, to }) => {
    const floorAndMiddle = sceneOf([0, 0, 10, 0], [0, 3, 10, 3]);
    expect(wallsBetween(floorAndMiddle, from, to)).toBe(1);
  });

  test('an endpoint exactly on a slanted wall does not count it', () => {
    // (1.5, 0.5) lies exactly on the line through (0, 0) and (3, 1); both orient products are exact.
    const slanted = sceneOf([0, 0, 3, 1]);
    expect(wallsBetween(slanted, p(1.5, 0.5), p(1.5, -4))).toBe(0);
    expect(wallsBetween(slanted, p(1.5, 4), p(1.5, 0.5))).toBe(0);
  });

  test.each([
    { name: 'in open space', at: p(5, 5) },
    { name: 'on a wall', at: p(5, 0) },
    { name: 'on a shared corner', at: p(0, 0) },
  ])('from equal to to gives 0: $name', ({ at }) => {
    const room = sceneOf([0, 0, 10, 0], [0, 0, 0, 10], [0, 3, 10, 3]);
    expect(wallsBetween(room, at, { ...at })).toBe(0);
  });

  test.each([
    { name: 'a plain crossing', from: p(5, -1), to: p(5, 1), walls: 1 },
    { name: 'a path that stops short of the wall', from: p(5, -3), to: p(5, -1), walls: 0 },
    { name: "a path that crosses the wall's line past its end", from: p(15, -1), to: p(15, 1), walls: 0 },
    { name: 'a path along the wall', from: p(-5, 0), to: p(15, 0), walls: 0 },
    { name: 'a path overlapping part of the wall', from: p(2, 0), to: p(8, 0), walls: 0 },
  ])('a single wall: $name counts $walls', ({ from, to, walls }) => {
    const single = sceneOf([0, 0, 10, 0]);
    expect(wallsBetween(single, from, to)).toBe(walls);
  });

  test('every crossed wall is counted, and only those', () => {
    const parallel = sceneOf([0, 1, 10, 1], [0, 2, 10, 2], [0, 3, 10, 3]);
    expect(wallsBetween(parallel, p(5, 0), p(5, 4))).toBe(3);
    expect(wallsBetween(parallel, p(5, 0), p(5, 2.5))).toBe(2);
  });

  // A non-finite point is a programmer error and must fail loudly, even with nothing to test against.
  test('rejects a non-finite from or to with RangeError', () => {
    const scenes = [sceneOf(), sceneOf([0, 0, 10, 0])];
    const finite = p(5, -1);
    for (const scene of scenes) {
      for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
        for (const point of [p(bad, 1), p(1, bad)]) {
          expect(() => wallsBetween(scene, point, finite)).toThrow(RangeError);
          expect(() => wallsBetween(scene, finite, point)).toThrow(RangeError);
        }
      }
    }
  });
});
