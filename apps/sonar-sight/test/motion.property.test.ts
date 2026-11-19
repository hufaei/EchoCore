import fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { normalizeAngle, parseScene, serializeScene, slideMove } from '@jltnoorg/echocore';
import type { Scene } from '@jltnoorg/echocore';
import { createBuilding } from '../src/building.js';
import type { Building } from '../src/building.js';
import { BODY_RADIUS_METERS, TURN_STEP_RADIANS } from '../src/config.js';
import { createExplorer, headingOf, step, turn } from '../src/motion.js';
import type { Explorer } from '../src/motion.js';
import { headingArb, sceneArb, stepExplorerArb } from './arbitraries.js';

const r = BODY_RADIUS_METERS;

// Derived from the design's data model, not from the module under test.
const expectedHeading = (explorer: Explorer): number =>
  normalizeAngle(explorer.building.start.heading + explorer.headingSteps * TURN_STEP_RADIANS);

// sonar-sight Property 3: a step moves exactly 0.5 m or not at all
describe('sonar-sight Property 3: a step moves exactly 0.5 m or not at all', () => {
  test('blocked steps keep the explorer; moves are exactly 0.5 m along the facing; moved exactly when free', () => {
    fc.assert(
      fc.property(stepExplorerArb, fc.constantFrom<1 | -1>(1, -1), (explorer, direction) => {
        const result = step(explorer, direction);
        const { scene } = explorer.building;
        const { width, height } = scene.bounds;
        const { target } = result;

        const insideInset = target.x >= r && target.x <= width - r && target.y >= r && target.y <= height - r;
        const free =
          insideInset &&
          (() => {
            const next = slideMove(scene, explorer.position, target, r);
            return next.x === target.x && next.y === target.y;
          })();
        expect(result.outcome === 'moved').toBe(free);

        if (result.outcome !== 'moved') {
          expect(result.explorer).toBe(explorer);
          return;
        }
        const h = expectedHeading(explorer);
        const dx = result.explorer.position.x - explorer.position.x;
        const dy = result.explorer.position.y - explorer.position.y;
        expect(Math.abs(Math.hypot(dx, dy) - 0.5)).toBeLessThanOrEqual(1e-9);
        expect(Math.abs(dx * Math.sin(h) - dy * Math.cos(h))).toBeLessThanOrEqual(1e-9);
        expect(Math.sign(dx * Math.cos(h) + dy * Math.sin(h))).toBe(direction);
        expect(result.explorer.headingSteps).toBe(explorer.headingSteps);
      }),
    );
  });
});

/** A generated scene whose start heading is `heading`, so every start heading in `(-PI, PI]` is reached. */
function buildingFacing(scene: Scene, heading: number): Building {
  const position = scene.start?.position ?? { x: scene.bounds.width / 2, y: scene.bounds.height / 2 };
  const parsed = parseScene({ ...JSON.parse(serializeScene(scene)), start: { position, heading } });
  if (!parsed.ok) throw new Error(`generator bug: the scene with a new start does not parse: ${JSON.stringify(parsed.errors)}`);
  return createBuilding(parsed.scene, 'Turning', 0);
}

// sonar-sight Property 4: turns stay normalized and compose exactly
describe('sonar-sight Property 4: turns stay normalized and compose exactly', () => {
  test('headings stay in (-PI, PI], depend only on the turn sum modulo 24, and full circles return exactly', () => {
    const turnsArb = fc.array(fc.constantFrom(-6, -1, 1, 6), { maxLength: 60 });
    fc.assert(
      fc.property(sceneArb, headingArb, turnsArb, (scene, heading, turns) => {
        const building = buildingFacing(scene, heading);
        const start = building.start.heading;
        let explorer = createExplorer(building);
        let k = 0;
        for (let i = 0; ; i++) {
          const h = headingOf(explorer);
          expect(h > -Math.PI && h <= Math.PI, `heading ${h}`).toBe(true);
          expect(Number.isInteger(explorer.headingSteps)).toBe(true);
          expect(explorer.headingSteps).toBeGreaterThanOrEqual(0);
          expect(explorer.headingSteps).toBeLessThan(24);
          // The design writes `k * PI / 12`; headingOf is defined with TURN_STEP_RADIANS (see report).
          expect(h).toBe(normalizeAngle(start + k * TURN_STEP_RADIANS));

          let circle = explorer;
          for (let j = 0; j < 24; j++) circle = turn(circle, 1);
          expect(headingOf(circle)).toBe(h);
          let quarters = explorer;
          for (let j = 0; j < 4; j++) quarters = turn(quarters, 6);
          expect(headingOf(quarters)).toBe(h);

          const next = turns[i];
          if (next === undefined) break;
          explorer = turn(explorer, next);
          k = (((k + next) % 24) + 24) % 24;
        }
      }),
    );
  });
});
