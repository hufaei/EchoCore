/**
 * Every sound of the game as data (R13). `synth/render.ts` renders each `(id, variant)` with
 * `OfflineAudioContext` from the seed `hashSeed(id) + variant`, so variants are genuinely different
 * renders, not one buffer with pitch offsets (shared sound-craft rule 1).
 *
 * Times in seconds, frequencies in hertz, gains linear. `decaySeconds` is an exponential time
 * constant; `null` sustains until the layer ends. `jitter` scales filter frequencies and timings per
 * variant by up to that fraction.
 */
import type { BusId } from '../mixer';
import { KEY_EXCEPTIONS_HZ, D_MINOR_HZ as N, semitones } from '../scale';
import type { Floor } from '../level';
import type { Gait } from '../player';
import type { Mood, SyllablePool } from '../murmur';

export type Wave = 'sine' | 'sawtooth' | 'square' | 'triangle';
export type FilterType = 'lowpass' | 'bandpass' | 'highpass';

export interface ToneLayer {
  readonly kind: 'tone';
  readonly wave: Wave;
  /** Fundamental, in hertz. Pitched sounds use notes of the key. */
  readonly hz: number;
  /** Optional glide target reached at the end of the layer. */
  readonly glideToHz?: number;
  /** Extra partials as `[ratio, gain]`. */
  readonly partials?: readonly (readonly [number, number])[];
  readonly startSeconds: number;
  readonly durationSeconds: number;
  readonly attackSeconds: number;
  readonly decaySeconds: number | null;
  readonly gain: number;
  readonly vibrato?: { readonly hz: number; readonly cents: number };
  /** Gentle 2-pole low-pass on the tonal body (R13.9), optionally sweeping to `lowpassToHz`. */
  readonly lowpassHz: number;
  readonly lowpassToHz?: number;
  /** Band-pass formants mixed in parallel, each sweeping from `fromHz` to `toHz` over the layer. */
  readonly formants?: readonly { readonly fromHz: number; readonly toHz: number; readonly q: number }[];
}

export interface NoiseLayer {
  readonly kind: 'noise';
  readonly color: 'white' | 'brown';
  readonly filter: FilterType;
  readonly hz: number;
  readonly q?: number;
  /** Optional filter sweep target reached at the end of the layer. */
  readonly sweepToHz?: number;
  readonly startSeconds: number;
  readonly durationSeconds: number;
  readonly attackSeconds: number;
  readonly decaySeconds: number | null;
  readonly gain: number;
  /** Fraction by which a variant moves the filter frequency (default 0.1). */
  readonly jitter?: number;
  /** Amplitude modulation, as for stick-slip grinding or grain; `hz` holds whole cycles in loops. */
  readonly am?: { readonly hz: number; readonly depth: number };
  /** Repeats the burst `count` times spread over `withinSeconds` (clicks, rattles); the count range is per variant. */
  readonly repeat?: { readonly min: number; readonly max: number; readonly withinSeconds: number };
}

/** A Shepard-Risset glide: `octaves` sine octaves from `baseHz`, each rising one octave per loop. */
export interface ShepardLayer {
  readonly kind: 'shepard';
  readonly baseHz: number;
  readonly octaves: number;
  readonly centerHz: number;
  readonly gain: number;
  readonly attackSeconds: number;
}

/** One murmur syllable: a sawtooth and breath through three sweeping formants (R13.7). */
export interface SyllableLayer {
  readonly kind: 'syllable';
  readonly baseHz: number;
  /** Bend shape: `steady`, up and back (`bend`), or an ending that falls or rises by `2 * bendSemitones`. */
  readonly shape: 'steady' | 'bend' | 'fall' | 'rise';
  readonly bendSemitones: number;
  /** Duration range; each variant picks a length in it. */
  readonly durationSeconds: readonly [number, number];
  /** Share of the sawtooth against breath noise, in `[0, 1]`. */
  readonly voicing: number;
  readonly attackSeconds: number;
  readonly gain: number;
}

export type Layer = ToneLayer | NoiseLayer | ShepardLayer | SyllableLayer;

export interface Recipe {
  readonly id: string;
  readonly bus: BusId;
  /** The sound's level, at most 0.8 (R14.2). */
  readonly level: number;
  readonly variants: number;
  /** Pitch offset range per play: 0.01 for pitched sounds, 0.03 for unpitched (R13.2). */
  readonly pitchPercent: number;
  /** Buffer length; for a loop, exactly one loop cycle. */
  readonly seconds: number;
  readonly loop: boolean;
  /** Fundamentals of the tonal layers, for the key check (R13.8). Empty for unpitched sounds. */
  readonly pitchedHz: readonly number[];
  readonly layers: readonly Layer[];
}

// Layer helpers keep the table readable.
const noise = (o: Omit<NoiseLayer, 'kind' | 'color' | 'startSeconds'> & Partial<Pick<NoiseLayer, 'color' | 'startSeconds'>>): NoiseLayer =>
  ({ kind: 'noise', color: 'white', startSeconds: 0, ...o });
const tone = (o: Omit<ToneLayer, 'kind' | 'wave' | 'startSeconds'> & Partial<Pick<ToneLayer, 'wave' | 'startSeconds'>>): ToneLayer =>
  ({ kind: 'tone', wave: 'sine', startSeconds: 0, ...o });

const UNPITCHED = 0.03;
const PITCHED = 0.01;

function oneShot(id: string, bus: BusId, level: number, variants: number, seconds: number, layers: readonly Layer[], pitchedHz: readonly number[] = []): Recipe {
  return { id, bus, level, variants, pitchPercent: pitchedHz.length > 0 ? PITCHED : UNPITCHED, seconds, loop: false, pitchedHz, layers };
}

function loop(id: string, bus: BusId, level: number, variants: number, seconds: number, layers: readonly Layer[], pitchedHz: readonly number[] = []): Recipe {
  return { id, bus, level, variants, pitchPercent: 0, seconds, loop: true, pitchedHz, layers };
}

export const FLOORS: readonly Floor[] = ['stone', 'bone', 'water'];
export const STEP_GAITS: readonly Exclude<Gait, 'still'>[] = ['sneak', 'walk', 'run'];
export const MOOD_IDS: readonly Mood[] = ['patrol', 'investigate', 'hunt'];

export const stepId = (floor: Floor, gait: Exclude<Gait, 'still'>): string => `step.${floor}.${gait}`;
export const impactId = (floor: Floor): string => `impact.${floor}`;
export const ambienceId = (floor: Floor): string => `ambience.${floor}`;
export const whisperId = (pool: SyllablePool, mood: Mood): string => `whisper${pool}.${mood}`;

const STEP_LEVEL = { sneak: 0.15, walk: 0.3, run: 0.45 } as const;

function stepLayers(floor: Floor, gait: Exclude<Gait, 'still'>): readonly Layer[] {
  // Sneak is shorter and darker, run longer with an extra scuff.
  const length = gait === 'sneak' ? 0.7 : gait === 'run' ? 1.3 : 1;
  const dark = gait === 'sneak' ? 0.6 : 1;
  const scuff: Layer[] = gait === 'run'
    ? [noise({ filter: 'bandpass', hz: 1800 * dark, q: 0.8, startSeconds: 0.03, durationSeconds: 0.09, attackSeconds: 0.01, decaySeconds: 0.03, gain: 0.35 })]
    : [];
  if (floor === 'stone') {
    return [
      noise({ filter: 'bandpass', hz: 450 * dark, q: 0.9, durationSeconds: 0.12 * length, attackSeconds: 0.003, decaySeconds: 0.02 * length, gain: 1 }),
      noise({ filter: 'bandpass', hz: 3000 * dark, q: 2, durationSeconds: 0.03, attackSeconds: 0.002, decaySeconds: 0.006, gain: 0.2 }),
      ...scuff,
    ];
  }
  if (floor === 'bone') {
    return [
      noise({ filter: 'lowpass', hz: 500 * dark, durationSeconds: 0.1 * length, attackSeconds: 0.004, decaySeconds: 0.025, gain: 0.6 }),
      noise({ filter: 'bandpass', hz: 3000 * dark, q: 4, durationSeconds: 0.008, attackSeconds: 0.002, decaySeconds: 0.002, gain: 0.8, jitter: 0.25, repeat: { min: 3, max: 5, withinSeconds: 0.03 } }),
      ...scuff,
    ];
  }
  return [
    noise({ filter: 'bandpass', hz: 1200 * dark, q: 0.7, sweepToHz: 600 * dark, durationSeconds: 0.15 * length, attackSeconds: 0.015, decaySeconds: 0.05 * length, gain: 0.8 }),
    tone({ hz: 900, glideToHz: 400, durationSeconds: 0.05, attackSeconds: 0.003, decaySeconds: 0.015, gain: 0.25, lowpassHz: 2500 }),
    ...scuff,
  ];
}

function impactLayers(floor: Floor): readonly Layer[] {
  if (floor === 'stone') {
    return [
      noise({ filter: 'bandpass', hz: 2800, q: 12, durationSeconds: 0.12, attackSeconds: 0.002, decaySeconds: 0.025, gain: 1 }),
      noise({ filter: 'bandpass', hz: 1100, q: 10, durationSeconds: 0.12, attackSeconds: 0.002, decaySeconds: 0.025, gain: 0.8 }),
      noise({ filter: 'bandpass', hz: 2200, q: 8, startSeconds: 0.12, durationSeconds: 0.08, attackSeconds: 0.002, decaySeconds: 0.02, gain: 0.4 }),
    ];
  }
  if (floor === 'bone') {
    return [noise({ filter: 'bandpass', hz: 2600, q: 3, durationSeconds: 0.012, attackSeconds: 0.002, decaySeconds: 0.004, gain: 1, jitter: 0.3, repeat: { min: 6, max: 6, withinSeconds: 0.15 } })];
  }
  return [
    tone({ hz: 900, glideToHz: 300, durationSeconds: 0.06, attackSeconds: 0.002, decaySeconds: 0.03, gain: 0.7, lowpassHz: 3000 }),
    noise({ filter: 'highpass', hz: 1500, startSeconds: 0.02, durationSeconds: 0.25, attackSeconds: 0.01, decaySeconds: 0.07, gain: 0.5 }),
  ];
}

function ambienceLayers(floor: Floor): readonly Layer[] {
  const bed: Layer[] = [
    noise({ color: 'brown', filter: 'lowpass', hz: 250, durationSeconds: 12, attackSeconds: 0.05, decaySeconds: null, gain: 0.8, jitter: 0 }),
    noise({ filter: 'bandpass', hz: 600, q: 1.2, durationSeconds: 12, attackSeconds: 0.05, decaySeconds: null, gain: 0.18, jitter: 0, am: { hz: 1 / 12, depth: 0.8 } }),
  ];
  if (floor === 'bone') {
    return [
      ...bed,
      noise({ filter: 'bandpass', hz: 420, q: 6, startSeconds: 3.1, durationSeconds: 0.5, attackSeconds: 0.08, decaySeconds: 0.15, gain: 0.25, am: { hz: 28, depth: 0.7 } }),
      noise({ filter: 'bandpass', hz: 360, q: 6, startSeconds: 8.4, durationSeconds: 0.6, attackSeconds: 0.08, decaySeconds: 0.18, gain: 0.2, am: { hz: 24, depth: 0.7 } }),
    ];
  }
  if (floor === 'water') {
    const drip = (at: number, hz: number): Layer =>
      tone({ startSeconds: at, hz, glideToHz: hz * 0.6, durationSeconds: 0.06, attackSeconds: 0.002, decaySeconds: 0.02, gain: 0.12, lowpassHz: 4000 });
    return [...bed, drip(1.7, 2400), drip(4.9, 1800), drip(7.2, 2100), drip(10.3, 1500)];
  }
  return bed;
}

/** Murmur syllable recipes per pool and mood (see the design's "Murmur machine"). */
const MOOD_VOICE: Readonly<Record<Mood, { readonly baseHz: number; readonly bend: number; readonly voicing: number }>> = {
  patrol: { baseHz: N.D3, bend: 1, voicing: 0.3 },
  investigate: { baseHz: N.F3, bend: 2, voicing: 0.45 },
  hunt: { baseHz: N.A3, bend: 4, voicing: 0.6 },
};

function whisper(pool: SyllablePool, mood: Mood): Recipe {
  const v = MOOD_VOICE[mood];
  const shape = pool === 'A' ? 'steady' : pool === 'B' ? 'bend' : mood === 'investigate' ? 'rise' : 'fall';
  const durationSeconds: readonly [number, number] = pool === 'A' ? [0.09, 0.14] : pool === 'B' ? [0.18, 0.26] : [0.22, 0.32];
  const layer: SyllableLayer = { kind: 'syllable', baseHz: v.baseHz, shape, bendSemitones: v.bend, durationSeconds, voicing: v.voicing, attackSeconds: 0.01, gain: 1 };
  return oneShot(whisperId(pool, mood), 'threat', 0.35, pool === 'C' ? 3 : 4, durationSeconds[1] + 0.02, [layer], [v.baseHz]);
}

function buildRecipes(): readonly Recipe[] {
  const list: Recipe[] = [
    oneShot('clapSnap', 'player', 0.6, 4, 0.06, [
      noise({ filter: 'bandpass', hz: 2600, q: 1.2, durationSeconds: 0.05, attackSeconds: 0.002, decaySeconds: 0.006, gain: 1, jitter: 0.15 }),
    ]),
    oneShot('clapBody', 'player', 0.5, 4, 0.15, [
      noise({ filter: 'bandpass', hz: 950, q: 1.5, durationSeconds: 0.14, attackSeconds: 0.003, decaySeconds: 0.025, gain: 0.8, jitter: 0.15 }),
      noise({ filter: 'bandpass', hz: 1250, q: 1.5, durationSeconds: 0.14, attackSeconds: 0.003, decaySeconds: 0.025, gain: 0.6, jitter: 0.15 }),
    ]),
    oneShot('clapTail', 'player', 0.2, 3, 0.5, [
      noise({ filter: 'lowpass', hz: 1800, durationSeconds: 0.5, attackSeconds: 0.01, decaySeconds: 0.18, gain: 1 }),
    ]),
    oneShot('echo', 'player', 0.6, 4, 0.15, [
      noise({ filter: 'bandpass', hz: 1200, q: 2, durationSeconds: 0.15, attackSeconds: 0.003, decaySeconds: 0.03, gain: 1 }),
    ]),
  ];
  for (const floor of FLOORS) {
    for (const gait of STEP_GAITS) {
      list.push(oneShot(stepId(floor, gait), 'player', STEP_LEVEL[gait], 4, 0.25, stepLayers(floor, gait)));
    }
  }
  list.push(
    oneShot('wallScrape', 'player', 0.25, 4, 0.25, [
      noise({ filter: 'bandpass', hz: 2500, q: 0.9, durationSeconds: 0.25, attackSeconds: 0.04, decaySeconds: 0.12, gain: 1, jitter: 0.25, am: { hz: 30, depth: 0.6 } }),
    ]),
    oneShot('stoneThrow', 'player', 0.2, 3, 0.2, [
      noise({ filter: 'bandpass', hz: 600, q: 1.5, sweepToHz: 1800, durationSeconds: 0.18, attackSeconds: 0.02, decaySeconds: null, gain: 1 }),
    ]),
  );
  for (const floor of FLOORS) list.push(oneShot(impactId(floor), 'player', 0.6, 4, 0.3, impactLayers(floor)));
  list.push(
    oneShot('keyChime', 'stinger', 0.45, 2, 2.2, [N.D5, N.F5, N.A5].map((hz, i) =>
      tone({ hz, startSeconds: i * 0.09, partials: [[2, 0.3], [3, 0.1]], durationSeconds: 1.9, attackSeconds: 0.005, decaySeconds: 0.6, gain: 0.5, lowpassHz: 6000 })), [N.D5, N.F5, N.A5]),
    oneShot('doorLocked', 'player', 0.5, 3, 0.4, [
      tone({ hz: 60, durationSeconds: 0.35, attackSeconds: 0.004, decaySeconds: 0.08, gain: 1, lowpassHz: 300 }),
      noise({ filter: 'lowpass', hz: 400, durationSeconds: 0.3, attackSeconds: 0.003, decaySeconds: 0.06, gain: 0.6 }),
      noise({ filter: 'bandpass', hz: 2200, q: 3, startSeconds: 0.05, durationSeconds: 0.01, attackSeconds: 0.002, decaySeconds: 0.003, gain: 0.25, repeat: { min: 3, max: 4, withinSeconds: 0.12 } }),
    ]),
    oneShot('doorGrindEnter', 'player', 0.5, 3, 0.3, [
      noise({ filter: 'lowpass', hz: 700, durationSeconds: 0.08, attackSeconds: 0.005, decaySeconds: 0.03, gain: 1 }),
      noise({ filter: 'bandpass', hz: 200, q: 1.5, startSeconds: 0.05, durationSeconds: 0.25, attackSeconds: 0.05, decaySeconds: null, gain: 0.8, am: { hz: 13, depth: 0.6 } }),
    ]),
    loop('doorGrindLoop', 'player', 0.45, 1, 1.0, [
      noise({ filter: 'bandpass', hz: 200, q: 1.2, durationSeconds: 1, attackSeconds: 0.002, decaySeconds: null, gain: 1, jitter: 0, am: { hz: 13, depth: 0.6 } }),
    ]),
    oneShot('doorGrindExit', 'player', 0.5, 3, 0.6, [
      tone({ hz: 55, durationSeconds: 0.5, attackSeconds: 0.004, decaySeconds: 0.15, gain: 1, lowpassHz: 250 }),
      noise({ filter: 'lowpass', hz: 900, durationSeconds: 0.6, attackSeconds: 0.01, decaySeconds: 0.35, gain: 0.5 }),
    ]),
    oneShot('escape', 'stinger', 0.5, 2, 2.2, [
      tone({ hz: N.D3, durationSeconds: 2.1, attackSeconds: 0.3, decaySeconds: 0.9, gain: 0.5, lowpassHz: 2000 }),
      tone({ hz: N.A3, durationSeconds: 2.1, attackSeconds: 0.3, decaySeconds: 0.9, gain: 0.4, lowpassHz: 2000 }),
      tone({ hz: KEY_EXCEPTIONS_HZ['F#5'], startSeconds: 0.8, partials: [[2, 0.25], [3, 0.08]], durationSeconds: 1.35, attackSeconds: 0.005, decaySeconds: 0.5, gain: 0.45, lowpassHz: 6000 }),
    ], [N.D3, N.A3, KEY_EXCEPTIONS_HZ['F#5']]),
    oneShot('levelToll', 'stinger', 0.3, 2, 3.5, [
      tone({ hz: N.D3, partials: [[2.4, 0.35], [3.9, 0.12]], durationSeconds: 3.4, attackSeconds: 0.005, decaySeconds: 1.2, gain: 1, lowpassHz: 2000 }),
    ], [N.D3]),
    loop('wraithMoan', 'threat', 0.55, 2, 6.0, [
      tone({ wave: 'sawtooth', hz: N.D2, durationSeconds: 6, attackSeconds: 0.05, decaySeconds: null, gain: 0.8, vibrato: { hz: 0.5, cents: 15 },
        lowpassHz: 1200, formants: [{ fromHz: 300, toHz: 420, q: 6 }, { fromHz: 700, toHz: 560, q: 7 }] }),
    ], [N.D2]),
    oneShot('wraithStep', 'threat', 0.4, 4, 0.22, [
      noise({ filter: 'lowpass', hz: 700, durationSeconds: 0.18, attackSeconds: 0.03, decaySeconds: 0.06, gain: 1, jitter: 0.2 }),
      noise({ filter: 'bandpass', hz: 300, q: 4, startSeconds: 0.04, durationSeconds: 0.05, attackSeconds: 0.003, decaySeconds: 0.015, gain: 0.32 }),
    ]),
  );
  for (const mood of MOOD_IDS) for (const pool of ['A', 'B', 'C'] as const) list.push(whisper(pool, mood));
  list.push(
    oneShot('huntEnter', 'threat', 0.35, 3, 0.9, [
      tone({ wave: 'sawtooth', hz: N.D2, durationSeconds: 0.85, attackSeconds: 0.25, decaySeconds: 0.3, gain: 0.6, lowpassHz: 300, lowpassToHz: 1500 }),
      tone({ wave: 'sawtooth', hz: N.A2, durationSeconds: 0.85, attackSeconds: 0.25, decaySeconds: 0.3, gain: 0.4, lowpassHz: 300, lowpassToHz: 1500 }),
    ], [N.D2, N.A2]),
    loop('huntLoop', 'threat', 0.3, 1, 8.0, [
      { kind: 'shepard', baseHz: N.D2, octaves: 6, centerHz: 220, gain: 1, attackSeconds: 0.002 },
    ]),
    oneShot('huntExit', 'threat', 0.3, 3, 0.9, [
      tone({ wave: 'triangle', hz: N.D3, glideToHz: N.A2, durationSeconds: 0.85, attackSeconds: 0.03, decaySeconds: 0.35, gain: 1, lowpassHz: 1500, lowpassToHz: 300 }),
    ], [N.D3, N.A2]),
    oneShot('deathSting', 'stinger', 0.6, 2, 2.4, [
      ...[N.D3, N.F3, N.A3, KEY_EXCEPTIONS_HZ.Eb4].map((hz) =>
        tone({ wave: 'sawtooth', hz, durationSeconds: 2.3, attackSeconds: 0.03, decaySeconds: 0.9, gain: 0.3, lowpassHz: 3000 })),
      noise({ color: 'brown', filter: 'lowpass', hz: 160, durationSeconds: 1.6, attackSeconds: 0.03, decaySeconds: 0.5, gain: 0.5 }),
    ], [N.D3, N.F3, N.A3, KEY_EXCEPTIONS_HZ.Eb4]),
    oneShot('deathStingSoft', 'stinger', 0.4, 2, 1.25, [
      tone({ hz: N.D3, glideToHz: N.A2, durationSeconds: 1.2, attackSeconds: 0.08, decaySeconds: 0.5, gain: 1, lowpassHz: 1800 }),
    ], [N.D3, N.A2]),
  );
  for (const floor of FLOORS) list.push(loop(ambienceId(floor), 'ambience', 0.35, 1, 12.0, ambienceLayers(floor)));
  list.push(
    oneShot('uiMove', 'ui', 0.2, 3, 0.05, [tone({ hz: N.A5, durationSeconds: 0.02, attackSeconds: 0.002, decaySeconds: 0.006, gain: 1, lowpassHz: 5000 })], [N.A5]),
    oneShot('uiSelect', 'ui', 0.25, 3, 0.1, [
      tone({ hz: N.D5, durationSeconds: 0.04, attackSeconds: 0.002, decaySeconds: 0.015, gain: 1, lowpassHz: 5000 }),
      tone({ hz: N.A5, startSeconds: 0.04, durationSeconds: 0.04, attackSeconds: 0.002, decaySeconds: 0.015, gain: 1, lowpassHz: 5000 }),
    ], [N.D5, N.A5]),
    oneShot('uiBack', 'ui', 0.25, 3, 0.1, [
      tone({ hz: N.A5, durationSeconds: 0.04, attackSeconds: 0.002, decaySeconds: 0.015, gain: 1, lowpassHz: 5000 }),
      tone({ hz: N.D5, startSeconds: 0.04, durationSeconds: 0.04, attackSeconds: 0.002, decaySeconds: 0.015, gain: 1, lowpassHz: 5000 }),
    ], [N.A5, N.D5]),
    oneShot('uiDenied', 'ui', 0.25, 3, 0.06, [
      noise({ filter: 'bandpass', hz: 400, q: 3, durationSeconds: 0.05, attackSeconds: 0.002, decaySeconds: 0.015, gain: 1 }),
    ]),
  );
  return list;
}

export const RECIPE_LIST: readonly Recipe[] = buildRecipes();

/** Every recipe by sound id. */
export const RECIPES: Readonly<Record<string, Recipe>> = Object.fromEntries(RECIPE_LIST.map((r) => [r.id, r]));

export type SoundId = string;

/** Variant pools for the picker, from the recipes. */
export const POOLS: Readonly<Record<string, { readonly variants: number; readonly pitchPercent: number }>> =
  Object.fromEntries(RECIPE_LIST.map((r) => [r.id, { variants: r.variants, pitchPercent: r.pitchPercent }]));

/** The ratio a whisper bend reaches, for the renderer. */
export const bendRatio = (semitonesUp: number): number => semitones(semitonesUp);
