// Shared fast-check generators for valid core values, following the "Shared generator rules"
// in the core-sdk design. Later property tests reuse these, so keep them spec-faithful.
import fc from 'fast-check';
import { SCENE_LIMITS, normalizeAngle } from '../src/index.js';
import type { Emitter, Listener, Scene, SceneMeta, Vec2, Wall } from '../src/index.js';

export type Bounds = Scene['bounds'];

/** Shortest wall the generators produce, in meters (well above `SCENE_LIMITS.minWallLength`). */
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

/** Already-normalized heading in `(-PI, PI]`, in radians. */
export const headingArb: fc.Arbitrary<number> = finiteIn(-Math.PI, Math.PI).map(normalizeAngle);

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

/** Listener inside `bounds` with a normalized heading. */
export const listenerIn = (bounds: Bounds): fc.Arbitrary<Listener> =>
  fc.record({ position: pointIn(bounds), heading: headingArb }, plain);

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
      start: listenerIn(bounds),
      meta: metaArb,
    },
    { ...plain, requiredKeys: ['version', 'bounds', 'walls', 'emitters'] },
  ),
);
