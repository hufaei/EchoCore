import { describe, expect, test } from 'vitest';
import { SCENE_LIMITS, normalizeAngle, parseScene, serializeScene } from '../src/index.js';
import type { ParseSceneResult, Scene, SceneError } from '../src/index.js';

// Mutable plain-object input, as `JSON.parse` would give.
type Doc = Record<string, any>;

// The product brief sample. A fresh copy per call so tests can mutate it.
const briefSample = (): Doc => ({
  format: 'echocore-scene',
  version: 1,
  bounds: { width: 40, height: 30 },
  walls: [{ id: 'w-north', a: { x: 0, y: 0 }, b: { x: 40, y: 0 } }],
  emitters: [{ id: 'exit-main', position: { x: 20, y: 1 }, tags: ['exit'] }],
  start: { position: { x: 5, y: 25 }, heading: -1.5708 },
  meta: { name: 'Fictional hospital lobby', source: 'hand-drawn' },
});

const sample = (change: (doc: Doc) => void): Doc => {
  const doc = briefSample();
  change(doc);
  return doc;
};

const emptyScene = (width: number, height: number): Doc => ({
  format: 'echocore-scene',
  version: 1,
  bounds: { width, height },
  walls: [],
  emitters: [],
});

function parsedScene(input: unknown): Scene {
  const result = parseScene(input);
  if (!result.ok) throw new Error(`expected a valid scene, got ${JSON.stringify(result.errors)}`);
  return result.scene;
}

/** Asserts the R3.2 rejection shape (no partial scene) and returns the errors. */
function errorsOf(result: ParseSceneResult): readonly SceneError[] {
  expect(result.ok).toBe(false);
  expect(Object.hasOwn(result, 'scene')).toBe(false);
  return result.ok ? [] : result.errors;
}

const pathsOf = (input: unknown): string[] => errorsOf(parseScene(input)).map((e) => e.path);

function errorAt(input: unknown, path: string): SceneError {
  const errors = errorsOf(parseScene(input));
  const error = errors.find((e) => e.path === path);
  expect(error, `no error at "${path}" in ${JSON.stringify(errors)}`).toBeDefined();
  return error as SceneError;
}

test('the product brief sample parses to the expected scene', () => {
  expect(parsedScene(briefSample())).toStrictEqual({
    version: 1,
    bounds: { width: 40, height: 30 },
    walls: [{ id: 'w-north', a: { x: 0, y: 0 }, b: { x: 40, y: 0 } }],
    emitters: [{ id: 'exit-main', position: { x: 20, y: 1 }, tags: ['exit'] }],
    start: { position: { x: 5, y: 25 }, heading: normalizeAngle(-1.5708) },
    meta: { name: 'Fictional hospital lobby', source: 'hand-drawn' },
  });
});

describe('error messages are readable sentences that name the field', () => {
  test.each([
    { name: 'unsupported version', change: (d: Doc) => void (d.version = 2), path: 'version', mentions: [/\b2\b/, /this build reads version 1/] },
    // The design fixes this wording, so the whole message is asserted.
    { name: 'missing version', change: (d: Doc) => void delete d.version, path: 'version', mentions: [/^version is missing; this build reads version 1$/] },
    { name: 'out-of-range coordinate', change: (d: Doc) => void (d.walls[0].b.x = 41), path: 'walls[0].b.x', mentions: [/\bx\b/, /\b0\b/, /\b40\b/] },
    { name: 'degenerate wall', change: (d: Doc) => void (d.walls[0].b = { x: 0, y: 0 }), path: 'walls[0]', mentions: [/degenerate wall/] },
    { name: 'unknown key', change: (d: Doc) => void (d.colour = 'red'), path: 'colour', mentions: [/unknown key/] },
    { name: 'bad bounds', change: (d: Doc) => void (d.bounds.height = 0), path: 'bounds.height', mentions: [/height/] },
    { name: 'empty id', change: (d: Doc) => void (d.emitters[0].id = ''), path: 'emitters[0].id', mentions: [/\bid\b/] },
    { name: 'empty tag', change: (d: Doc) => void (d.emitters[0].tags = ['']), path: 'emitters[0].tags[0]', mentions: [/tag/] },
    { name: 'non-number heading', change: (d: Doc) => void (d.start.heading = 'north'), path: 'start.heading', mentions: [/heading/] },
    { name: 'over-long meta name', change: (d: Doc) => void (d.meta.name = 'n'.repeat(201)), path: 'meta.name', mentions: [/name/] },
  ])('$name', ({ change, path, mentions }) => {
    const { message } = errorAt(sample(change), path);
    expect(message.trim()).not.toBe('');
    for (const pattern of mentions) expect(message).toMatch(pattern);
  });
});

const gridPoint = (i: number, dx = 0): { x: number; y: number } => ({ x: (i % 39) + dx, y: Math.floor(i / 39) * 0.5 });

describe.each([
  {
    list: 'walls',
    limit: SCENE_LIMITS.maxWalls,
    valid: (i: number) => ({ id: `w${i}`, a: gridPoint(i), b: gridPoint(i, 0.5) }),
  },
  {
    list: 'emitters',
    limit: SCENE_LIMITS.maxEmitters,
    valid: (i: number) => ({ id: `e${i}`, position: gridPoint(i) }),
  },
] as const)('$list length limit', ({ list, limit, valid }) => {
  test('exactly the limit is accepted', () => {
    const scene = parsedScene(sample((d) => void (d[list] = Array.from({ length: limit }, (_, i) => valid(i)))));
    expect(scene[list]).toHaveLength(limit);
  });

  test('one over the limit gives exactly one error at the list and skips its items', () => {
    // Every item is invalid too; any item error would prove the items were not skipped.
    const input = sample((d) => void (d[list] = Array.from({ length: limit + 1 }, () => ({ id: 7, bogus: true }))));
    expect(pathsOf(input)).toStrictEqual([list]);
  });
});

describe.each(['walls', 'emitters'] as const)('%s tag count limit', (list) => {
  test('exactly the limit of valid tags is accepted', () => {
    const tags = Array.from({ length: SCENE_LIMITS.maxTags }, (_, i) => `t${i}`);
    const scene = parsedScene(sample((d) => void (d[list][0].tags = tags)));
    expect(scene[list][0]?.tags).toStrictEqual(tags);
  });

  test('one over the limit gives exactly one error at the tags and skips its items', () => {
    // Every tag is invalid too; any item error would prove the items were not skipped.
    const input = sample((d) => void (d[list][0].tags = Array.from({ length: SCENE_LIMITS.maxTags + 1 }, () => '')));
    expect(pathsOf(input)).toStrictEqual([`${list}[0].tags`]);
  });
});

// Dependent checks run only on valid inputs, so one bad value gives one error, not a cascade.
const sortedPathsOf = (input: unknown): string[] => pathsOf(input).sort();

describe('the degenerate-wall check needs both endpoints valid', () => {
  test.each([
    {
      // 0.0005 m long: degenerate, if the out-of-range endpoint were checked.
      name: 'an out-of-range endpoint',
      change: (d: Doc) => void Object.assign(d.walls[0], { a: { x: 40.0005, y: 0 }, b: { x: 40, y: 0 } }),
      paths: ['walls[0].a.x'],
    },
    {
      // Degenerate, if the bad coordinate were read as 0.
      name: 'a non-finite endpoint',
      change: (d: Doc) => void Object.assign(d.walls[0], { a: { x: Number.NaN, y: 0 }, b: { x: 0, y: 0 } }),
      paths: ['walls[0].a.x'],
    },
    {
      // With a bad bound, range checks are skipped, so out-of-range endpoints count as valid.
      name: 'out-of-range endpoints while a bound is invalid',
      change: (d: Doc) => {
        d.bounds.width = -5;
        Object.assign(d.walls[0], { a: { x: 999, y: 0 }, b: { x: 999, y: 0 } });
      },
      paths: ['bounds.width', 'walls[0]'],
    },
    {
      name: 'endpoints that are valid except for an unknown key on a point',
      change: (d: Doc) => void Object.assign(d.walls[0], { a: { x: 0, y: 0, z: 1 }, b: { x: 0.0005, y: 0 } }),
      paths: ['walls[0]', 'walls[0].a.z'],
    },
    {
      name: 'endpoints that are valid with an unknown key on the wall',
      change: (d: Doc) => void Object.assign(d.walls[0], { b: { x: 0.0005, y: 0 }, colour: 'red' }),
      paths: ['walls[0]', 'walls[0].colour'],
    },
  ])('$name', ({ change, paths }) => {
    expect(sortedPathsOf(sample(change))).toStrictEqual(paths);
  });
});

describe('the duplicate-id check', () => {
  const wallAt = (id: unknown, x: number): Doc => ({ id, a: { x, y: 10 }, b: { x, y: 20 } });

  test('an invalid id does not take part: a repeat gets only the invalid-id error', () => {
    const input = sample((d) => void (d.walls = [wallAt('i'.repeat(65), 1), wallAt('i'.repeat(65), 2)]));
    expect(sortedPathsOf(input)).toStrictEqual(['walls[0].id', 'walls[1].id']);
    // The same rule fires at both paths; a duplicate error would add a second error at walls[1].id.
    const errors = errorsOf(parseScene(input));
    expect(errors.filter((e) => e.path === 'walls[1].id').map((e) => e.message)).toStrictEqual([errorAt(input, 'walls[0].id').message]);
  });

  test('an invalid id does not take part: a later valid id with the same text is accepted', () => {
    expect(sortedPathsOf(sample((d) => void (d.walls = [wallAt(7, 1), wallAt('7', 2)])))).toStrictEqual(['walls[0].id']);
  });

  test.each([
    {
      name: 'a wall with an out-of-range endpoint',
      change: (d: Doc) => void (d.walls = [{ ...wallAt('w', 1), b: { x: 41, y: 20 } }, wallAt('w', 2)]),
      paths: ['walls[0].b.x', 'walls[1].id'],
    },
    {
      name: 'a degenerate wall',
      change: (d: Doc) => void (d.walls = [{ ...wallAt('w', 1), b: { x: 1, y: 10 } }, wallAt('w', 2)]),
      paths: ['walls[0]', 'walls[1].id'],
    },
    {
      name: 'an emitter with a null position',
      change: (d: Doc) => void (d.emitters = [{ id: 'e', position: null }, { id: 'e', position: { x: 1, y: 1 } }]),
      paths: ['emitters[0].position', 'emitters[1].id'],
    },
  ])('a valid id takes part even in $name, so the later reuse is reported', ({ change, paths }) => {
    expect(sortedPathsOf(sample(change))).toStrictEqual(paths);
  });
});

test('error collection stops at SCENE_LIMITS.maxErrors', () => {
  const input = sample((d) => void (d.emitters = Array.from({ length: 100 }, () => ({ id: '', position: { x: -1, y: -1 } }))));
  expect(errorsOf(parseScene(input))).toHaveLength(SCENE_LIMITS.maxErrors);
});

test('-0 numbers are stored as 0', () => {
  const scene = parsedScene(
    sample((d) => {
      d.walls[0].a = { x: -0, y: -0 };
      d.emitters[0].position.y = -0;
      d.start.position.x = -0;
      d.start.heading = -0;
    }),
  );
  const values = [scene.walls[0]?.a.x, scene.walls[0]?.a.y, scene.emitters[0]?.position.y, scene.start?.position.x, scene.start?.heading];
  expect(values.map((v) => Object.is(v, 0))).toStrictEqual([true, true, true, true, true]);
});

test('start.heading is stored normalized', () => {
  for (const heading of [(3 * Math.PI) / 2, -7, 100, -Math.PI]) {
    const scene = parsedScene(sample((d) => void (d.start.heading = heading)));
    expect(scene.start?.heading).toBe(normalizeAngle(heading));
  }
});

describe('a __proto__ key from JSON.parse is an unknown key', () => {
  const text = JSON.stringify(briefSample());
  const proto = '"__proto__":{"polluted":true}';
  test.each([
    { path: '__proto__', json: `{${proto},${text.slice(1)}` },
    { path: 'walls[0].__proto__', json: text.replace('"walls":[{', `"walls":[{${proto},`) },
  ])('at $path', ({ path, json }) => {
    expect(json).toContain(proto);
    const { message } = errorAt(JSON.parse(json), path);
    expect(message).toMatch(/unknown key/);
    expect(Object.hasOwn(Object.prototype, 'polluted')).toBe(false);
  });
});

test('a long non-identifier unknown key is quoted and shortened in both the path and the message', () => {
  // The newline and quote sit inside the first 20 code units, so shortening alone cannot remove them.
  const prefix = 'a\n"b';
  const key = prefix + 'k'.repeat(5000 - prefix.length);
  const { message } = errorAt(sample((d) => void (d[key] = 1)), '["a\\n\\"b' + 'k'.repeat(16) + '..."]');
  expect(message).toMatch(/unknown key/);
  expect(message).not.toContain('\n');
  expect(message.length).toBeLessThan(200);
});

// Identifier keys keep dot form; any other key is bracketed, so it cannot collide with a real path.
test.each([
  { name: 'a dotted key on a wall', change: (d: Doc) => void (d.walls[0]['b.x'] = 1), path: 'walls[0]["b.x"]' },
  { name: 'a key with a space on the root', change: (d: Doc) => void (d['a b'] = 1), path: '["a b"]' },
  { name: 'an empty key on the root', change: (d: Doc) => void (d[''] = 1), path: '[""]' },
  { name: 'a key starting with a digit', change: (d: Doc) => void (d.start['0'] = 1), path: 'start["0"]' },
  { name: 'an identifier key with $', change: (d: Doc) => void (d.emitters[0].position.$ref = 1), path: 'emitters[0].position.$ref' },
])('unknown key path: $name', ({ change, path }) => {
  // Exactly one error: the bracketed key must not also be read as the nested value it resembles.
  expect(pathsOf(sample(change))).toStrictEqual([path]);
});

test('a non-enumerable own key is not read', () => {
  const input = sample((d) => {
    delete d.format;
    Object.defineProperty(d, 'format', { value: 'echocore-scene', enumerable: false });
  });
  expect(pathsOf(input)).toStrictEqual(['format']);
});

test('the parsed scene shares no objects or arrays with the input', () => {
  const objectsIn = (value: unknown, found = new Set<object>()): Set<object> => {
    if (typeof value === 'object' && value !== null) {
      found.add(value);
      for (const child of Object.values(value)) objectsIn(child, found);
    }
    return found;
  };
  const input = sample((d) => void (d.walls[0].tags = ['outer']));
  const inputObjects = objectsIn(input);
  const shared = [...objectsIn(parsedScene(input))].filter((o) => inputObjects.has(o));
  expect(shared).toStrictEqual([]);
});

test('serializeScene writes canonical key order with 2-space indent and a trailing newline', () => {
  // Keys deliberately out of canonical order at every level.
  const scene: Scene = {
    meta: { source: 'test', name: 'Box' },
    start: { heading: 0.5, position: { y: 2, x: 1 } },
    emitters: [{ position: { y: 1, x: 3 }, id: 'e1' }],
    walls: [{ tags: ['outer'], b: { y: 0, x: 4 }, a: { y: 0, x: 0 }, id: 'w1' }],
    bounds: { height: 3, width: 4 },
    version: 1,
  };
  expect(serializeScene(scene)).toBe(
    [
      '{',
      '  "format": "echocore-scene",',
      '  "version": 1,',
      '  "bounds": {',
      '    "width": 4,',
      '    "height": 3',
      '  },',
      '  "walls": [',
      '    {',
      '      "id": "w1",',
      '      "a": {',
      '        "x": 0,',
      '        "y": 0',
      '      },',
      '      "b": {',
      '        "x": 4,',
      '        "y": 0',
      '      },',
      '      "tags": [',
      '        "outer"',
      '      ]',
      '    }',
      '  ],',
      '  "emitters": [',
      '    {',
      '      "id": "e1",',
      '      "position": {',
      '        "x": 3,',
      '        "y": 1',
      '      }',
      '    }',
      '  ],',
      '  "start": {',
      '    "position": {',
      '      "x": 1,',
      '      "y": 2',
      '    },',
      '    "heading": 0.5',
      '  },',
      '  "meta": {',
      '    "name": "Box",',
      '    "source": "test"',
      '  }',
      '}',
      '',
    ].join('\n'),
  );
});

test.each([
  { name: 'null', input: null },
  { name: 'an array', input: [] },
  { name: 'a string', input: '{"format":"echocore-scene"}' },
  { name: 'a number', input: 1 },
  { name: 'undefined', input: undefined },
])('a root that is $name is rejected at the empty path', ({ input }) => {
  expect(pathsOf(input)).toContain('');
});

test('invalid bounds skip coordinate range checks but still report non-finite coordinates', () => {
  const paths = pathsOf(
    sample((d) => {
      d.bounds.width = -5;
      d.walls[0].b.x = 999;
      d.emitters[0].position.x = Number.NaN;
    }),
  );
  expect(paths).toContain('bounds.width');
  expect(paths).toContain('emitters[0].position.x');
  expect(paths).not.toContain('walls[0].b.x');
});

// Inclusive limits, counted in UTF-16 code units. '\u{1F600}' is two code units.
const astral = (codePoints: number): string => '\u{1F600}'.repeat(codePoints);

test.each([
  { name: 'id of 64 code units', change: (d: Doc) => void (d.walls[0].id = 'i'.repeat(64)), error: null },
  { name: 'id of 32 astral characters (64 code units)', change: (d: Doc) => void (d.walls[0].id = astral(32)), error: null },
  { name: 'id of 65 code units', change: (d: Doc) => void (d.walls[0].id = 'i'.repeat(65)), error: 'walls[0].id' },
  { name: 'empty id', change: (d: Doc) => void (d.walls[0].id = ''), error: 'walls[0].id' },
  { name: 'tag of 32 code units', change: (d: Doc) => void (d.emitters[0].tags = ['t'.repeat(32)]), error: null },
  { name: 'tag of 33 code units', change: (d: Doc) => void (d.emitters[0].tags = ['t'.repeat(33)]), error: 'emitters[0].tags[0]' },
  { name: 'meta name of 200 code units', change: (d: Doc) => void (d.meta.name = 'n'.repeat(200)), error: null },
  { name: 'meta source of 100 astral characters (200 code units)', change: (d: Doc) => void (d.meta.source = astral(100)), error: null },
  { name: 'meta source of 201 code units', change: (d: Doc) => void (d.meta.source = 's'.repeat(201)), error: 'meta.source' },
  { name: 'empty meta name', change: (d: Doc) => void (d.meta.name = ''), error: null },
])('string limit: $name', ({ change, error }) => {
  const input = sample(change);
  if (error === null) parsedScene(input);
  else expect(pathsOf(input)).toContain(error);
});

// 40 * (1 + EPSILON) rounds to the next double above 40.
const justAbove40 = 40 * (1 + Number.EPSILON);

test.each([
  { name: 'coordinates exactly on the bounds', input: sample((d) => void (d.emitters[0].position = { x: 40, y: 30 })), error: null },
  { name: 'x one ulp above width', input: sample((d) => void (d.emitters[0].position.x = justAbove40)), error: 'emitters[0].position.x' },
  { name: 'y just below 0', input: sample((d) => void (d.start.position.y = -Number.MIN_VALUE)), error: 'start.position.y' },
  { name: 'wall exactly 0.001 m long', input: sample((d) => void (d.walls[0].b = { x: 0.001, y: 0 })), error: null },
  { name: 'wall 0.000999 m long', input: sample((d) => void (d.walls[0].b = { x: 0.000999, y: 0 })), error: 'walls[0]' },
  { name: 'width of 1000', input: emptyScene(1000, 1), error: null },
  { name: 'width below 1 m', input: emptyScene(0.5, 1), error: null },
  { name: 'width just above 1000', input: emptyScene(1000 * (1 + Number.EPSILON), 1), error: 'bounds.width' },
  { name: 'height of 0', input: emptyScene(1, 0), error: 'bounds.height' },
  { name: 'negative height', input: emptyScene(1, -1), error: 'bounds.height' },
])('numeric boundary: $name', ({ input, error }) => {
  if (error === null) parsedScene(input);
  else expect(pathsOf(input)).toContain(error);
});

// Wrong types guard against coercion (global isFinite('5') is true) and crashes on null.
// Missing required values are reported at the path where the value belongs.
test.each([
  { name: 'numeric-string coordinate', change: (d: Doc) => void (d.walls[0].a.x = '5'), path: 'walls[0].a.x' },
  { name: 'numeric-string width', change: (d: Doc) => void (d.bounds.width = '40'), path: 'bounds.width' },
  { name: 'null heading', change: (d: Doc) => void (d.start.heading = null), path: 'start.heading' },
  { name: 'walls as an object', change: (d: Doc) => void (d.walls = {}), path: 'walls' },
  { name: 'null emitters', change: (d: Doc) => void (d.emitters = null), path: 'emitters' },
  { name: 'tags as a string', change: (d: Doc) => void (d.emitters[0].tags = 'exit'), path: 'emitters[0].tags' },
  { name: 'numeric id', change: (d: Doc) => void (d.walls[0].id = 5), path: 'walls[0].id' },
  { name: 'null point', change: (d: Doc) => void (d.walls[0].a = null), path: 'walls[0].a' },
  { name: 'number as a wall', change: (d: Doc) => void (d.walls[0] = 5), path: 'walls[0]' },
  { name: 'array as start', change: (d: Doc) => void (d.start = []), path: 'start' },
  { name: 'string as meta', change: (d: Doc) => void (d.meta = 'lobby'), path: 'meta' },
  { name: 'null bounds', change: (d: Doc) => void (d.bounds = null), path: 'bounds' },
  { name: 'missing format', change: (d: Doc) => void delete d.format, path: 'format' },
  { name: 'missing version', change: (d: Doc) => void delete d.version, path: 'version' },
  { name: 'missing walls', change: (d: Doc) => void delete d.walls, path: 'walls' },
  { name: 'missing bounds height', change: (d: Doc) => void delete d.bounds.height, path: 'bounds.height' },
  { name: 'missing wall id', change: (d: Doc) => void delete d.walls[0].id, path: 'walls[0].id' },
  { name: 'missing emitter y', change: (d: Doc) => void delete d.emitters[0].position.y, path: 'emitters[0].position.y' },
  { name: 'missing start heading', change: (d: Doc) => void delete d.start.heading, path: 'start.heading' },
])('wrong type or missing value: $name', ({ change, path }) => {
  expect(pathsOf(sample(change))).toContain(path);
});
