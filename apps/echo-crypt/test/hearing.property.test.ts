import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { normalizeAngle, spatialize, wallsBetween } from '@jltnoorg/echocore';
import type { Scene } from '@jltnoorg/echocore';
import { GAME_TUNING } from '../src/config';
import { hearSounds, perceivedLevel } from '../src/hearing';
import type { Hearer, Sound } from '../src/hearing';
import { pointInBoundsArb, smallSceneArb, wallArb, withWall } from './scene-arbitraries';

const REL = 1 - 1e-12;

const kindArb = fc.constantFrom<Sound['kind']>('presence', 'impact', 'door');
const unitArb = fc.double({ min: 0, max: 1, noNaN: true });
const thresholdArb = fc.oneof(fc.constantFrom(0.01, 0.02, 1), fc.double({ min: 0, max: 1, minExcluded: true, noNaN: true }));
const headingArb = fc.double({ min: -10, max: 10, noNaN: true }).map(normalizeAngle);

/** Two values from `arb`, sorted ascending. */
const orderedPair = (arb: fc.Arbitrary<number>): fc.Arbitrary<readonly [number, number]> =>
  fc.tuple(arb, arb).map(([a, b]): readonly [number, number] => (a <= b ? [a, b] : [b, a]));

/** A scene with a hearer, its sounds, and one more wall, all inside the scene's bounds. */
const sceneCaseArb = smallSceneArb.chain((scene: Scene) =>
  fc.record({
    scene: fc.constant(scene),
    hearer: fc.record<Hearer>({
      id: fc.string({ minLength: 1, maxLength: 8 }),
      position: pointInBoundsArb(scene.bounds),
      heading: headingArb,
      threshold: thresholdArb,
    }),
    sounds: fc.array(
      fc.record<Sound>({ kind: kindArb, position: pointInBoundsArb(scene.bounds), loudness: unitArb }),
      { minLength: 1, maxLength: 6 },
    ),
    extraWall: wallArb(scene.bounds, 'w-extra'),
  }),
);

describe('hearing', () => {
  // echo-crypt Property 3: hearing is monotonic in distance and walls
  it('is monotonic in distance and walls, and is exactly the core model', () => {
    fc.assert(
      fc.property(
        fc.record({
          position: fc.record({ x: fc.double({ min: 0, max: 100, noNaN: true }), y: fc.double({ min: 0, max: 100, noNaN: true }) }),
          heading: headingArb,
          direction: fc.double({ min: -Math.PI, max: Math.PI, noNaN: true }),
          distances: orderedPair(fc.double({ min: 0, max: 500, noNaN: true })),
          walls: orderedPair(fc.integer({ min: 0, max: 20 })),
          loudness: orderedPair(unitArb),
          kind: kindArb,
          threshold: thresholdArb,
        }),
        ({ position, heading, direction, distances: [d1, d2], walls: [w1, w2], loudness: [l2, l1], kind, threshold: t }) => {
          const listener = { position, heading };
          const sound = (d: number, loudness: number): Sound => ({
            kind,
            position: { x: position.x + d * Math.cos(direction), y: position.y + d * Math.sin(direction) },
            loudness,
          });
          const p1 = perceivedLevel(listener, sound(d1, l1), w1, GAME_TUNING);
          const p2 = perceivedLevel(listener, sound(d2, l2), w2, GAME_TUNING);
          expect(p1).toBeGreaterThanOrEqual(p2 * REL);
          for (const p of [p1, p2]) {
            expect(p).toBeGreaterThanOrEqual(0);
            expect(p).toBeLessThanOrEqual(GAME_TUNING.maxGain);
          }
          if (p2 > t) expect(p1).toBeGreaterThan(t * REL);
        },
      ),
    );

    fc.assert(
      fc.property(sceneCaseArb, ({ scene, hearer, sounds, extraWall }) => {
        const listener = { position: hearer.position, heading: hearer.heading };
        const records = hearSounds(hearer, sounds, scene, GAME_TUNING);
        expect(records).toHaveLength(sounds.length);
        records.forEach((r, i) => {
          const s = sounds[i]!;
          const walls = wallsBetween(scene, hearer.position, s.position);
          const perceived = spatialize(listener, s.position, walls, GAME_TUNING).gain * s.loudness;
          expect(r).toEqual({ wraithId: hearer.id, sound: s, walls, perceived, threshold: hearer.threshold, heard: perceived > hearer.threshold });
        });

        const more = hearSounds(hearer, sounds, withWall(scene, extraWall), GAME_TUNING);
        more.forEach((r, i) => {
          expect(r.perceived).toBeLessThanOrEqual(records[i]!.perceived);
          if (!records[i]!.heard) expect(r.heard).toBe(false);
        });
      }),
    );
  }, 30_000); // well under 1 s alone; the margin covers a loaded parallel run
});
