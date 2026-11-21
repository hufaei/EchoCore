import { describe, expect, test } from 'vitest';
import { serializeScene } from '@jltnoorg/echocore';
import type { Emitter, Listener, Vec2, Wall } from '@jltnoorg/echocore';
import clinicText from '../src/buildings/clinic-lobby.echocore.json?raw';
import subwayText from '../src/buildings/subway-concourse.echocore.json?raw';
import type { Kind } from '../src/tags.js';
import type { Building } from '../src/building.js';
import { parseBuildingText } from '../src/import.js';
import { createExplorer, step, turn } from '../src/motion.js';
import type { Explorer } from '../src/motion.js';

// Expected content transcribed from the design's "Sample buildings" tables, in table order.
// The where-am-i texts (group 5) and the blind-test task depend on these exact layouts.

type Row = readonly [id: string, a: readonly [number, number], b: readonly [number, number]];
const walls = (rows: readonly Row[]): Wall[] => rows.map(([id, [ax, ay], [bx, by]]) => ({ id, a: { x: ax, y: ay }, b: { x: bx, y: by } }));
const emitter = (id: string, x: number, y: number, tags: string[]): Emitter => ({ id, position: { x, y }, tags });

interface Sample {
  readonly name: string;
  readonly text: string;
  readonly bounds: { readonly width: number; readonly height: number };
  readonly walls: readonly Wall[];
  readonly emitters: readonly Emitter[];
  readonly kinds: readonly (Kind | null)[];
  readonly names: readonly string[];
  readonly start: Listener;
}

const CLINIC: Sample = {
  name: 'Clinic lobby',
  text: clinicText,
  bounds: { width: 24, height: 18 },
  walls: walls([
    ['w-north', [0, 0], [24, 0]],
    ['w-east', [24, 0], [24, 18]],
    ['w-south', [24, 18], [0, 18]],
    ['w-west', [0, 18], [0, 0]],
    ['w-rest-east', [5, 0], [5, 3.5]],
    ['w-rest-south', [0, 5], [5, 5]],
    ['w-desk-n', [9, 5], [15, 5]],
    ['w-desk-e', [15, 5], [15, 6]],
    ['w-desk-s', [15, 6], [9, 6]],
    ['w-desk-w', [9, 6], [9, 5]],
    ['w-corr-north', [17, 0], [17, 7]],
    ['w-corr-south', [17, 10], [17, 18]],
    ['w-rail', [19.5, 14], [22.5, 14]],
    ['w-pillar1-n', [8.2, 9.2], [8.8, 9.2]],
    ['w-pillar1-e', [8.8, 9.2], [8.8, 9.8]],
    ['w-pillar1-s', [8.8, 9.8], [8.2, 9.8]],
    ['w-pillar1-w', [8.2, 9.8], [8.2, 9.2]],
    ['w-pillar2-n', [15.2, 9.2], [15.8, 9.2]],
    ['w-pillar2-e', [15.8, 9.2], [15.8, 9.8]],
    ['w-pillar2-s', [15.8, 9.8], [15.2, 9.8]],
    ['w-pillar2-w', [15.2, 9.8], [15.2, 9.2]],
  ]),
  emitters: [
    emitter('exit-main', 12, 17.5, ['exit', 'label:Main entrance']),
    emitter('stairs', 21, 15.5, ['hazard', 'label:Stairs down']),
    emitter('reception', 12, 6.6, ['label:Reception desk']),
    emitter('waiting', 3, 13, ['label:Waiting area']),
    emitter('restrooms', 2.5, 2.5, ['label:Restrooms']),
    emitter('consulting', 20.5, 4, ['label:Consulting rooms']),
  ],
  kinds: ['exit', 'hazard', null, null, null, null],
  names: ['Main entrance', 'Stairs down', 'Reception desk', 'Waiting area', 'Restrooms', 'Consulting rooms'],
  start: { position: { x: 4.5, y: 9 }, heading: -Math.PI / 2 },
};

const SUBWAY: Sample = {
  name: 'Subway concourse',
  text: subwayText,
  bounds: { width: 40, height: 20 },
  walls: walls([
    ['w-north', [0, 0], [40, 0]],
    ['w-east', [40, 0], [40, 20]],
    ['w-south', [40, 20], [0, 20]],
    ['w-west', [0, 20], [0, 0]],
    ['w-gate-1', [20, 0], [20, 6]],
    ['w-gate-2', [20, 8], [20, 9]],
    ['w-gate-3', [20, 11], [20, 12]],
    ['w-gate-4', [20, 14], [20, 20]],
    ['w-esc1-n', [30, 2.5], [38, 2.5]],
    ['w-esc1-e', [38, 2.5], [38, 5.5]],
    ['w-esc1-s', [38, 5.5], [30, 5.5]],
    ['w-esc2-n', [30, 14.5], [38, 14.5]],
    ['w-esc2-e', [38, 14.5], [38, 17.5]],
    ['w-esc2-s', [38, 17.5], [30, 17.5]],
    ['w-stair-n', [25, 9], [28, 9]],
    ['w-stair-e', [28, 9], [28, 11]],
    ['w-stair-s', [28, 11], [25, 11]],
    ['w-tickets-w', [10, 0], [10, 1]],
    ['w-tickets-s', [10, 1], [14, 1]],
    ['w-tickets-e', [14, 1], [14, 0]],
  ]),
  emitters: [
    emitter('exit-a', 3, 0.5, ['exit', 'label:Exit A']),
    emitter('exit-b', 3, 19.5, ['exit', 'label:Exit B']),
    emitter('escalator-1', 31, 4, ['escalator', 'label:Escalator to platform 1']),
    emitter('escalator-2', 31, 16, ['escalator', 'label:Escalator to platform 2']),
    emitter('stairwell', 25.5, 10, ['hazard', 'label:Open stairwell']),
    emitter('tickets', 12, 1.5, ['label:Ticket machines']),
    emitter('gates', 19.5, 10, ['label:Ticket gates']),
    emitter('help-point', 12, 18.5, ['label:Help point']),
  ],
  kinds: ['exit', 'exit', 'escalator', 'escalator', 'hazard', null, null, null],
  names: ['Exit A', 'Exit B', 'Escalator to platform 1', 'Escalator to platform 2', 'Open stairwell', 'Ticket machines', 'Ticket gates', 'Help point'],
  start: { position: { x: 9, y: 10 }, heading: 0 },
};

function distanceToSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function load(sample: Sample): Building {
  const result = parseBuildingText(sample.text, sample.name, 1);
  if (!result.ok) throw new Error(`${sample.name} does not load: ${result.problems.join(' | ')}`);
  return result.building;
}

describe.each([CLINIC, SUBWAY])('$name sample', (sample) => {
  // R3.2: samples go through the same pipeline as imports.
  test('parses through parseBuildingText', () => {
    expect(parseBuildingText(sample.text, sample.name, 1).ok).toBe(true);
  });

  test('is written in the canonical serializeScene form', () => {
    expect(sample.text).toBe(serializeScene(load(sample).scene));
  });

  test('bounds, walls, and emitters match the design tables', () => {
    const { scene } = load(sample);
    expect(scene.bounds).toEqual(sample.bounds);
    expect(scene.walls).toEqual(sample.walls);
    expect(scene.emitters).toEqual(sample.emitters);
  });

  test('landmark names and kinds match the design tables', () => {
    const { landmarks } = load(sample);
    expect(landmarks.map((l) => l.emitterId)).toEqual(sample.emitters.map((e) => e.id));
    expect(landmarks.map((l) => l.name)).toEqual(sample.names);
    expect(landmarks.map((l) => l.kind)).toEqual(sample.kinds);
  });

  test('the name and start match the design', () => {
    const building = load(sample);
    expect(building.name).toBe(sample.name);
    expect(building.scene.meta?.name).toBe(sample.name);
    expect(building.start).toEqual(sample.start);
  });

  // R3.5: public material must not pass a sample off as a real building.
  test('meta.source says the plan is fictional', () => {
    expect(load(sample).scene.meta?.source).toMatch(/fictional/i);
  });

  // A start closer than the body radius would block the first step in some direction.
  test('the start is at least 0.25 m from every wall', () => {
    const { scene, start } = load(sample);
    for (const wall of scene.walls) {
      expect(distanceToSegment(start.position, wall.a, wall.b), wall.id).toBeGreaterThanOrEqual(0.25);
    }
  });

  // R3.1: a landmark the user cannot walk up to makes the preview misleading. If this fails,
  // change the sample layout in the design first, then the JSON; never loosen the test.
  test('every landmark has a point within 1.5 m reachable from the start by axis-aligned steps', () => {
    const building = load(sample);
    // Both starts face an axis, so turns of 0, 18, 36, and 54 steps cover the four axis headings
    // and every reached position lies on the 0.5 m lattice through the start.
    const latticeKey = (e: Explorer): string => `${Math.round(e.position.x * 2)},${Math.round(e.position.y * 2)}`;
    const start = createExplorer(building);
    const seen = new Set([latticeKey(start)]);
    const reached: Explorer[] = [start];
    for (let i = 0; i < reached.length; i++) {
      for (const turnSteps of [0, 18, 36, 54]) {
        const result = step(turn(reached[i]!, turnSteps), 1);
        if (result.outcome !== 'moved') continue;
        const key = latticeKey(result.explorer);
        if (seen.has(key)) continue;
        seen.add(key);
        reached.push(result.explorer);
      }
    }
    const unreachable = building.landmarks
      .filter((l) => !reached.some((e) => Math.hypot(e.position.x - l.position.x, e.position.y - l.position.y) <= 1.5))
      .map((l) => l.name);
    expect(unreachable).toEqual([]);
  });
});
