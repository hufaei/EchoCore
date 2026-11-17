import fc from 'fast-check';
import { expect, test } from 'vitest';
import { wallsBetween } from '../src/index.js';
import type { Scene, Vec2 } from '../src/index.js';
import { MAX_GENERATED_WALLS, MIN_GENERATED_WALL_LENGTH, boundsArb, finiteIn, pointIn, wallIn } from './arbitraries.js';
import type { Bounds } from './arbitraries.js';

type Segment = { readonly a: Vec2; readonly b: Vec2 };
type Pair = [Vec2, Vec2];

const MAX_CORNER_WALLS = 5;

// `+ 0` turns `-0` into `0`; computed coordinates must follow the shared generator rules too.
const vec = (x: number, y: number): Vec2 => ({ x: x + 0, y: y + 0 });

const segmentLength = (s: Segment): number => Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y);

const pointOnLine = (s: Segment, t: number): Vec2 =>
  vec(s.a.x + t * (s.b.x - s.a.x), s.a.y + t * (s.b.y - s.a.y));

const onSegmentParam = fc.oneof(finiteIn(0, 1), fc.constantFrom(0, 0.5, 1));
const onExtensionParam = fc.oneof(finiteIn(-3, 0), finiteIn(1, 4));
const onLineParam = fc.oneof(onSegmentParam, onExtensionParam);

// Each corner wall starts exactly at an existing endpoint, so scenes contain shared corners.
// Its far end is sometimes level with or plumb above the corner, which makes the wall
// axis-aligned and puts many generated points exactly on its line.
const cornerWallsFrom = (bounds: Bounds, walls: readonly Segment[]): fc.Arbitrary<Segment[]> => {
  if (walls.length === 0) return fc.constant([]);
  const corner = fc.constantFrom(...walls.flatMap((w) => [w.a, w.b]));
  const wall = fc
    .tuple(corner, pointIn(bounds), fc.constantFrom('free', 'level', 'plumb'))
    .map(([c, p, kind]): Segment => ({
      a: c,
      b: kind === 'level' ? vec(p.x, c.y) : kind === 'plumb' ? vec(c.x, p.y) : p,
    }))
    .filter((w) => segmentLength(w) >= MIN_GENERATED_WALL_LENGTH);
  return fc.array(wall, { maxLength: MAX_CORNER_WALLS });
};

const occlusionSceneArb: fc.Arbitrary<Scene> = boundsArb.chain((bounds) =>
  fc
    .array(wallIn(bounds), { maxLength: MAX_GENERATED_WALLS - MAX_CORNER_WALLS })
    .chain((base) => cornerWallsFrom(bounds, base).map((corners) => [...base, ...corners]))
    .map(
      (walls): Scene => ({
        version: 1,
        bounds,
        // Fresh ids keep the scene valid after corner walls are appended.
        walls: walls.map((w, i) => ({ id: `w${i}`, a: w.a, b: w.b })),
        emitters: [],
      }),
    ),
);

// Points biased toward the degenerate cases where `orient` results can be zero or rounded:
// wall endpoints, points on a wall's segment, and points on its extension. Free points may
// leave the bounds, which the API accepts.
const pointNear = (scene: Scene): fc.Arbitrary<Vec2> => {
  const { width, height } = scene.bounds;
  const options: fc.Arbitrary<Vec2>[] = [
    pointIn(scene.bounds),
    fc.record({ x: finiteIn(-width, 2 * width), y: finiteIn(-height, 2 * height) }),
  ];
  if (scene.walls.length > 0) {
    const wall = fc.constantFrom(...scene.walls);
    options.push(
      fc.constantFrom(...scene.walls.flatMap((w) => [w.a, w.b])),
      fc.tuple(wall, onSegmentParam).map(([w, t]) => pointOnLine(w, t)),
      fc.tuple(wall, onExtensionParam).map(([w, t]) => pointOnLine(w, t)),
    );
  }
  return fc.oneof(...options);
};

const pairIn = (scene: Scene): fc.Arbitrary<Pair> => {
  const point = pointNear(scene);
  // `a == b` also arises from the other kinds, so its own weight is low.
  const kinds: fc.WeightedArbitrary<Pair>[] = [
    { arbitrary: fc.tuple(point, point), weight: 3 },
    { arbitrary: point.map((p): Pair => [p, { ...p }]), weight: 1 },
  ];
  if (scene.walls.length > 0) {
    const wall = fc.constantFrom(...scene.walls);
    const endpoint = fc.constantFrom(...scene.walls.flatMap((w) => [w.a, w.b]));
    kinds.push(
      // `b = c + t * (c - a)` puts endpoint `c` (often a shared corner) on the path, up to rounding.
      {
        arbitrary: fc
          .tuple(point, endpoint, fc.oneof(fc.constant(1), finiteIn(0.01, 3)))
          .map(([a, c, t]): Pair => [a, vec(c.x + t * (c.x - a.x), c.y + t * (c.y - a.y))]),
        weight: 3,
      },
      // Both points on one wall's line: the path is collinear with that wall.
      {
        arbitrary: fc
          .tuple(wall, onLineParam, onLineParam)
          .map(([w, s, t]): Pair => [pointOnLine(w, s), pointOnLine(w, t)]),
        weight: 2,
      },
    );
  }
  return fc.oneof(...kinds);
};

const occlusionCaseArb = occlusionSceneArb.chain((scene) => pairIn(scene).map(([a, b]) => ({ scene, a, b })));

// core-sdk Property 9: occlusion symmetry
test('wallsBetween gives exactly the same count when the endpoints are swapped', () => {
  fc.assert(
    fc.property(occlusionCaseArb, ({ scene, a, b }) => {
      expect(wallsBetween(scene, b, a)).toBe(wallsBetween(scene, a, b));
    }),
  );
});
