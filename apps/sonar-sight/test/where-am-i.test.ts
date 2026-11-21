import { describe, expect, test } from 'vitest';
import type { Emitter, Listener, Scene, Wall } from '@jltnoorg/echocore';
import clinicText from '../src/buildings/clinic-lobby.echocore.json?raw';
import subwayText from '../src/buildings/subway-concourse.echocore.json?raw';
import { createBuilding } from '../src/building.js';
import type { Building } from '../src/building.js';
import { parseBuildingText } from '../src/import.js';
import { landmarkPhrase, landmarkWords, nearestLandmarks, whereAmI } from '../src/where-am-i.js';

const NORTH = -Math.PI / 2;

function sample(text: string, name: string): Building {
  const result = parseBuildingText(text, name, 1);
  if (!result.ok) throw new Error(`${name} does not load: ${result.problems.join(' | ')}`);
  return result.building;
}

const at = (id: string, x: number, y: number, tags: string[] = []): Emitter => ({ id, position: { x, y }, tags });

function building(emitters: readonly Emitter[], walls: readonly Wall[] = []): Building {
  const scene: Scene = { version: 1, bounds: { width: 20, height: 20 }, walls, emitters };
  return createBuilding(scene, 'Test building', 1);
}

const center: Listener = { position: { x: 10, y: 10 }, heading: NORTH };
const ids = (b: Building, listener: Listener): string[] => nearestLandmarks(b, listener).map((l) => l.emitterId);

const CLINIC_TEXT =
  'Facing North, 0 degrees. Wall ahead, 4 meters. Waiting area, 4 meters, behind left. Restrooms, 7 meters, ahead left, through a wall. Main entrance, 11 meters, behind right.';
const SUBWAY_TEXT =
  'Facing East, 90 degrees. Wall ahead, 19 meters. Ticket machines, 9 meters, left. Help point, 9 meters, right. Exit A, 11 meters, behind left.';
describe('whereAmI at the sample starts', () => {
  // Expected texts from the design, checked against the geometry: distances, core bearings, and wall counts.
  // If one fails, raise it with the owner; never edit the expectation to match the code.
  test('Clinic lobby', () => {
    const b = sample(clinicText, 'Clinic lobby');
    expect(whereAmI(b, b.start)).toBe(CLINIC_TEXT);
  });

  test('Subway concourse', () => {
    const b = sample(subwayText, 'Subway concourse');
    expect(whereAmI(b, b.start)).toBe(SUBWAY_TEXT);
  });
});

describe('nearestLandmarks', () => {
  // R10.2: the user should always hear of a way out when the building has one.
  test('replaces the third with the nearest exit when none of the nearest three is an exit', () => {
    const b = building([
      at('a', 10, 8),
      at('exit-far', 10, 18, ['exit']),
      at('b', 13, 10),
      at('c', 10, 14),
      at('exit-near', 4, 10, ['exit']),
    ]);
    expect(ids(b, center)).toEqual(['a', 'b', 'exit-near']);
  });

  test('keeps the nearest three when one of them is an exit', () => {
    const b = building([at('a', 10, 8), at('exit', 13, 10, ['exit']), at('c', 10, 14), at('d', 10, 15)]);
    expect(ids(b, center)).toEqual(['a', 'exit', 'c']);
  });

  test('keeps the nearest three when the building has no exit', () => {
    const b = building([at('d', 10, 15), at('a', 10, 8), at('hazard', 13, 10, ['hazard']), at('c', 10, 14)]);
    expect(ids(b, center)).toEqual(['a', 'hazard', 'c']);
  });

  // Names sort differently from file order, so only the index can produce this result.
  test('breaks distance ties by file order', () => {
    const b = building([
      at('p', 14, 10, ['label:Zebra']),
      at('q', 6, 10, ['label:Apple']),
      at('r', 10, 13, ['label:Kiosk']),
      at('s', 10, 6, ['label:Mango']),
    ]);
    expect(ids(b, center)).toEqual(['r', 'p', 'q']);
  });
});

describe('whereAmI phrases', () => {
  test('counts every wall between the listener and the landmark', () => {
    const b = building(
      [at('vault', 10, 2, ['label:Vault'])],
      [
        { id: 'w1', a: { x: 8, y: 6 }, b: { x: 12, y: 6 } },
        { id: 'w2', a: { x: 8, y: 4 }, b: { x: 12, y: 4 } },
      ],
    );
    expect(whereAmI(b, center)).toBe('Facing North, 0 degrees. Wall ahead, 4 meters. Vault, 8 meters, ahead, through 2 walls.');
  });

  test('a building without landmarks and walls says so', () => {
    expect(whereAmI(building([]), center)).toBe(
      'Facing North, 0 degrees. No wall ahead within 20 meters. No landmarks in this building.',
    );
  });
});
describe('landmarkWords and landmarkPhrase', () => {
  const vault = building(
    [at('vault', 10, 2, ['label:Vault'])],
    [
      { id: 'w1', a: { x: 8, y: 6 }, b: { x: 12, y: 6 } },
      { id: 'w2', a: { x: 8, y: 4 }, b: { x: 12, y: 4 } },
    ],
  );
  test('words are the distance, the direction, and the walls between; the phrase puts the name first', () => {
    const landmark = vault.landmarks[0]!;
    expect(landmarkWords(vault, center, landmark)).toBe('8 meters, ahead, through 2 walls');
    expect(landmarkPhrase(vault, center, landmark)).toBe('Vault, 8 meters, ahead, through 2 walls');
  });
  test('words have no wall part when the line is clear', () => {
    const b = building([at('shelf', 14, 10, ['label:Shelf'])]);
    expect(landmarkWords(b, center, b.landmarks[0]!)).toBe('4 meters, right');
    expect(landmarkPhrase(b, center, b.landmarks[0]!)).toBe('Shelf, 4 meters, right');
  });
  // R17.7 and the design: whereAmI is built from the phrases, and its output does not change.
  test.each([
    ['Clinic lobby', clinicText, CLINIC_TEXT],
    ['Subway concourse', subwayText, SUBWAY_TEXT],
  ])('at the %s start, each landmark phrase of the spoken text is landmarkPhrase followed by a period', (name, text, spoken) => {
    const b = sample(text, name);
    const phrases = nearestLandmarks(b, b.start).map((l) => `${landmarkPhrase(b, b.start, l)}.`).join(' ');
    expect(phrases.length).toBeGreaterThan(0);
    expect(spoken.slice(spoken.length - phrases.length)).toBe(phrases);
  });
});
