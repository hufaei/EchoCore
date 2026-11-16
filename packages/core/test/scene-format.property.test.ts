import fc from 'fast-check';
import { expect, test } from 'vitest';
import { SCENE_LIMITS, parseScene, serializeScene } from '../src/index.js';
import type { Scene } from '../src/index.js';
import { finiteIn, sceneArb, tagArb } from './arbitraries.js';

// core-sdk Property 2: scene round trip
test('a serialized valid scene parses back to an equal scene', () => {
  fc.assert(
    fc.property(sceneArb, (scene) => {
      const result = parseScene(JSON.parse(serializeScene(scene)));
      expect(result.ok).toBe(true);
      // The generator never sets optional keys to undefined, so strict equality also
      // proves that absent optional keys stay absent.
      if (result.ok) expect(result.scene).toStrictEqual(scene);
    }),
  );
});

// The injected input is a mutable plain-object form of a scene, as `JSON.parse` would give.
type Doc = Record<string, any>;
type Injected = { readonly input: Doc; readonly path: string };
type ListName = 'walls' | 'emitters';

// Built independently of `serializeScene`, so this property isolates the parser.
const toDoc = (scene: Scene): Doc => ({ format: 'echocore-scene', ...structuredClone(scene) });

const join = (base: string, key: string): string => (base === '' ? key : `${base}.${key}`);

// Lists can be empty in a valid scene; violations that need an entity add one valid entity first.
function ensureEntity(doc: Doc, list: ListName): void {
  if (doc[list].length > 0) return;
  if (list === 'walls') {
    doc.walls.push({ id: 'w-added', a: { x: 0, y: 0 }, b: { x: doc.bounds.width, y: doc.bounds.height } });
  } else {
    doc.emitters.push({ id: 'e-added', position: { x: 0, y: 0 } });
  }
}

const entityArb = (scene: Scene): fc.Arbitrary<{ list: ListName; index: number }> =>
  fc
    .constantFrom<ListName>('walls', 'emitters')
    .chain((list) => fc.nat({ max: Math.max(1, scene[list].length) - 1 }).map((index) => ({ list, index })));

type ObjectRef = { readonly path: string; readonly allowed: readonly string[]; readonly get: (doc: Doc) => Doc };

const POINT_KEYS = ['x', 'y'];

function objectRefs(scene: Scene): ObjectRef[] {
  const refs: ObjectRef[] = [
    { path: '', allowed: ['format', 'version', 'bounds', 'walls', 'emitters', 'start', 'meta'], get: (d) => d },
    { path: 'bounds', allowed: ['width', 'height'], get: (d) => d.bounds },
  ];
  scene.walls.forEach((_, i) => {
    refs.push({ path: `walls[${i}]`, allowed: ['id', 'a', 'b', 'tags'], get: (d) => d.walls[i] });
    refs.push({ path: `walls[${i}].a`, allowed: POINT_KEYS, get: (d) => d.walls[i].a });
    refs.push({ path: `walls[${i}].b`, allowed: POINT_KEYS, get: (d) => d.walls[i].b });
  });
  scene.emitters.forEach((_, i) => {
    refs.push({ path: `emitters[${i}]`, allowed: ['id', 'position', 'tags'], get: (d) => d.emitters[i] });
    refs.push({ path: `emitters[${i}].position`, allowed: POINT_KEYS, get: (d) => d.emitters[i].position });
  });
  if (scene.start) {
    refs.push({ path: 'start', allowed: ['position', 'heading'], get: (d) => d.start });
    refs.push({ path: 'start.position', allowed: POINT_KEYS, get: (d) => d.start.position });
  }
  if (scene.meta) refs.push({ path: 'meta', allowed: ['name', 'source'], get: (d) => d.meta });
  return refs;
}

// Identifier-like names keep paths unambiguous; the constants are near-misses of real keys and
// names that shadow `Object.prototype` members.
const keyNameArb = fc.oneof(
  fc.stringMatching(/^[A-Za-z_][A-Za-z0-9_]{0,11}$/),
  fc.constantFrom('Format', 'X', 'tag', 'heading', 'position', 'constructor', 'toString', 'hasOwnProperty'),
);

type PointRef = { readonly path: string; readonly get: (doc: Doc) => Doc };

function pointRefs(scene: Scene): PointRef[] {
  const refs: PointRef[] = [];
  scene.walls.forEach((_, i) => {
    refs.push({ path: `walls[${i}].a`, get: (d) => d.walls[i].a });
    refs.push({ path: `walls[${i}].b`, get: (d) => d.walls[i].b });
  });
  scene.emitters.forEach((_, i) => refs.push({ path: `emitters[${i}].position`, get: (d) => d.emitters[i].position }));
  if (scene.start) refs.push({ path: 'start.position', get: (d) => d.start.position });
  if (refs.length === 0) {
    refs.push({
      path: 'emitters[0].position',
      get: (d) => {
        ensureEntity(d, 'emitters');
        return d.emitters[0].position;
      },
    });
  }
  return refs;
}

const notOne = (v: unknown): boolean => v !== 1;

const injections: Readonly<Record<string, (scene: Scene) => fc.Arbitrary<Injected>>> = {
  unknownKey: (scene) =>
    fc
      .constantFrom(...objectRefs(scene))
      .chain((ref) => fc.tuple(fc.constant(ref), keyNameArb.filter((k) => !ref.allowed.includes(k)), fc.jsonValue()))
      .map(([ref, key, value]) => {
        const input = toDoc(scene);
        // defineProperty creates an own key even for `__proto__`, exactly as JSON.parse would.
        Object.defineProperty(ref.get(input), key, { value, enumerable: true, writable: true, configurable: true });
        return { input, path: join(ref.path, key) };
      }),

  wrongFormat: (scene) =>
    fc
      .oneof(fc.constantFrom('EchoCore-scene', 'echocore-scene ', 'echocore-scene-v1', ''), fc.jsonValue())
      .filter((v) => v !== 'echocore-scene')
      .map((value) => ({ input: { ...toDoc(scene), format: value }, path: 'format' })),

  wrongVersion: (scene) =>
    fc
      .oneof(fc.constantFrom(0, 2, -1, 1.5, '1', true, null, [1]), fc.jsonValue())
      .filter(notOne)
      .map((value) => ({ input: { ...toDoc(scene), version: value }, path: 'version' })),

  // At least 0.01 m outside, so a moved wall endpoint cannot also make the wall degenerate
  // (exact boundaries are example tests).
  outOfRangeCoordinate: (scene) =>
    fc
      .tuple(fc.constantFrom(...pointRefs(scene)), fc.constantFrom('x' as const, 'y' as const))
      .chain(([ref, axis]) => {
        const size = axis === 'x' ? scene.bounds.width : scene.bounds.height;
        const value = fc.oneof(
          finiteIn(-1e6, -0.01),
          finiteIn(size + 0.01, size + 1e6),
          fc.constantFrom(-Number.MAX_VALUE, Number.MAX_VALUE),
        );
        return fc.tuple(fc.constant(ref), fc.constant(axis), value);
      })
      .map(([ref, axis, value]) => {
        const input = toDoc(scene);
        ref.get(input)[axis] = value;
        return { input, path: `${ref.path}.${axis}` };
      }),

  // Injected directly, because JSON cannot carry NaN or Infinity.
  nonFiniteNumber: (scene) => {
    const numberRefs: PointRef[] = [
      { path: 'bounds', get: (d) => d.bounds },
      ...pointRefs(scene),
      ...(scene.start ? [{ path: 'start', get: (d: Doc) => d.start }] : []),
    ];
    return fc
      .tuple(fc.constantFrom(...numberRefs), fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY))
      .chain(([ref, value]) => {
        const keys = ref.path === 'bounds' ? ['width', 'height'] : ref.path === 'start' ? ['heading'] : ['x', 'y'];
        return fc.tuple(fc.constant(ref), fc.constantFrom(...keys), fc.constant(value));
      })
      .map(([ref, key, value]) => {
        const input = toDoc(scene);
        ref.get(input)[key] = value;
        return { input, path: `${ref.path}.${key}` };
      });
  },

  // b moved to within 0.0007 m per axis of a (length < 0.001), still in bounds.
  degenerateWall: (scene) =>
    fc
      .tuple(
        fc.nat({ max: Math.max(1, scene.walls.length) - 1 }),
        fc.double({ min: -0.0007, max: 0.0007, noNaN: true }),
        fc.double({ min: -0.0007, max: 0.0007, noNaN: true }),
      )
      .map(([i, dx, dy]) => {
        const input = toDoc(scene);
        ensureEntity(input, 'walls');
        const wall = input.walls[i];
        const clamp = (v: number, max: number): number => Math.min(max, Math.max(0, v));
        wall.b = { x: clamp(wall.a.x + dx, input.bounds.width), y: clamp(wall.a.y + dy, input.bounds.height) };
        return { input, path: `walls[${i}]` };
      }),

  // A copy of entity i inserted at a later index k; the later occurrence is the one reported.
  duplicateId: (scene) =>
    entityArb(scene)
      .chain(({ list, index }) => {
        const length = Math.max(1, scene[list].length);
        return fc.tuple(fc.constant(list), fc.constant(index), fc.integer({ min: index + 1, max: length }));
      })
      .map(([list, i, k]) => {
        const input = toDoc(scene);
        ensureEntity(input, list);
        input[list].splice(k, 0, structuredClone(input[list][i]));
        return { input, path: `${list}[${k}].id` };
      }),

  // Includes astral ids that fit the limit in code points but not in code units.
  overLongId: (scene) =>
    fc
      .tuple(
        entityArb(scene),
        fc.oneof(
          fc.string({ minLength: SCENE_LIMITS.maxIdLength + 1, maxLength: SCENE_LIMITS.maxIdLength + 40 }),
          fc.string({ unit: fc.constant('\u{1F600}'), minLength: SCENE_LIMITS.maxIdLength / 2 + 1, maxLength: SCENE_LIMITS.maxIdLength }),
        ),
      )
      .map(([{ list, index }, id]) => {
        const input = toDoc(scene);
        ensureEntity(input, list);
        input[list][index].id = id;
        return { input, path: `${list}[${index}].id` };
      }),

  // Inserted at position k of an otherwise valid tag list.
  overLongTag: (scene) =>
    fc
      .tuple(
        entityArb(scene),
        fc.nat({ max: SCENE_LIMITS.maxTags - 1 }),
        fc.oneof(
          fc.string({ minLength: SCENE_LIMITS.maxTagLength + 1, maxLength: SCENE_LIMITS.maxTagLength + 40 }),
          fc.string({ unit: fc.constant('\u{1F600}'), minLength: SCENE_LIMITS.maxTagLength / 2 + 1, maxLength: SCENE_LIMITS.maxTagLength }),
        ),
      )
      .map(([{ list, index }, position, tag]) => {
        const input = toDoc(scene);
        ensureEntity(input, list);
        const entity = input[list][index];
        const tags: string[] = (entity.tags ?? []).slice(0, SCENE_LIMITS.maxTags - 1);
        const k = Math.min(position, tags.length);
        tags.splice(k, 0, tag);
        entity.tags = tags;
        return { input, path: `${list}[${index}].tags[${k}]` };
      }),

  // Each tag is valid; only the count is wrong.
  tooManyTags: (scene) =>
    fc
      .tuple(entityArb(scene), fc.array(tagArb, { minLength: SCENE_LIMITS.maxTags + 1, maxLength: SCENE_LIMITS.maxTags + 8 }))
      .map(([{ list, index }, tags]) => {
        const input = toDoc(scene);
        ensureEntity(input, list);
        input[list][index].tags = tags;
        return { input, path: `${list}[${index}].tags` };
      }),

  // An unknown key in meta, or a name/source that is not a string of at most 200 code units.
  badMetaKey: (scene) =>
    fc
      .oneof(
        fc.tuple(
          keyNameArb.filter((k) => k !== 'name' && k !== 'source'),
          fc.jsonValue() as fc.Arbitrary<unknown>,
        ),
        fc.tuple(
          fc.constantFrom('name', 'source'),
          fc.oneof(
            fc.string({ minLength: SCENE_LIMITS.maxMetaLength + 1, maxLength: SCENE_LIMITS.maxMetaLength + 60 }),
            fc.string({
              unit: fc.constant('\u{1F600}'),
              minLength: SCENE_LIMITS.maxMetaLength / 2 + 1,
              maxLength: SCENE_LIMITS.maxMetaLength,
            }),
            fc.constantFrom<unknown>(0, null, true, ['name'], { text: 'name' }),
          ),
        ),
      )
      .map(([key, value]) => {
        const input = toDoc(scene);
        input.meta = input.meta ?? {};
        Object.defineProperty(input.meta, key, { value, enumerable: true, writable: true, configurable: true });
        return { input, path: `meta.${key}` };
      }),
};

// `kind` is carried only so a counterexample names the violation it injected.
const invalidSceneArb = sceneArb.chain((scene) =>
  fc.oneof(...Object.entries(injections).map(([kind, inject]) => inject(scene).map((injected) => ({ kind, ...injected })))),
);

// core-sdk Property 3: invalid scenes are rejected
test('a valid scene with one injected violation is rejected at the injected path, with no scene', () => {
  fc.assert(
    fc.property(
      invalidSceneArb,
      ({ input, path }) => {
        const result = parseScene(input);
        expect(result.ok).toBe(false);
        expect(Object.hasOwn(result, 'scene')).toBe(false);
        if (!result.ok) expect(result.errors.map((e) => e.path)).toContain(path);
      },
    ),
  );
});
