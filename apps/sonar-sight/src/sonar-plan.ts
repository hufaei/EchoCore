import { normalizeAngle, probe, relativeBearing, wallsBetween } from '@jltnoorg/echocore';
import type { Listener, ProbeResult } from '@jltnoorg/echocore';
import type { Building } from './building.js';
import {
  PING_AUDIO_RAY_STRIDE,
  PING_RAY_COUNT,
  PING_SPREAD_RADIANS,
  SONAR_RANGE_METERS,
  SONAR_TAIL_SECONDS,
  SWEEP_LEAD_SECONDS,
  SWEEP_SECTORS,
  SWEEP_SECTOR_RADIANS,
  SWEEP_SECTOR_RAYS,
  SWEEP_SPACING_SECONDS,
} from './config.js';
import { echoSound, headLockedSound } from './cues.js';
import type { SoundRequest } from './cues.js';
import type { VariantPicker } from './variants.js';

/** A landmark the pulse reaches with a clear line of sight. */
export interface Reveal {
  /** Index into `building.landmarks`. */
  readonly landmarkIndex: number;
  /** `null` for a ping; the revealing sweep sector's index otherwise. */
  readonly sectorIndex: number | null;
  /** Meters. */
  readonly distance: number;
}

/** Everything a ping does, computed at the key press. */
export interface PingPlan {
  readonly probe: ProbeResult;
  /** The ping sound, then one echo per audio-ray hit. */
  readonly sounds: readonly SoundRequest[];
  readonly reveals: readonly Reveal[];
  /** Busy interval, in seconds relative to the key press. */
  readonly endsAfterSeconds: number;
}

/** One 22.5-degree sector of a sweep. */
export interface SweepSector {
  /** `0` to `15`, clockwise from the front. */
  readonly index: number;
  /** Relative bearing in radians, `normalizeAngle(index * SWEEP_SECTOR_RADIANS)`. */
  readonly bearing: number;
  /** `SWEEP_LEAD_SECONDS + index * SWEEP_SPACING_SECONDS`, relative to the key press. */
  readonly startOffsetSeconds: number;
  readonly probe: ProbeResult;
  /** Echo of the center ray with delay `0`, or `null` when it hits nothing. */
  readonly echo: SoundRequest | null;
}

/** Everything a sweep does, computed at the key press. */
export interface SweepPlan {
  /** The sweep start sound, played at once. */
  readonly start: SoundRequest;
  /** In index order. */
  readonly sectors: readonly SweepSector[];
  readonly reveals: readonly Reveal[];
  /** Busy interval, in seconds relative to the key press. */
  readonly endsAfterSeconds: number;
}

/** Index of the center ray of a sweep sector. */
const SECTOR_CENTER_RAY = (SWEEP_SECTOR_RAYS - 1) / 2;

/** Plans a ping: a 91-ray fan of 90 degrees ahead, 20 m, with 7 echoes and the reveals in the fan. */
export function planPing(building: Building, listener: Listener, picker: VariantPicker): PingPlan {
  const result = probe(building.scene, listener.position, {
    rayCount: PING_RAY_COUNT,
    maxDistance: SONAR_RANGE_METERS,
    maxBounces: 0,
    fan: { heading: listener.heading, spread: PING_SPREAD_RADIANS },
  });
  const sounds: SoundRequest[] = [headLockedSound(listener, 'ping', picker)];
  let lastEchoSeconds = 0;
  // The audio rays are a subset of the drawn rays, so every echo has a drawn hit.
  for (let i = 0; i < result.rays.length; i += PING_AUDIO_RAY_STRIDE) {
    const hit = result.rays[i]!.hit;
    if (hit === null) continue;
    const echo = echoSound(listener, hit.point, picker);
    sounds.push(echo);
    lastEchoSeconds = Math.max(lastEchoSeconds, echo.cue.delaySeconds);
  }
  const reveals = revealsOf(building, listener, (bearing) =>
    Math.abs(bearing) <= PING_SPREAD_RADIANS / 2 ? null : undefined,
  );
  return { probe: result, sounds, reveals, endsAfterSeconds: lastEchoSeconds + SONAR_TAIL_SECONDS };
}

/** Plans a sweep: 16 sectors clockwise from the front, center-ray echoes without delay, and reveals all around. */
export function planSweep(building: Building, listener: Listener, picker: VariantPicker): SweepPlan {
  const start = headLockedSound(listener, 'sweepStart', picker);
  const sectors: SweepSector[] = [];
  for (let index = 0; index < SWEEP_SECTORS; index++) {
    const bearing = normalizeAngle(index * SWEEP_SECTOR_RADIANS);
    const result = probe(building.scene, listener.position, {
      rayCount: SWEEP_SECTOR_RAYS,
      maxDistance: SONAR_RANGE_METERS,
      maxBounces: 0,
      fan: { heading: normalizeAngle(listener.heading + bearing), spread: SWEEP_SECTOR_RADIANS },
    });
    const hit = result.rays[SECTOR_CENTER_RAY]!.hit;
    let echo: SoundRequest | null = null;
    if (hit !== null) {
      const sound = echoSound(listener, hit.point, picker);
      // A distance delay could reorder sectors and break "clockwise from the front".
      echo = { ...sound, cue: { ...sound.cue, delaySeconds: 0 } };
    }
    sectors.push({
      index,
      bearing,
      startOffsetSeconds: SWEEP_LEAD_SECONDS + index * SWEEP_SPACING_SECONDS,
      probe: result,
      echo,
    });
  }
  const reveals = revealsOf(
    building,
    listener,
    (bearing) =>
      Math.floor((clockwiseOffset(bearing) + SWEEP_SECTOR_RADIANS / 2) / SWEEP_SECTOR_RADIANS) % SWEEP_SECTORS,
  );
  const endsAfterSeconds =
    SWEEP_LEAD_SECONDS + (SWEEP_SECTORS - 1) * SWEEP_SPACING_SECONDS + SONAR_TAIL_SECONDS;
  return { start, sectors, reveals, endsAfterSeconds };
}

/**
 * Clockwise angle from the front to a relative bearing.
 *
 * @param bearing - Relative bearing in radians, in `(-PI, PI]`.
 * @returns `bearing` when it is `>= 0`, else `bearing + 2 * PI`; in `[0, 2 * PI)`.
 */
export function clockwiseOffset(bearing: number): number {
  return bearing >= 0 ? bearing : bearing + 2 * Math.PI;
}

/**
 * Landmarks within sonar range and clear line of sight that `sectorOf` accepts.
 *
 * @param sectorOf - Maps a relative bearing (radians) to the reveal's `sectorIndex`, or `undefined` to skip it.
 */
function revealsOf(
  building: Building,
  listener: Listener,
  sectorOf: (bearing: number) => number | null | undefined,
): Reveal[] {
  const reveals: Reveal[] = [];
  const { x, y } = listener.position;
  for (const landmark of building.landmarks) {
    const distance = Math.hypot(landmark.position.x - x, landmark.position.y - y);
    if (distance > SONAR_RANGE_METERS) continue;
    const sectorIndex = sectorOf(relativeBearing(listener, landmark.position));
    if (sectorIndex === undefined) continue;
    if (wallsBetween(building.scene, listener.position, landmark.position) !== 0) continue;
    reveals.push({ landmarkIndex: landmark.index, sectorIndex, distance });
  }
  return reveals;
}
