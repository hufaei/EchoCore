import { describe, expect, it } from 'vitest';
import { MURMUR_SEED, SILENT_MURMUR, tickMurmur } from '../src/murmur';
import type { Mood, MurmurState, Syllable } from '../src/murmur';
import { createRng } from '../src/rng';

/** The scheduler is ticked once per frame; at 100 Hz a syllable lands at most one frame late. */
const FRAME_SECONDS = 0.01;
const LATE = FRAME_SECONDS + 1e-9;

interface Heard { readonly at: number; readonly syllable: Syllable }

/** Ticks every frame from `from` (inclusive) to `to` (exclusive) with the mood given by `moodAt`. */
function listen(state: MurmurState, from: number, to: number, moodAt: (t: number) => Mood | null, rng: () => number): { state: MurmurState; heard: Heard[] } {
  const heard: Heard[] = [];
  let s = state;
  for (let i = 0; from + i * FRAME_SECONDS < to; i++) {
    const at = from + i * FRAME_SECONDS;
    const r = tickMurmur(s, at, moodAt(at), rng);
    s = r.state;
    if (r.syllable !== null) heard.push({ at, syllable: r.syllable });
  }
  return { state: s, heard };
}

const pools = (heard: readonly Heard[]): string => heard.map((h) => h.syllable.pool).join('');

describe('tickMurmur', () => {
  it('plays the patrol phrase A, A, B, A at 2.5 syllables per second, with a 2 to 4 s gap between phrases', () => {
    const { heard } = listen(SILENT_MURMUR, 0, 120, () => 'patrol', createRng(MURMUR_SEED));
    expect(heard.length).toBeGreaterThan(40);
    expect(heard.every((h) => h.syllable.mood === 'patrol')).toBe(true);
    expect(pools(heard)).toBe('AABA'.repeat(Math.ceil(heard.length / 4)).slice(0, heard.length));

    const interval = 1 / 2.5;
    for (let i = 1; i < heard.length; i++) {
      const spacing = heard[i]!.at - heard[i - 1]!.at;
      if (i % 4 === 0) {
        // A new phrase starts one syllable interval plus the gap after the phrase's last syllable.
        expect(spacing).toBeGreaterThanOrEqual(interval + 2 - 1e-9);
        expect(spacing).toBeLessThanOrEqual(interval + 4 + LATE);
      } else {
        expect(spacing).toBeGreaterThanOrEqual(interval - 1e-9);
        expect(spacing).toBeLessThanOrEqual(interval + LATE);
      }
    }
  });

  it.each([
    ['the shortest gap', () => 0, 2],
    ['the longest gap', () => 1 - 2 ** -32, 4],
  ])('maps the audio RNG uniformly onto the gap range: %s', (_, rng, gap) => {
    const { heard } = listen(SILENT_MURMUR, 0, 10, () => 'patrol', rng);
    expect(Math.abs(heard[4]!.at - heard[3]!.at - (0.4 + gap))).toBeLessThanOrEqual(LATE);
  });

  it('ends a mood change with one C syllable of the old mood and starts the new mood 0.35 s later', () => {
    const rng = createRng(MURMUR_SEED);
    const patrol = listen(SILENT_MURMUR, 0, 1, () => 'patrol', rng);
    expect(patrol.heard.length).toBeGreaterThan(0);

    const { heard } = listen(patrol.state, 1, 3, () => 'hunt', rng);
    expect(heard[0]).toEqual({ at: 1, syllable: { mood: 'patrol', pool: 'C' } });
    expect(heard[1]!.syllable).toEqual({ mood: 'hunt', pool: 'B' });
    expect(Math.abs(heard[1]!.at - 1.35)).toBeLessThanOrEqual(LATE);
    expect(heard.slice(1).every((h) => h.syllable.mood === 'hunt')).toBe(true);
  });

  it('ends with one C syllable and then stays silent when the mood becomes null', () => {
    const rng = createRng(MURMUR_SEED);
    const investigate = listen(SILENT_MURMUR, 0, 1, () => 'investigate', rng);
    const { heard } = listen(investigate.state, 1, 11, () => null, rng);
    expect(heard).toEqual([{ at: 1, syllable: { mood: 'investigate', pool: 'C' } }]);
  });

  it('stays silent while no mood was ever set', () => {
    expect(listen(SILENT_MURMUR, 0, 10, () => null, createRng(MURMUR_SEED)).heard).toEqual([]);
  });
});
