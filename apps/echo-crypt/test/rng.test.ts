import { describe, expect, it } from 'vitest';
import { createRng, hashSeed, nextRandom } from '../src/rng';

describe('rng', () => {
  it('nextRandom is pure: the same state gives the same value and next state', () => {
    expect(nextRandom(1234)).toEqual(nextRandom(1234));
    expect(nextRandom(1234).state).not.toBe(1234);
  });

  it('values lie in [0, 1) across many steps, including from extreme seeds', () => {
    for (const seed of [0, 1, 0xffffffff, 3003]) {
      let s = seed;
      for (let i = 0; i < 2000; i++) {
        const r = nextRandom(s);
        expect(r.value).toBeGreaterThanOrEqual(0);
        expect(r.value).toBeLessThan(1);
        expect(Number.isInteger(r.state) && r.state >= 0 && r.state <= 0xffffffff).toBe(true);
        s = r.state;
      }
    }
  });

  it('createRng yields the same sequence as chained nextRandom', () => {
    const rng = createRng(1001);
    let s = 1001;
    for (let i = 0; i < 50; i++) {
      const r = nextRandom(s);
      expect(rng()).toBe(r.value);
      s = r.state;
    }
  });

  it('hashSeed is stable and distinguishes ids', () => {
    expect(hashSeed('clapSnap')).toBe(hashSeed('clapSnap'));
    expect(hashSeed('clapSnap')).not.toBe(hashSeed('clapBody'));
    expect(hashSeed('')).toBe(0x811c9dc5);
  });
});
