import fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { createThrottle, submit, tick } from '../src/announcer.js';
import type { Announcement, Priority } from '../src/announcer.js';
import { throttleScriptArb } from './arbitraries.js';

// The design's intervals, written out so that a changed constant fails here (R11.3, R11.4).
const INTERVAL: Readonly<Record<Priority, number>> = { polite: 0.8, assertive: 1.0 };
const PRIORITIES: readonly Priority[] = ['polite', 'assertive'];

// sonar-sight Property 2: the announcement throttle respects its bounds
describe('sonar-sight Property 2: the announcement throttle respects its bounds', () => {
  test('per-channel spacing, latest text wins, and a tick at last + 1.0 drains both channels', () => {
    fc.assert(
      fc.property(throttleScriptArb, ({ startSeconds, ops }) => {
        const latest: Record<Priority, string | null> = { polite: null, assertive: null };
        // Whether the latest submission on a channel has not been emitted yet.
        const waiting: Record<Priority, boolean> = { polite: false, assertive: false };
        const lastEmit: Record<Priority, number | null> = { polite: null, assertive: null };

        const record = (emitted: readonly Announcement[], now: number): void => {
          for (const a of emitted) {
            // Spacing is measured on atSeconds, so it must be the time of the call that emitted it.
            expect(a.atSeconds).toBe(now);
            expect(a.text).toBe(latest[a.priority]);
            const previous = lastEmit[a.priority];
            if (previous !== null) {
              expect(a.atSeconds - previous >= INTERVAL[a.priority], `${a.priority} at ${previous} then ${a.atSeconds}`).toBe(true);
            }
            lastEmit[a.priority] = a.atSeconds;
            waiting[a.priority] = false;
          }
        };

        let state = createThrottle();
        let now = startSeconds;
        for (const op of ops) {
          now += op.gapSeconds;
          if (op.type === 'submit') {
            latest[op.priority] = op.text;
            waiting[op.priority] = true;
            const r = submit(state, now, op.text, op.priority);
            record(r.emitted, now);
            state = r.state;
          } else {
            const r = tick(state, now);
            record(r.emitted, now);
            state = r.state;
          }
        }

        const drainAt = now + 1.0;
        const expected = PRIORITIES.filter((p) => waiting[p]).map((p) => ({ text: latest[p], priority: p, atSeconds: drainAt }));
        const r = tick(state, drainAt);
        record(r.emitted, drainAt);
        const byPriority = (a: { priority: Priority }, b: { priority: Priority }) => a.priority.localeCompare(b.priority);
        expect([...r.emitted].sort(byPriority)).toEqual(expected.sort(byPriority));
        expect(r.state.channels.polite.pending).toBeNull();
        expect(r.state.channels.assertive.pending).toBeNull();
      }),
    );
  });
});
