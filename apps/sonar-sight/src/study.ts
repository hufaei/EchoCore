import { relativeBearing, wallsBetween } from '@jltnoorg/echocore';
import type { Listener, Vec2 } from '@jltnoorg/echocore';
import { beaconTranspose } from './beacons.js';
import type { Building, Landmark } from './building.js';
import { AT_PLACE_METERS, BEACON_TUNING, TURN_STEP_RADIANS } from './config.js';
import { directSound } from './cues.js';
import type { SoundRequest } from './cues.js';
import { clockwiseOffset } from './sonar-plan.js';
import type { VariantPicker } from './variants.js';
import { landmarkWords } from './where-am-i.js';

/** Badge text of a place row: its kind, or `PLACE` for a silent landmark. */
export type KindLabel = 'EXIT' | 'ESCALATOR' | 'HAZARD' | 'PLACE';

/** One row of the places list. */
export interface PlaceRow {
  readonly landmark: Landmark;
  readonly kindLabel: KindLabel;
  /** The words after the name, from `landmarkWords`. */
  readonly words: string;
  /** True for the landmark the cursor is on. */
  readonly current: boolean;
}

const KIND_LABELS = { exit: 'EXIT', escalator: 'ESCALATOR', hazard: 'HAZARD' } as const;

const FULL_TURN = 2 * Math.PI;

/**
 * Compass angle from one point to another: `0` north, `PI / 2` east, growing clockwise. It depends on the two
 * positions only, never on a heading.
 *
 * @param from - Meters, `y` grows south.
 * @param to - Meters.
 * @returns Radians in `[0, 2 * PI)`.
 */
export function compassAngle(from: Vec2, to: Vec2): number {
  let a = Math.atan2(to.y - from.y, to.x - from.x) + Math.PI / 2;
  while (a < 0) a += FULL_TURN;
  // A tiny negative angle plus 2 * PI rounds to exactly 2 * PI, which this turns into 0.
  while (a >= FULL_TURN) a -= FULL_TURN;
  return a;
}

/** Every landmark sorted clockwise from north around `position`, then by distance, then by file order. */
export function placesClockwise(building: Building, position: Vec2): readonly Landmark[] {
  const distance = (l: Landmark): number => Math.hypot(l.position.x - position.x, l.position.y - position.y);
  return [...building.landmarks].sort(
    (a, b) =>
      compassAngle(position, a.position) - compassAngle(position, b.position) ||
      distance(a) - distance(b) ||
      a.index - b.index,
  );
}

/**
 * The next (`1`) or previous (`-1`) place clockwise from `cursor`, wrapping around. A `null` or unknown cursor
 * starts from the front: `1` gives the first place clockwise from the facing direction, `-1` the first
 * counterclockwise. The cycle depends on the position only, so turning in place never changes it.
 *
 * @param cursor - An `emitterId`, or `null`.
 * @returns `null` when the building has no landmarks.
 */
export function stepCursor(
  building: Building,
  listener: Listener,
  cursor: string | null,
  direction: 1 | -1,
): Landmark | null {
  const cycle = placesClockwise(building, listener.position);
  if (cycle.length === 0) return null;
  const at = cycle.findIndex((l) => l.emitterId === cursor);
  if (at >= 0) return cycle[(at + direction + cycle.length) % cycle.length]!;
  const { x, y } = listener.position;
  const offset = (l: Landmark): number => clockwiseOffset(relativeBearing(listener, l.position));
  const distance = (l: Landmark): number => Math.hypot(l.position.x - x, l.position.y - y);
  // `cycle` is already ordered by distance, then index, so a stable sort keeps those ties.
  return [...cycle].sort(
    (a, b) => direction * (offset(a) - offset(b)) || distance(a) - distance(b) || a.index - b.index,
  )[0]!;
}

/**
 * True when the listener stands on `point`: closer than `AT_PLACE_METERS`.
 *
 * @param point - Meters.
 */
export function isAtPlace(listener: Listener, point: Vec2): boolean {
  return Math.hypot(point.x - listener.position.x, point.y - listener.position.y) < AT_PLACE_METERS;
}

/**
 * Turn steps that bring `point` ahead: the relative bearing in 5-degree steps, nearest first.
 *
 * @param point - Meters.
 * @returns An integer in `[-36, 36]`, never `-0`; `0` when `isAtPlace`.
 */
export function faceSteps(listener: Listener, point: Vec2): number {
  if (isAtPlace(listener, point)) return 0;
  return Math.round(relativeBearing(listener, point) / TURN_STEP_RADIANS) + 0;
}

/**
 * The sound of a browsed place: the `landmark` knock for a silent landmark, the kind's `beaconEnter` for a
 * beacon, spatialized with the beacon tuning and the walls between.
 */
export function landmarkSound(
  building: Building,
  listener: Listener,
  landmark: Landmark,
  picker: VariantPicker,
): SoundRequest {
  const walls = wallsBetween(building.scene, listener.position, landmark.position);
  const { kind } = landmark;
  return kind === null
    ? directSound(listener, landmark.position, walls, 'landmark', BEACON_TUNING, picker)
    : directSound(listener, landmark.position, walls, 'beaconEnter', BEACON_TUNING, picker, beaconTranspose(kind));
}

/** The places list in clockwise order from the listener's position, with the cursor's row marked current. */
export function placeRows(building: Building, listener: Listener, cursor: string | null): readonly PlaceRow[] {
  return placesClockwise(building, listener.position).map((landmark) => ({
    landmark,
    kindLabel: landmark.kind === null ? 'PLACE' : KIND_LABELS[landmark.kind],
    words: landmarkWords(building, listener, landmark),
    current: landmark.emitterId === cursor,
  }));
}
