import { describe, expect, test } from 'vitest';
import { parseScene, spatialize } from '@jltnoorg/echocore';
import type { Listener, Scene } from '@jltnoorg/echocore';
import {
  beaconCue,
  beaconTranspose,
  createBeaconDriver,
  loopId,
  loopSoundFor,
  selectBeacons,
  updateBeacons,
} from '../src/beacons.js';
import { createBuilding } from '../src/building.js';
import type { Building } from '../src/building.js';
import { BEACON_TUNING, BUS } from '../src/config.js';
import { composeGain } from '../src/mixer.js';
import { SOUNDS } from '../src/synth/recipes.js';

interface EmitterSpec {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly tags?: readonly string[];
}

type Segment = readonly [ax: number, ay: number, bx: number, by: number];

function sceneOf(emitters: readonly EmitterSpec[], walls: readonly Segment[] = []): Scene {
  const parsed = parseScene({
    format: 'echocore-scene',
    version: 1,
    bounds: { width: 40, height: 20 },
    walls: walls.map(([ax, ay, bx, by], i) => ({ id: `w${i}`, a: { x: ax, y: ay }, b: { x: bx, y: by } })),
    emitters: emitters.map(({ id, x, y, tags }) => ({ id, position: { x, y }, ...(tags ? { tags } : {}) })),
  });
  if (!parsed.ok) throw new Error(`test scene does not parse: ${JSON.stringify(parsed.errors)}`);
  return parsed.scene;
}

const buildingOf = (emitters: readonly EmitterSpec[], walls: readonly Segment[] = [], serial = 1): Building =>
  createBuilding(sceneOf(emitters, walls), 'Beacon test', serial);

/** Loop ids of the named emitters, in the given order. */
const idsOf = (building: Building, emitterIds: readonly string[]): string[] =>
  emitterIds.map((id) => loopId(building, building.landmarks.find((l) => l.emitterId === id)!));

const LISTENER: Listener = { position: { x: 10, y: 10 }, heading: 0 };
/** An exit `d` meters east of the listener. */
const exitAt = (id: string, d: number, tags: readonly string[] = ['exit']): EmitterSpec => ({ id, x: 10 + d, y: 10, tags });

describe('selectBeacons', () => {
  test('the six nearest beacons play, nearest first; the 7th-nearest and silent landmarks do not', () => {
    const building = buildingOf([
      exitAt('d7', 7),
      exitAt('d2', 2, ['hazard']),
      exitAt('silent', 0.5, ['door']),
      exitAt('d5', 5, ['escalator']),
      exitAt('d1', 1),
      exitAt('d6', 6),
      exitAt('d3', 3),
      exitAt('d4', 4),
    ]);
    expect(selectBeacons(building, LISTENER, true)).toEqual(idsOf(building, ['d1', 'd2', 'd3', 'd4', 'd5', 'd6']));
  });

  test('a tie at the cut goes to the earlier landmark in the file', () => {
    // `z-west` and `a-east` are both 6 m away; file order wins, not the id.
    const building = buildingOf([
      { id: 'z-west', x: 4, y: 10, tags: ['exit'] },
      exitAt('d1', 1),
      exitAt('d2', 2),
      exitAt('d3', 3),
      exitAt('d4', 4),
      exitAt('d5', 5),
      exitAt('a-east', 6),
    ]);
    expect(selectBeacons(building, LISTENER, true)).toEqual(idsOf(building, ['d1', 'd2', 'd3', 'd4', 'd5', 'z-west']));
  });

  test('a beacon at exactly 30 m is selected and one at 30.5 m is not', () => {
    const listener: Listener = { position: { x: 1, y: 10 }, heading: 0 };
    const building = buildingOf([
      { id: 'far', x: 31.5, y: 10, tags: ['exit'] },
      { id: 'edge', x: 31, y: 10, tags: ['exit'] },
    ]);
    expect(selectBeacons(building, listener, true)).toEqual(idsOf(building, ['edge']));
  });

  test('beacons off gives no beacons', () => {
    const building = buildingOf([exitAt('d1', 1), exitAt('d2', 2)]);
    expect(selectBeacons(building, LISTENER, false)).toEqual([]);
  });

  // Otherwise a new building's exit-main would resume the old building's fading loop.
  test('two loads of the same file give different loop ids', () => {
    const scene = sceneOf([exitAt('exit-main', 1), exitAt('exit-b', 2)]);
    const first = createBuilding(scene, 'Same file', 1);
    const second = createBuilding(scene, 'Same file', 2);
    expect(loopId(first, first.landmarks[0]!)).not.toBe(loopId(second, second.landmarks[0]!));
    const before = selectBeacons(first, LISTENER, true);
    const after = selectBeacons(second, LISTENER, true);
    expect(before).toHaveLength(2);
    expect(after.filter((id) => before.includes(id))).toEqual([]);
  });
});

describe('updateBeacons', () => {
  test('a releasing beacon desired again resumes instead of starting, and is not stopped later', () => {
    let d = updateBeacons(createBeaconDriver(), 0, ['a']);
    expect(d.actions).toEqual([{ type: 'start', id: 'a' }]);
    d = updateBeacons(d.driver, 1, []);
    expect(d.actions).toEqual([{ type: 'release', id: 'a' }]);
    d = updateBeacons(d.driver, 1.1, ['a']);
    expect(d.actions).toEqual([{ type: 'resume', id: 'a' }]);
    d = updateBeacons(d.driver, 2, ['a']);
    expect(d.actions).toEqual([]);
  });

  test('with the budget full, a new beacon waits until the released loops have stopped', () => {
    const six = ['a', 'b', 'c', 'd', 'e', 'f'];
    let d = updateBeacons(createBeaconDriver(), 0, six);
    expect(d.actions).toEqual(six.map((id) => ({ type: 'start', id })));

    // Releasing loops still count against the budget.
    d = updateBeacons(d.driver, 2, ['g']);
    expect([...d.actions].sort((x, y) => x.id.localeCompare(y.id))).toEqual(six.map((id) => ({ type: 'release', id })));
    d = updateBeacons(d.driver, 2.25, ['g']);
    expect(d.actions).toEqual([]);

    d = updateBeacons(d.driver, 2.5, ['g']);
    const stops = d.actions.filter((a) => a.type === 'stop').map((a) => a.id);
    expect([...stops].sort()).toEqual(six);
    // Stops come first, so the new loop never exceeds the budget even for a moment.
    expect(d.actions.at(-1)).toEqual({ type: 'start', id: 'g' });
    expect(d.actions).toHaveLength(7);
  });
});

describe('beaconCue', () => {
  // The edge cue strength uses spatialGain, so it must not dip while the beacon bus ducks.
  test('spatialGain is the gain from distance and walls alone; the cue adds level, bus, and duck', () => {
    const building = buildingOf([{ id: 'exit', x: 15, y: 10, tags: ['exit'] }], [[12, 5, 12, 15]]);
    const landmark = building.landmarks[0]!;
    const s = spatialize(LISTENER, landmark.position, 1, BEACON_TUNING);
    for (const duck of [1, 0.708, 0]) {
      const result = beaconCue(building, landmark, LISTENER, duck);
      expect(result.position).toEqual(landmark.position);
      expect(result.spatialGain).toBe(s.gain);
      expect(result.cue.lowpassHz).toBe(s.lowpassHz);
      expect(result.cue.gain).toBeCloseTo(composeGain(s.gain, SOUNDS.loopExit.level, BUS.beacon, duck), 12);
    }
  });
});

describe('beacon kinds', () => {
  test('each kind has its own loop and its enter and exit transpose from the sound table', () => {
    expect(loopSoundFor('exit')).toBe('loopExit');
    expect(loopSoundFor('escalator')).toBe('loopEscalator');
    expect(loopSoundFor('hazard')).toBe('loopHazard');
    expect(beaconTranspose('exit')).toBe(1);
    expect(beaconTranspose('escalator')).toBe(0.5);
    expect(beaconTranspose('hazard')).toBe(0.75);
  });
});
