/**
 * Seeded random numbers. The simulation threads `nextRandom` state through `SimState`;
 * the audio side uses `createRng` closures with their own seeds, never the simulation state.
 */

/** One mulberry32 step: a value in `[0, 1)` and the next uint32 state. Pure. */
export function nextRandom(s: number): { readonly value: number; readonly state: number } {
  const state = (s + 0x6d2b79f5) >>> 0;
  let t = state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, state };
}

/** A stateful generator over the same sequence as chained `nextRandom` calls from `seed`. */
export function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    const r = nextRandom(state);
    state = r.state;
    return r.value;
  };
}

/** A stable uint32 hash of a string (FNV-1a), used to seed sound synthesis per sound id. */
export function hashSeed(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
