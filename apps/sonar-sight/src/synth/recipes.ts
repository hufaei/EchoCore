import type { BUS } from '../config.js';
import { createRng, hashSeed } from '../rng.js';

/** Every sound of the design's sound table. */
export type SoundId =
  | 'ping'
  | 'echo'
  | 'sweepStart'
  | 'step'
  | 'bump'
  | 'uiTick'
  | 'toggleOn'
  | 'toggleOff'
  | 'whereAmI'
  | 'landmark'
  | 'start'
  | 'error'
  | 'beaconEnter'
  | 'beaconExit'
  | 'loopExit'
  | 'loopEscalator'
  | 'loopHazard';

/** A mixing bus: `sonar`, `beacon`, or `ui`. */
export type Bus = keyof typeof BUS;

/** Play-time metadata of one sound. */
export interface SoundInfo {
  /** Number of synthesized variants. */
  readonly variants: number;
  /** Largest random pitch offset, as a fraction (0.01 is +/-1 %). */
  readonly pitchOffset: number;
  readonly bus: Bus;
  /** Linear gain in `[0, 1]`. */
  readonly level: number;
}

// Pitched sounds vary by +/-1 % so they stay in key; unpitched step and bump by +/-3 %.
// One-variant sounds are rare and get no randomization.
/** Variant count, pitch offset, bus, and level of every sound, from the sound table. */
export const SOUNDS: Readonly<Record<SoundId, SoundInfo>> = {
  ping: { variants: 3, pitchOffset: 0.01, bus: 'sonar', level: 0.35 },
  echo: { variants: 4, pitchOffset: 0.01, bus: 'sonar', level: 0.7 },
  sweepStart: { variants: 3, pitchOffset: 0.01, bus: 'sonar', level: 0.3 },
  step: { variants: 4, pitchOffset: 0.03, bus: 'ui', level: 0.25 },
  bump: { variants: 3, pitchOffset: 0.03, bus: 'ui', level: 0.5 },
  uiTick: { variants: 3, pitchOffset: 0.01, bus: 'ui', level: 0.2 },
  toggleOn: { variants: 3, pitchOffset: 0.01, bus: 'ui', level: 0.3 },
  toggleOff: { variants: 3, pitchOffset: 0.01, bus: 'ui', level: 0.3 },
  whereAmI: { variants: 3, pitchOffset: 0.01, bus: 'ui', level: 0.3 },
  landmark: { variants: 3, pitchOffset: 0.01, bus: 'beacon', level: 0.45 },
  start: { variants: 1, pitchOffset: 0, bus: 'ui', level: 0.25 },
  error: { variants: 1, pitchOffset: 0, bus: 'ui', level: 0.3 },
  beaconEnter: { variants: 3, pitchOffset: 0.01, bus: 'beacon', level: 0.4 },
  beaconExit: { variants: 3, pitchOffset: 0.01, bus: 'beacon', level: 0.35 },
  loopExit: { variants: 1, pitchOffset: 0, bus: 'beacon', level: 0.5 },
  loopEscalator: { variants: 1, pitchOffset: 0, bus: 'beacon', level: 0.6 },
  loopHazard: { variants: 1, pitchOffset: 0, bus: 'beacon', level: 0.45 },
};

// Recipes: the synthesis parameters of every sound as data. `synth/render.ts` turns them into buffers.
// Amplitudes are relative linear gains: every rendered buffer is normalized to a peak of 0.5 afterwards.

/** Amplitude shape of a struck voice or noise burst. */
export interface Envelope {
  /** Linear rise from silence to the peak, in seconds; at least 0.002 (2 ms). */
  readonly attackSeconds: number;
  /** Time constant of the exponential decay that follows the attack, in seconds. */
  readonly decaySeconds: number;
  /** Time from the start to the end at silence, attack included, in seconds. */
  readonly durationSeconds: number;
}

/** One sine partial of a voice. */
export interface PartialTone {
  /** Frequency as a multiple of the voice frequency (1 is the fundamental). */
  readonly ratio: number;
  /** Relative linear gain. */
  readonly amplitude: number;
}

/** An exponential frequency ramp from the voice start. */
export interface Glide {
  /** Frequency of the fundamental at the end of the glide, in Hz. */
  readonly toHz: number;
  /** Length of the glide, in seconds. */
  readonly seconds: number;
}

/** A tone that starts at a time and decays to silence. Allowed in one-shots and loops. */
export interface StruckVoice {
  readonly sustain: false;
  /** Offset from the buffer start (for a loop, from the loop start), in seconds. */
  readonly startSeconds: number;
  /** Frequency of the fundamental at the start, in Hz. */
  readonly frequencyHz: number;
  readonly glide?: Glide;
  readonly partials: readonly PartialTone[];
  /** Relative linear gain of the whole voice. */
  readonly amplitude: number;
  readonly envelope: Envelope;
}

/**
 * Amplitude modulation of a sustained voice, as a gain multiplier in `[0, 1]` over the loop time `t` in seconds.
 * - `wobble`: `1 - depth * (1 - cos(2 * PI * rateHz * t)) / 2`, so it swings between `1 - depth` and `1`.
 *   `rateHz * loopSeconds` is a whole number.
 * - `pulses`: a raised-cosine window `(1 - cos(2 * PI * (t - s) / widthSeconds)) / 2` on `[s, s + widthSeconds]`
 *   for every `s` in `startsSeconds`, and `0` elsewhere. Every window ends inside the loop.
 */
export type Modulation =
  | { readonly type: 'wobble'; readonly rateHz: number; readonly depth: number }
  | { readonly type: 'pulses'; readonly startsSeconds: readonly number[]; readonly widthSeconds: number };

/**
 * A tone that runs for the whole loop at a constant level (times its modulation). Loops only.
 * Every partial completes a whole number of cycles per loop: `frequencyHz * ratio * durationSeconds` is an integer.
 */
export interface SustainedVoice {
  readonly sustain: true;
  /** Frequency of the fundamental, in Hz. */
  readonly frequencyHz: number;
  readonly partials: readonly PartialTone[];
  /** Relative linear gain of the whole voice. */
  readonly amplitude: number;
  readonly modulation?: Modulation;
}

/** A voice of a recipe; `sustain` tells the two kinds apart. */
export type Voice = StruckVoice | SustainedVoice;

/** The filter applied to a noise source. */
export interface NoiseFilter {
  readonly type: 'lowpass' | 'bandpass';
  /** Cutoff (low-pass) or center (band-pass) frequency, in Hz. */
  readonly frequencyHz: number;
  /** Biquad quality factor; the Web Audio default of 1 when absent. */
  readonly q?: number;
}

/** A filtered noise burst that starts at a time and decays to silence. */
export interface StruckNoise {
  readonly sustain: false;
  /** Offset from the buffer start, in seconds. */
  readonly startSeconds: number;
  /** Relative linear gain. */
  readonly amplitude: number;
  readonly filter: NoiseFilter;
  readonly envelope: Envelope;
}

/** Filtered noise for the whole loop, crossfaded over 50 ms from its end into its start. Loops only. */
export interface SustainedNoise {
  readonly sustain: true;
  /** Relative linear gain. */
  readonly amplitude: number;
  readonly filter: NoiseFilter;
}

/** A noise source of a recipe; `sustain` tells the two kinds apart. */
export type Noise = StruckNoise | SustainedNoise;

/** Everything needed to render one variant of one sound. */
export interface Recipe {
  /** `hashSeed(sound) + variant`; the renderer seeds its noise samples with `createRng(seed)`. */
  readonly seed: number;
  /** Length of the buffer, in seconds; for a loop, the loop length. */
  readonly durationSeconds: number;
  /**
   * `true` for a seamless loop. Only loops may hold sustained voices or noise; their struck voices are
   * rendered over two loop lengths and the second length is kept, so their tails wrap.
   */
  readonly loop: boolean;
  readonly voices: readonly Voice[];
  readonly noise?: Noise;
  /** Cutoff of the gentle 2-pole low-pass over the voices (the noise has its own filter), in Hz. */
  readonly bodyLowpassHz: number;
}

/**
 * The recipe of one variant of `sound`. Variants differ by seeded jitter of partial weights, decay,
 * and noise (`createRng(hashSeed(sound) + variant)`), never by pitch alone. The same arguments always
 * give the same recipe.
 *
 * @param variant - An integer in `[0, SOUNDS[sound].variants)`.
 * @throws RangeError when `variant` is out of range.
 */
export function recipeFor(sound: SoundId, variant: number): Recipe {
  const variants = SOUNDS[sound].variants;
  if (!Number.isInteger(variant) || variant < 0 || variant >= variants) {
    throw new RangeError(`${sound} has variants 0 to ${variants - 1}, not ${variant}`);
  }
  const seed = hashSeed(sound) + variant;
  return { seed, ...BUILDERS[sound](createRng(seed)) };
}

type Rng = () => number;
type RecipeBody = Omit<Recipe, 'seed'>;

// Equal-tempered notes (A4 = 440 Hz) of the app key, D major pentatonic, plus the bump's low A and D.
const NOTE = {
  D2: 73.42,
  A2: 110,
  Fs4: 369.99,
  B4: 493.88,
  D5: 587.33,
  Fs5: 739.99,
  A5: 880,
  D6: 1174.66,
  A6: 1760,
} as const;

/** Gentle 2-pole low-pass over the voices where the table names none, in Hz. */
const BODY_LOWPASS_HZ = 8000;
/** Seeded spread of decay constants (+/-15 %) and partial weights (+/-30 %), from the echo row of the table. */
const DECAY_SPREAD = 0.15;
const WEIGHT_SPREAD = 0.3;
/** Bell partials 1, 2, 3 at 1, 0.25, 0.08, from the exit loop row; also used for the beacon enter and exit chimes. */
const BELL_WEIGHTS = [1, 0.25, 0.08] as const;

const dB = (decibels: number): number => 10 ** (decibels / 20);
const between = (rng: Rng, min: number, max: number): number => min + (max - min) * rng();
const spread = (rng: Rng, value: number, fraction: number): number => value * (1 + fraction * (2 * rng() - 1));

const envelope = (attackSeconds: number, decaySeconds: number, durationSeconds: number): Envelope => ({
  attackSeconds,
  decaySeconds,
  durationSeconds,
});

const harmonics = (...amplitudes: readonly number[]): PartialTone[] =>
  amplitudes.map((amplitude, i) => ({ ratio: i + 1, amplitude }));

function struck(
  startSeconds: number,
  frequencyHz: number,
  partials: readonly PartialTone[],
  shape: Envelope,
  amplitude = 1,
  glide?: Glide,
): StruckVoice {
  return { sustain: false, startSeconds, frequencyHz, ...(glide === undefined ? {} : { glide }), partials, amplitude, envelope: shape };
}

/** A soft sine with a seeded 2nd harmonic (0 to `harmonicMax`) and decay (+/-15 %). */
function seededTone(
  rng: Rng,
  startSeconds: number,
  frequencyHz: number,
  attackSeconds: number,
  decaySeconds: number,
  durationSeconds: number,
  harmonicMax: number,
): StruckVoice {
  const partials = harmonics(1, between(rng, 0, harmonicMax));
  return struck(startSeconds, frequencyHz, partials, envelope(attackSeconds, spread(rng, decaySeconds, DECAY_SPREAD), durationSeconds));
}

/** A bell tone with seeded partial weights (+/-30 %) and decay (+/-15 %). */
function seededBell(
  rng: Rng,
  startSeconds: number,
  frequencyHz: number,
  attackSeconds: number,
  decaySeconds: number,
  durationSeconds: number,
): StruckVoice {
  const partials = harmonics(...BELL_WEIGHTS.map((w) => spread(rng, w, WEIGHT_SPREAD)));
  return struck(startSeconds, frequencyHz, partials, envelope(attackSeconds, spread(rng, decaySeconds, DECAY_SPREAD), durationSeconds));
}

const oneShot = (durationSeconds: number, voices: readonly Voice[], noise?: Noise, bodyLowpassHz = BODY_LOWPASS_HZ): RecipeBody => ({
  durationSeconds,
  loop: false,
  voices,
  ...(noise === undefined ? {} : { noise }),
  bodyLowpassHz,
});

// Values the table leaves open are chosen here and listed in the task report: decay constants of the short
// two-tone sounds (each tone -23 to -30 dB below its peak before the final fade), the ping click's low-pass, the bump's length,
// the beacon chimes' second-tone offset and decay, and the seeded jitter of sounds whose row names none.
const BUILDERS: Readonly<Record<SoundId, (rng: Rng) => RecipeBody>> = {
  ping: (rng) =>
    oneShot(
      0.12,
      [struck(0, NOTE.D6, harmonics(1, between(rng, 0, 0.15)), envelope(0.002, 0.03, 0.12), 1, { toHz: NOTE.A5, seconds: 0.04 })],
      {
        sustain: false,
        startSeconds: 0,
        amplitude: dB(between(rng, -30, -24)),
        filter: { type: 'lowpass', frequencyHz: 4000 },
        // A 3 ms click plus the renderer's 5 ms end fade to silence (2 ms attack + 5 ms).
        envelope: envelope(0.002, 0.001, 0.007),
      },
    ),
  echo: (rng) =>
    oneShot(
      0.2,
      [
        struck(
          0,
          NOTE.D5,
          harmonics(...[1, 0.3, 0.1].map((w) => spread(rng, w, WEIGHT_SPREAD))),
          envelope(0.003, spread(rng, 0.045, DECAY_SPREAD), 0.2),
        ),
      ],
      undefined,
      5000,
    ),
  // D5 for 60 ms, then A5 for 60 ms starting 20 ms before D5 ends.
  sweepStart: (rng) =>
    oneShot(0.1, [seededTone(rng, 0, NOTE.D5, 0.005, 0.015, 0.06, 0.1), seededTone(rng, 0.04, NOTE.A5, 0.005, 0.015, 0.06, 0.1)]),
  // 300 to 1500 Hz band-pass: center sqrt(300 * 1500) ~ 671 Hz, Q = 671 / 1200 ~ 0.56.
  step: (rng) =>
    oneShot(0.05, [struck(0, 90, harmonics(1), envelope(0.002, spread(rng, 0.01, DECAY_SPREAD), 0.03), dB(-12))], {
      sustain: false,
      startSeconds: 0,
      amplitude: 1,
      filter: { type: 'bandpass', frequencyHz: 671, q: 0.56 },
      envelope: envelope(0.002, spread(rng, 0.015, DECAY_SPREAD), 0.05),
    }),
  bump: (rng) =>
    oneShot(
      0.2,
      [struck(0, NOTE.A2, harmonics(1), envelope(0.003, spread(rng, 0.06, DECAY_SPREAD), 0.2), 1, { toHz: NOTE.D2, seconds: 0.09 })],
      {
        sustain: false,
        startSeconds: 0,
        amplitude: dB(-10),
        filter: { type: 'lowpass', frequencyHz: 600 },
        envelope: envelope(0.002, spread(rng, 0.006, DECAY_SPREAD), 0.02),
      },
      1200,
    ),
  uiTick: (rng) => oneShot(0.015, [seededTone(rng, 0, NOTE.A6, 0.002, 0.005, 0.015, 0.15)]),
  // Two 50 ms blips, the second starting 70 ms after the first.
  toggleOn: (rng) =>
    oneShot(0.12, [seededTone(rng, 0, NOTE.A5, 0.003, 0.015, 0.05, 0.1), seededTone(rng, 0.07, NOTE.D6, 0.003, 0.015, 0.05, 0.1)]),
  toggleOff: (rng) =>
    oneShot(0.12, [seededTone(rng, 0, NOTE.D6, 0.003, 0.015, 0.05, 0.1), seededTone(rng, 0.07, NOTE.A5, 0.003, 0.015, 0.05, 0.1)]),
  whereAmI: (rng) =>
    oneShot(0.3, [seededTone(rng, 0, NOTE.D5, 0.005, 0.12, 0.3, 0.1), seededTone(rng, 0, NOTE.Fs5, 0.005, 0.12, 0.3, 0.1)]),
  // A wooden knock: an inharmonic second partial (3.9) with seeded weights, a fixed decay, and a 4 kHz body low-pass.
  landmark: (rng) => {
    const partials = [1, 3.9].map((ratio, i) => ({ ratio, amplitude: spread(rng, i === 0 ? 1 : 0.25, WEIGHT_SPREAD) }));
    return oneShot(0.22, [struck(0, NOTE.Fs5, partials, envelope(0.003, 0.07, 0.22))], undefined, 4000);
  },
  // One variant: no jitter. Each note rings until the 500 ms end.
  start: () =>
    oneShot(0.5, [
      struck(0, NOTE.D5, harmonics(1), envelope(0.005, 0.15, 0.5)),
      struck(0.08, NOTE.Fs5, harmonics(1), envelope(0.005, 0.15, 0.42)),
      struck(0.16, NOTE.A5, harmonics(1), envelope(0.005, 0.15, 0.34)),
    ]),
  error: () =>
    oneShot(0.24, [
      struck(0, NOTE.B4, harmonics(1), envelope(0.01, 0.04, 0.12)),
      struck(0.12, NOTE.Fs4, harmonics(1), envelope(0.01, 0.04, 0.12)),
    ]),
  // The 30 ms attack is the fade-in chime; the second bell enters 100 ms in and ends with the buffer.
  beaconEnter: (rng) =>
    oneShot(0.25, [seededBell(rng, 0, NOTE.D5, 0.03, 0.05, 0.25), seededBell(rng, 0.1, NOTE.A5, 0.03, 0.05, 0.15)]),
  beaconExit: (rng) =>
    oneShot(0.25, [seededBell(rng, 0, NOTE.A5, 0.005, 0.05, 0.25), seededBell(rng, 0.1, NOTE.D5, 0.005, 0.05, 0.15)]),
  // Each strike rings for one loop length (about -60 dB at its end), so the tail of the 1.2 s strike wraps.
  loopExit: () => ({
    durationSeconds: 2.4,
    loop: true,
    voices: [
      struck(0, NOTE.D6, harmonics(...BELL_WEIGHTS), envelope(0.005, 0.35, 2.4)),
      struck(1.2, NOTE.A5, harmonics(...BELL_WEIGHTS), envelope(0.005, 0.35, 2.4)),
    ],
    bodyLowpassHz: BODY_LOWPASS_HZ,
  }),
  // 73.5, 110.25, and 147 Hz as partials 1, 1.5, and 2 of 73.5 Hz: 294, 441, and 588 cycles per 4 s.
  // That low hum alone is hard to hear on small speakers and earbuds, so two mid-range layers sit on top:
  // a 220 and 440 Hz hum (880 and 1760 cycles per 4 s) and a soft A5 tick twice a second, loud and soft
  // in turn, like the step plates of a moving stair.
  loopEscalator: () => ({
    durationSeconds: 4,
    loop: true,
    voices: [
      {
        sustain: true,
        frequencyHz: 73.5,
        partials: [
          { ratio: 1, amplitude: 1 },
          { ratio: 1.5, amplitude: 0.5 },
          { ratio: 2, amplitude: 0.3 },
        ],
        amplitude: 1,
        modulation: { type: 'wobble', rateHz: 0.5, depth: 0.3 },
      },
      {
        sustain: true,
        frequencyHz: 220,
        partials: [
          { ratio: 1, amplitude: 1 },
          { ratio: 2, amplitude: 0.4 },
        ],
        amplitude: 0.4,
        modulation: { type: 'wobble', rateHz: 0.5, depth: 0.3 },
      },
      ...Array.from({ length: 8 }, (_, i) =>
        struck(i * 0.5, NOTE.A5, harmonics(1, 0.35), envelope(0.003, 0.04, 0.2), i % 2 === 0 ? 0.55 : 0.32),
      ),
    ],
    noise: { sustain: true, amplitude: dB(-18), filter: { type: 'lowpass', frequencyHz: 400 } },
    bodyLowpassHz: BODY_LOWPASS_HZ,
  }),
  // 220 and 330 Hz as partials 1 and 1.5 of 220 Hz: 440 and 660 cycles per 2 s.
  loopHazard: () => ({
    durationSeconds: 2,
    loop: true,
    voices: [
      {
        sustain: true,
        frequencyHz: 220,
        partials: [
          { ratio: 1, amplitude: 1 },
          { ratio: 1.5, amplitude: 0.4 },
        ],
        amplitude: 1,
        modulation: { type: 'pulses', startsSeconds: [0, 1], widthSeconds: 0.35 },
      },
    ],
    bodyLowpassHz: BODY_LOWPASS_HZ,
  }),
};
