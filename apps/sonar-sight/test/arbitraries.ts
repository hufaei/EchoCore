// Shared fast-check generators for SonarSight, per the design's "Shared generator rules".
// Later groups extend this file; keep every generator valid for `parseScene`.
import fc from 'fast-check';
import { SCENE_LIMITS, normalizeAngle, parseScene, serializeScene } from '@jltnoorg/echocore';
import type { Listener, ParseSceneResult, Scene, Vec2 } from '@jltnoorg/echocore';
import { createBuilding } from '../src/building.js';
import type { Priority } from '../src/announcer.js';
import type { Building } from '../src/building.js';
import { VARIANT_PICKER_SEED } from '../src/config.js';
import type { Snapshot } from '../src/mixer.js';
import type { Explorer } from '../src/motion.js';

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

// Group 3: explorers and picker seeds.

/** Integer `headingSteps` in `[0, 71]`. */
export const headingStepsArb: fc.Arbitrary<number> = fc.integer({ min: 0, max: 71 });

/** Explorer anywhere inside the bounds of `building`, with any heading step. */
export const explorerIn = (building: Building): fc.Arbitrary<Explorer> =>
  fc
    .record({ position: pointIn(building.scene.bounds), headingSteps: headingStepsArb })
    .map(({ position, headingSteps }) => ({ building, position, headingSteps }));

/** Explorer in a generated building. */
export const explorerArb: fc.Arbitrary<Explorer> = buildingArb.chain(explorerIn);

const clampTo = (v: number, max: number): number => withoutNegativeZero(Math.min(max, Math.max(0, v)));

function distanceToSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

const NEAR_WALL_METERS = 1;
const MAX_NEAR_WALLS = 4;

/**
 * Explorer with 1 to 4 extra walls that pass within 1 m of its position, so that blocked steps
 * and slides are common. Each wall is centered within 1 m of the explorer at any angle and
 * clamped to the bounds; the scene keeps at most 20 walls and passes `parseScene`.
 */
export const nearWallExplorerArb: fc.Arbitrary<Explorer> = sceneArb
  .chain((scene) => {
    const { width, height } = scene.bounds;
    const nearWallArb = fc.record({
      offset: numberIn(0, NEAR_WALL_METERS),
      offsetAngle: numberIn(-Math.PI, Math.PI),
      angle: numberIn(0, Math.PI),
      halfLength: numberIn(0.05, 2),
    });
    // Spread evenly: pointIn favors the bounds' corners, where most steps end at the edge.
    const spread = (max: number) => fc.integer({ min: 0, max: 2 ** 20 }).map((n) => (n / 2 ** 20) * max);
    return fc.record({
      position: fc.record({ x: spread(width), y: spread(height) }),
      headingSteps: headingStepsArb,
      near: fc.array(nearWallArb, { minLength: 1, maxLength: MAX_NEAR_WALLS }),
    }).map(({ position, headingSteps, near }) => {
      const walls = near.map((w, i) => {
        const cx = position.x + w.offset * Math.cos(w.offsetAngle);
        const cy = position.y + w.offset * Math.sin(w.offsetAngle);
        const ux = w.halfLength * Math.cos(w.angle);
        const uy = w.halfLength * Math.sin(w.angle);
        return {
          id: `near-wall-${i}`,
          a: { x: clampTo(cx - ux, width), y: clampTo(cy - uy, height) },
          b: { x: clampTo(cx + ux, width), y: clampTo(cy + uy, height) },
        };
      });
      return { scene, position, headingSteps, walls };
    });
  })
  .filter(({ position, walls }) =>
    walls.every(
      (w) =>
        Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) >= SCENE_LIMITS.minWallLength &&
        distanceToSegment(position, w.a, w.b) <= NEAR_WALL_METERS,
    ),
  )
  .map(({ scene, position, headingSteps, walls }) => {
    // A parsed Scene has no `format` or `version`; serializeScene writes the full document.
    const candidate = JSON.parse(serializeScene(scene)) as Record<string, unknown>;
    candidate['walls'] = [...scene.walls.slice(0, MAX_GENERATED_WALLS - walls.length), ...walls];
    return { parsed: parseScene(JSON.parse(JSON.stringify(candidate))), position, headingSteps };
  })
  .filter((c): c is { parsed: Extract<ParseSceneResult, { ok: true }>; position: Vec2; headingSteps: number } => c.parsed.ok)
  .map(({ parsed, position, headingSteps }) => ({
    building: createBuilding(parsed.scene, 'Near walls', 0),
    position,
    headingSteps,
  }));

/** Explorers for step properties: half in generated buildings, half next to walls. */
export const stepExplorerArb: fc.Arbitrary<Explorer> = fc.oneof(explorerArb, nearWallExplorerArb);

/** Building with a listener inside its bounds. */
export const buildingAndListenerArb: fc.Arbitrary<{ building: Building; listener: Listener }> = buildingArb.chain((building) =>
  listenerIn(building.scene.bounds).map((listener) => ({ building, listener })),
);

/** Variant picker seed: the app's seed, or any unsigned 32-bit integer. */
export const pickerSeedArb: fc.Arbitrary<number> = fc.oneof(
  fc.constant(VARIANT_PICKER_SEED),
  fc.integer({ min: 0, max: 0xffff_ffff }),
);

// Group 4: beacons and the ducking snapshot.

/**
 * Building with a listener inside its bounds; in a quarter of the cases the listener stands exactly
 * on a landmark, so beacons at distance 0 are covered.
 */
export const buildingAndBeaconListenerArb: fc.Arbitrary<{ building: Building; listener: Listener }> = fc
  .tuple(buildingAndListenerArb, fc.nat(), fc.integer({ min: 0, max: 3 }))
  .map(([{ building, listener }, pick, quarter]) => {
    const { landmarks } = building;
    if (quarter !== 0 || landmarks.length === 0) return { building, listener };
    return { building, listener: { ...listener, position: landmarks[pick % landmarks.length]!.position } };
  });

/** App time in seconds, as `performance.now() / 1000` gives it. */
const appTimeArb = numberIn(0, 1e4);

/** A ducking snapshot lasting 0 to 5 s, or `null`. */
export const snapshotArb: fc.Arbitrary<Snapshot> = fc.option(
  fc.record({ start: appTimeArb, length: numberIn(0, 5) }).map(({ start, length }) => ({ startSeconds: start, endSeconds: start + length })),
  { nil: null },
);

/**
 * A snapshot and a time: mostly from 1 s before the snapshot to 1 s after its recovery, including the
 * exact ramp edges (start, end of the ramp in, end, end of the recovery), otherwise any app time.
 */
export const snapshotAndTimeArb: fc.Arbitrary<{ snapshot: Snapshot; time: number }> = snapshotArb.chain((snapshot): fc.Arbitrary<{ snapshot: Snapshot; time: number }> => {
  if (snapshot === null) return appTimeArb.map((time) => ({ snapshot, time }));
  const { startSeconds: s, endSeconds: e } = snapshot;
  const time = fc.oneof(
    { arbitrary: numberIn(Math.max(0, s - 1), e + 0.3 + 1), weight: 3 },
    { arbitrary: fc.constantFrom(s, s + 0.08, e, e + 0.3), weight: 1 },
    { arbitrary: appTimeArb, weight: 1 },
  );
  return time.map((t) => ({ snapshot, time: t }));
});

// Group 5: bearing words and the announcement throttle.

/** Distance from the listener to a point, in `[1e-3, 500]` meters. */
export const pointDistanceArb: fc.Arbitrary<number> = numberIn(1e-3, 500);

const BEARING_STEPS = 2 ** 30;

/** The edges of the bearing-word bands, in radians. */
export const BEARING_BAND_EDGES: readonly number[] = [
  0,
  Math.PI / 12, -Math.PI / 12,
  (3 * Math.PI) / 8, (-3 * Math.PI) / 8,
  (5 * Math.PI) / 8, (-5 * Math.PI) / 8,
  (11 * Math.PI) / 12, (-11 * Math.PI) / 12,
  Math.PI,
];

/**
 * Bearing in radians: uniform on `(-PI, PI]`, or a band edge exactly or plus or minus `1e-12`.
 * The uniform branch maps `n` in `[1, 2^30]` to `-PI + n * (2 * PI / 2^30)`, so `PI` itself is reachable.
 */
export const bearingArb: fc.Arbitrary<number> = fc.oneof(
  fc.integer({ min: 1, max: BEARING_STEPS }).map((n) => -Math.PI + n * ((2 * Math.PI) / BEARING_STEPS)),
  fc.tuple(fc.constantFrom(...BEARING_BAND_EDGES), fc.constantFrom(-1e-12, 0, 1e-12)).map(([edge, offset]) => edge + offset),
);

/** One call to the throttle, `gapSeconds` after the previous call. */
export type ThrottleOp =
  | { readonly type: 'submit'; readonly gapSeconds: number; readonly text: string; readonly priority: Priority }
  | { readonly type: 'tick'; readonly gapSeconds: number };

// Times sit on a 2^-10 s grid so that every sum, including the final `last + 1.0`, is exact. On
// arbitrary doubles `(t + 1.0) - t` can be `0.9999999999999999` (t = 0.5 + 2^-53), which would make
// the drain clause of Property 2 fail for a correct throttle. Raised with the owner in task 5.1.
const TIME_GRID_SECONDS = 2 ** -10;
const onGrid = (n: number): number => n * TIME_GRID_SECONDS;

/** Gap between calls in `[0, 3]` s: bursts at 0, any grid value, and grid values next to the intervals. */
export const throttleGapArb: fc.Arbitrary<number> = fc.oneof(
  { arbitrary: fc.constant(0), weight: 2 },
  { arbitrary: fc.integer({ min: 0, max: 3 * 1024 }).map(onGrid), weight: 3 },
  // 819/1024 and 820/1024 bracket 0.8 s; 1024/1024 is exactly 1.0 s.
  { arbitrary: fc.constantFrom(819, 820, 1023, 1024).map(onGrid), weight: 1 },
);

// A small pool so that identical texts follow each other.
const THROTTLE_TEXTS = ['Facing North, 0 degrees.', 'Beacons on.', 'Volume 50 percent.'] as const;

const throttleOpArb: fc.Arbitrary<ThrottleOp> = fc.oneof(
  fc.record({
    type: fc.constant('submit' as const),
    gapSeconds: throttleGapArb,
    text: fc.constantFrom(...THROTTLE_TEXTS),
    priority: fc.constantFrom<Priority>('polite', 'assertive'),
  }),
  fc.record({ type: fc.constant('tick' as const), gapSeconds: throttleGapArb }),
);

/** A start time in `[0, 1e4]` s on the grid and up to 200 throttle calls. */
export const throttleScriptArb: fc.Arbitrary<{ startSeconds: number; ops: ThrottleOp[] }> = fc.record({
  startSeconds: fc.oneof(fc.constant(0), fc.integer({ min: 0, max: 1e4 * 1024 }).map(onGrid)),
  ops: fc.oneof(fc.array(throttleOpArb, { maxLength: 200 }), fc.array(throttleOpArb, { maxLength: 200, size: 'max' })),
});

// Group 8: study (browsing and facing places).
/** Building from `createBuilding` with at least one landmark. */
export const buildingWithPlacesArb: fc.Arbitrary<Building> = buildingArb.filter((b) => b.landmarks.length >= 1);
const insideBounds = (bounds: Bounds, p: Vec2): Vec2 => ({ x: clampTo(p.x, bounds.width), y: clampTo(p.y, bounds.height) });
/**
 * Explorer for facing a place: half anywhere in the bounds, half exactly on a landmark or 0.005 m,
 * 0.02 m, or 0.5 m from one (clamped to the bounds), so both sides of the 0.01 m "at the place" limit occur.
 */
export const explorerNearPlacesIn = (building: Building): fc.Arbitrary<Explorer> =>
  fc.oneof(
    explorerIn(building),
    fc
      .record({
        pick: fc.nat(),
        offset: fc.constantFrom(0, 0.005, 0.02, 0.5),
        angle: numberIn(-Math.PI, Math.PI),
        headingSteps: headingStepsArb,
      })
      .map(({ pick, offset, angle, headingSteps }) => {
        const base = building.landmarks[pick % building.landmarks.length]!.position;
        const position = insideBounds(building.scene.bounds, {
          x: base.x + offset * Math.cos(angle),
          y: base.y + offset * Math.sin(angle),
        });
        return { building, position, headingSteps };
      }),
  );
/** A building with places, one position, and 2 to 4 headings at that position; the position is sometimes a landmark. */
export interface PlacesAndHeadings {
  readonly building: Building;
  readonly position: Vec2;
  readonly headings: readonly number[];
  /** Any natural number; reduce it modulo the landmark count to pick a landmark. */
  readonly cursorPick: number;
}
export const placesAndHeadingsArb: fc.Arbitrary<PlacesAndHeadings> = buildingWithPlacesArb.chain((building) =>
  fc.record({
    building: fc.constant(building),
    position: fc.oneof(
      pointIn(building.scene.bounds),
      fc.nat().map((i) => building.landmarks[i % building.landmarks.length]!.position),
    ),
    headings: fc.array(headingArb, { minLength: 2, maxLength: 4 }),
    cursorPick: fc.nat(),
  }),
);

// Group 8: practice (the pointing test).
/** Practice seed: any unsigned 32-bit integer. */
export const practiceSeedArb: fc.Arbitrary<number> = fc.integer({ min: 0, max: 0xffff_ffff });
/** Practice rule R18.1: a landmark is a question only when it is at least this far from the listener. */
const PRACTICE_MIN_METERS = 1;
/** Indexes of the landmarks at least 1 m from `position`, restated from R18.1 for use as an oracle. */
export function eligibleLandmarkIndexes(building: Building, position: Vec2): number[] {
  return building.landmarks
    .filter((l) => Math.hypot(l.position.x - position.x, l.position.y - position.y) >= PRACTICE_MIN_METERS)
    .map((l) => l.index);
}
const AXIS_DIRECTIONS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
/**
 * Listener inside the bounds: half anywhere, half placed 0 m, 0.999 m, or 1.001 m from a landmark along an
 * axis (the first axis that stays inside the bounds, else on the landmark), so both sides of the 1 m rule occur.
 * Exactly 1 m is left to example tests because a sum like `0.1 + 1` is not exactly 1 m from `0.1`.
 */
export const practiceListenerIn = (building: Building): fc.Arbitrary<Listener> => {
  const { width, height } = building.scene.bounds;
  const anywhere = listenerIn(building.scene.bounds);
  const { landmarks } = building;
  if (landmarks.length === 0) return anywhere;
  const nearLandmark = fc
    .record({ pick: fc.nat(), offset: fc.constantFrom(0, 0.999, 1.001), axis: fc.integer({ min: 0, max: 3 }), heading: headingArb })
    .map(({ pick, offset, axis, heading }): Listener => {
      const base = landmarks[pick % landmarks.length]!.position;
      for (let i = 0; i < AXIS_DIRECTIONS.length; i++) {
        const [ux, uy] = AXIS_DIRECTIONS[(axis + i) % AXIS_DIRECTIONS.length]!;
        const position = { x: withoutNegativeZero(base.x + offset * ux), y: withoutNegativeZero(base.y + offset * uy) };
        if (position.x >= 0 && position.x <= width && position.y >= 0 && position.y <= height) return { position, heading };
      }
      return { position: base, heading };
    });
  return fc.oneof(anywhere, nearLandmark);
};
/** A building, a listener position, and a seed for `startPractice`; the result may be `null`. */
export interface PracticeCase {
  readonly building: Building;
  readonly listener: Listener;
  readonly seed: number;
}
export const practiceCaseArb: fc.Arbitrary<PracticeCase> = buildingArb.chain((building) =>
  fc.record({ building: fc.constant(building), listener: practiceListenerIn(building), seed: practiceSeedArb }),
);
/** A practice case with at least 2 eligible landmarks, and 5 bearings at which to answer the questions. */
export interface PracticeAnswerCase extends PracticeCase {
  readonly bearings: readonly number[];
}
/**
 * Relative bearing of a target from the answering listener: uniform on `(-PI, PI]`, or one of
 * `0`, `PI`, `PI / 4`, `-PI / 4` exactly or plus or minus `1e-12`.
 */
export const practiceBearingArb: fc.Arbitrary<number> = fc.oneof(
  fc.integer({ min: 1, max: 2 ** 30 }).map((n) => -Math.PI + n * ((2 * Math.PI) / 2 ** 30)),
  fc.tuple(fc.constantFrom(0, Math.PI, Math.PI / 4, -Math.PI / 4), fc.constantFrom(-1e-12, 0, 1e-12)).map(([edge, offset]) => edge + offset),
);
export const practiceAnswerCaseArb: fc.Arbitrary<PracticeAnswerCase> = practiceCaseArb
  .filter(({ building, listener }) => eligibleLandmarkIndexes(building, listener.position).length >= 2)
  .chain((c) => fc.array(practiceBearingArb, { minLength: 5, maxLength: 5 }).map((bearings) => ({ ...c, bearings })));
