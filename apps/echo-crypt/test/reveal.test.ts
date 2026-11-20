import { probe, spatialize } from '@jltnoorg/echocore';
import type { Scene, Vec2 } from '@jltnoorg/echocore';
import { describe, expect, it } from 'vitest';
import { STEP_SECONDS } from '../src/clock';
import { GAME_TUNING } from '../src/config';
import { IDLE_FRAME } from '../src/input';
import type { Level } from '../src/level';
import { planClapReveal, planStonePulse } from '../src/reveal';
import { createInitialState, step } from '../src/sim';
import type { SimEvent } from '../src/sim';
import { labLevel, levelFrom, shippedLevelJsons, wallJson } from './arbitraries';
import type { LevelJson, WallJson } from './arbitraries';

const T0 = 12.5;
/** Seconds per meter of ring travel: the ring moves at 1 / 0.03 m/s. */
const DELAY_PER_METER = 0.03;

function clapAt(scene: Scene, position: Vec2, heading = 0): Extract<SimEvent, { kind: 'clap' }> {
  return { kind: 'clap', listener: { position, heading }, probe: probe(scene, position, { rayCount: 360, maxDistance: 30 }) };
}

/** A wall of length 1 m facing `origin`, centered `distance` m away at world angle `degrees`. */
function facingWall(id: string, origin: Vec2, degrees: number, distance: number): WallJson {
  const angle = (degrees * Math.PI) / 180;
  const c = { x: origin.x + distance * Math.cos(angle), y: origin.y + distance * Math.sin(angle) };
  const half = { x: -0.5 * Math.sin(angle), y: 0.5 * Math.cos(angle) };
  return wallJson(id, c.x - half.x, c.y - half.y, c.x + half.x, c.y + half.y);
}

const ORIGIN = { x: 5, y: 10 };

/**
 * A 40 m x 20 m room with seven short walls facing the clap origin (5, 10) at 1.5 to 4.5 m, each
 * squarely on a probe ray, and the perimeter at least 5 m away. The key is in clear view 1.5 m north;
 * the exit is 31 m east, beyond the 30 m clap.
 */
function echoRoom(): Level {
  const json: LevelJson = {
    format: 'echocrypt-level', version: 1, id: 'echo-room', name: 'Echo room', floor: 'stone', seed: 7,
    scene: {
      format: 'echocore-scene', version: 1, bounds: { width: 40, height: 20 },
      walls: [
        wallJson('w-n', 0, 0, 40, 0), wallJson('w-e', 40, 0, 40, 20), wallJson('w-s', 40, 20, 0, 20), wallJson('w-w', 0, 20, 0, 0),
        facingWall('p7', ORIGIN, 225, 4.5),
        facingWall('p1', ORIGIN, 0, 1.5),
        facingWall('p6', ORIGIN, 135, 4),
        facingWall('p2', ORIGIN, 180, 2),
        facingWall('p5', ORIGIN, 45, 3.5),
        facingWall('p3', ORIGIN, 90, 2.5),
        facingWall('p4', ORIGIN, 270, 3),
      ],
      emitters: [],
    },
    player: { position: ORIGIN, heading: 0 },
    key: { position: { x: 5, y: 8.5 } },
    door: { wallId: 'w-e' },
    exit: { position: { x: 36, y: 10 }, radius: 1 },
    stones: 0,
    wraiths: [],
  };
  return levelFrom(json);
}

const antechamber = (): Level => levelFrom(shippedLevelJsons()[0]);

describe('planClapReveal', () => {
  it('plans echoes from the 6 nearest walls, nearest first, delayed d * 0.03 s', () => {
    const level = echoRoom();
    const event = clapAt(level.scene, ORIGIN);
    const { echoes } = planClapReveal(level.scene, level, event, false, T0);
    expect(echoes.map((e) => e.wallId)).toEqual(['p1', 'p2', 'p3', 'p4', 'p5', 'p6']);
    [1.5, 2, 2.5, 3, 3.5, 4].forEach((d, i) => {
      const echo = echoes[i]!;
      expect(echo.distance).toBeCloseTo(d, 9);
      expect(echo.cue.delaySeconds).toBeCloseTo(d * DELAY_PER_METER, 9);
      // Echoes come from the wall the ring lights up, so they are not muffled by walls.
      expect(echo.cue).toEqual(spatialize(event.listener, echo.point, 0, GAME_TUNING));
    });
  });

  it('reveals a key in clear view at factor 1 when the ring reaches it, and skips markers beyond 30 m', () => {
    const level = echoRoom();
    const { markers } = planClapReveal(level.scene, level, clapAt(level.scene, ORIGIN), false, T0);
    expect(markers).toHaveLength(1);
    expect(markers[0]).toMatchObject({ kind: 'key', position: { x: 5, y: 8.5 }, factor: 1 });
    expect(markers[0]!.revealAt).toBeCloseTo(T0 + 1.5 * DELAY_PER_METER, 12);
  });

  it('reveals the key and exit behind a wall at factor 0.35, and a taken key not at all', () => {
    const level = antechamber();
    const event = clapAt(level.scene, level.player.position);
    const { markers } = planClapReveal(level.scene, level, event, false, T0);
    expect(markers.map((m) => [m.kind, m.factor])).toEqual([['key', 0.35], ['exit', 0.35]]);
    expect(markers[0]!.revealAt).toBeCloseTo(T0 + Math.hypot(9 - 3.5, 2 - 6) * DELAY_PER_METER, 12);
    expect(markers[1]!.revealAt).toBeCloseTo(T0 + 12 * DELAY_PER_METER, 12);
    expect(planClapReveal(level.scene, level, event, true, T0).markers.map((m) => m.kind)).toEqual(['exit']);
  });

  it('outlines the whole door at its nearest hit only when a ray hits the door', () => {
    const level = antechamber();
    // From the start, the ray due east passes the hall opening and hits the door 9.5 m away.
    const seen = planClapReveal(level.scene, level, clapAt(level.scene, level.player.position), false, T0);
    expect(seen.door).not.toBeNull();
    expect(seen.door!.a).toEqual({ x: 13, y: 5 });
    expect(seen.door!.b).toEqual({ x: 13, y: 7 });
    expect(seen.door!.revealAt).toBeCloseTo(T0 + 9.5 * DELAY_PER_METER, 12);
    // From the north-west corner of the start room, the hall wall hides the door from every ray.
    const hidden = planClapReveal(level.scene, level, clapAt(level.scene, { x: 3.5, y: 2 }), false, T0);
    expect(hidden.door).toBeNull();
  });

  it('plans the same reveal whether or not wraiths stand in the room', () => {
    const withWraith = labLevel((l) => {
      l.wraiths = [{ id: 'blocker', activate: 'start', patrol: [{ x: 4, y: 5 }] }];
    });
    const without = labLevel();
    const plan = (level: Level) => {
      const { state, events } = step(createInitialState(level, 0), { ...IDLE_FRAME, clap: true }, STEP_SECONDS);
      const clap = events.find((e) => e.kind === 'clap');
      if (clap?.kind !== 'clap') throw new Error('no clap');
      return planClapReveal(state.scene, level, clap, state.player.hasKey, T0);
    };
    expect(plan(withWraith)).toEqual(plan(without));
  });
});

describe('planStonePulse', () => {
  it('is a 90-ray, 3 m probe from the landing point', () => {
    const level = antechamber();
    const landing = { x: 6.5, y: 6 };
    const pulse = planStonePulse(level.scene, landing);
    expect(pulse.origin).toEqual(landing);
    expect(pulse.rays).toHaveLength(90);
    expect(pulse).toEqual(probe(level.scene, landing, { rayCount: 90, maxDistance: 3 }));
  });
});
