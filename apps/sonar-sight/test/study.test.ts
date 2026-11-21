import { describe, expect, test } from 'vitest';
import { spatialize, wallsBetween } from '@jltnoorg/echocore';
import type { Emitter, Listener, Scene, Vec2, Wall } from '@jltnoorg/echocore';
import clinicText from '../src/buildings/clinic-lobby.echocore.json?raw';
import subwayText from '../src/buildings/subway-concourse.echocore.json?raw';
import { createBuilding } from '../src/building.js';
import type { Building } from '../src/building.js';
import { BEACON_TUNING } from '../src/config.js';
import { parseBuildingText } from '../src/import.js';
import { createExplorer, listenerOf, turn } from '../src/motion.js';
import { compassAngle, faceSteps, isAtPlace, landmarkSound, placeRows, placesClockwise, stepCursor } from '../src/study.js';
import type { SoundId } from '../src/synth/recipes.js';
import type { VariantPicker } from '../src/variants.js';
import { landmarkWords, nearestLandmarks, whereAmI } from '../src/where-am-i.js';
// The study contract (R17, design "Study: browsing and facing places"). Expected values are derived from the
// sample tables and from plain geometry, not from the code under test. If one fails, raise it with the owner.
const NORTH = -Math.PI / 2;
const DEGREES = Math.PI / 180;
function sample(text: string, name: string): Building {
  const result = parseBuildingText(text, name, 1);
  if (!result.ok) throw new Error(`${name} does not load: ${result.problems.join(' | ')}`);
  return result.building;
}
const clinic = sample(clinicText, 'Clinic lobby');
const subway = sample(subwayText, 'Subway concourse');
const at = (id: string, x: number, y: number, tags: string[] = []): Emitter => ({ id, position: { x, y }, tags });
function building(emitters: readonly Emitter[], walls: readonly Wall[] = []): Building {
  const scene: Scene = { version: 1, bounds: { width: 20, height: 20 }, walls, emitters };
  return createBuilding(scene, 'Test building', 1);
}
const center: Listener = { position: { x: 10, y: 10 }, heading: NORTH };
/** The point `meters` away at `bearingDegrees` from the listener's facing (positive is to the right). */
function pointAt(listener: Listener, bearingDegrees: number, meters = 10): Vec2 {
  const angle = listener.heading + bearingDegrees * DEGREES;
  return { x: listener.position.x + meters * Math.cos(angle), y: listener.position.y + meters * Math.sin(angle) };
}
/** A picker that records which sound was asked for and applies no randomization. */
function recordingPicker(): VariantPicker & { readonly asked: SoundId[] } {
  const asked: SoundId[] = [];
  return {
    asked,
    next(sound) {
      asked.push(sound);
      return { variant: 0, pitchFactor: 1, levelFactor: 1 };
    },
  };
}
const idOf = (landmark: { readonly emitterId: string } | null): string | null => landmark?.emitterId ?? null;
const names = (landmarks: readonly { readonly name: string }[]): string[] => landmarks.map((l) => l.name);
// Clockwise from north around (4.5, 9), with the compass angles of the design's example row.
const CLINIC_ORDER: readonly (readonly [id: string, name: string, degrees: number])[] = [
  ['reception', 'Reception desk', 72.3],
  ['consulting', 'Consulting rooms', 72.6],
  ['stairs', 'Stairs down', 111.5],
  ['exit-main', 'Main entrance', 138.6],
  ['waiting', 'Waiting area', 200.6],
  ['restrooms', 'Restrooms', 342.9],
];
const clinicStart = clinic.start;
const clinicStartEast = listenerOf(turn(createExplorer(clinic), 18));
describe('compassAngle', () => {
  test('north is 0 and the angle grows clockwise, whatever the origin', () => {
    const from = { x: 5, y: 5 };
    expect(compassAngle(from, { x: 5, y: 0 })).toBeCloseTo(0, 12);
    expect(compassAngle(from, { x: 10, y: 5 })).toBeCloseTo(Math.PI / 2, 12);
    expect(compassAngle(from, { x: 5, y: 10 })).toBeCloseTo(Math.PI, 12);
    expect(compassAngle(from, { x: 0, y: 5 })).toBeCloseTo((3 * Math.PI) / 2, 12);
  });
  // atan2 plus PI / 2 is -4.4e-16 here, and adding 2 * PI to that rounds to exactly 2 * PI.
  test('a point a hair west of north gives 0, never 2 * PI', () => {
    const angle = compassAngle({ x: 0, y: 0 }, { x: -3e-16, y: -1 });
    expect(angle).toBe(0);
  });
});
describe('placesClockwise', () => {
  test('Clinic lobby start: the design order, with the design compass angles (within 0.1 degree)', () => {
    const rows = placesClockwise(clinic, clinicStart.position);
    expect(rows.map((l) => l.emitterId)).toEqual(CLINIC_ORDER.map(([id]) => id));
    rows.forEach((landmark, i) => {
      const degrees = (compassAngle(clinicStart.position, landmark.position) * 180) / Math.PI;
      expect(Math.abs(degrees - CLINIC_ORDER[i]![2]), landmark.name).toBeLessThan(0.1);
    });
  });
  // Names sort against file order, so only the index can produce the twins' order.
  test('ties on the compass angle go to the nearer place, then to file order', () => {
    const b = building([
      at('far', 10, 2, ['label:Far north']),
      at('near', 10, 6, ['label:Near north']),
      at('twin-1', 14, 10, ['label:Zulu']),
      at('twin-2', 14, 10, ['label:Alpha']),
    ]);
    expect(names(placesClockwise(b, center.position))).toEqual(['Near north', 'Far north', 'Zulu', 'Alpha']);
  });
  test('a building without landmarks has no places', () => {
    expect(placesClockwise(building([]), center.position)).toEqual([]);
  });
});
describe('stepCursor', () => {
  test('with no cursor, . chooses the first place clockwise from the front and , the first counterclockwise', () => {
    expect(idOf(stepCursor(clinic, clinicStart, null, 1))).toBe('reception');
    expect(idOf(stepCursor(clinic, clinicStart, null, -1))).toBe('restrooms');
  });
  // Facing east (compass 90), the next place clockwise is the stairs at 111.5, the previous is the consulting rooms.
  test('with no cursor, the choice depends on where the listener faces', () => {
    expect(idOf(stepCursor(clinic, clinicStartEast, null, 1))).toBe('stairs');
    expect(idOf(stepCursor(clinic, clinicStartEast, null, -1))).toBe('consulting');
  });
  test('with a cursor, . and , move to the neighbors in the clockwise order', () => {
    expect(idOf(stepCursor(clinic, clinicStart, 'stairs', 1))).toBe('exit-main');
    expect(idOf(stepCursor(clinic, clinicStart, 'stairs', -1))).toBe('consulting');
  });
  test('wraps around in both directions', () => {
    expect(idOf(stepCursor(clinic, clinicStart, 'restrooms', 1))).toBe('reception');
    expect(idOf(stepCursor(clinic, clinicStart, 'reception', -1))).toBe('restrooms');
  });
  // Turning moves the front, never the cycle (R17.2): the same cursor gives the same neighbor at every heading.
  test('turning 90 degrees leaves the cycle unchanged', () => {
    for (const [id] of CLINIC_ORDER) {
      for (const direction of [1, -1] as const) {
        expect(idOf(stepCursor(clinic, clinicStartEast, id, direction)), `${id} ${direction}`).toBe(
          idOf(stepCursor(clinic, clinicStart, id, direction)),
        );
      }
    }
  });
  test('an unknown cursor id acts like no cursor', () => {
    for (const listener of [clinicStart, clinicStartEast]) {
      for (const direction of [1, -1] as const) {
        expect(idOf(stepCursor(clinic, listener, 'no-such-place', direction))).toBe(
          idOf(stepCursor(clinic, listener, null, direction)),
        );
      }
    }
  });
  test('a building without landmarks gives null', () => {
    const empty = building([]);
    for (const cursor of [null, 'anything']) {
      for (const direction of [1, -1] as const) expect(stepCursor(empty, center, cursor, direction)).toBeNull();
    }
  });
});
describe('faceSteps', () => {
  const headings = [NORTH, 0.7];
  // Relative bearings in degrees and the 5-degree steps that bring the point ahead (nearest multiple of 5).
  const table: readonly (readonly [bearing: number, steps: number])[] = [
    [0, 0], [2, 0], [-2, 0], [3, 1], [-3, -1], [90, 18], [-90, -18], [172, 34], [173, 35], [-173, -35],
  ];
  describe.each(headings)('heading %d', (heading) => {
    const listener: Listener = { position: { x: 10, y: 10 }, heading };
    test.each(table)('a point %d degrees off the front takes %d steps', (bearing, steps) => {
      expect(faceSteps(listener, pointAt(listener, bearing))).toBe(steps);
    });
  });
  test('a point straight behind takes 36 steps', () => {
    expect(faceSteps(center, { x: 10, y: 15 })).toBe(36);
  });
  // The bearing of a point on top of the listener means nothing, so the user is told they are there instead.
  test('a point at the listener position takes 0 steps', () => {
    expect(faceSteps(center, center.position)).toBe(0);
  });
  test('closer than 1 cm takes 0 steps; 2 cm behind still takes 36', () => {
    expect(faceSteps(center, { x: 10, y: 10.005 })).toBe(0);
    expect(faceSteps(center, { x: 10, y: 10.02 })).toBe(36);
  });
});
describe('placeRows', () => {
  const rows = placeRows(clinic, clinicStart, 'consulting');
  test('lists every place in clockwise order and marks exactly the cursor row current', () => {
    expect(names(rows.map((r) => r.landmark))).toEqual(CLINIC_ORDER.map(([, name]) => name));
    expect(rows.filter((r) => r.current).map((r) => r.landmark.emitterId)).toEqual(['consulting']);
  });
  test('marks no row current for no cursor or an unknown cursor', () => {
    expect(placeRows(clinic, clinicStart, null).some((r) => r.current)).toBe(false);
    expect(placeRows(clinic, clinicStart, 'no-such-place').some((r) => r.current)).toBe(false);
  });
  test('badges name the kind and label silent landmarks PLACE', () => {
    const badge = (id: string): string | undefined => rows.find((r) => r.landmark.emitterId === id)?.kindLabel;
    expect(badge('exit-main')).toBe('EXIT');
    expect(badge('stairs')).toBe('HAZARD');
    for (const id of ['reception', 'waiting', 'restrooms', 'consulting']) expect(badge(id), id).toBe('PLACE');
    const escalator = placeRows(subway, subway.start, null).find((r) => r.landmark.emitterId === 'escalator-1');
    expect(escalator?.kindLabel).toBe('ESCALATOR');
  });
  // The words after the name are the ones "where am I" speaks (R17.7), checked against the design's text.
  test('words for the three places that "where am I" names equal its words after the name', () => {
    const spoken = whereAmI(clinic, clinicStart);
    const words = new Map(rows.map((r) => [r.landmark.name, r.words]));
    expect(words.get('Waiting area')).toBe('4 meters, behind left');
    expect(words.get('Restrooms')).toBe('7 meters, ahead left, through a wall');
    expect(words.get('Main entrance')).toBe('11 meters, behind right');
    for (const landmark of nearestLandmarks(clinic, clinicStart)) {
      expect(spoken).toContain(`${landmark.name}, ${words.get(landmark.name)}.`);
    }
  });
  // The line from (4.5, 9) to (20.5, 4) crosses the desk's south and east walls and the corridor wall.
  test('words count every wall between the listener and a place that "where am I" does not name', () => {
    expect(rows.find((r) => r.landmark.emitterId === 'consulting')?.words).toBe('17 meters, right, through 3 walls');
  });
  test('every row says what landmarkWords says for its landmark', () => {
    for (const row of rows) expect(row.words, row.landmark.name).toBe(landmarkWords(clinic, clinicStart, row.landmark));
  });
  // R17.7: the words are rewritten after every turn, while the order stays.
  test('turning rewrites the words and keeps the order', () => {
    const turned = placeRows(clinic, clinicStartEast, 'consulting');
    expect(turned.map((r) => r.landmark.emitterId)).toEqual(rows.map((r) => r.landmark.emitterId));
    const waiting = (list: typeof rows): string | undefined => list.find((r) => r.landmark.emitterId === 'waiting')?.words;
    expect(waiting(rows)).toBe('4 meters, behind left');
    expect(waiting(turned)).toBe('4 meters, right');
  });
  test('a building without landmarks has no rows', () => {
    expect(placeRows(building([]), center, null)).toEqual([]);
  });
});
describe('landmarkSound', () => {
  // [building, emitter id, expected sound, expected playback-rate factor]: the kind's transposition for a beacon.
  const cases: readonly (readonly [string, Building, string, SoundId, number])[] = [
    ['exit', subway, 'exit-a', 'beaconEnter', 1],
    ['escalator', subway, 'escalator-1', 'beaconEnter', 0.5],
    ['hazard', subway, 'stairwell', 'beaconEnter', 0.75],
    ['silent landmark', subway, 'help-point', 'landmark', 1],
    ['silent landmark of the Clinic lobby', clinic, 'reception', 'landmark', 1],
  ];
  test.each(cases)('%s: asks for the right sound, from the place, with the kind transposition', (_kind, b, id, sound, transpose) => {
    const landmark = b.landmarks.find((l) => l.emitterId === id)!;
    const picker = recordingPicker();
    const request = landmarkSound(b, b.start, landmark, picker);
    expect(request.sound).toBe(sound);
    expect(picker.asked).toEqual([sound]);
    expect(request.position).toEqual(landmark.position);
    expect(request.cue.pitchRatio).toBe(transpose);
  });
  // "Heard from its true direction through the walls": the cue is the core's spatialization with the beacon tuning.
  test('every Clinic lobby place sounds from its true direction with the walls between', () => {
    for (const landmark of clinic.landmarks) {
      const walls = wallsBetween(clinic.scene, clinicStart.position, landmark.position);
      const expected = spatialize(clinicStart, landmark.position, walls, BEACON_TUNING);
      const { cue } = landmarkSound(clinic, clinicStart, landmark, recordingPicker());
      expect({ distance: cue.distance, bearing: cue.bearing, pan: cue.pan, lowpassHz: cue.lowpassHz }, landmark.name).toEqual({
        distance: expected.distance,
        bearing: expected.bearing,
        pan: expected.pan,
        lowpassHz: expected.lowpassHz,
      });
    }
  });
  test('a wall between the listener and the place lowers the cutoff', () => {
    const wall: Wall = { id: 'wall', a: { x: 8, y: 6 }, b: { x: 12, y: 6 } };
    const place = at('shelf', 10, 2);
    const clear = landmarkSound(building([place]), center, building([place]).landmarks[0]!, recordingPicker());
    const walled = building([place], [wall]);
    const muffled = landmarkSound(walled, center, walled.landmarks[0]!, recordingPicker());
    expect(muffled.cue.lowpassHz).toBeLessThan(clear.cue.lowpassHz);
  });
});

// R17 and the design's "Study" section: `isAtPlace` is the one definition of "the listener stands on the point",
// which is true strictly below 0.01 m. The limit is written as a literal here, not imported, so a changed constant
// is noticed.
describe('isAtPlace', () => {
  // Offsets from a listener at the origin are exact in floating point, so the 0.01 m case tests the "below" rule
  // and not rounding in `10.01 - 10`.
  const origin: Vec2 = { x: 0, y: 0 };
  const AT_PLACE_LIMIT = 0.01;
  const directions: readonly (readonly [name: string, dx: number, dy: number])[] = [
    ['east', 1, 0],
    ['north', 0, -1],
    ['west', -1, 0],
    ['south', 0, 1],
  ];
  describe.each([NORTH, 0.7])('heading %d', (heading) => {
    const listener: Listener = { position: origin, heading };
    test('is true at the listener position', () => {
      expect(isAtPlace(listener, { x: 0, y: 0 })).toBe(true);
    });
    test.each(directions)('%s: true at 0.005 m, false at exactly 0.01 m and at 0.02 m', (_name, dx, dy) => {
      const at = (meters: number): Vec2 => ({ x: dx * meters, y: dy * meters });
      expect(isAtPlace(listener, at(0.005))).toBe(true);
      expect(isAtPlace(listener, at(AT_PLACE_LIMIT))).toBe(false);
      expect(isAtPlace(listener, at(0.02))).toBe(false);
    });
  });
  test('a listener away from the origin gets the same answers at 0.005 m and 0.02 m', () => {
    expect(isAtPlace(center, { x: 10.005, y: 10 })).toBe(true);
    expect(isAtPlace(center, { x: 10, y: 9.995 })).toBe(true);
    expect(isAtPlace(center, { x: 10.02, y: 10 })).toBe(false);
    expect(isAtPlace(center, { x: 10, y: 9.98 })).toBe(false);
  });
  // faceSteps takes its 0 case from isAtPlace, so the two cannot disagree about where "at the place" ends.
  test('whenever it is true, faceSteps is 0', () => {
    const points: readonly Vec2[] = [center.position, { x: 10.005, y: 10 }, { x: 10, y: 10.005 }, { x: 9.995, y: 10 }, { x: 10, y: 9.995 }, { x: 10.003, y: 10.003 }];
    for (const point of points) {
      expect(isAtPlace(center, point), `${point.x}, ${point.y}`).toBe(true);
      expect(faceSteps(center, point), `${point.x}, ${point.y}`).toBe(0);
    }
  });
});