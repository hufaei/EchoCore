import { describe, expect, test } from 'vitest';
import { parseScene, slideMove } from '@jltnoorg/echocore';
import type { Vec2 } from '@jltnoorg/echocore';
import { createBuilding } from '../src/building.js';
import type { Building } from '../src/building.js';
import { createExplorer, headingOf, listenerOf, step, turn } from '../src/motion.js';
import type { Explorer } from '../src/motion.js';

type Segment = readonly [ax: number, ay: number, bx: number, by: number];

/** A 10 m x 10 m building facing east from (5, 5), with the given walls. */
function building(walls: readonly Segment[] = []): Building {
  const parsed = parseScene({
    format: 'echocore-scene',
    version: 1,
    bounds: { width: 10, height: 10 },
    walls: walls.map(([ax, ay, bx, by], i) => ({ id: `w${i}`, a: { x: ax, y: ay }, b: { x: bx, y: by } })),
    emitters: [],
    start: { position: { x: 5, y: 5 }, heading: 0 },
  });
  if (!parsed.ok) throw new Error('test scene does not parse');
  return createBuilding(parsed.scene, 'Motion test', 0);
}

const at = (b: Building, position: Vec2, headingSteps = 0): Explorer => ({ building: b, position, headingSteps });

describe('createExplorer and listenerOf', () => {
  test('the explorer starts at the building start, and its listener carries the same position and heading', () => {
    const b = building();
    const explorer = createExplorer(b);
    expect(explorer.position).toEqual({ x: 5, y: 5 });
    expect(explorer.headingSteps).toBe(0);
    expect(headingOf(explorer)).toBe(0);
    expect(listenerOf(explorer)).toEqual({ position: { x: 5, y: 5 }, heading: 0 });
  });
});

describe('step', () => {
  // A wall 0.4 m ahead: the body radius (0.25 m) plus a 0.5 m step would pass through it.
  const wallAhead = building([[5.4, 3, 5.4, 7]]);

  test('a step into a wall 0.4 m ahead is blocked, keeps the explorer, and reports the attempted target', () => {
    const explorer = createExplorer(wallAhead);
    const result = step(explorer, 1);
    expect(result.outcome).toBe('wall');
    expect(result.explorer).toBe(explorer);
    // The bump plays from this point.
    expect(result.target).toEqual({ x: 5.5, y: 5 });
  });

  test('a step back from that wall moves exactly 0.5 m', () => {
    const result = step(createExplorer(wallAhead), -1);
    expect(result.outcome).toBe('moved');
    expect(result.explorer.position).toEqual({ x: 4.5, y: 5 });
    expect(result.explorer.headingSteps).toBe(0);
  });

  test('a diagonal step that slideMove would slide along a wall is cancelled', () => {
    // Facing south-east (9 turn steps from east) with a horizontal wall 0.4 m to the south.
    const b = building([[3, 5.4, 8, 5.4]]);
    const explorer = at(b, { x: 5, y: 5 }, 9);
    const result = step(explorer, 1);
    // Guards the scenario: the core really slides here instead of stopping or passing.
    const slid = slideMove(b.scene, explorer.position, result.target, 0.25);
    expect(slid.x).toBeGreaterThan(5);
    expect(slid).not.toEqual(result.target);
    expect(result.outcome).toBe('wall');
    expect(result.explorer).toBe(explorer);
  });

  test('a step past the bounds inset by 0.25 m is an edge, and a step onto the inset line moves', () => {
    const b = building();
    const onLine = step(at(b, { x: 9.25, y: 5 }), 1);
    expect(onLine.outcome).toBe('moved');
    expect(onLine.explorer.position).toEqual({ x: 9.75, y: 5 });

    const past = at(b, { x: 9.26, y: 5 });
    const forward = step(past, 1);
    expect(forward.outcome).toBe('edge');
    expect(forward.explorer).toBe(past);

    const nearWest = at(b, { x: 0.7, y: 5 });
    const back = step(nearWest, -1);
    expect(back.outcome).toBe('edge');
    expect(back.explorer).toBe(nearWest);
  });
});

describe('turn', () => {
  test('a Shift turn is 18 steps, 90 degrees either way', () => {
    const explorer = createExplorer(building());
    const right = turn(explorer, 18);
    expect(right.headingSteps).toBe(18);
    expect(headingOf(right)).toBeCloseTo(Math.PI / 2, 12);
    const left = turn(explorer, -18);
    expect(left.headingSteps).toBe(54);
    expect(headingOf(left)).toBeCloseTo(-Math.PI / 2, 12);
  });

  test('headingSteps wraps from 71 to 0 and from 0 to 71', () => {
    const b = building();
    const wrapped = turn(at(b, { x: 5, y: 5 }, 71), 1);
    expect(wrapped.headingSteps).toBe(0);
    expect(headingOf(wrapped)).toBe(0);
    expect(turn(createExplorer(b), -1).headingSteps).toBe(71);
  });
});
