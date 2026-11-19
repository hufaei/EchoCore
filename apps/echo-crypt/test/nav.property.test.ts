import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { wallsBetween } from '@jltnoorg/echocore';
import type { Scene, Vec2, Wall } from '@jltnoorg/echocore';
import { buildNavGrid, findPath, nearestReachableCell } from '../src/nav';
import { smallSceneArb } from './scene-arbitraries';

/**
 * An oracle nav graph built from first principles (design "Navigation grid and A*"), sharing no
 * code with `src/nav.ts` or `src/geometry.ts`; only the edge test uses the core `wallsBetween`.
 */
interface Oracle {
  readonly cols: number;
  readonly rows: number;
  readonly walkable: readonly boolean[];
  center(i: number): Vec2;
  /** Neighbor `j` and step cost of each edge out of `i`. */
  edges(i: number): readonly { readonly j: number; readonly cost: number }[];
}

const CELL = 0.5;
const OFFSETS: readonly (readonly [number, number])[] = [
  [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1],
];

function distanceToSegment(p: Vec2, w: Wall): number {
  const ex = w.b.x - w.a.x;
  const ey = w.b.y - w.a.y;
  const t = Math.max(0, Math.min(1, ((p.x - w.a.x) * ex + (p.y - w.a.y) * ey) / (ex * ex + ey * ey)));
  return Math.hypot(p.x - (w.a.x + t * ex), p.y - (w.a.y + t * ey));
}

function buildOracle(scene: Scene, clearance: number): Oracle {
  const cols = Math.ceil(scene.bounds.width / CELL);
  const rows = Math.ceil(scene.bounds.height / CELL);
  const center = (i: number): Vec2 => ({ x: ((i % cols) + 0.5) * CELL, y: (Math.floor(i / cols) + 0.5) * CELL });
  const walkable = Array.from({ length: cols * rows }, (_, i) => {
    const p = center(i);
    return p.x <= scene.bounds.width && p.y <= scene.bounds.height && scene.walls.every((w) => distanceToSegment(p, w) >= clearance);
  });
  const cell = (c: number, r: number): number => (c >= 0 && r >= 0 && c < cols && r < rows ? r * cols + c : -1);
  const adjacency = walkable.map((ok, i) => {
    if (!ok) return [];
    const c = i % cols;
    const r = Math.floor(i / cols);
    const out: { j: number; cost: number }[] = [];
    for (const [dc, dr] of OFFSETS) {
      const j = cell(c + dc, r + dr);
      if (j < 0 || !walkable[j]) continue;
      const diagonal = dc !== 0 && dr !== 0;
      if (diagonal && (!walkable[cell(c + dc, r)] || !walkable[cell(c, r + dr)])) continue;
      if (wallsBetween(scene, center(i), center(j)) !== 0) continue;
      out.push({ j, cost: diagonal ? Math.SQRT2 : 1 });
    }
    return out;
  });
  return { cols, rows, walkable, center, edges: (i) => adjacency[i]! };
}

/** Plain Dijkstra over the oracle graph: shortest cost to every reachable cell. */
function dijkstra(oracle: Oracle, start: number): Map<number, number> {
  const dist = new Map<number, number>([[start, 0]]);
  const done = new Set<number>();
  for (;;) {
    let at = -1;
    let best = Infinity;
    for (const [i, d] of dist) if (!done.has(i) && d < best) { at = i; best = d; }
    if (at < 0) return dist;
    done.add(at);
    for (const { j, cost } of oracle.edges(at)) {
      const d = best + cost;
      if (d < (dist.get(j) ?? Infinity)) dist.set(j, d);
    }
  }
}

const caseArb = fc.record({
  scene: smallSceneArb,
  clearance: fc.constantFrom(0.3, 0.35),
  startPick: fc.nat(),
  goalPick: fc.nat(),
  /** Half of the goals are drawn from the reachable cells, so found paths are common. */
  goalFromReachable: fc.boolean(),
}).filter(({ scene, clearance }) => buildOracle(scene, clearance).walkable.some(Boolean));

describe('nav', () => {
  // echo-crypt Property 4: A* paths are shortest connected walkable chains, and none only when unreachable
  it('finds shortest connected walkable chains, and none only when the goal is unreachable', () => {
    fc.assert(
      fc.property(caseArb, ({ scene, clearance, startPick, goalPick, goalFromReachable }) => {
        const oracle = buildOracle(scene, clearance);
        const grid = buildNavGrid(scene, clearance);
        expect([grid.cols, grid.rows]).toEqual([oracle.cols, oracle.rows]);

        const walkableCells = oracle.walkable.flatMap((ok, i) => (ok ? [i] : []));
        const start = walkableCells[startPick % walkableCells.length]!;
        const reach = dijkstra(oracle, start);
        const reachable = [...reach.keys()];
        const goal = goalFromReachable ? reachable[goalPick % reachable.length]! : goalPick % (oracle.cols * oracle.rows);

        const path = findPath(grid, start, goal);
        expect(path === null).toBe(!reach.has(goal));
        if (path !== null) {
          expect(path[0]).toBe(start);
          expect(path[path.length - 1]).toBe(goal);
          let cost = 0;
          for (let k = 0; k < path.length; k++) {
            expect(oracle.walkable[path[k]!]).toBe(true);
            if (k === 0) continue;
            const edge = oracle.edges(path[k - 1]!).find((e) => e.j === path[k]);
            expect(edge, `step ${path[k - 1]} -> ${path[k]} is not an oracle edge`).toBeDefined();
            cost += edge!.cost;
          }
          expect(Math.abs(cost - reach.get(goal)!)).toBeLessThanOrEqual(1e-9);
          return;
        }

        const target = oracle.center(goal);
        const near = nearestReachableCell(grid, start, target);
        expect(near).not.toBeNull();
        expect(reach.has(near!)).toBe(true);
        const d = (i: number): number => {
          const c = oracle.center(i);
          return Math.hypot(c.x - target.x, c.y - target.y);
        };
        for (const i of reachable) {
          expect(d(i) < d(near!) || (d(i) === d(near!) && i < near!), `cell ${i} beats ${near}`).toBe(false);
        }
      }),
    );
  }, 30_000); // about 1 s alone, but 4 s or more beside the whole-run simulation properties
});
