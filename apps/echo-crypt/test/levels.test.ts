import { describe, expect, it } from 'vitest';
import type { Vec2 } from '@jltnoorg/echocore';
import { PLAYER_RADIUS_METERS, WRAITH_RADIUS_METERS } from '../src/config';
import type { Level, WraithSpec } from '../src/level';
import { SHIPPED_LEVEL_IDS, SHIPPED_LEVEL_TEXTS, loadShippedLevels } from '../src/levels';
import { buildNavGrid, cellOf, isConnected } from '../src/nav';
import type { NavGrid } from '../src/nav';
import { sceneWithoutWall } from '../src/sim';

const NORTH = -Math.PI / 2;

/** The design's "Levels" tables, except the wall coordinates (counted here, walked by the level checks). */
const EXPECTED: readonly (Omit<Level, 'scene' | 'wraiths'> & { walls: number; wraiths: readonly WraithSpec[] })[] = [
  {
    id: 'antechamber', name: 'The Antechamber', floor: 'stone', seed: 1001, stones: 2, walls: 14,
    player: { position: { x: 3.5, y: 6 }, heading: 0 },
    key: { x: 9, y: 2 }, doorWallId: 'door', exit: { position: { x: 15.5, y: 6 }, radiusMeters: 1 },
    wraiths: [{
      id: 'warden', activate: 'key', hearingThreshold: 0.02, speedScale: 0.7,
      patrol: [{ x: 8.5, y: 10 }, { x: 11.5, y: 10 }, { x: 11.5, y: 6.5 }, { x: 8.5, y: 6.5 }],
    }],
  },
  {
    id: 'ossuary', name: 'The Ossuary', floor: 'bone', seed: 2002, stones: 2, walls: 25,
    player: { position: { x: 1, y: 19 }, heading: NORTH },
    key: { x: 20.5, y: 5.5 }, doorWallId: 'door', exit: { position: { x: 20.5, y: 14.5 }, radiusMeters: 1.2 },
    wraiths: [
      { id: 'rattler', activate: 'start', hearingThreshold: 0.02, speedScale: 1, patrol: [{ x: 3, y: 10 }, { x: 25, y: 10 }] },
      { id: 'keeper', activate: 'start', hearingThreshold: 0.02, speedScale: 1, patrol: [{ x: 14, y: 1 }, { x: 14, y: 19 }] },
    ],
  },
  {
    id: 'bell-crypt', name: 'The Bell Crypt', floor: 'water', seed: 3003, stones: 3, walls: 35,
    player: { position: { x: 3, y: 11 }, heading: 0 },
    key: { x: 24, y: 4 }, doorWallId: 'door', exit: { position: { x: 29, y: 11 }, radiusMeters: 1.2 },
    wraiths: [{
      id: 'bellwarden', activate: 'start', hearingThreshold: 0.01, speedScale: 1,
      patrol: [{ x: 23.5, y: 11 }, { x: 23.5, y: 6.5 }, { x: 23.5, y: 11 }, { x: 23.5, y: 15.5 }],
    }],
  },
];

describe('shipped levels', () => {
  it('bundles one text per shipped id, in play order', () => {
    expect(SHIPPED_LEVEL_IDS).toEqual(['antechamber', 'ossuary', 'bell-crypt']);
    expect(SHIPPED_LEVEL_TEXTS.map((t) => t.id)).toEqual(SHIPPED_LEVEL_IDS);
  });

  it.each(EXPECTED)('$name parses and matches the design', ({ walls, ...expected }) => {
    const entry = loadShippedLevels(SHIPPED_LEVEL_TEXTS).find((e) => e.id === expected.id);
    if (!entry?.playable) throw new Error(`${expected.id} is unavailable: ${JSON.stringify(entry)}`);
    const { scene, ...level } = entry.level;
    expect(level).toEqual(expected);
    expect(scene.walls).toHaveLength(walls);
    expect(scene.walls.some((w) => w.id === level.doorWallId)).toBe(true);
  });

  it.each([
    ['text that is not JSON', '{ "format": "echocrypt-level",', { path: '', message: 'the level file is not valid JSON' }],
    ['a bad field', null, { path: 'stones', message: 'stones must be a whole number from 0 to 5' }],
  ])('marks a level with %s unavailable with its first error, and keeps the others playable', (_, brokenText, firstError) => {
    const texts = SHIPPED_LEVEL_TEXTS.map((t) => {
      if (t.id !== 'ossuary') return t;
      const json = JSON.parse(t.text) as Record<string, unknown>;
      json.stones = 9;
      return { id: t.id, text: brokenText ?? JSON.stringify(json) };
    });
    const entries = loadShippedLevels(texts);
    expect(entries.map((e) => [e.id, e.playable])).toEqual([['antechamber', true], ['ossuary', false], ['bell-crypt', true]]);
    expect(entries[1]).toEqual({ id: 'ossuary', playable: false, firstError });
  });
});

/** Every cell reachable from the cell containing `from`, flooded over the grid's connected neighbors. */
function flood(grid: NavGrid, from: Vec2): ReadonlySet<number> {
  const start = cellOf(grid, from);
  if (!grid.walkable[start]) throw new Error(`the cell of (${from.x}, ${from.y}) is not walkable`);
  const seen = new Set([start]);
  const queue = [start];
  while (queue.length > 0) {
    const i = queue.shift()!;
    const c = i % grid.cols;
    const r = Math.floor(i / grid.cols);
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        const [nc, nr] = [c + dc, r + dr];
        if ((dc === 0 && dr === 0) || nc < 0 || nr < 0 || nc >= grid.cols || nr >= grid.rows) continue;
        const j = nr * grid.cols + nc;
        if (!seen.has(j) && isConnected(grid, i, j)) {
          seen.add(j);
          queue.push(j);
        }
      }
    }
  }
  return seen;
}

// An unavailable level is already reported by the "parses and matches the design" test above.
const playable = loadShippedLevels(SHIPPED_LEVEL_TEXTS).flatMap((entry) => (entry.playable ? [entry.level] : []));

// R17.2, as the design's "Level checks" states them.
describe.each(playable)('level checks: $name', (level) => {
  const closed = buildNavGrid(level.scene, PLAYER_RADIUS_METERS);
  const open = buildNavGrid(sceneWithoutWall(level.scene, level.doorWallId), PLAYER_RADIUS_METERS);

  it('with the door closed, the player can reach the key but not the exit', () => {
    const reach = flood(closed, level.player.position);
    expect(reach.has(cellOf(closed, level.key))).toBe(true);
    expect(reach.has(cellOf(closed, level.exit.position))).toBe(false);
  });

  it('with the door removed, the player can reach the exit and still no cell of the outermost ring', () => {
    // Removing a wall only adds walkable cells and edges, so this flood contains the closed-door one.
    const reach = flood(open, level.player.position);
    expect(reach.has(cellOf(open, level.exit.position))).toBe(true);
    const ring = [...reach].filter((i) => {
      const c = i % open.cols;
      const r = Math.floor(i / open.cols);
      return c === 0 || r === 0 || c === open.cols - 1 || r === open.rows - 1;
    });
    expect(ring).toEqual([]);
  });

  it.each(level.wraiths.map((w) => [w.id, w] as const))('wraith %s can walk to every patrol point with the door closed', (_, wraith) => {
    const grid = buildNavGrid(level.scene, WRAITH_RADIUS_METERS);
    const reach = flood(grid, wraith.patrol[0]!);
    const unreached = wraith.patrol.filter((p) => !reach.has(cellOf(grid, p)));
    expect(unreached).toEqual([]);
  });
});
