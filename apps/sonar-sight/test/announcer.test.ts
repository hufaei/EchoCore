import { describe, expect, test } from 'vitest';
import { createThrottle, submit, tick } from '../src/announcer.js';

describe('announcement throttle', () => {
  // R11.3: a message inside the interval waits, and goes out as soon as the interval has passed.
  test('a polite message during the interval is emitted by the tick at the interval end', () => {
    const first = submit(createThrottle(), 0, 'Facing East, 90 degrees.', 'polite');
    expect(first.emitted).toEqual([{ text: 'Facing East, 90 degrees.', priority: 'polite', atSeconds: 0 }]);
    const second = submit(first.state, 0.3, 'Beacons off.', 'polite');
    expect(second.emitted).toEqual([]);
    const early = tick(second.state, 0.79);
    expect(early.emitted).toEqual([]);
    expect(tick(early.state, 0.8).emitted).toEqual([{ text: 'Beacons off.', priority: 'polite', atSeconds: 0.8 }]);
  });

  test('the latest of three pending texts wins', () => {
    let state = submit(createThrottle(), 0, 'Facing North, 0 degrees.', 'polite').state;
    state = submit(state, 0.1, 'Facing North-east, 15 degrees.', 'polite').state;
    state = submit(state, 0.2, 'Facing North-east, 30 degrees.', 'polite').state;
    state = submit(state, 0.3, 'Facing North-east, 45 degrees.', 'polite').state;
    const drained = tick(state, 0.8);
    expect(drained.emitted).toEqual([{ text: 'Facing North-east, 45 degrees.', priority: 'polite', atSeconds: 0.8 }]);
    expect(tick(drained.state, 5).emitted).toEqual([]);
  });

  // R11.4: assertive messages never wait for polite ones.
  test('assertive is emitted at once while polite waits', () => {
    const first = submit(createThrottle(), 0, 'Facing North, 0 degrees.', 'polite');
    const waiting = submit(first.state, 0.2, 'Beacons off.', 'polite');
    expect(waiting.emitted).toEqual([]);
    const alert = submit(waiting.state, 0.3, 'The sample building could not be loaded.', 'assertive');
    expect(alert.emitted).toEqual([
      { text: 'The sample building could not be loaded.', priority: 'assertive', atSeconds: 0.3 },
    ]);
    expect(tick(alert.state, 0.8).emitted).toEqual([{ text: 'Beacons off.', priority: 'polite', atSeconds: 0.8 }]);
  });

  // R11.5: the same text twice in a row is two announcements, for example two blocked steps.
  test('identical texts are both emitted', () => {
    const first = submit(createThrottle(), 0, 'Beacons on.', 'polite');
    expect(first.emitted).toEqual([{ text: 'Beacons on.', priority: 'polite', atSeconds: 0 }]);
    const second = submit(first.state, 0.1, 'Beacons on.', 'polite');
    expect(tick(second.state, 0.8).emitted).toEqual([{ text: 'Beacons on.', priority: 'polite', atSeconds: 0.8 }]);
  });
});
