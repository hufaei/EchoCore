import { spatialize } from '@jltnoorg/echocore';
import type { Listener, Vec2 } from '@jltnoorg/echocore';
import { describe, expect, it } from 'vitest';
import { planEventSounds, planLoops, planSyllable } from '../src/audio-plan';
import type { EventContext, LoopContext, MixContext } from '../src/audio-plan';
import { STEP_SECONDS } from '../src/clock';
import { GAME_TUNING } from '../src/config';
import { IDLE_FRAME } from '../src/input';
import type { Level } from '../src/level';
import type { SimEvent } from '../src/sim';
import { POOLS } from '../src/synth/recipes';
import { createVariantPicker, VARIANT_SEED } from '../src/variants';
import type { WraithMode } from '../src/wraith';
import { labLevel, simulate, wallJson } from './arbitraries';

const LISTENER: Listener = { position: { x: 2, y: 5 }, heading: 0 };
const mixAt = (now: number): MixContext => ({ now, snapshots: [], reducedIntensity: false });

function eventContext(level: Level, patch: Partial<EventContext> = {}): EventContext {
  return {
    listener: LISTENER, scene: level.scene, level, picker: createVariantPicker(VARIANT_SEED, POOLS), mix: mixAt(100),
    huntingBefore: false, huntingAfter: false, ...patch,
  };
}

type LoopWraith = LoopContext['wraiths'][number];
const wraith = (id: string, index: number, position: Vec2, mode: WraithMode): LoopWraith => ({ id, index, position, mode });

function loopContext(level: Level, patch: Partial<LoopContext> = {}): LoopContext {
  return {
    listener: LISTENER, scene: level.scene, floor: level.floor, level, wraiths: [], doorOpeningSinceSeconds: null,
    levelStartSeconds: 0, mix: mixAt(100), ...patch,
  };
}

/** A 40 m x 10 m open room: the partition with the door stands at x = 30, so 15 m east of the listener is in the open. */
const longRoom = (): Level => labLevel((j) => {
  j.scene.bounds.width = 40;
  j.scene.walls = [
    wallJson('w-n', 0, 0, 40, 0), wallJson('w-e', 40, 0, 40, 10), wallJson('w-s', 40, 10, 0, 10), wallJson('w-w', 0, 10, 0, 0),
    wallJson('w-part-n', 30, 0, 30, 4), wallJson('door', 30, 4, 30, 6), wallJson('w-part-s', 30, 6, 30, 10),
  ];
  j.exit.position = { x: 35, y: 5 };
});

const ids = (requests: readonly { soundId: string }[]): string[] => requests.map((r) => r.soundId);
const loopGain = (ctx: LoopContext, loopId: string): number => {
  const loop = planLoops(ctx).find((l) => l.loopId === loopId);
  if (loop === undefined) throw new Error(`no loop ${loopId}`);
  return loop.cue.gain;
};

describe('world cues keep pitched sounds in key', () => {
  const level = longRoom();
  const near = { x: 3, y: 5 };
  const far = { x: 17, y: 5 };

  it('uses no distance pitch: spatialize would change the pitch between 1 m and 15 m', () => {
    expect(spatialize(LISTENER, near, 0, GAME_TUNING).pitchRatio).not.toBeCloseTo(spatialize(LISTENER, far, 0, GAME_TUNING).pitchRatio, 2);
  });

  it('gives a moan loop the same pitch at 1 m and at 15 m', () => {
    const moan = (p: Vec2) => planLoops(loopContext(level, { wraiths: [wraith('w', 0, p, 'patrol')] })).find((l) => l.soundId === 'wraithMoan')!.cue;
    expect(moan(far).pitchRatio).toBe(moan(near).pitchRatio);
    expect(moan(far).gain).toBeLessThan(moan(near).gain);
  });

  it('gives a whisper the same pitch at 1 m and at 15 m', () => {
    const whisper = (p: Vec2) =>
      planSyllable({ mood: 'patrol', pool: 'B' }, LISTENER, level.scene, p, createVariantPicker(VARIANT_SEED, POOLS), mixAt(100)).cue;
    expect(whisper(far).pitchRatio).toBe(whisper(near).pitchRatio);
  });
});

describe('planEventSounds', () => {
  it('layers a wall scrape on a sneaking footstep in the same frame, at the touch point', () => {
    const level = labLevel();
    const point = { x: 2, y: 0 };
    const event: SimEvent = { kind: 'footstep', gait: 'sneak', position: { x: 2, y: 0.4 }, scrape: { wallId: 'w-n', point } };
    const { requests } = planEventSounds([event], eventContext(level));
    expect(ids(requests)).toEqual(['step.stone.sneak', 'wallScrape']);
    expect(requests[1]!.position).toEqual(point);
  });

  it('plays the floor and gait pool of a footstep', () => {
    const level = labLevel((j) => { j.floor = 'water'; });
    const event: SimEvent = { kind: 'footstep', gait: 'run', position: LISTENER.position, scrape: null };
    expect(ids(planEventSounds([event], eventContext(level)).requests)).toEqual(['step.water.run']);
  });

  it('starts the grind at the door midpoint when the door starts opening and ends it 1.2 s later when it opens', () => {
    const level = labLevel((j) => {
      j.player.position = { x: 13.2, y: 5 };
      j.key.position = { x: 13.2, y: 5.4 };
    });
    const { events } = simulate(level, 0, Array.from({ length: 73 }, () => IDLE_FRAME));
    const opening = events.findIndex((e) => e.some((x) => x.kind === 'doorOpening'));
    const open = events.findIndex((e) => e.some((x) => x.kind === 'doorOpen'));
    expect(opening).toBeGreaterThanOrEqual(0);
    expect((open - opening) * STEP_SECONDS).toBeCloseTo(1.2, 9);

    const midpoint = { x: 14, y: 5 };
    const ctx = eventContext(level, { listener: { position: { x: 13.2, y: 5 }, heading: 0 } });
    const enter = planEventSounds(events[opening]!, ctx).requests.filter((r) => r.soundId.startsWith('doorGrind'));
    const exit = planEventSounds(events[open]!, ctx).requests.filter((r) => r.soundId.startsWith('doorGrind'));
    expect(enter.map((r) => [r.soundId, r.position])).toEqual([['doorGrindEnter', midpoint]]);
    expect(exit.map((r) => [r.soundId, r.position])).toEqual([['doorGrindExit', midpoint]]);
  });

  it.each([
    [false, true, ['huntEnter']],
    [true, false, ['huntExit']],
    [true, true, []],
    [false, false, []],
  ])('with a wraith hunting before %s and after %s plays %j', (huntingBefore, huntingAfter, expected) => {
    expect(ids(planEventSounds([], eventContext(labLevel(), { huntingBefore, huntingAfter })).requests)).toEqual(expected);
  });

  it('resolves the hunt tone on a win even while the wraith still hunts', () => {
    const won: SimEvent[] = [{ kind: 'won', seconds: 60 }];
    const sounds = ids(planEventSounds(won, eventContext(labLevel(), { huntingBefore: true, huntingAfter: true })).requests);
    expect(sounds).toEqual(['escape', 'huntExit']);
  });
});

describe('planLoops', () => {
  it('fades the door grind loop in from gain 0, 0.15 s after the door starts opening, over 0.3 s', () => {
    const level = labLevel();
    const since = 40;
    const at = (now: number) => loopGain(loopContext(level, { doorOpeningSinceSeconds: since, mix: mixAt(now) }), 'doorGrind');
    const full = at(since + 5);
    expect(full).toBeGreaterThan(0);
    expect(at(since)).toBe(0);
    expect(at(since + 0.15)).toBeCloseTo(0, 12);
    expect(at(since + 0.3)).toBeCloseTo(full / 2, 12);
    expect(at(since + 0.45)).toBeCloseTo(full, 12);
  });

  it('fades the ambience in over 2 s from the level start (the app-side long fade)', () => {
    const level = labLevel();
    const start = 50;
    const at = (now: number) => loopGain(loopContext(level, { levelStartSeconds: start, mix: mixAt(now) }), `ambience:${level.floor}`);
    // Full gain: the ambience level 0.35 on the ambience bus 0.5 (design sound table and buses).
    const full = 0.35 * 0.5;
    expect(at(start)).toBe(0);
    expect(at(start + 1)).toBeCloseTo(full / 2, 12);
    expect(at(start + 2)).toBeCloseTo(full, 12);
    expect(at(start + 30)).toBeCloseTo(full, 12);
  });

  it('keeps every loop within the cap of 8 with 3 hunting wraiths and an opening door', () => {
    const level = labLevel();
    const loops = planLoops(loopContext(level, {
      wraiths: [wraith('a', 0, { x: 5, y: 2 }, 'hunt'), wraith('b', 1, { x: 8, y: 8 }, 'hunt'), wraith('c', 2, { x: 17, y: 5 }, 'hunt')],
      doorOpeningSinceSeconds: 99,
    }));
    expect(loops.length).toBeLessThanOrEqual(8);
    expect(loops.map((l) => l.loopId).sort()).toEqual([`ambience:${level.floor}`, 'doorGrind', 'hunt', 'moan:a', 'moan:b', 'moan:c']);
  });
});
