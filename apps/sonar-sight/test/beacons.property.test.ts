import fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import type { Listener } from '@jltnoorg/echocore';
import { createBeaconDriver, forgetBeacon, selectBeacons, updateBeacons } from '../src/beacons.js';
import type { BeaconAction } from '../src/beacons.js';
import type { Building } from '../src/building.js';
import { buildingArb, headingArb } from './arbitraries.js';

// Limits from the property statement, not from the module under test.
const BUDGET = 6;
const RELEASE_SECONDS = 0.3;

const POOL = Array.from({ length: 50 }, (_, i) => `b${i}`);

/** Where one call's desired list comes from. */
type DesiredSource =
  | { readonly from: 'pool'; readonly ids: readonly string[] }
  | { readonly from: 'select'; readonly building: 0 | 1; readonly u: number; readonly v: number; readonly heading: number; readonly enabled: boolean };

interface Call {
  /** Seconds since the previous call. */
  readonly gap: number;
  readonly desired: DesiredSource;
  /** When not `null`, the engine refuses one of this call's starts (index modulo the starts), and the adapter forgets it. */
  readonly refuse: number | null;
}

const unitArb = fc.double({ min: 0, max: 1, noNaN: true });

const desiredArb: fc.Arbitrary<DesiredSource> = fc.oneof(
  fc.uniqueArray(fc.constantFrom(...POOL), { maxLength: 40 }).map((ids) => ({ from: 'pool' as const, ids })),
  // A small pool, so that ids come back while their loops are still releasing.
  fc.uniqueArray(fc.constantFrom(...POOL.slice(0, 10)), { maxLength: 10 }).map((ids) => ({ from: 'pool' as const, ids })),
  fc.record({
    from: fc.constant('select' as const),
    building: fc.constantFrom<0 | 1>(0, 1),
    u: unitArb,
    v: unitArb,
    heading: headingArb,
    enabled: fc.boolean(),
  }),
);

const callArb: fc.Arbitrary<Call> = fc.record({
  // Bursts, exact release-length gaps that land on a stop time, and anything up to 1 s.
  gap: fc.oneof(
    { arbitrary: fc.constant(0), weight: 1 },
    { arbitrary: fc.constantFrom(0.1, 0.15, 0.3), weight: 1 },
    { arbitrary: unitArb, weight: 3 },
  ),
  desired: desiredArb,
  refuse: fc.oneof({ arbitrary: fc.constant(null), weight: 4 }, { arbitrary: fc.nat(), weight: 1 }),
});

/** Two buildings, as before and after a load: their loop ids differ by serial. */
const buildingsArb = fc.tuple(buildingArb, buildingArb, fc.nat()).map(([a, b, serial]): readonly [Building, Building] => [
  { ...a, serial },
  { ...b, serial: serial + 1 },
]);

function desiredList(source: DesiredSource, buildings: readonly [Building, Building]): readonly string[] {
  if (source.from === 'pool') return source.ids;
  const building = buildings[source.building];
  const { width, height } = building.scene.bounds;
  const listener: Listener = { position: { x: source.u * width, y: source.v * height }, heading: source.heading };
  return selectBeacons(building, listener, source.enabled);
}

// sonar-sight Property 7: the beacon manager never exceeds its budget
describe('sonar-sight Property 7: the beacon manager never exceeds its budget', () => {
  test('a fake engine applying the actions never holds more than 6 loops, and every action fits its state', () => {
    fc.assert(
      fc.property(
        buildingsArb,
        fc.double({ min: 0, max: 1e4, noNaN: true }),
        fc.array(callArb, { maxLength: 100 }),
        (buildings, startSeconds, calls) => {
          // The fake engine: loops it holds, and when each releasing loop was released.
          const live = new Set<string>();
          const releasedAt = new Map<string, number>();
          let driver = createBeaconDriver();
          let now = startSeconds;

          const apply = (action: BeaconAction): void => {
            const { id } = action;
            const what = `${action.type} ${id} at ${now}`;
            switch (action.type) {
              case 'start':
                expect(live.has(id), `${what}: already live`).toBe(false);
                live.add(id);
                break;
              case 'release':
                expect(live.has(id), `${what}: not live`).toBe(true);
                releasedAt.set(id, now);
                break;
              case 'resume':
                expect(live.has(id), `${what}: not live`).toBe(true);
                releasedAt.delete(id);
                break;
              case 'stop': {
                expect(live.has(id), `${what}: not live`).toBe(true);
                const released = releasedAt.get(id);
                expect(released, `${what}: never released`).not.toBeUndefined();
                // The same arithmetic as the driver's stop time: release time plus 0.3 s.
                expect(released! + RELEASE_SECONDS <= now, `${what}: released at ${released}`).toBe(true);
                live.delete(id);
                releasedAt.delete(id);
                break;
              }
            }
            // Checked after every action, because the adapter applies them to the engine one by one.
            expect(live.size, `${what}: live loops`).toBeLessThanOrEqual(BUDGET);
          };

          for (const call of calls) {
            now += call.gap;
            const result = updateBeacons(driver, now, desiredList(call.desired, buildings));
            driver = result.driver;
            for (const action of result.actions) apply(action);

            const starts = result.actions.filter((a) => a.type === 'start');
            if (call.refuse !== null && starts.length > 0) {
              // startLoop returned false: the engine holds nothing, and the id is retried later.
              const { id } = starts[call.refuse % starts.length]!;
              live.delete(id);
              driver = forgetBeacon(driver, id);
            }
            expect(live.size).toBeLessThanOrEqual(BUDGET);
          }
        },
      ),
    );
  });
});
