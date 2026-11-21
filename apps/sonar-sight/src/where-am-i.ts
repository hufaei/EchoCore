import { probe, spatialize, wallsBetween } from '@jltnoorg/echocore';
import type { Listener } from '@jltnoorg/echocore';
import type { Building, Landmark } from './building.js';
import { SONAR_RANGE_METERS } from './config.js';
import { describeBearing, formatDistance, formatHeading, occlusionWords } from './words.js';

/**
 * The `count` landmarks nearest to the listener (ties by file order). When none is an exit and the building has
 * one, the last is replaced by the nearest exit; the result is sorted by distance, then file order.
 */
export function nearestLandmarks(building: Building, listener: Listener, count = 3): readonly Landmark[] {
  const { x, y } = listener.position;
  const distance = (l: Landmark): number => Math.hypot(l.position.x - x, l.position.y - y);
  const byDistance = (a: Landmark, b: Landmark): number => distance(a) - distance(b) || a.index - b.index;
  const sorted = [...building.landmarks].sort(byDistance);
  const nearest = sorted.slice(0, count);
  // The user should always hear of a way out when the building has one (R10.2).
  const nearestExit = sorted.find((l) => l.kind === 'exit');
  if (nearest.length > 0 && nearestExit !== undefined && !nearest.some((l) => l.kind === 'exit')) {
    nearest[nearest.length - 1] = nearestExit;
  }
  return nearest.sort(byDistance);
}

/**
 * The words after a landmark's name: distance, bearing word, and the walls between, as "where am I" and the
 * places list speak them (for example `7 meters, ahead left, through a wall`).
 */
export function landmarkWords(building: Building, listener: Listener, landmark: Landmark): string {
  const walls = wallsBetween(building.scene, listener.position, landmark.position);
  // The same bearing whose pan the audio plays, so the words and the sound agree (Property 1).
  const cue = spatialize(listener, landmark.position, walls);
  const occlusion = walls > 0 ? `, ${occlusionWords(walls)}` : '';
  return `${formatDistance(cue.distance)}, ${describeBearing(cue.bearing)}${occlusion}`;
}

/** A landmark's name followed by its `landmarkWords`, without a final period. */
export function landmarkPhrase(building: Building, listener: Listener, landmark: Landmark): string {
  return `${landmark.name}, ${landmarkWords(building, listener, landmark)}`;
}
/** The spoken "where am I" summary: facing, the wall ahead, and up to 3 landmarks. */
export function whereAmI(building: Building, listener: Listener): string {
  const { scene } = building;
  const parts = [`Facing ${formatHeading(listener.heading)}.`];

  const hit = probe(scene, listener.position, {
    rayCount: 1,
    maxDistance: SONAR_RANGE_METERS,
    fan: { heading: listener.heading, spread: 0.01 },
  }).rays[0]?.hit;
  parts.push(
    hit ? `Wall ahead, ${formatDistance(hit.distance)}.` : `No wall ahead within ${SONAR_RANGE_METERS} meters.`,
  );

  const landmarks = nearestLandmarks(building, listener);
  if (landmarks.length === 0) parts.push('No landmarks in this building.');
  for (const landmark of landmarks) parts.push(`${landmarkPhrase(building, listener, landmark)}.`);
  return parts.join(' ');
}
