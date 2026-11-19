/**
 * What a clap or a landing stone reveals (R6.4 to R6.6, R10.3). Wraiths are not part of the scene
 * and are not an input here, so a clap can never reveal one (R6.5).
 */
import { probe, revealTime, spatialize, wallsBetween } from '@jltnoorg/echocore';
import type { ProbeResult, Scene, SpatialCue, Vec2 } from '@jltnoorg/echocore';
import {
  CLAP_MAX_DISTANCE_METERS, GAME_TUNING, HIDDEN_MARKER_FACTOR, MAX_ECHOES, STONE_PULSE_MAX_DISTANCE_METERS,
  STONE_PULSE_RAY_COUNT,
} from './config';
import { distance } from './geometry';
import type { Level } from './level';
import type { SimEvent } from './sim';

/** Ring speed shared by the renderer and the overlay, in meters per second. */
export const PULSE_SPEED = 1 / GAME_TUNING.delayPerMeter;

export interface EchoPlan {
  readonly wallId: string;
  readonly point: Vec2;
  readonly distance: number;
  /** Spatialized with 0 walls; `delaySeconds` puts the echo at the moment its wall lights up. */
  readonly cue: SpatialCue;
}

export interface MarkerReveal {
  readonly kind: 'key' | 'exit';
  readonly position: Vec2;
  /** Presentation time the ring reaches the marker, in seconds. */
  readonly revealAt: number;
  /** 1 in clear view of the clap origin, 0.35 behind a wall. */
  readonly factor: number;
}

export interface ClapReveal {
  readonly echoes: readonly EchoPlan[];
  readonly markers: readonly MarkerReveal[];
  readonly door: { readonly a: Vec2; readonly b: Vec2; readonly revealAt: number } | null;
}

/** Plans the echoes, markers, and door outline of a clap pulsed at presentation time `t0`. */
export function planClapReveal(
  scene: Scene,
  level: Level,
  event: Extract<SimEvent, { kind: 'clap' }>,
  hasKey: boolean,
  t0: number,
): ClapReveal {
  const origin = event.probe.origin;
  const nearest = new Map<string, { point: Vec2; distance: number }>();
  for (const ray of event.probe.rays) {
    const hit = ray.hit;
    if (hit === null) continue;
    const known = nearest.get(hit.wallId);
    if (known === undefined || hit.distance < known.distance) nearest.set(hit.wallId, { point: hit.point, distance: hit.distance });
  }
  const order = new Map(scene.walls.map((w, i) => [w.id, i]));
  const echoes = [...nearest.entries()]
    .sort(([idA, a], [idB, b]) => a.distance - b.distance || (order.get(idA) ?? 0) - (order.get(idB) ?? 0))
    .slice(0, MAX_ECHOES)
    .map(([wallId, h]) => ({ wallId, point: h.point, distance: h.distance, cue: spatialize(event.listener, h.point, 0, GAME_TUNING) }));

  const markers: MarkerReveal[] = [];
  const candidates: { kind: 'key' | 'exit'; position: Vec2 }[] = [
    ...(hasKey ? [] : [{ kind: 'key' as const, position: level.key }]),
    { kind: 'exit', position: level.exit.position },
  ];
  for (const c of candidates) {
    const d = distance(origin, c.position);
    if (d > CLAP_MAX_DISTANCE_METERS) continue;
    const factor = wallsBetween(scene, origin, c.position) === 0 ? 1 : HIDDEN_MARKER_FACTOR;
    markers.push({ kind: c.kind, position: c.position, revealAt: revealTime(t0, d, PULSE_SPEED), factor });
  }

  const doorHit = nearest.get(level.doorWallId);
  const doorWall = scene.walls.find((w) => w.id === level.doorWallId);
  const door = doorHit === undefined || doorWall === undefined
    ? null
    : { a: doorWall.a, b: doorWall.b, revealAt: revealTime(t0, doorHit.distance, PULSE_SPEED) };

  return { echoes, markers, door };
}

/** The small pulse of a landing stone: 90 rays, 3 m, from the landing point. */
export function planStonePulse(scene: Scene, landing: Vec2): ProbeResult {
  return probe(scene, landing, { rayCount: STONE_PULSE_RAY_COUNT, maxDistance: STONE_PULSE_MAX_DISTANCE_METERS });
}
