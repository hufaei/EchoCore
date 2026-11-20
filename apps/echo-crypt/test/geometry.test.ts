import type { Wall } from '@jltnoorg/echocore';
import { describe, expect, it } from 'vitest';
import { closestPointOnSegment, nearestWall, pointSegmentDistance } from '../src/geometry';

const segment = { a: { x: 0, y: 0 }, b: { x: 4, y: 0 } };

describe('closestPointOnSegment and pointSegmentDistance', () => {
  it.each([
    ['an interior projection', { x: 1.5, y: 2 }, { x: 1.5, y: 0 }, 2],
    ['a point beyond a', { x: -3, y: 4 }, { x: 0, y: 0 }, 5],
    ['a point beyond b', { x: 7, y: -4 }, { x: 4, y: 0 }, 5],
    ['a point on the segment', { x: 2, y: 0 }, { x: 2, y: 0 }, 0],
    ['endpoint b itself', { x: 4, y: 0 }, { x: 4, y: 0 }, 0],
  ])('handles %s', (_, p, closest, distance) => {
    expect(closestPointOnSegment(p, segment)).toEqual(closest);
    expect(pointSegmentDistance(p, segment)).toBeCloseTo(distance, 12);
  });

  it('projects onto a diagonal segment', () => {
    const diagonal = { a: { x: 0, y: 0 }, b: { x: 2, y: 2 } };
    const q = closestPointOnSegment({ x: 2, y: 0 }, diagonal);
    expect(q.x).toBeCloseTo(1, 12);
    expect(q.y).toBeCloseTo(1, 12);
    expect(pointSegmentDistance({ x: 2, y: 0 }, diagonal)).toBeCloseTo(Math.SQRT2, 12);
  });

  it('treats a degenerate segment as its point, without NaN', () => {
    const point = { a: { x: 1, y: 1 }, b: { x: 1, y: 1 } };
    expect(closestPointOnSegment({ x: 4, y: 5 }, point)).toEqual({ x: 1, y: 1 });
    expect(pointSegmentDistance({ x: 4, y: 5 }, point)).toBe(5);
  });
});

describe('nearestWall', () => {
  const floor: Wall = { id: 'floor', a: { x: 0, y: 0 }, b: { x: 2, y: 0 } };
  const side: Wall = { id: 'side', a: { x: 0, y: 0 }, b: { x: 0, y: 2 } };
  const far: Wall = { id: 'far', a: { x: 5, y: 0 }, b: { x: 5, y: 2 } };

  it('returns null without walls', () => {
    expect(nearestWall({ walls: [] }, { x: 1, y: 1 })).toBeNull();
  });

  it('returns the nearest wall with its distance and closest point', () => {
    expect(nearestWall({ walls: [far, floor] }, { x: 1, y: 0.5 })).toEqual({ wall: floor, distance: 0.5, point: { x: 1, y: 0 } });
  });

  it.each([
    ['equal perpendicular distances', { x: 1, y: 1 }],
    ['a shared endpoint', { x: -1, y: -1 }],
  ])('breaks a tie at %s in favor of the earlier wall', (_, p) => {
    expect(nearestWall({ walls: [floor, side] }, p)?.wall).toBe(floor);
    expect(nearestWall({ walls: [side, floor] }, p)?.wall).toBe(side);
  });
});
