/**
 * The wraith navigation grid and A* (R9.8, R9.9). Edges are computed once per build into an
 * 8-bit mask per cell, so path finding does no geometry.
 */
import { wallsBetween } from '@jltnoorg/echocore';
import type { Scene, Vec2 } from '@jltnoorg/echocore';
import { CELL_METERS } from './config';
import { pointSegmentDistance } from './geometry';

export interface NavGrid {
  readonly cols: number;
  readonly rows: number;
  readonly clearanceMeters: number;
  /** One flag per cell index `r * cols + c`. */
  readonly walkable: readonly boolean[];
  /**
   * One 8-bit edge mask per cell, bit `k` for neighbor `NEIGHBORS[k]`. A plain array, not a typed
   * array, so deep-frozen states in tests stay legal.
   */
  readonly edges: readonly number[];
}

/** Neighbor offsets in expansion order: E, SE, S, SW, W, NW, N, NE. */
const NEIGHBORS: readonly (readonly [number, number])[] = [
  [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1],
];

export function cellCenter(grid: NavGrid, index: number): Vec2 {
  const c = index % grid.cols;
  const r = Math.floor(index / grid.cols);
  return { x: (c + 0.5) * CELL_METERS, y: (r + 0.5) * CELL_METERS };
}

/** The cell containing `p`, clamped to the grid. */
export function cellOf(grid: NavGrid, p: Vec2): number {
  const c = Math.min(grid.cols - 1, Math.max(0, Math.floor(p.x / CELL_METERS)));
  const r = Math.min(grid.rows - 1, Math.max(0, Math.floor(p.y / CELL_METERS)));
  return r * grid.cols + c;
}

function neighborIndex(grid: NavGrid | { cols: number; rows: number }, index: number, k: number): number {
  const [dc, dr] = NEIGHBORS[k]!;
  const c = (index % grid.cols) + dc;
  const r = Math.floor(index / grid.cols) + dr;
  if (c < 0 || r < 0 || c >= grid.cols || r >= grid.rows) return -1;
  return r * grid.cols + c;
}

/**
 * Builds the grid of 0.5 m cells over the scene bounds. A cell is walkable when its center lies in
 * the bounds and is at least `clearanceMeters` from every wall. Two cells are connected when they are
 * 8-neighbors, both walkable, a diagonal has both orthogonal cells walkable, and no wall crosses the
 * segment between their centers.
 */
export function buildNavGrid(scene: Scene, clearanceMeters: number): NavGrid {
  const cols = Math.ceil(scene.bounds.width / CELL_METERS);
  const rows = Math.ceil(scene.bounds.height / CELL_METERS);
  const shape = { cols, rows };
  const center = (i: number): Vec2 => ({ x: ((i % cols) + 0.5) * CELL_METERS, y: (Math.floor(i / cols) + 0.5) * CELL_METERS });
  const walkable: boolean[] = new Array<boolean>(cols * rows);
  for (let i = 0; i < cols * rows; i++) {
    const p = center(i);
    walkable[i] = p.x <= scene.bounds.width && p.y <= scene.bounds.height &&
      scene.walls.every((w) => pointSegmentDistance(p, w) >= clearanceMeters);
  }
  const edges: number[] = new Array<number>(cols * rows).fill(0);
  for (let i = 0; i < cols * rows; i++) {
    if (!walkable[i]) continue;
    for (let k = 0; k < 8; k++) {
      const j = neighborIndex(shape, i, k);
      if (j < 0 || !walkable[j]) continue;
      // Each edge is computed once, from its lower index, and mirrored.
      if (j < i) continue;
      const [dc, dr] = NEIGHBORS[k]!;
      if (dc !== 0 && dr !== 0) {
        const a = i + dc;
        const b = i + dr * cols;
        if (!walkable[a] || !walkable[b]) continue;
      }
      if (wallsBetween(scene, center(i), center(j)) !== 0) continue;
      edges[i] = edges[i]! | (1 << k);
      edges[j] = edges[j]! | (1 << ((k + 4) % 8));
    }
  }
  return { cols, rows, clearanceMeters, walkable, edges };
}

/** Whether `j` is a connected neighbor of `i`. */
export function isConnected(grid: NavGrid, i: number, j: number): boolean {
  for (let k = 0; k < 8; k++) {
    if (neighborIndex(grid, i, k) === j) return (grid.edges[i]! & (1 << k)) !== 0;
  }
  return false;
}

const isDiagonal = (k: number): boolean => k % 2 === 1;

function octile(grid: NavGrid, i: number, j: number): number {
  const dc = Math.abs((i % grid.cols) - (j % grid.cols));
  const dr = Math.abs(Math.floor(i / grid.cols) - Math.floor(j / grid.cols));
  return Math.max(dc, dr) + (Math.SQRT2 - 1) * Math.min(dc, dr);
}

interface Node { readonly f: number; readonly h: number; readonly index: number }

const before = (a: Node, b: Node): boolean =>
  a.f !== b.f ? a.f < b.f : a.h !== b.h ? a.h < b.h : a.index < b.index;

/** A binary min-heap ordered by `(f, h, index)`, so results are deterministic. */
class Heap {
  private readonly items: Node[] = [];
  get size(): number { return this.items.length; }
  push(node: Node): void {
    const items = this.items;
    items.push(node);
    let i = items.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (!before(items[i]!, items[parent]!)) break;
      [items[i], items[parent]] = [items[parent]!, items[i]!];
      i = parent;
    }
  }
  pop(): Node {
    const items = this.items;
    const top = items[0]!;
    const last = items.pop()!;
    if (items.length > 0) {
      items[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < items.length && before(items[l]!, items[m]!)) m = l;
        if (r < items.length && before(items[r]!, items[m]!)) m = r;
        if (m === i) break;
        [items[i], items[m]] = [items[m]!, items[i]!];
        i = m;
      }
    }
    return top;
  }
}

/** Runs A*; returns the path when found and the closed set either way. */
function search(grid: NavGrid, start: number, goal: number): { readonly path: number[] | null; readonly closed: ReadonlySet<number> } {
  const closed = new Set<number>();
  if (!grid.walkable[start]) return { path: null, closed };
  const g = new Map<number, number>([[start, 0]]);
  const parent = new Map<number, number>();
  const open = new Heap();
  const h0 = octile(grid, start, goal);
  open.push({ f: h0, h: h0, index: start });
  while (open.size > 0) {
    const node = open.pop();
    if (closed.has(node.index)) continue;
    closed.add(node.index);
    if (node.index === goal) {
      const path = [goal];
      let at = goal;
      while (at !== start) {
        at = parent.get(at)!;
        path.push(at);
      }
      return { path: path.reverse(), closed };
    }
    const base = g.get(node.index)!;
    for (let k = 0; k < 8; k++) {
      if ((grid.edges[node.index]! & (1 << k)) === 0) continue;
      const j = neighborIndex(grid, node.index, k);
      if (closed.has(j)) continue;
      const cost = base + (isDiagonal(k) ? Math.SQRT2 : 1);
      const known = g.get(j);
      if (known !== undefined && known <= cost) continue;
      g.set(j, cost);
      parent.set(j, node.index);
      const h = octile(grid, j, goal);
      open.push({ f: cost + h, h, index: j });
    }
  }
  return { path: null, closed };
}

/** A shortest connected cell chain from `start` to `goal` inclusive, or `null` when unreachable. */
export function findPath(grid: NavGrid, start: number, goal: number): number[] | null {
  return search(grid, start, goal).path;
}

/** The cell reachable from `start` whose center is nearest `point`; ties go to the lower index. */
export function nearestReachableCell(grid: NavGrid, start: number, point: Vec2): number | null {
  if (!grid.walkable[start]) return null;
  // A goal outside the grid makes the search flood every reachable cell.
  const { closed } = search(grid, start, -1);
  let best: number | null = null;
  let bestDistance = Infinity;
  for (const i of closed) {
    const c = cellCenter(grid, i);
    const d = Math.hypot(c.x - point.x, c.y - point.y);
    if (d < bestDistance || (d === bestDistance && best !== null && i < best)) {
      best = i;
      bestDistance = d;
    }
  }
  return best;
}
