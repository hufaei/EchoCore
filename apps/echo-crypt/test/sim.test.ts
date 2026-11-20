import { probe } from '@jltnoorg/echocore';
import { describe, expect, it } from 'vitest';
import { STEP_SECONDS } from '../src/clock';
import { IDLE_FRAME } from '../src/input';
import type { InputFrame } from '../src/input';
import type { Level } from '../src/level';
import { buildNavGrid } from '../src/nav';
import { createInitialState, sceneWithoutWall, step } from '../src/sim';
import type { SimEvent, SimState } from '../src/sim';
import { deepFreeze, labLevel, wallJson } from './arbitraries';
import type { LevelJson, WraithJson } from './arbitraries';

const NORTH = -Math.PI / 2;
const frame = (patch: Partial<InputFrame> = {}): InputFrame => ({ ...IDLE_FRAME, ...patch });

/** Steps through `frames` and returns every state and the events of each step. */
function run(start: SimState, frames: readonly InputFrame[]): { states: SimState[]; events: (readonly SimEvent[])[] } {
  const states = [deepFreeze(start)];
  const events: (readonly SimEvent[])[] = [];
  for (const f of frames) {
    const result = step(states[states.length - 1]!, deepFreeze(f), STEP_SECONDS);
    states.push(deepFreeze(result.state));
    events.push(result.events);
  }
  return { states, events };
}

const repeat = (f: InputFrame, n: number): InputFrame[] => Array.from({ length: n }, () => f);
const kinds = (events: readonly SimEvent[]): string[] => events.map((e) => e.kind);
/** Indices of the steps with an event of `kind`. */
const stepsWith = (events: readonly (readonly SimEvent[])[], kind: SimEvent['kind']): number[] =>
  events.flatMap((e, i) => (e.some((x) => x.kind === kind) ? [i] : []));

/** A wraith that stands guard at one point and, at threshold 1, never hears anything. */
const guard = (id: string, x: number, y: number, patch: Partial<WraithJson> = {}): WraithJson => ({
  id, activate: 'start', patrol: [{ x, y }], hearingThreshold: 1, ...patch,
});

const start = (patch: (json: LevelJson) => void = () => {}, attempt = 0): SimState => createInitialState(labLevel(patch), attempt);

describe('createInitialState', () => {
  it.each([
    [1001, 3, 1004],
    [4294967295, 0, 4294967295],
    [4294967295, 1, 0],
  ])('seeds the RNG with (seed %s + attempt %s) >>> 0 = %s', (seed, attempt, rng) => {
    expect(start((l) => { l.seed = seed; }, attempt).rng).toBe(rng);
  });
});

describe('clap', () => {
  it('probes 360 rays to 30 m from the position after this step\'s move', () => {
    const { states, events } = run(start(), [frame({ forward: 1, clap: true })]);
    const player = states[1]!.player;
    expect(player.position.x).toBeGreaterThan(2);
    const clap = events[0]!.find((e) => e.kind === 'clap');
    expect(clap).toEqual({
      kind: 'clap',
      listener: { position: player.position, heading: player.heading },
      probe: probe(states[0]!.scene, player.position, { rayCount: 360, maxDistance: 30 }),
    });
  });

  it('is denied with the remaining time for 119 steps after a clap, and accepted at 120', () => {
    const frames = [frame({ clap: true }), ...repeat(frame(), 120)];
    for (const k of [1, 119, 120]) frames[k] = frame({ clap: true });
    const { events } = run(start(), frames);
    expect(events[1]).toEqual([{ kind: 'clapDenied', remainingSeconds: 119 / 60 }]);
    expect(events[119]).toEqual([{ kind: 'clapDenied', remainingSeconds: 1 / 60 }]);
    expect(kinds(events[120]!)).toEqual(['clap']);
  });
});

describe('noise', () => {
  it.each([
    ['walking on stone', 'stone', {}, 0.05],
    ['sneaking on stone', 'stone', { sneak: true }, 0],
    ['running on bone', 'bone', { run: true }, 0.25],
    ['sneaking in water', 'water', { sneak: true }, 0.02],
    ['running in water', 'water', { run: true }, 0.3],
  ] as const)('rises by the floor rate after 60 steps of %s', (_, floor, gaitInput, expected) => {
    const { states } = run(start((l) => { l.floor = floor; }), repeat(frame({ forward: 1, ...gaitInput }), 60));
    expect(states[60]!.player.noise).toBeCloseTo(expected, 12);
  });

  it('adds 0.35 for an accepted clap, nothing for a denied one, and decays at 0.15 per second to 0', () => {
    const frames = repeat(frame(), 200);
    frames[0] = frame({ clap: true });
    frames[60] = frame({ clap: true });
    const { states, events } = run(start(), frames);
    expect(states[1]!.player.noise).toBe(0.35);
    expect(kinds(events[60]!)).toEqual(['clapDenied']);
    expect(states[61]!.player.noise).toBe(Math.max(0, states[60]!.player.noise - 0.15 * STEP_SECONDS));
    expect(states[101]!.player.noise).toBeCloseTo(0.1, 9);
    expect(states[139]!.player.noise).toBeGreaterThan(0);
    expect(states.slice(142).every((s) => s.player.noise === 0)).toBe(true);
  });
});

describe('stones', () => {
  it.each([
    ['at a wall 5 m ahead lands 0.05 m short of it', NORTH, { x: 2, y: 0.05 }, 25],
    ['with no wall within 8 m lands 8 m ahead', 0, { x: 10, y: 5 }, 40],
  ])('a stone thrown %s, after round(distance / 12 m/s) steps', (_, heading, landing, flightSteps) => {
    const s0 = start((l) => { l.player.heading = heading; });
    const { states, events } = run(s0, [frame({ throw: true }), ...repeat(frame(), flightSteps)]);
    const thrown = events[0]!.find((e) => e.kind === 'throw');
    if (thrown?.kind !== 'throw') throw new Error('no throw event');
    expect(thrown.from).toEqual({ x: 2, y: 5 });
    expect(thrown.landing.x).toBeCloseTo(landing.x, 9);
    expect(thrown.landing.y).toBeCloseTo(landing.y, 9);
    expect(thrown.flightSeconds).toBeCloseTo(flightSteps / 60, 12);
    expect(states[1]!.player.stones).toBe(1);
    // The impact comes `flightSteps` steps after the throw step, not earlier.
    expect(stepsWith(events, 'stoneImpact')).toEqual([flightSteps]);
    expect(events[flightSteps]).toContainEqual({ kind: 'stoneImpact', position: thrown.landing });
  });

  it('adds no noise when thrown or when it lands', () => {
    const frames = [frame({ clap: true, throw: true }), ...repeat(frame(), 40)];
    const { states, events } = run(start(), frames);
    expect(states[1]!.player.noise).toBe(0.35);
    const impact = stepsWith(events, 'stoneImpact')[0]!;
    const before = states[impact]!.player.noise;
    expect(before).toBeGreaterThan(0);
    expect(states[impact + 1]!.player.noise).toBe(Math.max(0, before - 0.15 * STEP_SECONDS));
  });

  it('denies a throw without stones, announcing it only the first time', () => {
    const { states, events } = run(start((l) => { l.stones = 1; }), repeat(frame({ throw: true }), 3));
    expect(kinds(events[0]!)).toEqual(['throw']);
    expect(events[1]).toEqual([{ kind: 'throwDenied', first: true }]);
    expect(events[2]).toEqual([{ kind: 'throwDenied', first: false }]);
    expect(states[3]!.player.stones).toBe(0);
  });
});

describe('key', () => {
  it.each([
    [0.59, true],
    [0.61, false],
  ])('at %s m is taken (%s) and wakes dormant wraiths in the same step', (gap, taken) => {
    const s0 = start((l) => {
      l.player.position = { x: 8 + gap, y: 2 };
      l.wraiths = [guard('sleeper', 3, 8, { activate: 'key' })];
    });
    const { states, events } = run(s0, [frame()]);
    expect(states[1]!.player.hasKey).toBe(taken);
    expect(events[0]).toEqual(taken
      ? [{ kind: 'key', position: { x: 8, y: 2 } }, { kind: 'wraithMode', id: 'sleeper', from: 'dormant', to: 'patrol' }]
      : []);
    expect(states[1]!.wraiths[0]!.mode).toBe(taken ? 'patrol' : 'dormant');
  });
});

describe('door', () => {
  it('gives the locked feedback at most once every 180 steps', () => {
    const { events } = run(start((l) => { l.player.position = { x: 13.2, y: 5 }; }), repeat(frame(), 361));
    expect(stepsWith(events, 'doorLocked')).toEqual([0, 180, 360]);
  });

  it('opens 72 steps after it starts, then the active scene and nav grid are rebuilt without the door wall', () => {
    const s0 = start((l) => {
      l.player.position = { x: 13.2, y: 5 };
      l.key.position = { x: 13.2, y: 5.4 };
      l.wraiths = [guard('far', 3, 3)];
    });
    const levelScene = structuredClone(s0.level.scene);
    const { states, events } = run(s0, repeat(frame(), 73));
    expect(kinds(events[0]!)).toEqual(['key', 'doorOpening']);
    // The door sound joins the step's sounds after the presence.
    expect(states[1]!.lastHearing.map((r) => r.sound)).toEqual([
      { kind: 'presence', position: { x: 13.2, y: 5 }, loudness: 0 },
      { kind: 'door', position: { x: 14, y: 5 }, loudness: 0.3 },
    ]);
    expect(stepsWith(events, 'doorOpen')).toEqual([72]);
    expect(states[72]!.scene).toBe(s0.level.scene);
    expect(states[72]!.door.state).toBe('opening');

    const open = states[73]!;
    expect(open.door.state).toBe('open');
    expect(open.scene).not.toBe(s0.level.scene);
    expect(open.scene.walls.map((w) => w.id)).toEqual(['w-n', 'w-e', 'w-s', 'w-w', 'w-part-n', 'w-part-s']);
    expect(open.level.scene).toEqual(levelScene);
    expect(open.nav).not.toBe(states[72]!.nav);
    expect(open.nav).toEqual(buildNavGrid(sceneWithoutWall(levelScene, 'door'), 0.35));
  });

  it('lets a player with the key walk through the opened door to the exit and win', () => {
    const s0 = start((l) => {
      l.player.position = { x: 13.2, y: 5 };
      l.key.position = { x: 13.2, y: 5.4 };
    });
    const { states, events } = run(s0, [...repeat(frame(), 73), ...repeat(frame({ forward: 1 }), 200)]);
    const end = states.findIndex((s) => s.outcome !== 'playing');
    const last = states[end]!;
    expect(last.outcome).toBe('won');
    expect(Math.hypot(last.player.position.x - 17, last.player.position.y - 5)).toBeLessThanOrEqual(1);
    expect(last.endedAtTick).toBe(last.tick);
    expect(events[end - 1]).toContainEqual({ kind: 'won', seconds: last.tick / 60 });
  });
});

/** The lab level with the player at the exit, as a state edited by hand. */
function atExit(hasKey: boolean, doorOpen: boolean, position = { x: 17, y: 5 }, wraiths: WraithJson[] = []): SimState {
  const s = start((l) => {
    l.player.position = position;
    l.wraiths = wraiths;
  });
  const scene = doorOpen ? sceneWithoutWall(s.scene, 'door') : s.scene;
  return {
    ...s,
    scene,
    nav: doorOpen ? buildNavGrid(scene, 0.35) : s.nav,
    door: { state: doorOpen ? 'open' : 'closed', remainingSteps: 0 },
    player: { ...s.player, hasKey },
  };
}

describe('outcome', () => {
  it.each([
    ['the key, an open door, and the exit radius', 'won', true, true, { x: 17, y: 5 }],
    ['no key', 'playing', false, true, { x: 17, y: 5 }],
    ['a closed door', 'playing', true, false, { x: 17, y: 5 }],
    ['the player 1.5 m from the exit', 'playing', true, true, { x: 15.5, y: 5 }],
  ] as const)('with %s is %s', (_, outcome, hasKey, doorOpen, position) => {
    const { states } = run(atExit(hasKey, doorOpen, { ...position }), [frame()]);
    expect(states[1]!.outcome).toBe(outcome);
  });

  it('is won, not lost, when a step both wins and is caught', () => {
    const caught = [guard('catcher', 17.5, 5)];
    expect(run(atExit(true, true, { x: 17, y: 5 }, caught), [frame()]).states[1]!.outcome).toBe('won');
    expect(run(atExit(false, true, { x: 17, y: 5 }, caught), [frame()]).states[1]!.outcome).toBe('lost');
  });

  it.each([
    ['an active wraith 0.59 m away with no wall', 'lost', 0.59, 'start'],
    ['an active wraith 0.61 m away', 'playing', 0.61, 'start'],
    ['a dormant wraith 0.59 m away', 'playing', 0.59, 'key'],
  ] as const)('with %s is %s', (_, outcome, gap, activate) => {
    const { states, events } = run(start((l) => {
      l.player.position = { x: 10, y: 5 };
      l.wraiths = [guard('stalker', 10 + gap, 5, { activate })];
    }), [frame()]);
    expect(states[1]!.outcome).toBe(outcome);
    if (outcome === 'lost') {
      expect(events[0]).toContainEqual({ kind: 'lost', wraithId: 'stalker', seconds: 1 / 60 });
      expect(states[1]!.endedAtTick).toBe(1);
    }
  });

  it('is not lost to a wraith 0.59 m away through a wall', () => {
    // Valid movers on opposite sides of a wall are never this close, so the state is built by hand.
    const s = start((l) => {
      l.player.position = { x: 10, y: 5 };
      l.wraiths = [guard('stalker', 10.59, 5)];
    });
    const thin = wallJson('thin', 10.3, 4.5, 10.3, 5.5);
    const walled: SimState = { ...s, scene: { ...s.scene, walls: [...s.scene.walls, thin] } };
    const { states } = run(walled, [frame()]);
    expect(states[1]!.wraiths[0]!.position).toEqual({ x: 10.59, y: 5 });
    expect(states[1]!.outcome).toBe('playing');
  });
});

describe('lastHearing', () => {
  it('lists every active wraith with every sound of the step, in level and collection order', () => {
    const level: Level = labLevel((l) => {
      l.wraiths = [guard('a', 3, 8), guard('asleep', 5, 8, { activate: 'key' }), guard('c', 11, 8)];
    });
    const { states, events } = run(createInitialState(level, 0), [frame({ throw: true }), ...repeat(frame(), 40)]);
    const impact = stepsWith(events, 'stoneImpact')[0]!;
    const landing = { x: 10, y: 5 };
    const listed = (s: SimState) => s.lastHearing.map((r) => [r.wraithId, r.sound.kind, r.sound.position, r.sound.loudness]);
    const presence = ['presence', { x: 2, y: 5 }, 0] as const;
    expect(listed(states[impact]!)).toEqual([['a', ...presence], ['c', ...presence]]);
    const at = listed(states[impact + 1]!);
    expect(at).toHaveLength(4);
    expect(at[0]).toEqual(['a', ...presence]);
    expect(at[1]!.slice(0, 2)).toEqual(['a', 'impact']);
    expect(at[1]![3]).toBe(0.4);
    expect(at[2]).toEqual(['c', ...presence]);
    expect(at[3]!.slice(0, 2)).toEqual(['c', 'impact']);
    for (const r of [at[1]!, at[3]!]) {
      const p = r[2] as { x: number; y: number };
      expect(p.x).toBeCloseTo(landing.x, 9);
      expect(p.y).toBeCloseTo(landing.y, 9);
    }
  });
});
