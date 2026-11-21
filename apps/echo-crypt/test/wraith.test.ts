import { describe, expect, it } from 'vitest';
import { parseScene } from '@jltnoorg/echocore';
import type { Scene, Vec2 } from '@jltnoorg/echocore';
import { STEPS_PER_SECOND, WRAITH_RADIUS_METERS } from '../src/config';
import type { Sound } from '../src/hearing';
import type { WraithSpec } from '../src/level';
import { buildNavGrid, cellOf } from '../src/nav';
import type { NavGrid } from '../src/nav';
import { nextRandom } from '../src/rng';
import { createWraith, stepWraith } from '../src/wraith';
import type { WraithContext, WraithState, WraithStepResult } from '../src/wraith';

const DT = 1 / STEPS_PER_SECOND;

function scene(width: number, height: number, walls: { id: string; a: Vec2; b: Vec2 }[] = []): Scene {
  const result = parseScene({ format: 'echocore-scene', version: 1, bounds: { width, height }, walls, emitters: [] });
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.scene;
}

const OPEN = scene(20, 10);
const OPEN_NAV = buildNavGrid(OPEN, WRAITH_RADIUS_METERS);

/** A cell center, so the first planned waypoint lies straight ahead. */
const START: Vec2 = { x: 2.25, y: 5.25 };
const FAR_PLAYER: Vec2 = { x: 17.25, y: 9.25 };

const spec = (patch: Partial<WraithSpec> = {}): WraithSpec => ({
  id: 'w', activate: 'start', patrol: [START, { x: 8.25, y: 5.25 }], hearingThreshold: 0.02, speedScale: 1, ...patch,
});

const presence = (position: Vec2, loudness: number): Sound => ({ kind: 'presence', position, loudness });
const impact = (position: Vec2): Sound => ({ kind: 'impact', position, loudness: 0.4 });
/** A player the wraith cannot hear: the meter is at 0. */
const SILENT: readonly Sound[] = [presence(FAR_PLAYER, 0)];

function ctx(patch: Partial<WraithContext> = {}): WraithContext {
  return {
    scene: OPEN, nav: OPEN_NAV, player: FAR_PLAYER, sounds: SILENT, keyTaken: false, navRebuilt: false, rng: 1, dt: DT, ...patch,
  };
}

const modeEvents = (r: WraithStepResult) => r.events.filter((e) => e.kind === 'wraithMode');
const dist = (a: Vec2, b: Vec2): number => Math.hypot(a.x - b.x, a.y - b.y);

describe('stepWraith', () => {
  it('a dormant wraith ignores even a loud player and stays put until the key is taken, then patrols', () => {
    const s = spec({ activate: 'key' });
    const w = createWraith(s);
    expect(w.mode).toBe('dormant');
    const loud = ctx({ player: { x: 3, y: 5.25 }, sounds: [presence({ x: 3, y: 5.25 }, 1), impact({ x: 2.5, y: 5 })], rng: 7 });
    let state = w;
    for (let k = 0; k < 10; k++) {
      const r = stepWraith(s, state, loud);
      expect(r).toEqual({ wraith: w, rng: 7, records: [], events: [] });
      state = r.wraith;
    }
    const woken = stepWraith(s, state, { ...loud, keyTaken: true });
    expect(woken.wraith.mode).toBe('patrol');
    expect(woken.wraith.position).toEqual(w.position);
    expect(woken.events).toEqual([{ kind: 'wraithMode', id: 'w', from: 'dormant', to: 'patrol' }]);
  });

  it.each([0, 1, 1001, 0xdeadbeef, 0xffffffff])('pauses at a patrol point for floor((1.5 + r) * 60) steps in [90, 150), r from the RNG (state %i)', (seed) => {
    const s = spec();
    const r = nextRandom(seed);
    const pause = Math.floor((1.5 + r.value) * 60);
    expect(pause).toBeGreaterThanOrEqual(90);
    expect(pause).toBeLessThan(150);

    // A new patrolling wraith stands on patrol[0], so its first step arrives.
    const arrived = stepWraith(s, createWraith(s), ctx({ rng: seed }));
    expect(arrived.rng).toBe(r.state);
    expect(arrived.wraith.pauseSteps).toBe(pause);
    let w = arrived.wraith;
    for (let k = 1; k <= pause; k++) {
      w = stepWraith(s, w, ctx({ rng: arrived.rng })).wraith;
      expect(w.position).toEqual(START);
      expect(w.patrolIndex).toBe(k < pause ? 0 : 1);
    }
    const moving = stepWraith(s, w, ctx({ rng: arrived.rng })).wraith;
    expect(moving.position.x).toBeGreaterThan(START.x);
  });

  it('turns from patrol to investigate on a stone impact it hears, targeting the impact', () => {
    const s = spec();
    const walking: WraithState = { ...createWraith(s), patrolIndex: 1 };
    const landing = { x: 5, y: 8 };
    const r = stepWraith(s, walking, ctx({ sounds: [...SILENT, impact(landing)] }));
    expect(r.wraith.mode).toBe('investigate');
    expect(r.wraith.target).toEqual(landing);
    expect(modeEvents(r)).toEqual([{ kind: 'wraithMode', id: 'w', from: 'patrol', to: 'investigate' }]);
  });

  it('hunts after 45 consecutive steps of presence, and a one-step gap restarts the count', () => {
    const s = spec();
    const player = { x: 10.25, y: 5.25 };
    const heard = ctx({ player, sounds: [presence(player, 0.5)] });
    const gap = ctx({ player, sounds: [presence(player, 0)] });
    let w: WraithState = { ...createWraith(s), mode: 'investigate', target: player };
    const run = (c: WraithContext, n: number): void => {
      for (let k = 0; k < n; k++) {
        const r = stepWraith(s, w, c);
        expect(r.records[0]!.heard).toBe(c === heard);
        expect(r.wraith.mode).toBe('investigate');
        w = r.wraith;
      }
    };
    run(heard, 44);
    run(gap, 1);
    run(heard, 44);
    const hunt = stepWraith(s, w, heard);
    expect(hunt.wraith.mode).toBe('hunt');
    expect(modeEvents(hunt)).toEqual([{ kind: 'wraithMode', id: 'w', from: 'investigate', to: 'hunt' }]);
  });

  it('lingers 180 silent steps at the target, then patrols from the nearest patrol point', () => {
    const s = spec({ patrol: [{ x: 2.25, y: 2.25 }, { x: 9.75, y: 2.25 }, { x: 9.75, y: 7.25 }] });
    const here = { x: 9.5, y: 7 };
    let w: WraithState = { ...createWraith(s), mode: 'investigate', position: here, target: { x: 9.5, y: 7.1 } };
    for (let k = 1; k < 180; k++) {
      const r = stepWraith(s, w, ctx());
      expect(r.wraith.mode).toBe('investigate');
      expect(r.wraith.position).toEqual(here);
      w = r.wraith;
    }
    const r = stepWraith(s, w, ctx());
    expect(r.wraith.mode).toBe('patrol');
    expect(r.wraith.patrolIndex).toBe(2);
    expect(modeEvents(r)).toEqual([{ kind: 'wraithMode', id: 'w', from: 'investigate', to: 'patrol' }]);
  });

  describe('a hunting wraith', () => {
    const s = spec();
    const player = { x: 6.25, y: 5.25 }; // 4 m east
    const hunting: WraithState = { ...createWraith(s), mode: 'hunt', target: player, lastHeardPlayer: player };
    const noisyPlayer = presence(player, 0.2); // perceived 0.04

    it('turns to investigate a stone louder than the player, targeting the stone', () => {
      const landing = { x: 2.25, y: 8.25 }; // 3 m away: perceived about 0.107
      const r = stepWraith(s, hunting, ctx({ player, sounds: [noisyPlayer, impact(landing)] }));
      expect(r.wraith.mode).toBe('investigate');
      expect(r.wraith.target).toEqual(landing);
      expect(modeEvents(r)).toEqual([{ kind: 'wraithMode', id: 'w', from: 'hunt', to: 'investigate' }]);
    });

    it('keeps hunting the player when a heard stone is quieter than the player', () => {
      const landing = { x: 17.25, y: 5.25 }; // 15 m away: perceived about 0.021, heard
      const r = stepWraith(s, hunting, ctx({ player, sounds: [noisyPlayer, impact(landing)] }));
      expect(r.records[1]!.heard).toBe(true);
      expect(r.wraith.mode).toBe('hunt');
      expect(r.wraith.target).toEqual(player);
      expect(modeEvents(r)).toEqual([]);
    });

    it('heads for the last heard position, and investigates it after 60 steps without the player', () => {
      const last = { x: 8.25, y: 5.25 };
      let w: WraithState = { ...hunting, target: last, lastHeardPlayer: last };
      for (let k = 1; k < 60; k++) {
        const r = stepWraith(s, w, ctx());
        expect(r.wraith.mode).toBe('hunt');
        expect(dist(r.wraith.position, last)).toBeLessThan(dist(w.position, last));
        w = r.wraith;
      }
      const r = stepWraith(s, w, ctx());
      expect(r.wraith.mode).toBe('investigate');
      expect(r.wraith.target).toEqual(last);
      expect(modeEvents(r)).toEqual([{ kind: 'wraithMode', id: 'w', from: 'hunt', to: 'investigate' }]);
    });
  });

  it('after 120 steps without progress drops its path and moves on to the next patrol point', () => {
    // A full-height wall at x = 5 with a patrol point behind it and a stale empty path, as after a snag.
    const walled = scene(10, 10, [{ id: 'split', a: { x: 5, y: 0 }, b: { x: 5, y: 10 } }]);
    const nav: NavGrid = buildNavGrid(walled, WRAITH_RADIUS_METERS);
    const behind = { x: 7.25, y: 5.25 };
    const s = spec({ patrol: [START, behind] });
    const c = ctx({ scene: walled, nav });
    let w: WraithState = { ...createWraith(s), position: { x: 4.6, y: 5.25 }, patrolIndex: 1, path: [], goalCell: cellOf(nav, behind) };

    let blocked = 0;
    for (let k = 0; k < 200 && blocked < 120; k++) {
      const next = stepWraith(s, w, c).wraith;
      if (dist(next.position, w.position) < 1e-4) {
        blocked++;
        expect(next.patrolIndex).toBe(blocked < 120 ? 1 : 0);
      } else {
        expect(blocked).toBe(0); // progress only before contact
      }
      w = next;
    }
    expect(blocked).toBe(120);
    const after = stepWraith(s, w, c).wraith;
    expect(after.position.x).toBeLessThan(w.position.x);
  });

  it.each([
    { mode: 'patrol', speedScale: 0.5, metersPerSecond: 0.5 },
    { mode: 'investigate', speedScale: 1, metersPerSecond: 1.6 },
    { mode: 'hunt', speedScale: 1.5, metersPerSecond: 3.75 },
  ] as const)('moves at the $mode speed times speedScale $speedScale: $metersPerSecond m/s', ({ mode, speedScale, metersPerSecond }) => {
    const s = spec({ speedScale });
    const goal = { x: 8.25, y: 5.25 };
    const w: WraithState = { ...createWraith(s), mode, patrolIndex: 1, target: mode === 'patrol' ? null : goal, lastHeardPlayer: mode === 'hunt' ? goal : null };
    const c = mode === 'hunt' ? ctx({ player: goal, sounds: [presence(goal, 0.5)] }) : ctx();
    const r = stepWraith(s, w, c);
    expect(r.wraith.mode).toBe(mode);
    expect(r.wraith.position.y).toBe(START.y);
    expect(r.wraith.position.x - START.x).toBeCloseTo(metersPerSecond * DT, 12);
  });
});
