import fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { parseScene, serializeScene } from '@jltnoorg/echocore';
import type { Scene } from '@jltnoorg/echocore';
import clinicText from '../src/buildings/clinic-lobby.echocore.json?raw';
import subwayText from '../src/buildings/subway-concourse.echocore.json?raw';
import { createBuilding } from '../src/building.js';
import type { Building } from '../src/building.js';
import { failedImport, importSceneText, sizeProblem } from '../src/import.js';
import type { ImportOutcome } from '../src/import.js';
import { buildingArb, displayTextArb, sceneArb } from './arbitraries.js';

// Sample buildings are built with parseScene and createBuilding, not the import module under test.
function sampleBuilding(name: string, text: string): Building {
  const parsed = parseScene(JSON.parse(text));
  if (!parsed.ok) {
    throw new Error(`The ${name} sample is not a valid scene: ${parsed.errors.map((e) => `${e.path}: ${e.message}`).join('; ')}`);
  }
  return createBuilding(parsed.scene, name, 0);
}

const currentArb: fc.Arbitrary<Building> = fc.oneof(
  fc
    .constantFrom(['Clinic lobby', clinicText] as const, ['Subway concourse', subwayText] as const)
    .map(([name, text]) => sampleBuilding(name, text)),
  buildingArb,
);

const fileNameArb = fc.oneof(fc.constantFrom('plan.echocore.json', 'PLAN.JSON', '.json', 'scene'), displayTextArb(80));
const serialArb = fc.nat();

const rejectedByJsonParse = (text: string): boolean => {
  try {
    JSON.parse(text);
    return false;
  } catch {
    return true;
  }
};

const notJsonTextArb = fc
  .oneof(
    fc.string(),
    fc.string({ unit: 'binary' }),
    fc.constantFrom('', '   ', '{', 'undefined', "{'a': 1}", 'NaN'),
    // Truncated JSON, the most likely real failure (an interrupted save).
    fc.tuple(sceneArb, fc.nat()).map(([scene, cut]) => {
      const text = serializeScene(scene);
      return text.slice(0, cut % text.length);
    }),
  )
  .filter(rejectedByJsonParse);

const rejectedJsonTextArb = fc
  .jsonValue()
  .map((value) => JSON.stringify(value))
  .filter((text) => !parseScene(JSON.parse(text)).ok);

type Violation = 'unknown key' | 'version 2' | 'coordinate outside the bounds' | 'duplicate wall id';
type Doc = Record<string, unknown> & {
  version: number;
  bounds: { width: number; height: number };
  walls: Record<string, unknown>[];
  emitters: Record<string, unknown>[];
  start?: { position: { x: number; y: number } };
};

/** A valid serialized scene with exactly one rule broken, chosen by `pick` where there is a choice. */
function injectViolation(scene: Scene, violation: Violation, pick: number): string {
  const doc = JSON.parse(serializeScene(scene)) as Doc;
  const { width, height } = doc.bounds;
  switch (violation) {
    case 'unknown key': {
      const targets: Record<string, unknown>[] = [doc, doc.bounds, ...doc.walls, ...doc.emitters];
      targets[pick % targets.length]!['extra'] = true;
      break;
    }
    case 'version 2':
      doc.version = 2;
      break;
    case 'coordinate outside the bounds': {
      const points = [
        ...doc.walls.flatMap((w) => [w['a'], w['b']]),
        ...doc.emitters.map((e) => e['position']),
        ...(doc.start === undefined ? [] : [doc.start.position]),
      ] as { x: number; y: number }[];
      if (points.length === 0) {
        doc.emitters.push({ id: 'outside', position: { x: width + 0.5, y: 0 } });
        break;
      }
      const p = points[pick % points.length]!;
      const side = Math.floor(pick / points.length) % 4;
      if (side === 0) p.x = width + 0.5;
      else if (side === 1) p.x = -0.5;
      else if (side === 2) p.y = height + 0.5;
      else p.y = -0.5;
      break;
    }
    case 'duplicate wall id': {
      if (doc.walls.length === 0) {
        const wall = { id: 'w', a: { x: 0, y: 0 }, b: { x: width, y: height } };
        doc.walls.push(wall, { ...wall });
      } else {
        doc.walls.push({ ...doc.walls[pick % doc.walls.length]! });
      }
      break;
    }
  }
  return JSON.stringify(doc);
}

const violatedSceneTextArb = fc
  .tuple(sceneArb, fc.constantFrom<Violation>('unknown key', 'version 2', 'coordinate outside the bounds', 'duplicate wall id'), fc.nat())
  .map(([scene, violation, pick]) => injectViolation(scene, violation, pick));

function expectKept(outcome: ImportOutcome, current: Building): void {
  expect(outcome.ok).toBe(false);
  expect(outcome.building).toBe(current);
  if (!outcome.ok) {
    expect(outcome.problems.length).toBeGreaterThanOrEqual(1);
    expect(outcome.problemCount).toBeGreaterThanOrEqual(1);
  }
}

// sonar-sight Property 5: an invalid import never changes the loaded building
describe('sonar-sight Property 5: an invalid import never changes the loaded building', () => {
  test('sizeProblem refuses every length above 5,242,880 bytes and allows every length up to it', () => {
    const overArb = fc.oneof(
      fc.constantFrom(5_242_881, 1e12),
      fc.integer({ min: 5_242_881, max: 2 ** 31 - 1 }),
      fc.double({ min: 5_242_881, max: 1e12, noNaN: true }).map(Math.floor),
    );
    fc.assert(
      fc.property(currentArb, fileNameArb, overArb, (current, name, byteLength) => {
        const problem = sizeProblem(name, byteLength);
        expect(typeof problem).toBe('string');
        expect(problem).not.toBe('');
        // The size refusal reaches the user through failedImport, which must keep `current` too.
        expectKept(failedImport(current, name, [problem as string]), current);
      }),
    );
    const allowedArb = fc.oneof(fc.constantFrom(0, 5_242_880), fc.integer({ min: 0, max: 5_242_880 }));
    fc.assert(
      fc.property(fileNameArb, allowedArb, (name, byteLength) => {
        expect(sizeProblem(name, byteLength)).toBeNull();
      }),
    );
  });

  test('text that JSON.parse rejects keeps the current building', () => {
    fc.assert(
      fc.property(currentArb, fileNameArb, notJsonTextArb, serialArb, (current, name, text, serial) => {
        expectKept(importSceneText(current, name, text, serial), current);
      }),
    );
  });

  test('JSON that parseScene rejects keeps the current building', () => {
    fc.assert(
      fc.property(currentArb, fileNameArb, rejectedJsonTextArb, serialArb, (current, name, text, serial) => {
        expectKept(importSceneText(current, name, text, serial), current);
      }),
    );
  });

  test('a valid scene with one injected violation keeps the current building', () => {
    fc.assert(
      fc.property(currentArb, fileNameArb, violatedSceneTextArb, serialArb, (current, name, text, serial) => {
        // Guards the generator: the injected violation must really be invalid.
        expect(parseScene(JSON.parse(text)).ok).toBe(false);
        expectKept(importSceneText(current, name, text, serial), current);
      }),
    );
  });

  test('every valid serialized scene imports as the parsed scene', () => {
    fc.assert(
      fc.property(currentArb, fileNameArb, sceneArb, serialArb, (current, name, scene, serial) => {
        const text = serializeScene(scene);
        const outcome = importSceneText(current, name, text, serial);
        const expected = parseScene(JSON.parse(text));
        expect(expected.ok).toBe(true);
        expect(outcome.ok).toBe(true);
        if (outcome.ok && expected.ok) expect(outcome.building.scene).toStrictEqual(expected.scene);
      }),
    );
  });
});
