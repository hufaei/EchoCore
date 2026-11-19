/**
 * The small-scene generator of the design's "Shared generator rules" (Properties 3 and 4): bounds
 * width and height in `[2, 30]` m, up to 15 walls with endpoints inside the bounds and length at
 * least 0.001 m, built through the core `parseScene`.
 *
 * Coordinates are a mix of arbitrary doubles and multiples of 0.25 m. The 0.25 m lattice puts wall
 * endpoints on nav cell centers and wall lines through rows of centers, so collinear and
 * through-an-endpoint segments, the edge cases of `wallsBetween`, show up often.
 */
import fc from 'fast-check';
import { SCENE_LIMITS, parseScene } from '@jltnoorg/echocore';
import type { Scene, Vec2 } from '@jltnoorg/echocore';

export interface WallInput { readonly id: string; readonly a: Vec2; readonly b: Vec2 }

/** A coordinate in `[0, max]`: an arbitrary double or a multiple of 0.25 m. */
function coordinateArb(max: number): fc.Arbitrary<number> {
  return fc.oneof(
    fc.double({ min: 0, max, noNaN: true }),
    fc.integer({ min: 0, max: Math.floor(max / 0.25) }).map((k) => k * 0.25),
  );
}

/** A point inside `[0, width] x [0, height]`. */
export function pointInBoundsArb(bounds: Scene['bounds']): fc.Arbitrary<Vec2> {
  return fc.record({ x: coordinateArb(bounds.width), y: coordinateArb(bounds.height) });
}

/** A wall with both endpoints inside the bounds and length at least `SCENE_LIMITS.minWallLength`. */
export function wallArb(bounds: Scene['bounds'], id: string): fc.Arbitrary<WallInput> {
  return fc
    .record({ a: pointInBoundsArb(bounds), b: pointInBoundsArb(bounds) })
    .filter(({ a, b }) => Math.hypot(b.x - a.x, b.y - a.y) >= SCENE_LIMITS.minWallLength)
    .map(({ a, b }) => ({ id, a, b }));
}

/** Validates through `parseScene`; a generator bug fails loudly instead of yielding an invalid scene. */
export function buildScene(bounds: Scene['bounds'], walls: readonly WallInput[]): Scene {
  const result = parseScene({
    format: 'echocore-scene',
    version: 1,
    bounds: { width: bounds.width, height: bounds.height },
    walls: walls.map((w) => ({ id: w.id, a: { x: w.a.x, y: w.a.y }, b: { x: w.b.x, y: w.b.y } })),
    emitters: [],
  });
  if (!result.ok) throw new Error(`small scene rejected: ${JSON.stringify(result.errors)}`);
  return result.scene;
}

/** Bounds in `[2, 30]` m per side, arbitrary or on the 0.25 m lattice. */
const boundsArb: fc.Arbitrary<Scene['bounds']> = fc.record({
  width: fc.oneof(fc.double({ min: 2, max: 30, noNaN: true }), fc.integer({ min: 8, max: 120 }).map((k) => k * 0.25)),
  height: fc.oneof(fc.double({ min: 2, max: 30, noNaN: true }), fc.integer({ min: 8, max: 120 }).map((k) => k * 0.25)),
});

/** A valid small scene with 0 to 15 walls, ids `w0`, `w1`, ... */
export const smallSceneArb: fc.Arbitrary<Scene> = boundsArb.chain((bounds) =>
  fc
    .integer({ min: 0, max: 15 })
    .chain((count) => fc.tuple(...Array.from({ length: count }, (_, i) => wallArb(bounds, `w${i}`))))
    .map((walls) => buildScene(bounds, walls)),
);

/** `scene` plus one more wall, rebuilt through `parseScene`. */
export function withWall(scene: Scene, wall: WallInput): Scene {
  return buildScene(scene.bounds, [...scene.walls, wall]);
}
