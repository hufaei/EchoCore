// Shared fast-check generators for SonarSight, per the design's "Shared generator rules".
// Later groups extend this file; keep every generator valid for `parseScene`.
import fc from 'fast-check';
import { SCENE_LIMITS, normalizeAngle, parseScene } from '@jltnoorg/echocore';
import type { Listener, ParseSceneResult, Scene, Vec2 } from '@jltnoorg/echocore';
import { createBuilding } from '../src/building.js';
import type { Building } from '../src/building.js';

export type Bounds = Scene['bounds'];

export const MAX_GENERATED_WALLS = 20;
export const MAX_GENERATED_EMITTERS = 40;

// `-0 + 0` is `0`; parseScene stores `-0` as `0`, so generators never produce it.
const withoutNegativeZero = (v: number): number => v + 0;

// fc.double favors tiny magnitudes and edge values; the even branch spreads values across the range.
const numberIn = (min: number, max: number): fc.Arbitrary<number> =>
  fc
    .oneof(
      { arbitrary: fc.integer({ min: 0, max: 2 ** 20 }).map((n) => min + (n / 2 ** 20) * (max - min)), weight: 3 },
      { arbitrary: fc.double({ min, max, noNaN: true, noDefaultInfinity: true }), weight: 1 },
    )
    .map((v) => withoutNegativeZero(Math.min(max, Math.max(min, v))));

/** Bounds with width and height in `[2, 200]` meters. */
export const boundsArb: fc.Arbitrary<Bounds> = fc.record({ width: numberIn(2, 200), height: numberIn(2, 200) });

/** Point inside `[0, width] x [0, height]`, in meters. */
export const pointIn = (bounds: Bounds): fc.Arbitrary<Vec2> => fc.record({ x: numberIn(0, bounds.width), y: numberIn(0, bounds.height) });

/** Heading in `(-PI, PI]` radians, mixed with the exact values `0`, `PI`, `PI / 2`, `-PI / 2`. */
export const headingArb: fc.Arbitrary<number> = fc.oneof(
  fc.constantFrom(0, Math.PI, Math.PI / 2, -Math.PI / 2),
  fc.double({ min: -Math.PI, max: Math.PI, noNaN: true }).map(normalizeAngle),
);

/** Listener inside `bounds` with a normalized heading. */
export const listenerIn = (bounds: Bounds): fc.Arbitrary<Listener> => fc.record({ position: pointIn(bounds), heading: headingArb });

// Characters that cleanText must turn into spaces or remove, plus markup that must stay literal.
const SPECIAL_UNITS = [
  '\u0000', '\u0007', '\t', '\n', '\r', '\u001F', '\u007F', '\u0085', '\u009F',
  '\u200E', '\u200F', '\u202A', '\u202E', '\u2066', '\u2069', ' ', '<', '>', '&',
];

const textUnitArb: fc.Arbitrary<string> = fc.oneof(
  { arbitrary: fc.constantFrom(...SPECIAL_UNITS), weight: 2 },
  { arbitrary: fc.string({ minLength: 1, maxLength: 1 }), weight: 3 },
  // One code point, which may be two UTF-16 code units.
  { arbitrary: fc.string({ unit: 'binary', minLength: 1, maxLength: 1 }), weight: 1 },
);

/** Untrusted display text (names, labels) with control, bidirectional, and markup characters. */
export const displayTextArb = (maxUnits: number): fc.Arbitrary<string> =>
  fc.string({ unit: textUnitArb, maxLength: maxUnits }).filter((s) => s.length <= maxUnits);

export const KIND_TAGS = ['exit', 'escalator', 'hazard'] as const;
export const UNKNOWN_TAGS = ['door', 'Exit', 'exits', 'beacon'] as const;
const LABEL_PREFIX = 'label:';

/** `label:` tag with arbitrary text, including empty text, within `SCENE_LIMITS.maxTagLength`. */
export const labelTagArb: fc.Arbitrary<string> = fc.oneof(
  { arbitrary: fc.constant(LABEL_PREFIX), weight: 1 },
  { arbitrary: displayTextArb(SCENE_LIMITS.maxTagLength - LABEL_PREFIX.length).map((text) => `${LABEL_PREFIX}${text}`), weight: 4 },
);

export const tagArb: fc.Arbitrary<string> = fc.oneof(fc.constantFrom(...KIND_TAGS), fc.constantFrom(...UNKNOWN_TAGS), labelTagArb);
const tagsArb = fc.array(tagArb, { maxLength: 5 });

// Ids that exercise the id-to-words fallback, plus arbitrary ones.
const idArb = fc.oneof(
  fc.constantFrom('info-desk', 'help_point.2', 'exit-main', '---', '_', 'a'),
  fc.string({ minLength: 1, maxLength: 12 }),
);

const wallIn = (bounds: Bounds) =>
  fc
    .record({ id: idArb, a: pointIn(bounds), b: pointIn(bounds), tags: tagsArb }, { requiredKeys: ['id', 'a', 'b'] })
    .filter((w) => Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) >= SCENE_LIMITS.minWallLength);

const emitterIn = (bounds: Bounds) =>
  fc.record({ id: idArb, position: pointIn(bounds), tags: tagsArb }, { requiredKeys: ['id', 'position'] });

const metaArb = fc.record({ name: displayTextArb(80), source: displayTextArb(40) }, { requiredKeys: [] });

// The default size keeps most lists short; the 'max' branch reaches the full counts of the rules.
const listOf = <T>(item: fc.Arbitrary<T>, maxLength: number, selector: (v: T) => string): fc.Arbitrary<T[]> =>
  fc.oneof(fc.uniqueArray(item, { maxLength, selector }), fc.uniqueArray(item, { maxLength, selector, size: 'max' }));

const sceneCandidateArb = boundsArb.chain((bounds) =>
  fc.record(
    {
      format: fc.constant('echocore-scene'),
      version: fc.constant(1),
      bounds: fc.constant(bounds),
      walls: listOf(wallIn(bounds), MAX_GENERATED_WALLS, (w) => w.id),
      emitters: listOf(emitterIn(bounds), MAX_GENERATED_EMITTERS, (e) => e.id),
      start: listenerIn(bounds),
      meta: metaArb,
    },
    { requiredKeys: ['format', 'version', 'bounds', 'walls', 'emitters'] },
  ),
);

const accepted = (r: ParseSceneResult): r is Extract<ParseSceneResult, { ok: true }> => r.ok;

/** Valid scene: built as JSON and kept only when `parseScene` accepts it. */
export const sceneArb: fc.Arbitrary<Scene> = sceneCandidateArb
  .map((candidate) => parseScene(JSON.parse(JSON.stringify(candidate))))
  .filter(accepted)
  .map((r) => r.scene);

/** Building from `createBuilding` over a generated scene, fallback name, and serial. */
export const buildingArb: fc.Arbitrary<Building> = fc
  .tuple(sceneArb, displayTextArb(80), fc.nat())
  .map(([scene, fallbackName, serial]) => createBuilding(scene, fallbackName, serial));
