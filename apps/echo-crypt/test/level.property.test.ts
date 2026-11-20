import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { parseLevel } from '../src/level';
import { levelJsonArb } from './arbitraries';
import type { LevelJson, PointJson, WallJson } from './arbitraries';

/** Parameters for the injections that need a choice: which wraith, which wall, which unknown key. */
interface Choice {
  readonly unknownKey: string;
  readonly wraithPick: number;
  readonly wallPick: number;
  /** Position along the chosen wall, away from its endpoints. */
  readonly along: number;
}

/** Applies one violation to `level` in place and returns the path the error must have. */
type Inject = (level: LevelJson, choice: Choice) => string;

const KNOWN_KEYS = new Set([
  'format', 'version', 'id', 'name', 'floor', 'seed', 'scene', 'player', 'key', 'door', 'exit', 'stones', 'wraiths',
  'position', 'heading', 'radius', 'wallId', 'activate', 'patrol', 'hearingThreshold', 'speedScale', 'x', 'y',
]);

const choiceArb: fc.Arbitrary<Choice> = fc.record({
  unknownKey: fc.stringMatching(/^[a-z][A-Za-z0-9]{0,11}$/).filter((k) => !KNOWN_KEYS.has(k)),
  wraithPick: fc.nat(),
  wallPick: fc.nat(),
  along: fc.double({ min: 0.1, max: 0.9, noNaN: true }),
});

function set(obj: object, key: string, value: unknown): void {
  (obj as Record<string, unknown>)[key] = value;
}

function wraithIndex(level: LevelJson, c: Choice): number {
  return c.wraithPick % level.wraiths.length;
}

/** A point `offset` m from `wall`, on the side that stays inside the bounds. */
function pointBesideWall(level: LevelJson, wall: WallJson, along: number, offset: number): PointJson {
  const dx = wall.b.x - wall.a.x;
  const dy = wall.b.y - wall.a.y;
  const length = Math.hypot(dx, dy);
  const base = { x: wall.a.x + along * dx, y: wall.a.y + along * dy };
  const { width, height } = level.scene.bounds;
  for (const side of [1, -1]) {
    const p = { x: base.x - (side * offset * dy) / length, y: base.y + (side * offset * dx) / length };
    if (p.x >= 0 && p.x <= width && p.y >= 0 && p.y <= height) return p;
  }
  throw new Error(`no in-bounds side beside wall ${wall.id}`);
}

// The design's violation catalog, one entry per value, so every run checks every violation.
const CATALOG: readonly (readonly [string, Inject])[] = [
  ['unknown key at the root', (l, c) => (set(l, c.unknownKey, true), c.unknownKey)],
  ['unknown key in player', (l, c) => (set(l.player, c.unknownKey, true), `player.${c.unknownKey}`)],
  ['unknown key in key', (l, c) => (set(l.key, c.unknownKey, true), `key.${c.unknownKey}`)],
  ['unknown key in exit', (l, c) => (set(l.exit, c.unknownKey, true), `exit.${c.unknownKey}`)],
  ['unknown key in a wraith', (l, c) => {
    const i = wraithIndex(l, c);
    set(l.wraiths[i]!, c.unknownKey, true);
    return `wraiths[${i}].${c.unknownKey}`;
  }],
  ['format "echocore-scene"', (l) => ((l.format = 'echocore-scene'), 'format')],
  ['version 2', (l) => ((l.version = 2), 'version')],
  ['id "Bad_Id"', (l) => ((l.id = 'Bad_Id'), 'id')],
  ['id of 33 characters', (l) => ((l.id = 'a'.repeat(33)), 'id')],
  ['empty name', (l) => ((l.name = ''), 'name')],
  ['name of 61 characters', (l) => ((l.name = 'n'.repeat(61)), 'name')],
  ['floor "lava"', (l) => ((l.floor = 'lava'), 'floor')],
  ['seed -1', (l) => ((l.seed = -1), 'seed')],
  ['seed 2^32', (l) => ((l.seed = 4294967296), 'seed')],
  ['seed 1.5', (l) => ((l.seed = 1.5), 'seed')],
  ['player x beyond the width', (l) => ((l.player.position.x = l.scene.bounds.width + 1), 'player.position.x')],
  ['player x as a string', (l) => (set(l.player.position, 'x', '1'), 'player.position.x')],
  ['key 0.1 m from a wall', (l, c) => {
    const wall = l.scene.walls[c.wallPick % l.scene.walls.length]!;
    l.key.position = pointBesideWall(l, wall, c.along, 0.1);
    return 'key.position';
  }],
  ['exit radius 0.4', (l) => ((l.exit.radius = 0.4), 'exit.radius')],
  ['exit radius 3.1', (l) => ((l.exit.radius = 3.1), 'exit.radius')],
  ['door naming no wall', (l) => ((l.door.wallId = 'no-such-wall'), 'door.wallId')],
  ['stones 6', (l) => ((l.stones = 6), 'stones')],
  ['stones 1.5', (l) => ((l.stones = 1.5), 'stones')],
  ['a fourth wraith', (l) => {
    const first = l.wraiths[0]!;
    for (let n = 0; l.wraiths.length < 4; n++) l.wraiths.push({ ...first, id: `extra-${n}`, patrol: [...first.patrol] });
    return 'wraiths';
  }],
  ['a repeated wraith id', (l) => {
    const first = l.wraiths[0]!;
    if (l.wraiths.length < 2) l.wraiths.push({ ...first, patrol: [...first.patrol] });
    else l.wraiths[1]!.id = first.id;
    return 'wraiths[1].id';
  }],
  ['patrol with 0 points', (l, c) => {
    const i = wraithIndex(l, c);
    l.wraiths[i]!.patrol = [];
    return `wraiths[${i}].patrol`;
  }],
  ['patrol with 17 points', (l, c) => {
    const i = wraithIndex(l, c);
    const start = l.wraiths[i]!.patrol[0]!;
    l.wraiths[i]!.patrol = Array.from({ length: 17 }, () => ({ ...start }));
    return `wraiths[${i}].patrol`;
  }],
  ['activate "dawn"', (l, c) => {
    const i = wraithIndex(l, c);
    l.wraiths[i]!.activate = 'dawn';
    return `wraiths[${i}].activate`;
  }],
  ...[0, 1.1].map((v): readonly [string, Inject] => [`hearingThreshold ${v}`, (l, c) => {
    const i = wraithIndex(l, c);
    l.wraiths[i]!.hearingThreshold = v;
    return `wraiths[${i}].hearingThreshold`;
  }]),
  ...[0.4, 1.6].map((v): readonly [string, Inject] => [`speedScale ${v}`, (l, c) => {
    const i = wraithIndex(l, c);
    l.wraiths[i]!.speedScale = v;
    return `wraiths[${i}].speedScale`;
  }]),
  ['a scene wall endpoint outside the bounds', (l, c) => {
    const k = c.wallPick % l.scene.walls.length;
    l.scene.walls[k]!.a.x = l.scene.bounds.width + 1;
    return `scene.walls[${k}].a.x`;
  }],
  ['scene version 2', (l) => ((l.scene.version = 2), 'scene.version')],
];

/** Every object and array reachable from `value`. */
function containers(value: unknown, found = new Set<object>()): Set<object> {
  if (typeof value === 'object' && value !== null && !found.has(value)) {
    found.add(value);
    for (const child of Object.values(value)) containers(child, found);
  }
  return found;
}

describe('parseLevel', () => {
  // echo-crypt Property 6: the level validator rejects every single injected violation at its path
  it('accepts every valid base without sharing structure, and rejects each single injected violation at its path', () => {
    fc.assert(
      fc.property(levelJsonArb, choiceArb, (base, choice) => {
        const baseBefore = structuredClone(base);
        const accepted = parseLevel(base);
        expect(base).toEqual(baseBefore);
        expect(accepted.ok).toBe(true);
        if (!accepted.ok) return;
        const inputContainers = containers(base);
        for (const part of containers(accepted.level)) expect(inputContainers.has(part)).toBe(false);
        expect(accepted.level.player.heading).toBeGreaterThan(-Math.PI);
        expect(accepted.level.player.heading).toBeLessThanOrEqual(Math.PI);

        for (const [label, inject] of CATALOG) {
          const input = structuredClone(base);
          const path = inject(input, choice);
          const before = structuredClone(input);
          const result = parseLevel(input);
          expect(result.ok, label).toBe(false);
          expect('level' in result, label).toBe(false);
          if (result.ok) continue;
          expect(result.errors.length, label).toBeGreaterThanOrEqual(1);
          expect(result.errors.length, label).toBeLessThanOrEqual(50);
          expect(result.errors.map((e) => e.path), label).toContain(path);
          expect(input, label).toEqual(before);
        }
      }),
    );
  }, 60_000);
});
