import { describe, expect, test } from 'vitest';
import { parseScene } from '@jltnoorg/echocore';
import type { Scene } from '@jltnoorg/echocore';
import type { Building } from '../src/building.js';
import { importSceneText, importSummary, sizeProblem } from '../src/import.js';
import type { ImportOutcome } from '../src/import.js';

type FailedImport = ImportOutcome & { readonly ok: false };

// A literal building, so these tests do not depend on createBuilding for the current one.
const currentScene: Scene = { version: 1, bounds: { width: 5, height: 5 }, walls: [], emitters: [] };
const current: Building = {
  serial: 1,
  name: 'Current',
  scene: currentScene,
  landmarks: [],
  start: { position: { x: 2.5, y: 2.5 }, heading: -Math.PI / 2 },
};

/** A valid scene document without meta, as parsed JSON. */
const validDoc = (): Record<string, unknown> => ({
  format: 'echocore-scene',
  version: 1,
  bounds: { width: 10, height: 8 },
  walls: [{ id: 'w', a: { x: 0, y: 0 }, b: { x: 10, y: 0 } }],
  emitters: [{ id: 'exit', position: { x: 5, y: 7 }, tags: ['exit'] }],
});

const unknownKeys = (count: number): Record<string, unknown> =>
  Object.fromEntries(Array.from({ length: count }, (_, i) => [`k${i}`, true]));

/** Asserts a refusal that keeps `current` (R4.5) and returns the failed outcome. */
function refusal(outcome: ImportOutcome): FailedImport {
  expect(outcome.ok).toBe(false);
  expect(outcome.building).toBe(current);
  if (outcome.ok) throw new Error('unreachable');
  return outcome;
}

const refused = (outcome: ImportOutcome): readonly string[] => refusal(outcome).problems;

describe('sizeProblem', () => {
  // R4.2: the limit is 5 MB = 5,242,880 bytes, checked before the text is read.
  // "5.0 MB" assumes 1 MB = 1,048,576 bytes, the unit in which the limit is exactly 5 MB.
  test('one byte over the limit is refused with the size and the limit', () => {
    expect(sizeProblem('plan.echocore.json', 5_242_881)).toBe('plan.echocore.json is 5.0 MB. SonarSight opens scene files up to 5 MB.');
  });

  test('exactly the limit is allowed', () => {
    expect(sizeProblem('plan.echocore.json', 5_242_880)).toBeNull();
  });
});

describe('importSceneText refusals', () => {
  // Whitespace-only text is reported as empty, not as a JSON syntax error.
  test.each([
    ['no text', ''],
    ['whitespace only', ' \n\t\r\n '],
  ])('%s is empty', (_name, text) => {
    expect(refused(importSceneText(current, 'empty.json', text, 2))).toEqual(['empty.json is empty.']);
  });

  // The detail is the JS engine's own message, so only the wording around it is fixed.
  test('truncated JSON is one problem', () => {
    const outcome = refusal(importSceneText(current, 'broken.json', '{"format": "echocore-scene", "version": 1, ', 2));
    expect(outcome.problems).toHaveLength(1);
    expect(outcome.problems[0]).toMatch(/^broken\.json is not valid JSON: .+\.$/);
    expect(outcome.problems[0]!.length).toBeLessThanOrEqual(200);
    expect(outcome.problemCount).toBe(1);
    expect(importSummary(outcome)).toBe('Could not open broken.json: 1 problem. The current building is still loaded.');
  });

  test('version 2 names the version problem', () => {
    const text = JSON.stringify({ ...validDoc(), version: 2 });
    expect(refused(importSceneText(current, 'v2.json', text, 2))).toEqual(['version: unsupported version 2; this build reads version 1']);
  });

  test('a root error uses (file) for the empty path', () => {
    expect(refused(importSceneText(current, 'list.json', '[]', 2))).toEqual(['(file): the scene must be a JSON object']);
  });

  // R4.4: up to 10 lines, then a count of the rest. parseScene stops at 50 errors.
  // The summary counts every error found, not the listed lines.
  test('50 errors list 10 lines and the count of the other 40', () => {
    const text = JSON.stringify({ ...validDoc(), ...unknownKeys(60) });
    const parsed = parseScene(JSON.parse(text));
    if (parsed.ok) throw new Error('expected errors');
    expect(parsed.errors).toHaveLength(50);
    const outcome = refusal(importSceneText(current, 'many.json', text, 2));
    expect(outcome.problems).toEqual([
      ...parsed.errors.slice(0, 10).map((e) => `${e.path}: ${e.message}`),
      'and 40 more problems.',
    ]);
    expect(outcome.problemCount).toBe(50);
    expect(importSummary(outcome)).toBe('Could not open many.json: 50 problems. The current building is still loaded.');
  });

  test('11 errors list 10 lines and a singular count line', () => {
    const outcome = refusal(importSceneText(current, 'eleven.json', JSON.stringify({ ...validDoc(), ...unknownKeys(11) }), 2));
    expect(outcome.problems).toHaveLength(11);
    expect(outcome.problems[10]).toBe('and 1 more problem.');
    expect(outcome.problemCount).toBe(11);
  });

  test('exactly 10 errors are all listed with no count line', () => {
    const text = JSON.stringify({ ...validDoc(), ...unknownKeys(10) });
    const problems = refused(importSceneText(current, 'ten.json', text, 2));
    expect(problems).toHaveLength(10);
    expect(problems.every((line) => /^k\d: unknown key/.test(line))).toBe(true);
  });

  // R4.8: parseScene quotes keys with JSON.stringify, which leaves bidi controls raw.
  test('problem lines are cleaned of bidirectional controls', () => {
    const text = JSON.stringify({ ...validDoc(), '\u202Eevil': true });
    const problems = refused(importSceneText(current, 'bidi.json', text, 2));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('evil');
    expect(problems[0]).not.toMatch(/[\u200E\u200F\u202A-\u202E\u2066-\u2069]/);
  });
});

describe('importSceneText base name', () => {
  // R4.6: without meta.name, the building is named after the file without its extension.
  test.each([
    ['Lobby plan.echocore.json', 'Lobby plan'],
    ['FLOOR.JSON', 'FLOOR'],
    ['site.Echocore.Json', 'site'],
    ['notes.txt', 'notes.txt'],
    ['  Lobby\u202E.json', 'Lobby'],
    ['.json', 'Imported building'],
    // The extension is removed before the cut to 60, so no fragment of it survives.
    [`${'a'.repeat(70)}.echocore.json`, `${'a'.repeat(59)}\u2026`],
  ])('%j gives %j', (fileName, expected) => {
    const outcome = importSceneText(current, fileName, JSON.stringify(validDoc()), 9);
    expect(outcome.ok).toBe(true);
    expect(outcome.building.name).toBe(expected);
    expect(outcome.building.serial).toBe(9);
  });
});
