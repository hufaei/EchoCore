import { describe, expect, it } from 'vitest';
import { parseScene } from '@jltnoorg/echocore';
import type { Scene } from '@jltnoorg/echocore';
import { PLAYER_RADIUS_METERS, WRAITH_RADIUS_METERS } from '../src/config';
import { buildNavGrid, cellOf, findPath, isConnected, nearestReachableCell } from '../src/nav';

type WallJson = { id: string; a: { x: number; y: number }; b: { x: number; y: number } };

function scene(width: number, height: number, walls: WallJson[]): Scene {
  const result = parseScene({ format: 'echocore-scene', version: 1, bounds: { width, height }, walls, emitters: [] });
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.scene;
}

/** Index of cell `(c, r)` on a grid with `cols` columns. */
const at = (cols: number, c: number, r: number): number => r * cols + c;

describe('buildNavGrid', () => {
  it('covers 10.2 m x 4 m with 21 x 8 cells, and the last column, centered outside the bounds, is unwalkable', () => {
    const grid = buildNavGrid(scene(10.2, 4, []), WRAITH_RADIUS_METERS);
    expect([grid.cols, grid.rows]).toEqual([21, 8]);
    for (let r = 0; r < 8; r++) {
      expect(grid.walkable[at(21, 20, r)]).toBe(false);
      expect(grid.walkable[at(21, 19, r)]).toBe(true);
    }
  });

  it('does not connect a diagonal past a corner whose orthogonal cell is unwalkable, even with no wall on the diagonal', () => {
    // A 0.1 m post at the center of cell (2, 1) makes only that cell unwalkable.
    const post: WallJson = { id: 'post', a: { x: 1.25, y: 0.7 }, b: { x: 1.25, y: 0.8 } };
    const blocked = buildNavGrid(scene(4, 4, [post]), WRAITH_RADIUS_METERS);
    const free = buildNavGrid(scene(4, 4, []), WRAITH_RADIUS_METERS);
    const [a, b] = [at(8, 1, 1), at(8, 2, 2)];
    expect([blocked.walkable[a], blocked.walkable[b], blocked.walkable[at(8, 1, 2)], blocked.walkable[at(8, 2, 1)]]).toEqual([true, true, true, false]);
    expect(isConnected(blocked, a, b)).toBe(false);
    expect(isConnected(blocked, b, a)).toBe(false);
    expect(isConnected(free, a, b)).toBe(true);
  });

  it('cuts the edge between two walkable cells when a thin wall crosses the segment between their centers', () => {
    // A 0.057 m wall across the midpoint of the diagonal from (1, 1) to (2, 2), at least 0.3 m from all four centers.
    const sliver: WallJson = { id: 'sliver', a: { x: 0.98, y: 1.02 }, b: { x: 1.02, y: 0.98 } };
    const grid = buildNavGrid(scene(4, 4, [sliver]), PLAYER_RADIUS_METERS);
    const cells = [at(8, 1, 1), at(8, 2, 1), at(8, 1, 2), at(8, 2, 2)];
    expect(cells.map((i) => grid.walkable[i])).toEqual([true, true, true, true]);
    expect(isConnected(grid, at(8, 1, 1), at(8, 2, 2))).toBe(false);
    expect(isConnected(grid, at(8, 1, 1), at(8, 2, 1))).toBe(true);
    expect(isConnected(grid, at(8, 2, 1), at(8, 2, 2))).toBe(true);
  });
});

describe('findPath and nearestReachableCell', () => {
  it('gives no path to a target behind a full wall, and sends the wraith to the nearest reachable cell, ties to the lower index', () => {
    // A wall across the whole room at x = 3; columns 0 to 4 are reachable from the west.
    const s = scene(6, 4, [{ id: 'split', a: { x: 3, y: 0 }, b: { x: 3, y: 4 } }]);
    const grid = buildNavGrid(s, WRAITH_RADIUS_METERS);
    const start = cellOf(grid, { x: 0.75, y: 0.75 });
    const target = { x: 4.75, y: 2 }; // halfway between rows 3 and 4
    expect(findPath(grid, start, cellOf(grid, target))).toBeNull();
    expect(nearestReachableCell(grid, start, target)).toBe(at(12, 4, 3));
  });
});
