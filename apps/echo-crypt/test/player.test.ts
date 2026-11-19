import { parseScene } from '@jltnoorg/echocore';
import type { Scene, Vec2 } from '@jltnoorg/echocore';
import { describe, expect, it } from 'vitest';
import { STEP_SECONDS } from '../src/clock';
import { IDLE_FRAME } from '../src/input';
import type { InputFrame } from '../src/input';
import { gaitOf, movePlayer } from '../src/player';
import type { Footstep, PlayerState } from '../src/player';
import { wallJson } from './arbitraries';

function scene(walls: ReturnType<typeof wallJson>[], size = 100): Scene {
  const result = parseScene({ format: 'echocore-scene', version: 1, bounds: { width: size, height: size }, walls, emitters: [] });
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.scene;
}

const OPEN = scene([]);

function player(position: Vec2, heading = 0, strideMeters = 0): PlayerState {
  return {
    position, heading, gait: 'still', strideMeters, noise: 0, stones: 0, hasKey: false,
    clapCooldownSteps: 0, lockedCooldownSteps: 0, noStonesAnnounced: false,
  };
}

const input = (patch: Partial<InputFrame>): InputFrame => ({ ...IDLE_FRAME, ...patch });

/** Runs `n` steps and returns the final player and the footsteps. */
function walk(s: Scene, start: PlayerState, frame: InputFrame, n: number) {
  let p = start;
  const footsteps: Footstep[] = [];
  for (let i = 0; i < n; i++) {
    const result = movePlayer(s, p, frame, STEP_SECONDS);
    p = result.player;
    if (result.footstep !== null) footsteps.push(result.footstep);
  }
  return { player: p, footsteps };
}

describe('gaitOf', () => {
  it.each([
    [{ run: true, sneak: true }, 'still'],
    [{ forward: 1, run: true, sneak: true }, 'sneak'],
    [{ strafe: -1, run: true }, 'run'],
    [{ forward: -1 }, 'walk'],
  ] as const)('maps %j to %s', (patch, gait) => {
    expect(gaitOf(input(patch))).toBe(gait);
  });
});

describe('movePlayer', () => {
  it.each([
    ['sneak', 0.8, { sneak: true }],
    ['walk', 1.5, {}],
    ['run', 3.0, { run: true }],
  ] as const)('moves a %s at %s m/s, and a diagonal no faster', (_, speed, gaitInput) => {
    const start = player({ x: 50, y: 50 });
    const straight = movePlayer(OPEN, start, input({ forward: 1, ...gaitInput }), STEP_SECONDS).player.position;
    expect(straight.x - 50).toBeCloseTo(speed * STEP_SECONDS, 12);
    expect(straight.y).toBeCloseTo(50, 12);
    // Facing east, forward plus right is south-east (y grows south).
    const diagonal = movePlayer(OPEN, start, input({ forward: 1, strafe: 1, ...gaitInput }), STEP_SECONDS).player.position;
    expect(Math.hypot(diagonal.x - 50, diagonal.y - 50)).toBeCloseTo(speed * STEP_SECONDS, 12);
    expect(diagonal.x - 50).toBeCloseTo(diagonal.y - 50, 12);
    expect(diagonal.y).toBeGreaterThan(50);
  });

  it('turns at 2.6 rad/s plus the mouse turn, before moving', () => {
    expect(walk(OPEN, player({ x: 50, y: 50 }), input({ turnAxis: 1 }), 60).player.heading).toBeCloseTo(2.6, 9);
    expect(walk(OPEN, player({ x: 50, y: 50 }), input({ turnAxis: -1 }), 60).player.heading).toBeCloseTo(-2.6, 9);
    const moved = movePlayer(OPEN, player({ x: 50, y: 50 }), input({ forward: 1, turnAxis: 1, mouseTurnRadians: 0.5 }), STEP_SECONDS).player;
    expect(moved.heading).toBeCloseTo(0.5 + 2.6 / 60, 12);
    expect(Math.atan2(moved.position.y - 50, moved.position.x - 50)).toBeCloseTo(moved.heading, 9);
  });

  it.each([
    ['sneak', { sneak: true }, 14], // 0.8 m/s * 610 / 60 s = 8.13 m over 0.55 m strides
    ['walk', {}, 20], // 15.25 m over 0.75 m strides
    ['run', { run: true }, 30], // 30.5 m over 1.0 m strides
  ] as const)('gives a %s footstep every stride, at the new position', (gait, gaitInput, count) => {
    const { player: end, footsteps } = walk(OPEN, player({ x: 5, y: 50 }), input({ forward: 1, ...gaitInput }), 610);
    expect(footsteps).toHaveLength(count);
    expect(footsteps.every((f) => f.gait === gait && f.scrape === null)).toBe(true);
    expect(footsteps.at(-1)!.position.x).toBeLessThanOrEqual(end.position.x);
  });

  it('keeps the stride remainder through a stop and a change of gait', () => {
    const walked = walk(OPEN, player({ x: 5, y: 50 }), input({ forward: 1 }), 20).player; // 0.5 m
    expect(walked.strideMeters).toBeCloseTo(0.5, 12);
    const stopped = walk(OPEN, walked, IDLE_FRAME, 10).player;
    expect(stopped.strideMeters).toBe(walked.strideMeters);
    // Sneaking 0.8 / 60 m per step, the 0.55 m sneak stride is reached on the 4th step.
    const sneak = input({ forward: 1, sneak: true });
    expect(walk(OPEN, stopped, sneak, 3).footsteps).toHaveLength(0);
    expect(walk(OPEN, stopped, sneak, 4).footsteps).toEqual([expect.objectContaining({ gait: 'sneak' })]);
  });

  it('does not count pushing straight into a wall as moving', () => {
    const wall = scene([wallJson('ahead', 52, 40, 52, 60)]);
    const atWall = walk(wall, player({ x: 51, y: 50 }), input({ forward: 1 }), 120).player;
    expect(atWall.position.x).toBeCloseTo(51.7, 5);
    const push = movePlayer(wall, atWall, input({ forward: 1, run: true }), STEP_SECONDS);
    expect(push.moved).toBe(false);
    expect(push.footstep).toBeNull();
    expect(Math.hypot(push.player.position.x - atWall.position.x, push.player.position.y - atWall.position.y)).toBeLessThanOrEqual(1e-6);
  });

  it.each([
    ['sneaking 0.4 m', 0.4, { sneak: true }, true],
    ['sneaking 0.45 m', 0.45, { sneak: true }, false],
    ['walking 0.4 m', 0.4, {}, false],
  ] as const)('scrapes a wall only when sneaking within 0.42 m of it (%s from it)', (_, gap, gaitInput, scrapes) => {
    // Moving east along a wall to the south; the stride is primed so this step gives a footstep.
    const s = scene([wallJson('side', 40, 50 + gap, 60, 50 + gap)]);
    const { footstep } = movePlayer(s, player({ x: 50, y: 50 }, 0, 0.99), input({ forward: 1, ...gaitInput }), STEP_SECONDS);
    expect(footstep).not.toBeNull();
    if (!scrapes) {
      expect(footstep!.scrape).toBeNull();
      return;
    }
    // The closest point on the wall to the new position.
    expect(footstep!.scrape!.wallId).toBe('side');
    expect(footstep!.scrape!.point.x).toBeCloseTo(footstep!.position.x, 9);
    expect(footstep!.scrape!.point.y).toBeCloseTo(50 + gap, 9);
  });
});
