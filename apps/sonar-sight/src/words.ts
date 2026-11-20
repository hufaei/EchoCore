import { normalizeAngle } from '@jltnoorg/echocore';
import type { Vec2 } from '@jltnoorg/echocore';

/** A relative bearing in words. */
export type BearingWord =
  | 'ahead'
  | 'ahead left'
  | 'ahead right'
  | 'left'
  | 'right'
  | 'behind left'
  | 'behind right'
  | 'behind';

const COMPASS_NAMES = ['North', 'North-east', 'East', 'South-east', 'South', 'South-west', 'West', 'North-west'];

/**
 * Describes a relative bearing (radians, positive on the right).
 * @throws RangeError when `bearing` is not finite.
 */
export function describeBearing(bearing: number): BearingWord {
  if (!Number.isFinite(bearing)) throw new RangeError(`describeBearing expects a finite bearing, got ${bearing}`);
  const a = Math.abs(bearing);
  if (a <= Math.PI / 12) return 'ahead';
  if (a >= (11 * Math.PI) / 12) return 'behind';
  // Outside the ahead and behind bands the bearing is never 0, so its sign matches the core pan (Property 1).
  const side = bearing > 0 ? 'right' : 'left';
  if (a < (3 * Math.PI) / 8) return `ahead ${side}`;
  if (a <= (5 * Math.PI) / 8) return side;
  return `behind ${side}`;
}

/**
 * Describes a distance in meters: `less than 1 meter`, whole meters below 20, then `about` a multiple of 5.
 * @throws RangeError when `meters` is not finite or is negative.
 */
export function formatDistance(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) {
    throw new RangeError(`formatDistance expects a finite, non-negative distance, got ${meters}`);
  }
  if (meters < 1) return 'less than 1 meter';
  if (meters < 20) {
    const n = Math.round(meters);
    return n === 1 ? '1 meter' : `${n} meters`;
  }
  return `about ${5 * Math.round(meters / 5)} meters`;
}

/** Compass angle in radians: north is 0, east is `PI / 2`, in `(-PI, PI]`. */
function compassAngle(heading: number): number {
  return normalizeAngle(heading + Math.PI / 2);
}

/** One of the 8 compass names for a world heading in radians. */
export function compassName(heading: number): string {
  const c = compassAngle(heading);
  return COMPASS_NAMES[((Math.round(c / (Math.PI / 4)) % 8) + 8) % 8]!;
}

/** The compass bearing of a world heading, in whole degrees in `[0, 360)`; north is 0, east is 90. */
export function compassDegrees(heading: number): number {
  const c = compassAngle(heading);
  return Math.round(((c >= 0 ? c : c + 2 * Math.PI) * 180) / Math.PI) % 360;
}

/** A heading for announcements, for example `North-east, 45 degrees`. */
export function formatHeading(heading: number): string {
  return `${compassName(heading)}, ${compassDegrees(heading)} degrees`;
}

/** A position in meters with one decimal, for example `12.0, 8.5`. */
export function formatPosition(p: Vec2): string {
  return `${p.x.toFixed(1)}, ${p.y.toFixed(1)}`;
}

/** `""`, `through a wall`, or `through <n> walls`. */
export function occlusionWords(walls: number): string {
  if (walls === 0) return '';
  return walls === 1 ? 'through a wall' : `through ${walls} walls`;
}
