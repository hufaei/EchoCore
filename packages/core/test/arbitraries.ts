// Shared fast-check generators for valid core values, following the "Shared generator rules"
// in the core-sdk design. Later property tests reuse these, so keep them spec-faithful.
import fc from 'fast-check';
import { SCENE_LIMITS, normalizeAngle } from '../src/index.js';
import type { Emitter, Listener, ProbeOptions, Scene, SceneMeta, Tuning, Vec2, Wall } from '../src/index.js';

export type Bounds = Scene['bounds'];

/**
 * Shortest wall the general generators produce, in meters (well above `SCENE_LIMITS.minWallLength`).
 * Only the probe edge-case generator goes below it, with short walls in `[0.001, 0.01]` m.
 */
export const MIN_GENERATED_WALL_LENGTH = 0.01;
export const MAX_GENERATED_WALLS = 20;
export const MAX_GENERATED_EMITTERS = 10;

const plain = { noNullPrototype: true } as const;

// `-0 + 0` is `0`; generators never produce `-0` unless a property is about it.
const withoutNegativeZero = (v: number): number => v + 0;

/** Finite double in `[min, max]`, never `-0`. */
export const finiteIn = (min: number, max: number): fc.Arbitrary<number> =>
  fc.double({ min, max, noNaN: true, noDefaultInfinity: true }).map(withoutNegativeZero);

/** Scene bounds with width and height in `[1, 1000]` meters. */
export const boundsArb: fc.Arbitrary<Bounds> = fc.record(
  { width: finiteIn(1, SCENE_LIMITS.maxBoundsSize), height: finiteIn(1, SCENE_LIMITS.maxBoundsSize) },
  plain,
);

/** Point with `x` in `[0, width]` and `y` in `[0, height]`, in meters. */
export const pointIn = (bounds: Bounds): fc.Arbitrary<Vec2> =>
  fc.record({ x: finiteIn(0, bounds.width), y: finiteIn(0, bounds.height) }, plain);

/**
 * Finite point that may lie outside `bounds`, with `x` in `[-width, 2 * width]` and `y` in
 * `[-height, 2 * height]`, in meters. For APIs that accept any finite point.
 */
export const freePointNear = (bounds: Bounds): fc.Arbitrary<Vec2> =>
  fc.record({ x: finiteIn(-bounds.width, 2 * bounds.width), y: finiteIn(-bounds.height, 2 * bounds.height) });

/** Already-normalized heading in `(-PI, PI]`, in radians. */
export const headingArb: fc.Arbitrary<number> = finiteIn(-Math.PI, Math.PI).map(normalizeAngle);

/** Heading in `(-PI, PI]` or a few whole turns (`2 * PI`) away from one, in radians, never `-0`. */
export const anyHeadingArb: fc.Arbitrary<number> = fc
  .tuple(headingArb, fc.integer({ min: -3, max: 3 }))
  .map(([h, turns]) => withoutNegativeZero(h + turns * 2 * Math.PI));

// Astral characters are two UTF-16 code units each; mixing them in checks that limits and
// JSON round trips work on code units, not code points.
const astralUnit = fc.constantFrom('\u{1F600}', '\u{1D11E}', '\u{20000}');

/** String of `minLength` to `maxLength` UTF-16 code units, mixing ASCII and astral text. */
export const stringWithin = (minLength: number, maxLength: number): fc.Arbitrary<string> =>
  fc.oneof(
    fc.string({ minLength, maxLength }),
    // A `binary` code point is one or two code units, so only the upper bound is guaranteed.
    fc
      .string({ unit: 'binary', minLength: Math.ceil(minLength / 2), maxLength: Math.floor(maxLength / 2) })
      .filter((s) => s.length >= minLength),
    fc.string({ unit: astralUnit, minLength: Math.ceil(minLength / 2), maxLength: Math.floor(maxLength / 2) }),
  );

export const idArb: fc.Arbitrary<string> = stringWithin(1, SCENE_LIMITS.maxIdLength);
export const tagArb: fc.Arbitrary<string> = stringWithin(1, SCENE_LIMITS.maxTagLength);
export const tagsArb: fc.Arbitrary<string[]> = fc.array(tagArb, { maxLength: SCENE_LIMITS.maxTags });

/** Wall inside `bounds`, at least `MIN_GENERATED_WALL_LENGTH` long, with optional tags. */
export const wallIn = (bounds: Bounds): fc.Arbitrary<Wall> =>
  fc
    .record({ id: idArb, a: pointIn(bounds), b: pointIn(bounds), tags: tagsArb }, { ...plain, requiredKeys: ['id', 'a', 'b'] })
    .filter((w) => Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) >= MIN_GENERATED_WALL_LENGTH);

/** Emitter inside `bounds`, with optional tags. */
export const emitterIn = (bounds: Bounds): fc.Arbitrary<Emitter> =>
  fc.record({ id: idArb, position: pointIn(bounds), tags: tagsArb }, { ...plain, requiredKeys: ['id', 'position'] });

/**
 * Listener inside `bounds` whose heading may be a few whole turns from `(-PI, PI]`, per the
 * design's generator rule for Properties 10 to 13.
 */
export const listenerIn = (bounds: Bounds): fc.Arbitrary<Listener> =>
  fc.record({ position: pointIn(bounds), heading: anyHeadingArb }, plain);

const metaString = stringWithin(0, SCENE_LIMITS.maxMetaLength);

/** Scene metadata where `name` and `source` are each sometimes absent. */
export const metaArb: fc.Arbitrary<SceneMeta> = fc.record({ name: metaString, source: metaString }, { ...plain, requiredKeys: [] });

/**
 * Valid scene per the shared generator rules: unique ids within each list, up to 20 walls and
 * 10 emitters, optional `start` and `meta` sometimes absent (never set to `undefined`).
 */
export const sceneArb: fc.Arbitrary<Scene> = boundsArb.chain((bounds) =>
  fc.record(
    {
      version: fc.constant(1 as const),
      bounds: fc.constant(bounds),
      walls: fc.uniqueArray(wallIn(bounds), { maxLength: MAX_GENERATED_WALLS, selector: (w) => w.id }),
      emitters: fc.uniqueArray(emitterIn(bounds), { maxLength: MAX_GENERATED_EMITTERS, selector: (e) => e.id }),
      // Normalized, because `parseScene` normalizes `start.heading` and the round trip compares equal.
      start: fc.record({ position: pointIn(bounds), heading: headingArb }, plain),
      meta: metaArb,
    },
    { ...plain, requiredKeys: ['version', 'bounds', 'walls', 'emitters'] },
  ),
);

// ---------------------------------------------------------------------------------------------
// Probe inputs
// ---------------------------------------------------------------------------------------------

const TWO_PI = 2 * Math.PI;

/** A probe input: scene, origin (meters), and options. */
export interface ProbeCase {
  readonly scene: Scene;
  readonly origin: Vec2;
  readonly options: ProbeOptions;
}

const maxDistanceArb = finiteIn(0.1, 2000);
const maxBouncesArb = fc.integer({ min: 0, max: 16 });
const spreadArb = fc.double({ min: 0, max: TWO_PI, minExcluded: true, maxExcluded: true, noNaN: true });

/** Fan with a finite heading (normalized, or a few whole turns away) and a spread in `(0, 2 * PI)`. */
export const fanArb: fc.Arbitrary<{ heading: number; spread: number }> = fc.record(
  {
    heading: anyHeadingArb,
    spread: spreadArb,
  },
  plain,
);

/** Valid probe options: `rayCount` in `[1, 64]`, `maxDistance` in `[0.1, 2000]` m, `maxBounces` and `fan` sometimes absent. */
export const probeOptionsArb: fc.Arbitrary<ProbeOptions> = fc.record(
  { rayCount: fc.integer({ min: 1, max: 64 }), maxDistance: maxDistanceArb, maxBounces: maxBouncesArb, fan: fanArb },
  { ...plain, requiredKeys: ['rayCount', 'maxDistance'] },
);

/** A `sceneArb` scene, an origin inside its bounds, and `probeOptionsArb` options. */
export const probeCaseArb: fc.Arbitrary<ProbeCase> = sceneArb.chain((scene) =>
  fc.record({ scene: fc.constant(scene), origin: pointIn(scene.bounds), options: probeOptionsArb }, plain),
);

type Segment = readonly [Vec2, Vec2];

const at = (x: number, y: number): Vec2 => ({ x: withoutNegativeZero(x), y: withoutNegativeZero(y) });
const clampTo = (v: number, max: number): number => Math.min(max, Math.max(0, v));
const longEnough = ([a, b]: Segment): boolean => Math.hypot(b.x - a.x, b.y - a.y) >= MIN_GENERATED_WALL_LENGTH;

/** `[lo, hi]` inside `[0, max]` with `hi - lo >= MIN_GENERATED_WALL_LENGTH`. */
const spanIn = (max: number): fc.Arbitrary<readonly [number, number]> =>
  fc
    .tuple(finiteIn(0, max), finiteIn(0, max))
    .map(([p, q]) => [Math.min(p, q), Math.max(p, q)] as const)
    .filter(([lo, hi]) => hi - lo >= MIN_GENERATED_WALL_LENGTH);

const segmentIn = (bounds: Bounds): fc.Arbitrary<Segment> =>
  fc.tuple(pointIn(bounds), pointIn(bounds)).filter(longEnough);

// Two exactly parallel axis-aligned walls (the levels may coincide, giving collinear overlap).
const horizontalPairIn = (bounds: Bounds): fc.Arbitrary<Segment[]> =>
  fc
    .tuple(spanIn(bounds.width), finiteIn(0, bounds.height), finiteIn(0, bounds.height))
    .map(([[lo, hi], y1, y2]) => [
      [at(lo, y1), at(hi, y1)],
      [at(lo, y2), at(hi, y2)],
    ]);

const verticalPairIn = (bounds: Bounds): fc.Arbitrary<Segment[]> =>
  fc
    .tuple(spanIn(bounds.height), finiteIn(0, bounds.width), finiteIn(0, bounds.width))
    .map(([[lo, hi], x1, x2]) => [
      [at(x1, lo), at(x1, hi)],
      [at(x2, lo), at(x2, hi)],
    ]);

// How far `from + k * delta` can go (k >= 0) before leaving `[0, max]`.
const reach = (from: number, delta: number, max: number): number =>
  delta > 0 ? (max - from) / delta : delta < 0 ? -from / delta : Number.POSITIVE_INFINITY;

// A wall plus a second wall in the same direction from another point (parallel up to rounding).
const parallelPairIn = (bounds: Bounds): fc.Arbitrary<Segment[]> =>
  fc
    .tuple(segmentIn(bounds), pointIn(bounds), finiteIn(0, 1))
    .map(([[a, b], c, f]): Segment[] => {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const k = f * Math.min(reach(c.x, dx, bounds.width), reach(c.y, dy, bounds.height));
      return [
        [a, b],
        [c, at(clampTo(c.x + k * dx, bounds.width), clampTo(c.y + k * dy, bounds.height))],
      ];
    })
    .filter((walls) => walls.every(longEnough));

const closedLoop = (corners: readonly Vec2[]): Segment[] =>
  corners.map((p, i) => [p, corners[(i + 1) % corners.length] as Vec2] as const);

// Axis-aligned closed box: four walls sharing corners.
const rectangleIn = (bounds: Bounds): fc.Arbitrary<Segment[]> =>
  fc
    .tuple(spanIn(bounds.width), spanIn(bounds.height))
    .map(([[x1, x2], [y1, y2]]) => closedLoop([at(x1, y1), at(x2, y1), at(x2, y2), at(x1, y2)]));

// General closed quadrilateral (possibly self-intersecting): four walls sharing corners.
const quadrilateralIn = (bounds: Bounds): fc.Arbitrary<Segment[]> =>
  fc
    .tuple(pointIn(bounds), pointIn(bounds), pointIn(bounds), pointIn(bounds))
    .map((corners) => closedLoop(corners))
    .filter((walls) => walls.every(longEnough));

// `finiteIn` picks doubles evenly by representation, so on `[0, max]` it mostly gives tiny values.
// The edge cases below need values spread evenly across a range instead.
const unitInterval: fc.Arbitrary<number> = fc.integer({ min: 0, max: 2 ** 30 }).map((n) => n / 2 ** 30);

// Short walls at coordinates near 1000 m and long walls up to the diagonal need large bounds.
const largeBoundsArb: fc.Arbitrary<Bounds> = fc.record(
  { width: finiteIn(900, SCENE_LIMITS.maxBoundsSize), height: finiteIn(900, SCENE_LIMITS.maxBoundsSize) },
  plain,
);

const insideBounds = (p: Vec2, bounds: Bounds): boolean => p.x >= 0 && p.x <= bounds.width && p.y >= 0 && p.y <= bounds.height;

// Short wall, [0.001, 0.01] m long, starting within 1 m of the far corner of the bounds, so that
// its coordinates are as large as the bounds allow (near 1000 m in large bounds).
const shortSegmentIn = (bounds: Bounds): fc.Arbitrary<Segment> =>
  fc
    .tuple(
      finiteIn(Math.max(0, bounds.width - 1), bounds.width),
      finiteIn(Math.max(0, bounds.height - 1), bounds.height),
      unitInterval.map((f) => (2 * f - 1) * Math.PI),
      finiteIn(SCENE_LIMITS.minWallLength, MIN_GENERATED_WALL_LENGTH),
    )
    .map(([x, y, angle, length]): Segment => [at(x, y), at(x + length * Math.cos(angle), y + length * Math.sin(angle))])
    .filter(([a, b]) => insideBounds(b, bounds) && Math.hypot(b.x - a.x, b.y - a.y) >= SCENE_LIMITS.minWallLength);

// Long wall from near one corner of the bounds to near the opposite corner, along either
// diagonal: up to about 1414 m in 1000 m bounds.
const longSegmentIn = (bounds: Bounds): fc.Arbitrary<Segment> =>
  fc
    .tuple(finiteIn(0, 0.05), finiteIn(0, 0.05), finiteIn(0.95, 1), finiteIn(0.95, 1), fc.boolean())
    .map(([x1, y1, x2, y2, anti]): Segment => {
      const [ya, yb] = anti ? [1 - y1, 1 - y2] : [y1, y2];
      return [at(x1 * bounds.width, ya * bounds.height), at(x2 * bounds.width, yb * bounds.height)];
    });

/**
 * Edge-case scene: parallel walls, a closed box, or a long wall, plus up to 3 random or short
 * walls, in shuffled order.
 */
const edgeSceneArb: fc.Arbitrary<Scene> = fc.oneof(boundsArb, largeBoundsArb).chain((bounds) =>
  fc
    .tuple(
      fc.oneof(
        horizontalPairIn(bounds),
        verticalPairIn(bounds),
        parallelPairIn(bounds),
        rectangleIn(bounds),
        quadrilateralIn(bounds),
        longSegmentIn(bounds).map((s) => [s]),
      ),
      fc.array(fc.oneof(segmentIn(bounds), shortSegmentIn(bounds)), { maxLength: 3 }),
    )
    .chain(([edge, extra]) => {
      const all = [...edge, ...extra];
      return fc.shuffledSubarray(all, { minLength: all.length, maxLength: all.length });
    })
    .map((segments): Scene => ({
      version: 1,
      bounds,
      walls: segments.map(([a, b], i): Wall => ({ id: `w${i}`, a, b })),
      emitters: [],
    })),
);

/**
 * A point on one of `walls` (which must be non-empty): exactly an endpoint, or interpolated as
 * `a + s * (b - a)` with `s` in `[0, 1]`. Interpolated points may lie a rounding error off the wall.
 */
export const pointOnWallArb = (walls: readonly Wall[]): fc.Arbitrary<Vec2> =>
  fc
    .constantFrom(...walls)
    .chain((w) =>
      fc.oneof(
        fc.constant(w.a),
        fc.constant(w.b),
        finiteIn(0, 1).map((s) => at(w.a.x + s * (w.b.x - w.a.x), w.a.y + s * (w.b.y - w.a.y))),
      ),
    );

// One ray from `origin` aimed exactly at `target`.
const aimedOptionsArb = (origin: Vec2, target: fc.Arbitrary<Vec2>, maxDistance = maxDistanceArb): fc.Arbitrary<ProbeOptions> =>
  fc.record(
    {
      rayCount: fc.constant(1),
      maxDistance,
      maxBounces: maxBouncesArb,
      fan: fc.record(
        {
          heading: target.map((t) => withoutNegativeZero(Math.atan2(t.y - origin.y, t.x - origin.x))),
          spread: spreadArb,
        },
        plain,
      ),
    },
    { ...plain, requiredKeys: ['rayCount', 'maxDistance', 'fan'] },
  );

// Random origins, origins on a wall, and rays aimed exactly at wall endpoints and shared corners.
const onWallAndCornerCaseArb = (scene: Scene): fc.Arbitrary<ProbeCase> => {
  const endpoints = fc.constantFrom(...scene.walls.flatMap((w) => [w.a, w.b]));
  return fc
    .oneof(pointIn(scene.bounds), pointOnWallArb(scene.walls))
    .chain((origin) =>
      fc.record({ scene: fc.constant(scene), origin: fc.constant(origin), options: fc.oneof(probeOptionsArb, aimedOptionsArb(origin, endpoints)) }, plain),
    );
};

// Where a grazing ray crosses the line of `wall`, as `s` in `a + s * (b - a)`: anywhere along the
// wall, exactly at an end, or up to 1e-9 m (the endpoint slack) past an end. Two thirds of the
// cases land at the ends, where an error in `t` moves the hit point off the segment instead of along it.
const crossingOn = ({ a, b }: Wall): fc.Arbitrary<number> => {
  const sPerNanometer = 1e-9 / Math.hypot(b.x - a.x, b.y - a.y);
  return fc.oneof(
    unitInterval,
    fc.constantFrom(0, 1),
    fc
      .tuple(fc.boolean(), fc.integer({ min: 1, max: 10 }))
      .map(([pastB, k]) => (pastB ? 1 + (k / 10) * sPerNanometer : -(k / 10) * sPerNanometer)),
  );
};

// A grazing ray: it crosses the line of a wall of the scene at `c` (see `crossingOn`), `t` meters
// from its origin, with `|sin|` of the angle between ray and wall just above the 1e-6 parallel
// threshold. The origin is `c - t * D`, so it may lie outside the bounds.
const grazingCaseArb = (scene: Scene): fc.Arbitrary<ProbeCase> =>
  fc
    .constantFrom(...scene.walls)
    .chain((wall) =>
      fc.record(
        {
          wall: fc.constant(wall),
          s: crossingOn(wall),
          sin: finiteIn(1e-6 * (1 + 1e-6), 2e-6),
          side: fc.constantFrom(-1, 1),
          reverse: fc.boolean(),
          t: finiteIn(1, 1500),
        },
        plain,
      ),
    )
    .chain(({ wall: { a, b }, s, sin, side, reverse, t }) => {
      const heading = withoutNegativeZero(Math.atan2(b.y - a.y, b.x - a.x) + (reverse ? Math.PI : 0) + side * Math.asin(sin));
      const origin = at(a.x + s * (b.x - a.x) - t * Math.cos(heading), a.y + s * (b.y - a.y) - t * Math.sin(heading));
      return fc.record(
        {
          scene: fc.constant(scene),
          origin: fc.constant(origin),
          options: fc.record(
            { rayCount: fc.constant(1), maxDistance: finiteIn(t, 2000), maxBounces: maxBouncesArb, fan: fc.record({ heading: fc.constant(heading), spread: spreadArb }, plain) },
            plain,
          ),
        },
        plain,
      );
    });

// A ray aimed just past one end of a long wall, `n * 1e-9` m beyond it along the wall's line with
// `n` in [0, 2000]. The long wall is added to the scene and the bounds widen to 1000 x 1000 m
// (the other walls still fit), so the wall is up to about 1414 m long.
const pastLongWallEndCaseArb = (scene: Scene): fc.Arbitrary<ProbeCase> => {
  const size = SCENE_LIMITS.maxBoundsSize;
  const bounds = { width: size, height: size };
  return fc
    .tuple(longSegmentIn(bounds), fc.integer({ min: 0, max: 2000 }), fc.boolean(), unitInterval, unitInterval)
    .chain(([[a, b], n, pastB, fx, fy]) => {
      const k = (n * 1e-9) / Math.hypot(b.x - a.x, b.y - a.y);
      const target = pastB ? { x: b.x + k * (b.x - a.x), y: b.y + k * (b.y - a.y) } : { x: a.x - k * (b.x - a.x), y: a.y - k * (b.y - a.y) };
      const origin = at(fx * size, fy * size);
      const walls = [...scene.walls, { id: `w${scene.walls.length}`, a, b }];
      return fc.record(
        { scene: fc.constant({ ...scene, bounds, walls }), origin: fc.constant(origin), options: aimedOptionsArb(origin, fc.constant(target), fc.constant(2000)) },
        plain,
      );
    });
};

/**
 * Constructed probe edge cases (core-sdk "Shared generator rules"): parallel (and collinear)
 * walls, closed boxes, short walls (`[0.001, 0.01]` m) near the far corner of the bounds, long
 * walls up to the bounds diagonal, origins on a wall (exact endpoints and interpolated points),
 * single rays aimed exactly at wall endpoints and shared corners, grazing rays (`|sin|` just
 * above `1e-6`, often crossing at a wall end or up to `1e-9` m past it), and rays aimed just past
 * the ends of long walls. Scenes are valid: walls inside
 * bounds, at least `SCENE_LIMITS.minWallLength` long, unique ids, no `-0`. Origins may lie off
 * the bounds (interpolated on-wall points by a rounding error, grazing-ray origins by up to
 * 1500 m); `probe` accepts any finite origin.
 */
export const probeEdgeCaseArb: fc.Arbitrary<ProbeCase> = edgeSceneArb.chain((scene) =>
  fc.oneof(
    { arbitrary: onWallAndCornerCaseArb(scene), weight: 2 },
    { arbitrary: grazingCaseArb(scene), weight: 1 },
    { arbitrary: pastLongWallEndCaseArb(scene), weight: 1 },
  ),
);

// ---------------------------------------------------------------------------------------------
// Spatial mapping inputs
// ---------------------------------------------------------------------------------------------

/** Finite double in `(0, max]`. */
const positiveUpTo = (max: number): fc.Arbitrary<number> => fc.double({ min: 0, max, minExcluded: true, noNaN: true });

// The `Tuning` ranges have no upper limits beyond finiteness, so the generators use the whole
// finite range; fast-check spreads doubles across magnitudes, so ordinary values still appear.
const positiveFinite = positiveUpTo(Number.MAX_VALUE);
const nonNegativeFinite = finiteIn(0, Number.MAX_VALUE);

const independentTuningFieldsArb = fc.record(
  {
    maxGain: finiteIn(0, 1),
    refDistance: positiveFinite,
    rolloff: nonNegativeFinite,
    wallGain: finiteIn(0, 1),
    wallLowpassFactor: positiveUpTo(1),
    rearLowpassFactor: positiveUpTo(1),
    delayPerMeter: nonNegativeFinite,
    maxDelaySeconds: nonNegativeFinite,
    pitchDistance: positiveFinite,
  },
  { ...plain, requiredKeys: [] },
);

// Cross-checked fields are overridden together, so that merging with `DEFAULT_TUNING` cannot
// break `minLowpassHz <= maxLowpassHz` or `pitchFar <= pitchNear`.
const lowpassPairArb = positiveFinite.chain((maxLowpassHz) => positiveUpTo(maxLowpassHz).map((minLowpassHz) => ({ maxLowpassHz, minLowpassHz })));
const pitchPairArb = positiveFinite.chain((pitchNear) => positiveUpTo(pitchNear).map((pitchFar) => ({ pitchNear, pitchFar })));

/**
 * Valid `createTuning` overrides: any subset of fields, each inside its `Tuning` range (finite),
 * with the cross-checked pairs either both present or both absent. `{}` is included.
 */
export const tuningOverridesArb: fc.Arbitrary<Partial<Tuning>> = fc
  .tuple(independentTuningFieldsArb, fc.option(lowpassPairArb, { nil: undefined }), fc.option(pitchPairArb, { nil: undefined }))
  .map(([fields, lowpass, pitch]) => ({ ...fields, ...lowpass, ...pitch }));

// ---------------------------------------------------------------------------------------------
// Movement inputs
// ---------------------------------------------------------------------------------------------

/** A `slideMove` input, labeled with the generator branch that built it (for counterexample reports). */
export interface MovementCase {
  readonly kind: string;
  readonly scene: Scene;
  readonly from: Vec2;
  readonly to: Vec2;
  readonly radius: number; // meters
}

/** Double spread evenly across `[min, max]` (unlike `finiteIn`, which favors small magnitudes), never `-0`. */
const evenIn = (min: number, max: number): fc.Arbitrary<number> =>
  unitInterval.map((f) => withoutNegativeZero(Math.min(max, min + f * (max - min))));

const evenPointIn = (bounds: Bounds): fc.Arbitrary<Vec2> =>
  fc.record({ x: evenIn(0, bounds.width), y: evenIn(0, bounds.height) }, plain);

const evenSegmentIn = (bounds: Bounds): fc.Arbitrary<Segment> =>
  fc.tuple(evenPointIn(bounds), evenPointIn(bounds)).filter(longEnough);

const clampInto = (bounds: Bounds, x: number, y: number): Vec2 => at(clampTo(x, bounds.width), clampTo(y, bounds.height));

const diagonalOf = (bounds: Bounds): number => Math.hypot(bounds.width, bounds.height);

/** Mover radius in `[0.05, 2]` m, including both ends. */
const moverRadiusArb: fc.Arbitrary<number> = fc.oneof({ arbitrary: evenIn(0.05, 2), weight: 4 }, { arbitrary: fc.constantFrom(0.05, 2), weight: 1 });

// Small bounds make the mover large relative to the room; medium bounds give room to slide.
const movementBoundsArb: fc.Arbitrary<Bounds> = fc.oneof(boundsArb, fc.record({ width: evenIn(2, 50), height: evenIn(2, 50) }, plain));

// Move lengths: mostly within a few radii of a contact, sometimes up to the bounds diagonal.
const moveLengthArb = (bounds: Bounds, r: number): fc.Arbitrary<number> =>
  fc.oneof({ arbitrary: evenIn(0, 4 * r + 1), weight: 3 }, { arbitrary: evenIn(0, diagonalOf(bounds)), weight: 1 });

interface MoveSetup {
  readonly kind: string;
  readonly walls: readonly Segment[];
  readonly from: Vec2;
  readonly to: Vec2;
}

const nearWallKinds = ['straight at a wall', 'diagonally into a wall', 'just past a wall end', 'beyond a wall'] as const;

// `from` sits `radius + gap` off one side of a wall (so it usually starts clear), and `to` is
// aimed at, into, past the end of, or through that wall.
const nearWallSetupArb = (bounds: Bounds, r: number): fc.Arbitrary<MoveSetup> =>
  fc
    .record(
      {
        wall: evenSegmentIn(bounds),
        kind: fc.constantFrom(...nearWallKinds),
        side: fc.constantFrom(-1, 1),
        s: unitInterval,
        gap: fc.oneof(fc.constant(0), evenIn(0, r), evenIn(0, 4 * r)),
        depth: moveLengthArb(bounds, r),
        along: evenIn(-0.5, 1.5),
        atB: fc.boolean(),
        past: fc.oneof(fc.constant(0), evenIn(0, 1e-6), evenIn(0, 2 * r)),
        offset: evenIn(-2 * r, 2 * r),
      },
      plain,
    )
    .map(({ wall: [a, b], kind, side, s, gap, depth, along, atB, past, offset }): MoveSetup => {
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const ux = (b.x - a.x) / len;
      const uy = (b.y - a.y) / len;
      const nx = -uy * side; // unit normal toward `from`'s side
      const ny = ux * side;
      const onWall = (k: number): Vec2 => ({ x: a.x + k * (b.x - a.x), y: a.y + k * (b.y - a.y) });
      const lift = r + gap;
      const start = onWall(s);
      const from = clampInto(bounds, start.x + nx * lift, start.y + ny * lift);
      let to: Vec2;
      if (kind === 'straight at a wall') {
        to = clampInto(bounds, from.x - nx * depth, from.y - ny * depth);
      } else if (kind === 'diagonally into a wall') {
        const q = onWall(along);
        to = clampInto(bounds, q.x + nx * (lift - depth), q.y + ny * (lift - depth));
      } else if (kind === 'beyond a wall') {
        const q = onWall(Math.min(1, Math.max(0, along)));
        to = clampInto(bounds, q.x - nx * depth, q.y - ny * depth);
      } else {
        const e = atB ? b : a;
        const out = atB ? 1 : -1;
        to = clampInto(bounds, e.x + out * ux * past + nx * offset, e.y + out * uy * past + ny * offset);
      }
      return { kind, walls: [[a, b]], from, to };
    });

// A free move from `from`: a heading and a length, clamped to the bounds.
const moveFrom = (bounds: Bounds, from: Vec2, heading: number, length: number): Vec2 =>
  clampInto(bounds, from.x + length * Math.cos(heading), from.y + length * Math.sin(heading));

/** `[lo, hi]` inside `[0, max]`, spread evenly, with `hi - lo` at least twice the generated wall minimum. */
const evenSpanIn = (max: number): fc.Arbitrary<readonly [number, number]> =>
  fc.tuple(unitInterval, unitInterval).map(([f, g]) => {
    const minSpan = 2 * MIN_GENERATED_WALL_LENGTH;
    const lo = f * (max - minSpan);
    return [lo, Math.min(max, lo + minSpan + g * (max - lo - minSpan))] as const;
  });

// `from` inside a closed axis-aligned box, at least `radius` from its walls when the box is wide
// enough; `to` anywhere in the bounds (often outside the box) or a free move from `from`.
const boxSetupArb = (bounds: Bounds, r: number): fc.Arbitrary<MoveSetup> =>
  fc
    .record(
      {
        xs: evenSpanIn(bounds.width),
        ys: evenSpanIn(bounds.height),
        fx: unitInterval,
        fy: unitInterval,
        target: evenPointIn(bounds),
        heading: evenIn(-Math.PI, Math.PI),
        length: moveLengthArb(bounds, r),
        free: fc.boolean(),
      },
      plain,
    )
    .map(({ xs: [x1, x2], ys: [y1, y2], fx, fy, target, heading, length, free }): MoveSetup => {
      const inside = (lo: number, hi: number, f: number): number => (hi - lo > 2 * r ? lo + r + f * (hi - lo - 2 * r) : lo + f * (hi - lo));
      const from = at(inside(x1, x2, fx), inside(y1, y2, fy));
      return {
        kind: 'inside a closed box',
        walls: closedLoop([at(x1, y1), at(x2, y1), at(x2, y2), at(x1, y2)]),
        from,
        to: free ? moveFrom(bounds, from, heading, length) : target,
      };
    });

// Two walls sharing a corner with an opening angle below PI (a concave corner for a mover inside
// it). `from` is on the bisector, `radius + gap` from both wall lines; `to` is aimed along the
// bisector into the corner (or through it, past the shared endpoint) or is a free move.
const cornerSetupArb = (bounds: Bounds, r: number): fc.Arbitrary<MoveSetup> =>
  fc
    .record(
      {
        corner: evenPointIn(bounds),
        heading: fc.oneof(fc.constantFrom(0, Math.PI / 2, Math.PI, -Math.PI / 2), evenIn(-Math.PI, Math.PI)),
        opening: fc.oneof(fc.constant(Math.PI / 2), evenIn(0.3, Math.PI - 0.3)),
        gap: fc.oneof(fc.constant(0), evenIn(0, 2 * r)),
        extra1: evenIn(0.02, 4 * r + 2),
        extra2: evenIn(0.02, 4 * r + 2),
        aim: evenIn(-2, 1),
        moveHeading: evenIn(-Math.PI, Math.PI),
        length: moveLengthArb(bounds, r),
        free: fc.boolean(),
      },
      plain,
    )
    .map(({ corner: c, heading, opening, gap, extra1, extra2, aim, moveHeading, length, free }): MoveSetup => {
      const half = opening / 2;
      const dist = (r + gap) / Math.sin(half);
      const reachOnWall = dist * Math.cos(half);
      const end = (angle: number, extra: number): Vec2 =>
        clampInto(bounds, c.x + (reachOnWall + extra) * Math.cos(angle), c.y + (reachOnWall + extra) * Math.sin(angle));
      const bisector = heading + half;
      const from = clampInto(bounds, c.x + dist * Math.cos(bisector), c.y + dist * Math.sin(bisector));
      const to = free
        ? moveFrom(bounds, from, moveHeading, length)
        : clampInto(bounds, c.x + aim * dist * Math.cos(bisector), c.y + aim * dist * Math.sin(bisector));
      return {
        kind: 'in a concave corner',
        walls: [
          [c, end(heading, extra1)],
          [c, end(heading + opening, extra2)],
        ],
        from,
        to,
      };
    });

const farthestCorner = (bounds: Bounds, p: Vec2): Vec2 => at(p.x * 2 < bounds.width ? bounds.width : 0, p.y * 2 < bounds.height ? bounds.height : 0);

// A `sceneArb` scene with `from` and `to` anywhere in the bounds, `to` equal to `from`, or `to`
// at the farthest bounds corner (a move up to the bounds diagonal).
const randomSceneMoveArb: fc.Arbitrary<MovementCase> = sceneArb.chain((scene) =>
  fc
    .tuple(moverRadiusArb, fc.oneof(pointIn(scene.bounds), evenPointIn(scene.bounds)))
    .chain(([radius, from]) =>
      fc
        .oneof(
          { arbitrary: fc.oneof(pointIn(scene.bounds), evenPointIn(scene.bounds)), weight: 4 },
          { arbitrary: fc.constant({ ...from }), weight: 1 },
          { arbitrary: fc.constant(farthestCorner(scene.bounds, from)), weight: 1 },
        )
        .map((to): MovementCase => ({ kind: 'random scene', scene, from, to, radius })),
    ),
);

// A constructed setup plus up to 3 random walls, which may block or overlap the mover.
const constructedMoveArb: fc.Arbitrary<MovementCase> = movementBoundsArb.chain((bounds) =>
  moverRadiusArb.chain((radius) =>
    fc
      .tuple(
        fc.oneof(
          { arbitrary: nearWallSetupArb(bounds, radius), weight: 4 },
          { arbitrary: boxSetupArb(bounds, radius), weight: 1 },
          { arbitrary: cornerSetupArb(bounds, radius), weight: 1 },
        ),
        fc.array(evenSegmentIn(bounds), { maxLength: 3 }),
      )
      // Clamping a corner wall to the bounds can shorten it below the generated minimum.
      .filter(([setup]) => setup.walls.every(longEnough))
      .map(
        ([setup, extra]): MovementCase => ({
          kind: setup.kind,
          scene: {
            version: 1,
            bounds,
            walls: [...setup.walls, ...extra].map(([a, b], i): Wall => ({ id: `w${i}`, a, b })),
            emitters: [],
          },
          from: setup.from,
          to: setup.to,
          radius,
        }),
      ),
  ),
);

/**
 * `slideMove` inputs for core-sdk Properties 15 and 16: valid scenes, `from` and `to` inside the
 * bounds, radius in `[0.05, 2]` m. Mixes random scenes with free targets, zero moves, and moves
 * up to the bounds diagonal; targets aimed straight at, diagonally into, just past the ends of,
 * and beyond (through) a wall; and `from` inside a closed box or in a concave corner.
 */
export const movementCaseArb: fc.Arbitrary<MovementCase> = fc.oneof(
  { arbitrary: randomSceneMoveArb, weight: 1 },
  { arbitrary: constructedMoveArb, weight: 4 },
);
