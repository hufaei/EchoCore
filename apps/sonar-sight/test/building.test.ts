import { describe, expect, test } from 'vitest';
import type { Emitter, Scene, SceneMeta } from '@jltnoorg/echocore';
import { DEFAULT_START_HEADING, createBuilding } from '../src/building.js';

const scene = (parts: { meta?: SceneMeta; emitters?: readonly Emitter[]; start?: Scene['start'] } = {}): Scene => ({
  version: 1,
  bounds: { width: 10, height: 8 },
  walls: [{ id: 'w', a: { x: 0, y: 0 }, b: { x: 10, y: 0 } }],
  emitters: parts.emitters ?? [],
  ...(parts.start === undefined ? {} : { start: parts.start }),
  ...(parts.meta === undefined ? {} : { meta: parts.meta }),
});

describe('createBuilding start', () => {
  // R3.4: a scene without start places the listener at the center facing north (y grows south).
  test('no start gives the bounds center facing north', () => {
    expect(DEFAULT_START_HEADING).toBe(-Math.PI / 2);
    expect(createBuilding(scene(), 'plan', 1).start).toEqual({ position: { x: 5, y: 4 }, heading: -Math.PI / 2 });
  });

  test('a scene start is used as is', () => {
    const start = { position: { x: 2, y: 3 }, heading: 0 };
    expect(createBuilding(scene({ start }), 'plan', 1).start).toEqual(start);
  });
});

describe('createBuilding name', () => {
  // R4.6: meta.name first, then the file name, then a fixed fallback; always cleaned (R4.8).
  test.each<[string, SceneMeta, string, string]>([
    ['meta.name wins over the file name', { name: 'Clinic lobby' }, 'clinic-file', 'Clinic lobby'],
    ['an empty meta.name falls back to the file name', { name: '' }, 'clinic-file', 'clinic-file'],
    ['a meta.name that cleans to empty falls back', { name: ' \u202E\u0000 ' }, 'clinic-file', 'clinic-file'],
    ['an absent meta.name falls back', {}, 'clinic-file', 'clinic-file'],
    ['the fallback name is cleaned', {}, 'Lobby\u202E\nplan', 'Lobby plan'],
    ['both empty give Imported building', { name: '' }, '  ', 'Imported building'],
  ])('%s', (_name, meta, fallbackName, expected) => {
    expect(createBuilding(scene({ meta }), fallbackName, 1).name).toBe(expected);
  });

  test('the name is cut to 60 characters', () => {
    const name = createBuilding(scene({ meta: { name: 'A'.repeat(61) } }), 'plan', 1).name;
    expect(name).toBe(`${'A'.repeat(59)}\u2026`);
  });
});

describe('createBuilding landmarks', () => {
  // Ties in beacon selection and "where am I" are broken by file order, so order and index matter.
  test('one landmark per emitter, in file order with its index', () => {
    const emitters: Emitter[] = [
      { id: 'stairs', position: { x: 7, y: 6 }, tags: ['hazard', 'label:Stairs down'] },
      { id: 'info-desk', position: { x: 1, y: 2 } },
      { id: 'exit-main', position: { x: 5, y: 7.5 }, tags: ['door', 'exit'] },
    ];
    const building = createBuilding(scene({ emitters }), 'plan', 7);
    expect(building.serial).toBe(7);
    expect(building.landmarks).toEqual([
      { emitterId: 'stairs', index: 0, kind: 'hazard', name: 'Stairs down', position: { x: 7, y: 6 } },
      { emitterId: 'info-desk', index: 1, kind: null, name: 'info desk', position: { x: 1, y: 2 } },
      { emitterId: 'exit-main', index: 2, kind: 'exit', name: 'Exit', position: { x: 5, y: 7.5 } },
    ]);
  });

  // R5.3: wall tags have no meaning in v1.
  test('wall tags never make landmarks', () => {
    const tagged: Scene = { ...scene(), walls: [{ id: 'w', a: { x: 0, y: 0 }, b: { x: 10, y: 0 }, tags: ['exit', 'label:Door'] }] };
    expect(createBuilding(tagged, 'plan', 1).landmarks).toEqual([]);
  });
});
