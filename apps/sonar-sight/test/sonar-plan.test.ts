import { describe, expect, test } from 'vitest';
import { parseScene } from '@jltnoorg/echocore';
import type { Listener, Vec2 } from '@jltnoorg/echocore';
import { createBuilding } from '../src/building.js';
import type { Building } from '../src/building.js';
import { VARIANT_PICKER_SEED } from '../src/config.js';
import { planPing, planSweep } from '../src/sonar-plan.js';
import type { Reveal } from '../src/sonar-plan.js';
import { SOUNDS } from '../src/synth/recipes.js';
import { createVariantPicker } from '../src/variants.js';

type Segment = readonly [ax: number, ay: number, bx: number, by: number];

/** A 40 m x 20 m building with the given walls and silent landmarks (`l0`, `l1`, ... in order). */
function building(walls: readonly Segment[], landmarks: readonly Vec2[] = []): Building {
  const parsed = parseScene({
    format: 'echocore-scene',
    version: 1,
    bounds: { width: 40, height: 20 },
    walls: walls.map(([ax, ay, bx, by], i) => ({ id: `w${i}`, a: { x: ax, y: ay }, b: { x: bx, y: by } })),
    emitters: landmarks.map((position, i) => ({ id: `l${i}`, position })),
  });
  if (!parsed.ok) throw new Error(`test scene does not parse: ${JSON.stringify(parsed.errors)}`);
  return createBuilding(parsed.scene, 'Sonar test', 0);
}

// Facing east from (10, 10): relative bearing b points at (10 + d cos b, 10 + d sin b).
const LISTENER: Listener = { position: { x: 10, y: 10 }, heading: 0 };
const around = (bearingDegrees: number, meters: number): Vec2 => {
  const b = (bearingDegrees * Math.PI) / 180;
  return { x: 10 + meters * Math.cos(b), y: 10 + meters * Math.sin(b) };
};

const picker = () => createVariantPicker(VARIANT_PICKER_SEED);
const revealed = (reveals: readonly Reveal[]): number[] => reveals.map((r) => r.landmarkIndex).sort((a, b) => a - b);

const FS5 = 2 ** (4 / 12);
const echoPitchTolerance = SOUNDS.echo.pitchOffset + 1e-12;

describe('planPing', () => {
  // A wall 5 m ahead spanning the whole 90-degree fan: every audio ray hits it.
  const wallAhead = building([[15, 0, 15, 20]]);

  test('a wall 5 m ahead gives the ping sound and 7 F#5 echoes from the wall, the center one after 0.15 s', () => {
    const plan = planPing(wallAhead, LISTENER, picker());
    expect(plan.sounds.map((s) => s.sound)).toEqual(['ping', 'echo', 'echo', 'echo', 'echo', 'echo', 'echo', 'echo']);

    const echoes = plan.sounds.slice(1);
    for (const echo of echoes) {
      expect(echo.position.x).toBeCloseTo(15, 9);
      // Off-axis hits are 5 / cos(theta) m away, up to 7.07 m: still the 3.4 to 8.3 m band.
      expect(Math.abs(echo.cue.pitchRatio / FS5 - 1)).toBeLessThanOrEqual(echoPitchTolerance);
    }
    const center = echoes.filter((e) => Math.abs(e.cue.bearing) < 1e-9);
    expect(center).toHaveLength(1);
    expect(center[0]!.cue.delaySeconds).toBeCloseTo(0.15, 12);
    for (const echo of echoes) {
      if (echo !== center[0]) expect(echo.cue.delaySeconds).toBeGreaterThan(0.15);
    }
  });

  test('endsAfterSeconds is the longest echo delay plus the 0.15 s tail', () => {
    const farthest = 5 / Math.cos(Math.PI / 4);
    expect(planPing(wallAhead, LISTENER, picker()).endsAfterSeconds).toBeCloseTo(farthest * 0.03 + 0.15, 9);
  });

  test('without walls a ping plays only the ping sound and ends after the tail', () => {
    const plan = planPing(building([]), LISTENER, picker());
    expect(plan.sounds.map((s) => s.sound)).toEqual(['ping']);
    expect(plan.endsAfterSeconds).toBeCloseTo(0.15, 12);
  });

  test('reveals landmarks within 45 degrees and 20 m, with sectorIndex null', () => {
    const b = building([], [around(30, 5), around(50, 5), around(-30, 19.5), around(0, 20.5)]);
    const plan = planPing(b, LISTENER, picker());
    expect(revealed(plan.reveals)).toEqual([0, 2]);
    for (const reveal of plan.reveals) expect(reveal.sectorIndex).toBeNull();
    expect(plan.reveals.find((r) => r.landmarkIndex === 0)!.distance).toBeCloseTo(5, 9);
  });

  test('a landmark behind a wall is not revealed', () => {
    // The short wall at x = 13 blocks (15, 10) but not (14, 12), whose line crosses x = 13 at y = 11.5.
    const b = building([[13, 9, 13, 11]], [{ x: 15, y: 10 }, { x: 14, y: 12 }]);
    expect(revealed(planPing(b, LISTENER, picker()).reveals)).toEqual([1]);
  });
});

describe('planSweep', () => {
  test('reveals all around, in the sector of the bearing: 90 degrees in sector 4, -22.5 degrees in sector 15', () => {
    const b = building([], [around(90, 5), around(-22.5, 5)]);
    const plan = planSweep(b, LISTENER, picker());
    const sectorOf = (index: number) => plan.reveals.find((r) => r.landmarkIndex === index)?.sectorIndex;
    expect(sectorOf(0)).toBe(4);
    expect(sectorOf(1)).toBe(15);
    expect(plan.reveals).toHaveLength(2);
  });

  test('starts with the sweep sound, ends after 2.225 s, and has no echoes without walls', () => {
    const plan = planSweep(building([]), LISTENER, picker());
    expect(plan.start.sound).toBe('sweepStart');
    expect(plan.endsAfterSeconds).toBeCloseTo(0.2 + 15 * 0.125 + 0.15, 12);
    for (const sector of plan.sectors) expect(sector.echo).toBeNull();
  });

  test('the front sector echoes from the center-ray hit without delay', () => {
    const plan = planSweep(building([[15, 0, 15, 20]]), LISTENER, picker());
    const front = plan.sectors[0]!;
    expect(front.echo?.sound).toBe('echo');
    expect(front.echo?.position.x).toBeCloseTo(15, 9);
    expect(front.echo?.position.y).toBeCloseTo(10, 9);
    expect(front.echo?.cue.delaySeconds).toBe(0);
    // The sector behind faces the open west half of the room: x = 0 is a bound, not a wall.
    expect(plan.sectors[8]!.echo).toBeNull();
  });
});
