import { describe, expect, test } from 'vitest';
import { normalizeAngle, wallsBetween } from '@jltnoorg/echocore';
import type { Emitter, Listener, Scene, Vec2, Wall } from '@jltnoorg/echocore';
import clinicText from '../src/buildings/clinic-lobby.echocore.json?raw';
import { createBuilding } from '../src/building.js';
import type { Building } from '../src/building.js';
import { parseBuildingText } from '../src/import.js';
import { KEY_BINDINGS } from '../src/keymap.js';
import type { Command } from '../src/keymap.js';
import { answerPractice, answerText, currentTarget, isFinished, isRefusedInPractice, practiceScore, practiceView, startPractice, startText } from '../src/practice.js';
import type { Practice } from '../src/practice.js';

// Expected texts are written out from the design's text rules ("Practice: the pointing test" and
// "Words and where am I"), never computed with the module's own text builders. Targets are read from
// `practice.targets` because the shuffle order for a given seed is not part of the contract.

const POSITION: Vec2 = { x: 50, y: 50 };
const NORTH = -Math.PI / 2;
const radians = (degrees: number): number => (degrees * Math.PI) / 180;

const place = (name: string, x: number, y: number): Emitter => ({ id: name.toLowerCase().replace(/ /g, '-'), position: { x, y }, tags: [`label:${name}`] });

function buildingOf(emitters: readonly Emitter[], walls: readonly Wall[] = []): Building {
  const scene: Scene = { version: 1, bounds: { width: 100, height: 100 }, walls, emitters };
  return createBuilding(scene, 'Practice test', 1);
}

const listenerAt = (heading = NORTH): Listener => ({ position: POSITION, heading });

/** The listener at `from` who sees `to` at `offsetDegrees` from straight ahead (positive is right). */
function facing(from: Vec2, to: Vec2, offsetDegrees: number): Listener {
  return { position: from, heading: normalizeAngle(Math.atan2(to.y - from.y, to.x - from.x) - radians(offsetDegrees)) };
}

/** Two places, both due east of the listener and clear of walls. */
const TWO_PLACES = buildingOf([place('Near stall', 53, 50), place('Far stall', 56, 50)]);

/** Six places, all at least 10 m from the listener, in different directions. */
const SIX_PLACES = buildingOf([
  place('Alpha', 60, 50),
  place('Bravo', 50, 60),
  place('Charlie', 40, 50),
  place('Delta', 50, 40),
  place('Echo', 58, 58),
  place('Foxtrot', 42, 42),
]);

function start(building: Building, seed: number, listener = listenerAt()): Practice {
  const practice = startPractice(building, listener, seed);
  if (practice === null) throw new Error('expected a practice to start');
  return practice;
}

const nameOf = (building: Building, index: number): string => building.landmarks[index]!.name;

describe('startPractice: which questions are asked', () => {
  test.each([
    ['no landmarks', []],
    ['one landmark', [place('Only', 60, 50)]],
    ['two landmarks, one closer than 1 m', [place('Near', 50.5, 50), place('Far', 60, 50)]],
    ['two landmarks, both closer than 1 m', [place('Here', 50, 50), place('Beside', 50.9, 50)]],
  ])('gives null for %s', (_label, emitters) => {
    expect(startPractice(buildingOf(emitters), listenerAt(), 1)).toBeNull();
  });

  test('asks only about landmarks at least 1 m away, and exactly 1 m counts', () => {
    // Indexes 0 to 2 are too close (on the listener, 0.5 m, 0.999 m); 3 is exactly 1 m; 4 to 6 are far.
    const building = buildingOf([
      place('On me', 50, 50),
      place('Half meter', 50.5, 50),
      place('Almost a meter', 50, 50.999),
      place('One meter', 51, 50),
      place('Two meters', 50, 52),
      place('Ten meters', 60, 50),
      place('Twelve meters', 38, 50),
    ]);
    for (let seed = 0; seed < 10; seed++) {
      const practice = start(building, seed);
      expect([...practice.targets].sort((a, b) => a - b)).toEqual([3, 4, 5, 6]);
    }
  });

  test('six landmarks give five different questions', () => {
    for (let seed = 0; seed < 20; seed++) {
      const { targets } = start(SIX_PLACES, seed);
      expect(targets).toHaveLength(5);
      expect(new Set(targets).size).toBe(5);
      for (const index of targets) expect(index).toBeGreaterThanOrEqual(0);
      for (const index of targets) expect(index).toBeLessThan(6);
    }
  });

  test('one seed gives one order, and the seeds together give more than one order', () => {
    expect(start(SIX_PLACES, 7).targets).toEqual(start(SIX_PLACES, 7).targets);
    // The order for a given seed is not pinned, so look at the spread over many seeds instead.
    const orders = new Set<string>();
    for (let seed = 0; seed < 50; seed++) orders.add(start(SIX_PLACES, seed).targets.join(','));
    expect(orders.size).toBeGreaterThan(1);
  });
});

describe('answerPractice: the 45 degree rule', () => {
  test.each([
    [0, true],
    [44, true],
    [-44, true],
    [46, false],
    [-46, false],
    [180, false],
  ])('an answer %d degrees off is correct: %s', (offset, correct) => {
    const practice = start(TWO_PLACES, 3);
    const index = currentTarget(practice)!;
    const listener = facing(POSITION, TWO_PLACES.landmarks[index]!.position, offset);
    const { answer, practice: next } = answerPractice(practice, TWO_PLACES, listener);
    expect(answer.landmarkIndex).toBe(index);
    expect(answer.correct).toBe(correct);
    expect(answer.errorRadians).toBeCloseTo(radians(Math.abs(offset)), 9);
    expect(next.answers).toEqual([answer]);
  });

  // The rule is "at most 45 degrees": the places are due east, so these bearings are exact in floating point.
  test.each([-Math.PI / 4, Math.PI / 4])('an answer of exactly 45 degrees (heading %d) is correct', (heading) => {
    const practice = start(TWO_PLACES, 3);
    const { answer } = answerPractice(practice, TWO_PLACES, listenerAt(heading));
    expect(answer.errorRadians).toBe(Math.PI / 4);
    expect(answer.correct).toBe(true);
  });
});

describe('progress through a practice', () => {
  test('currentTarget, isFinished, and practiceScore follow the answers', () => {
    const practice = start(SIX_PLACES, 5);
    const [t0, t1, t2, t3, t4] = practice.targets as readonly number[];
    const answer = (p: Practice, index: number | undefined, offset: number): Practice =>
      answerPractice(p, SIX_PLACES, facing(POSITION, SIX_PLACES.landmarks[index!]!.position, offset)).practice;

    expect(practice.answers).toEqual([]);
    expect(currentTarget(practice)).toBe(t0);
    expect(isFinished(practice)).toBe(false);

    // Correct, wrong, correct, wrong, correct.
    const afterOne = answer(practice, t0, 10);
    expect(currentTarget(afterOne)).toBe(t1);
    expect(practiceScore(afterOne).correct).toBe(1);

    const afterTwo = answer(afterOne, t1, 90);
    expect(currentTarget(afterTwo)).toBe(t2);
    expect(practiceScore(afterTwo).correct).toBe(1);

    const afterThree = answer(afterTwo, t2, -20);
    expect(currentTarget(afterThree)).toBe(t3);
    expect(isFinished(afterThree)).toBe(false);
    expect(practiceScore(afterThree).correct).toBe(2);

    const afterFour = answer(afterThree, t3, 120);
    expect(currentTarget(afterFour)).toBe(t4);
    expect(isFinished(afterFour)).toBe(false);
    expect(practiceScore(afterFour).correct).toBe(2);

    const done = answer(afterFour, t4, 0);
    expect(isFinished(done)).toBe(true);
    expect(currentTarget(done)).toBeNull();
    expect(practiceScore(done)).toEqual({ correct: 3, total: 5 });
    expect(done.answers.map((a) => a.landmarkIndex)).toEqual([t0, t1, t2, t3, t4]);
  });

  test('answering after the last question throws RangeError', () => {
    let practice = start(TWO_PLACES, 1);
    for (let i = 0; i < practice.targets.length; i++) practice = answerPractice(practice, TWO_PLACES, listenerAt(0)).practice;
    expect(isFinished(practice)).toBe(true);
    expect(() => answerPractice(practice, TWO_PLACES, listenerAt(0))).toThrow(RangeError);
  });
});

describe('answer verdicts', () => {
  // The first sentence of the answer text is the verdict; `Spot on.` when the error rounds to 0 degrees.
  test.each([
    [0, 'Spot on.'],
    [0.2, 'Spot on.'],
    [-0.2, 'Spot on.'],
    [0.6, 'Correct, off by 1 degree.'],
    [1, 'Correct, off by 1 degree.'],
    [-2, 'Correct, off by 2 degrees.'],
    [44, 'Correct, off by 44 degrees.'],
    [46, 'Off by 46 degrees.'],
    [-179, 'Off by 179 degrees.'],
  ])('an answer %d degrees off starts with %j', (offset, verdict) => {
    const practice = start(TWO_PLACES, 3);
    const listener = facing(POSITION, TWO_PLACES.landmarks[currentTarget(practice)!]!.position, offset);
    const text = answerText(answerPractice(practice, TWO_PLACES, listener), TWO_PLACES, listener);
    expect(text.startsWith(`${verdict} `), text).toBe(true);
  });
});

describe('practice texts at the Clinic lobby start', () => {
  const parsed = parseBuildingText(clinicText, 'Clinic lobby', 1);
  if (!parsed.ok) throw new Error(`Clinic lobby does not load: ${parsed.problems.join(' | ')}`);
  const clinic = parsed.building;
  const home = clinic.start.position;

  // Expected words per landmark, derived from the design's sample tables ("Sample buildings", Clinic lobby) for a
  // listener at the start (4.5, 9). Distance is the straight line to the emitter, rounded to whole meters; walls
  // counts the wall segments that line crosses. Keyed by name, so the shuffle order does not matter.
  //   Main entrance   (12, 17.5): sqrt(7.5^2 + 8.5^2)  = 11.3, clear line (the design says so)
  //   Stairs down     (21, 15.5): sqrt(16.5^2 + 6.5^2) = 17.7, crosses w-corr-south at (17, 13.9)
  //   Reception desk  (12, 6.6):  sqrt(7.5^2 + 2.4^2)  = 7.9, ends just south of the desk, clear
  //   Waiting area    (3, 13):    sqrt(1.5^2 + 4^2)    = 4.3, clear
  //   Restrooms       (2.5, 2.5): sqrt(2^2 + 6.5^2)    = 6.8, crosses w-rest-south at (3.3, 5)
  //   Consulting rooms (20.5, 4): sqrt(16^2 + 5^2)     = 16.8, crosses w-desk-s at (14.1, 6), w-desk-e at
  //                               (15, 5.7), and w-corr-north at (17, 5.1): 3 walls
  const WORDS: Readonly<Record<string, { readonly distance: string; readonly walls: number }>> = {
    'Main entrance': { distance: '11 meters', walls: 0 },
    'Stairs down': { distance: '18 meters', walls: 1 },
    'Reception desk': { distance: '8 meters', walls: 0 },
    'Waiting area': { distance: '4 meters', walls: 0 },
    Restrooms: { distance: '7 meters', walls: 1 },
    'Consulting rooms': { distance: '17 meters', walls: 3 },
  };
  const wallWords = (walls: number): string => (walls === 0 ? '' : walls === 1 ? ', through a wall' : `, through ${walls} walls`);
  const nameAt = (index: number): string => clinic.landmarks[index]!.name;
  /** The landmark phrase for place `index` when it is `direction` words away from the facing. */
  const phrase = (index: number, direction: string): string => {
    const name = nameAt(index);
    const w = WORDS[name]!;
    return `${name}, ${w.distance}, ${direction}${wallWords(w.walls)}.`;
  };

  // Guards the table above against the real file: the wall counts must be what the core finds on each line.
  test('the expected wall counts match the core for every Clinic lobby place', () => {
    expect(clinic.landmarks.map((l) => l.name).sort()).toEqual(Object.keys(WORDS).sort());
    for (const landmark of clinic.landmarks) {
      expect(wallsBetween(clinic.scene, home, landmark.position), landmark.name).toBe(WORDS[landmark.name]!.walls);
    }
  });

  const question = (k: number, n: number, index: number): string => `Question ${k} of ${n}: face the ${nameAt(index)}.`;
  const FINISH_TAIL = 'Press P to practice again.';

  /** Answers every question, each facing its place at the given offset in degrees, and returns the final result and texts. */
  function playThrough(practice: Practice, offsets: readonly number[]): { texts: string[]; practice: Practice } {
    let current = practice;
    const texts: string[] = [];
    for (const [k, offset] of offsets.entries()) {
      const listener = facing(home, clinic.landmarks[practice.targets[k]!]!.position, offset);
      const result = answerPractice(current, clinic, listener);
      texts.push(answerText(result, clinic, listener));
      current = result.practice;
    }
    return { texts, practice: current };
  }

  test('startText announces the count and the first question', () => {
    const practice = start(clinic, 1, clinic.start);
    expect(practice.targets).toHaveLength(5);
    expect(startText(practice, clinic)).toBe(
      `Practice started. 5 questions. Turn with the arrow keys and press Enter to answer. Press P to stop. ${question(1, 5, practice.targets[0]!)}`,
    );
  });

  test('startText says "2 questions" for two eligible places', () => {
    const practice = start(TWO_PLACES, 1);
    expect(startText(practice, TWO_PLACES)).toBe(
      `Practice started. 2 questions. Turn with the arrow keys and press Enter to answer. Press P to stop. Question 1 of 2: face the ${nameOf(TWO_PLACES, practice.targets[0]!)}.`,
    );
  });

  test('a mid-practice answer gives the verdict, the place, and the next question', () => {
    const practice = start(clinic, 1, clinic.start);
    const [first, second] = practice.targets as readonly number[];
    // The place is 30 degrees to the right of the facing: "ahead right".
    const listener = facing(home, clinic.landmarks[first!]!.position, 30);
    const text = answerText(answerPractice(practice, clinic, listener), clinic, listener);
    expect(text).toBe(`Correct, off by 30 degrees. ${phrase(first!, 'ahead right')} ${question(2, 5, second!)}`);
  });

  test('the finishing answer lists the missed places in question order', () => {
    const practice = start(clinic, 1, clinic.start);
    const t = practice.targets as readonly number[];
    // Wrong, right, wrong, right, wrong: the last answer is wrong and directly behind the facing.
    const { texts, practice: done } = playThrough(practice, [90, 20, -135, 44, 180]);
    expect(texts[4]).toBe(
      `Off by 180 degrees. ${phrase(t[4]!, 'behind')} Practice finished. 2 of 5 within 45 degrees. ` +
        `Missed: ${nameAt(t[0]!)}, ${nameAt(t[2]!)}, ${nameAt(t[4]!)}. ${FINISH_TAIL}`,
    );
    expect(practiceScore(done)).toEqual({ correct: 2, total: 5 });
    // The earlier answers open the next question and do not mention the result.
    expect(texts[0]).toBe(`Off by 90 degrees. ${phrase(t[0]!, 'right')} ${question(2, 5, t[1]!)}`);
  });

  test('the finishing answer has no Missed part when every answer is correct', () => {
    const practice = start(clinic, 1, clinic.start);
    const t = practice.targets as readonly number[];
    const { texts } = playThrough(practice, [5, -10, 44, -44, 10]);
    expect(texts[4]).toBe(
      `Correct, off by 10 degrees. ${phrase(t[4]!, 'ahead')} Practice finished. 5 of 5 within 45 degrees. ${FINISH_TAIL}`,
    );
  });

  // The Practice card text ("Practice: the pointing test", practiceView). The names come from the building
  // by index, so the shuffle order for the seed does not matter.
  describe('practiceView', () => {
    test('before any answer it shows question 1 and no lines', () => {
      const practice = start(clinic, 1, clinic.start);
      expect(practiceView(practice, clinic)).toEqual({
        progress: 'Question 1 of 5',
        question: `Face the ${nameAt(practice.targets[0]!)}`,
        lines: [],
        summary: '',
      });
    });

    test('after a correct and a missed answer it shows question 3 and the two lines in question order', () => {
      const practice = start(clinic, 1, clinic.start);
      const t = practice.targets as readonly number[];
      const afterTwo = playThrough(practice, [10, 90]).practice;
      expect(practiceView(afterTwo, clinic)).toEqual({
        progress: 'Question 3 of 5',
        question: `Face the ${nameAt(t[2]!)}`,
        lines: [`${nameAt(t[0]!)}: correct, off by 10 degrees`, `${nameAt(t[1]!)}: missed, off by 90 degrees`],
        summary: '',
      });
    });

    test('a 1 degree error is singular and a 0.2 degree error is spot on', () => {
      const practice = start(clinic, 1, clinic.start);
      const t = practice.targets as readonly number[];
      const { lines } = practiceView(playThrough(practice, [1, 0.2]).practice, clinic);
      expect(lines).toEqual([`${nameAt(t[0]!)}: correct, off by 1 degree`, `${nameAt(t[1]!)}: spot on`]);
    });

    test('when finished it has five lines, no question, and the summary with the count', () => {
      const practice = start(clinic, 1, clinic.start);
      const t = practice.targets as readonly number[];
      // Correct, missed, correct, missed, spot on: 3 of 5.
      const done = playThrough(practice, [10, 90, -20, 120, 0]).practice;
      expect(isFinished(done)).toBe(true);
      expect(practiceView(done, clinic)).toEqual({
        progress: '',
        question: '',
        lines: [
          `${nameAt(t[0]!)}: correct, off by 10 degrees`,
          `${nameAt(t[1]!)}: missed, off by 90 degrees`,
          `${nameAt(t[2]!)}: correct, off by 20 degrees`,
          `${nameAt(t[3]!)}: missed, off by 120 degrees`,
          `${nameAt(t[4]!)}: spot on`,
        ],
        summary: '3 of 5 within 45 degrees. Press P to practice again.',
      });
    });

    test('with two eligible places the card counts out of 2 and the summary says "of 2"', () => {
      const practice = start(TWO_PLACES, 1);
      const [first, second] = practice.targets as readonly number[];
      expect(practiceView(practice, TWO_PLACES)).toEqual({
        progress: 'Question 1 of 2',
        question: `Face the ${nameOf(TWO_PLACES, first!)}`,
        lines: [],
        summary: '',
      });

      // First answer 20 degrees off (correct), second 100 degrees off (missed).
      const afterOne = answerPractice(practice, TWO_PLACES, facing(POSITION, TWO_PLACES.landmarks[first!]!.position, 20)).practice;
      const done = answerPractice(afterOne, TWO_PLACES, facing(POSITION, TWO_PLACES.landmarks[second!]!.position, 100)).practice;
      expect(practiceView(done, TWO_PLACES)).toEqual({
        progress: '',
        question: '',
        lines: [`${nameOf(TWO_PLACES, first!)}: correct, off by 20 degrees`, `${nameOf(TWO_PLACES, second!)}: missed, off by 100 degrees`],
        summary: '1 of 2 within 45 degrees. Press P to practice again.',
      });
    });
  });
});

// R18.3 and the design's "Practice: the pointing test": the refusal list as a pure rule. It is checked over every
// command that KEY_BINDINGS can produce, so a command added later must be classified here or the suite fails.
describe('isRefusedInPractice', () => {
  const REFUSED_TYPES: readonly Command['type'][] = ['step', 'ping', 'whereAmI', 'beacons', 'place', 'face'];
  const ALLOWED_TYPES: readonly Command['type'][] = ['turn', 'sweep', 'blackout', 'volume', 'help', 'close', 'practice'];
  const keyOf = (command: Command): string => JSON.stringify(command);
  /** Every distinct command (type and payload) that any key binding produces. */
  const commands: readonly Command[] = [...new Map(KEY_BINDINGS.map((binding) => [keyOf(binding.command), binding.command] as const)).values()];
  const sorted = (list: readonly Command[]): string[] => list.map(keyOf).sort();
  test('every command a key can produce is classified as refused or allowed here', () => {
    const unclassified = commands.map((c) => c.type).filter((type) => !REFUSED_TYPES.includes(type) && !ALLOWED_TYPES.includes(type));
    expect(unclassified, `Unclassified command type(s) ${unclassified.join(', ')}: decide whether a practice refuses them (R18.3) and list them here`).toEqual([]);
  });
  test('refuses exactly the steps, ping, where am I, beacons, places, and face', () => {
    const expected: readonly Command[] = [
      { type: 'step', direction: 1 },
      { type: 'step', direction: -1 },
      { type: 'ping' },
      { type: 'whereAmI' },
      { type: 'beacons' },
      { type: 'place', direction: 1 },
      { type: 'place', direction: -1 },
      { type: 'face' },
    ];
    const refused = commands.filter((command) => isRefusedInPractice(command));
    expect(sorted(refused)).toEqual(sorted(expected));
    expect(refused).toHaveLength(8);
    expect(new Set(refused.map((c) => c.type))).toEqual(new Set(REFUSED_TYPES));
  });
  test('keeps turns (all four sizes), sweep, blackout, volume (both), help, close, and practice working', () => {
    const expected: readonly Command[] = [
      { type: 'turn', steps: -18 },
      { type: 'turn', steps: -1 },
      { type: 'turn', steps: 1 },
      { type: 'turn', steps: 18 },
      { type: 'sweep' },
      { type: 'blackout' },
      { type: 'volume', delta: -0.1 },
      { type: 'volume', delta: 0.1 },
      { type: 'help' },
      { type: 'close' },
      { type: 'practice' },
    ];
    const allowed = commands.filter((command) => !isRefusedInPractice(command));
    expect(sorted(allowed)).toEqual(sorted(expected));
    expect(allowed).toHaveLength(11);
    expect(new Set(allowed.map((c) => c.type))).toEqual(new Set(ALLOWED_TYPES));
  });
});