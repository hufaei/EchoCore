import { describe, expect, test } from 'vitest';
import { createVoicePool } from '../src/voice-pool.js';
import type { VoicePool } from '../src/voice-pool.js';

/** Takes `count` one-shot slots from a pool that still has free slots, in acquisition order. */
function fillWithOneShots(pool: VoicePool, count: number): number[] {
  return Array.from({ length: count }, () => {
    const grant = pool.acquireOneShot();
    expect(grant?.stolen, 'a free slot must be granted without stealing').toBe(false);
    return grant?.slot ?? -1;
  });
}

/** Takes one loop slot per id from a pool that still has free slots. */
function fillWithLoops(pool: VoicePool, ids: readonly string[]): number[] {
  return ids.map((id) => {
    const grant = pool.acquireLoop(id);
    expect(grant, `loop ${id} must get a free slot`).toEqual({ slot: expect.any(Number), stolen: false, existing: false });
    return grant?.slot ?? -1;
  });
}

const loopIds = (count: number): string[] => Array.from({ length: count }, (_, i) => `loop-${i}`);

describe('voice pool of 16', () => {
  test('a full pool steals the oldest one-shot by start order, never a loop', () => {
    const pool = createVoicePool(16);
    const oneShots = fillWithOneShots(pool, 6);
    fillWithLoops(pool, loopIds(10));
    const [first, second, third] = oneShots as [number, number, number];

    // Restarting the first one-shot makes it the newest, so start order no longer follows slot
    // order: a pool that stole by lowest slot or by original fill order would pick it.
    pool.release(first);
    expect(pool.acquireOneShot()).toEqual({ slot: first, stolen: false });

    // The 17th sound.
    expect(pool.acquireOneShot()).toEqual({ slot: second, stolen: true });
    // A new loop may steal a one-shot too, and the just-restarted slot is not the oldest.
    expect(pool.acquireLoop('late')).toEqual({ slot: third, stolen: true, existing: false });
    expect(pool.findLoop('late')).toBe(third);

    // A loop that got its slot by stealing is a loop from then on: more one-shots than the five
    // left in the pool must cycle among them and never take the slot back.
    for (let i = 0; i < 6; i += 1) {
      expect(pool.acquireOneShot()?.slot).not.toBe(third);
    }
    expect(pool.findLoop('late')).toBe(third);
  });

  test('when every slot holds a loop, new requests are refused and the loops keep their slots', () => {
    const pool = createVoicePool(16);
    const ids = loopIds(16);
    const slots = fillWithLoops(pool, ids);
    expect(new Set(slots).size).toBe(16);

    expect(pool.acquireOneShot()).toBeNull();
    expect(pool.acquireLoop('new')).toBeNull();
    expect(pool.findLoop('new')).toBeUndefined();
    // Updating a playing loop must still work on a full pool, or `startLoop` would refuse it.
    expect(pool.acquireLoop('loop-3')).toEqual({ slot: slots[3], stolen: false, existing: true });
    ids.forEach((id, i) => expect(pool.findLoop(id)).toBe(slots[i]));
  });

  test('a released slot is reused without stealing, and releasing it twice frees it once', () => {
    const pool = createVoicePool(16);
    const slots = fillWithOneShots(pool, 16);
    const freed = slots[4] as number;

    pool.release(freed);
    pool.release(freed); // no-op: a double release must not hand the slot out twice
    expect(pool.acquireOneShot()).toEqual({ slot: freed, stolen: false });
    expect(pool.acquireOneShot()).toEqual({ slot: slots[0], stolen: true });
  });

  test('a released loop is forgotten, so its id starts afresh in the freed slot', () => {
    const pool = createVoicePool(16);
    const ids = loopIds(16);
    const slots = fillWithLoops(pool, ids);
    const slot = slots[7] as number;

    pool.release(slot);
    expect(pool.findLoop('loop-7')).toBeUndefined();
    expect(pool.acquireLoop('loop-7')).toEqual({ slot, stolen: false, existing: false });
  });
});

test('starting a loop that already plays returns its slot and does not take a second one', () => {
  // Two slots, so a second slot taken by the repeat would leave the one-shot nothing free.
  const pool = createVoicePool(2);
  const first = pool.acquireLoop('beacon');
  expect(first).toEqual({ slot: expect.any(Number), stolen: false, existing: false });

  expect(pool.acquireLoop('beacon')).toEqual({ slot: first?.slot, stolen: false, existing: true });
  const oneShot = pool.acquireOneShot();
  expect(oneShot?.stolen).toBe(false);
  expect(oneShot?.slot).not.toBe(first?.slot);
});

test('maxVoices must be an integer of at least 1', () => {
  for (const maxVoices of [0, 1.5, Number.NaN]) {
    expect(() => createVoicePool(maxVoices), `maxVoices ${maxVoices}`).toThrow(RangeError);
  }
});
