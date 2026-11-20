/**
 * The murmur machine (R13.7): a wraith's whisper is a stream of pre-rendered syllables from pools
 * A (short, steady), B (longer, bent), and C (an ending). While a mood is set, the scheduler loops
 * the mood's phrase pattern at its syllable rate, with a gap between phrases; when the mood ends or
 * changes, it plays one C syllable of the old mood.
 */
export type Mood = 'patrol' | 'investigate' | 'hunt';
export type SyllablePool = 'A' | 'B' | 'C';

export interface MoodPreset {
  readonly syllablesPerSecond: number;
  readonly pattern: readonly ('A' | 'B')[];
  /** Silence between phrases, in seconds, drawn uniformly from this range. */
  readonly gapSeconds: readonly [number, number];
}

export const MOODS: Readonly<Record<Mood, MoodPreset>> = {
  patrol: { syllablesPerSecond: 2.5, pattern: ['A', 'A', 'B', 'A'], gapSeconds: [2, 4] },
  investigate: { syllablesPerSecond: 3.5, pattern: ['A', 'B', 'A', 'B'], gapSeconds: [1, 2] },
  hunt: { syllablesPerSecond: 5, pattern: ['B', 'A', 'B', 'B'], gapSeconds: [0.3, 0.6] },
};

/** The murmur scheduler seed of EchoCrypt. */
export const MURMUR_SEED = 0xec41;

/** Time a C ending takes before a new mood starts, in seconds. */
const ENDING_SECONDS = 0.35;

export interface MurmurState {
  readonly mood: Mood | null;
  readonly patternIndex: number;
  /** Presentation time of the next syllable, in seconds. */
  readonly nextAtSeconds: number;
}

export const SILENT_MURMUR: MurmurState = { mood: null, patternIndex: 0, nextAtSeconds: 0 };

export interface Syllable {
  readonly mood: Mood;
  readonly pool: SyllablePool;
}

/**
 * Advances one wraith's murmur to `nowSeconds`. Returns at most one syllable per call, so the
 * caller ticks it every frame. `rng` is the audio RNG and only picks phrase gaps.
 */
export function tickMurmur(
  state: MurmurState,
  nowSeconds: number,
  mood: Mood | null,
  rng: () => number,
): { readonly state: MurmurState; readonly syllable: Syllable | null } {
  if (mood !== state.mood) {
    const ending: Syllable | null = state.mood === null ? null : { mood: state.mood, pool: 'C' };
    const next: MurmurState = mood === null
      ? SILENT_MURMUR
      : { mood, patternIndex: 0, nextAtSeconds: nowSeconds + (ending === null ? 0 : ENDING_SECONDS) };
    return { state: next, syllable: ending };
  }
  if (mood === null || nowSeconds < state.nextAtSeconds) return { state, syllable: null };

  const preset = MOODS[mood];
  const pool = preset.pattern[state.patternIndex]!;
  const interval = 1 / preset.syllablesPerSecond;
  const patternIndex = (state.patternIndex + 1) % preset.pattern.length;
  const [low, high] = preset.gapSeconds;
  // After the last syllable of a phrase, the gap follows that syllable's interval.
  const wait = patternIndex === 0 ? interval + low + rng() * (high - low) : interval;
  return { state: { mood, patternIndex, nextAtSeconds: nowSeconds + wait }, syllable: { mood, pool } };
}
