import { createRng } from '../rng.js';
import { SOUNDS, recipeFor } from './recipes.js';
import type { Envelope, Modulation, NoiseFilter, Recipe, SoundId, StruckNoise, StruckVoice, SustainedVoice } from './recipes.js';

/** Every buffer is mono at this rate, in hertz. */
const SAMPLE_RATE = 48000;
/** Peak absolute sample of every rendered buffer (R15.4). */
const PEAK = 0.5;
/** Shortest attack ramp, in seconds; no sound may click on. */
const MIN_ATTACK_SECONDS = 0.002;
/** Linear fade after the exponential decay, so every envelope ends at exact silence, in seconds. */
const END_FADE_SECONDS = 0.005;
/** End-to-start crossfade of sustained noise in a loop, in seconds. */
const NOISE_CROSSFADE_SECONDS = 0.05;
/** Web Audio reads a low-pass Q in dB; -3.01 dB is a Butterworth response, so the body filter has no resonant peak. */
const BODY_Q_DB = -3.0103;
/** Point spacing of modulation curves, in seconds; fine enough for the slowest wobble and the pulse windows. */
const CURVE_STEP_SECONDS = 0.001;

/** The rendered buffers of every sound variant. */
export interface SoundBank {
  /**
   * The buffer of one variant of `sound`.
   *
   * @throws RangeError when `variant` is not in `[0, SOUNDS[sound].variants)`.
   */
  get(sound: SoundId, variant: number): AudioBuffer;
}

const bankKey = (sound: SoundId, variant: number): string => `${sound}:${variant}`;

/**
 * Renders every `(sound, variant)` of the sound table from its recipe with `OfflineAudioContext`,
 * mono at 48 kHz, each normalized to a peak of 0.5. Needs no user gesture, so it can start on page load.
 *
 * @throws Rejects when the browser has no `OfflineAudioContext` or a recipe cannot be rendered.
 */
export async function renderSoundBank(): Promise<SoundBank> {
  const buffers = new Map<string, AudioBuffer>();
  // One at a time: the whole bank is a few seconds of audio, and this keeps memory use flat.
  for (const sound of Object.keys(SOUNDS) as SoundId[]) {
    for (let variant = 0; variant < SOUNDS[sound].variants; variant++) {
      const recipe = recipeFor(sound, variant);
      const samples = recipe.loop ? await renderLoop(recipe) : await renderOneShot(recipe);
      buffers.set(bankKey(sound, variant), toNormalizedBuffer(samples));
    }
  }
  return {
    get(sound, variant) {
      const buffer = buffers.get(bankKey(sound, variant));
      if (buffer === undefined) throw new RangeError(`No rendered buffer for ${sound} variant ${variant}`);
      return buffer;
    },
  };
}

async function renderGraph(frames: number, build: (context: OfflineAudioContext) => void): Promise<Float32Array> {
  const context = new OfflineAudioContext(1, Math.max(1, frames), SAMPLE_RATE);
  build(context);
  const rendered = await context.startRendering();
  return rendered.getChannelData(0);
}

async function renderOneShot(recipe: Recipe): Promise<Float32Array> {
  const { noise } = recipe;
  if (recipe.voices.some((voice) => voice.sustain) || noise?.sustain === true) {
    throw new RangeError('Only loops may hold sustained voices or noise');
  }
  const rng = createRng(recipe.seed);
  return renderGraph(Math.ceil(recipe.durationSeconds * SAMPLE_RATE), (context) => {
    const body = bodyFilter(context, recipe.bodyLowpassHz);
    for (const voice of recipe.voices) if (!voice.sustain) addStruckVoice(context, voice, 0, body);
    if (noise !== undefined && !noise.sustain) addStruckNoise(context, noise, 0, rng);
  });
}

/**
 * Renders two loop lengths and keeps the second: sustained voices have settled filters and whole
 * cycles there, and the tails of the first pass of struck parts wrap into its start.
 */
async function renderLoop(recipe: Recipe): Promise<Float32Array> {
  const loopSeconds = recipe.durationSeconds;
  // Rounded, not ceiled: a loop length is a whole number of samples, and a stray sample would break the cycles.
  const n = Math.round(loopSeconds * SAMPLE_RATE);
  const { noise } = recipe;
  const rng = createRng(recipe.seed);
  const twoPasses = await renderGraph(2 * n, (context) => {
    const body = bodyFilter(context, recipe.bodyLowpassHz);
    for (const voice of recipe.voices) {
      if (voice.sustain) addSustainedVoice(context, voice, loopSeconds, (2 * n) / SAMPLE_RATE, body);
      else for (const offset of [0, loopSeconds]) addStruckVoice(context, voice, offset, body);
    }
    if (noise !== undefined && !noise.sustain) {
      for (const offset of [0, loopSeconds]) addStruckNoise(context, noise, offset, rng);
    }
  });
  const out = twoPasses.slice(n, 2 * n);
  if (noise?.sustain === true) {
    const x = Math.round(NOISE_CROSSFADE_SECONDS * SAMPLE_RATE);
    const noiseSamples = await renderGraph(2 * n + x, (context) => {
      const source = context.createBufferSource();
      source.buffer = noiseBuffer(context, 2 * n + x, rng);
      const level = context.createGain();
      level.gain.value = noise.amplitude;
      source.connect(noiseFilter(context, noise.filter)).connect(level).connect(context.destination);
      source.start(0);
    });
    // The loop starts where its end continues (sample 2n) and fades into the kept noise by sample x.
    // Equal-power weights, because the two noise stretches are uncorrelated.
    for (let i = 0; i < n; i++) {
      let sample = noiseSamples[n + i] ?? 0;
      if (i < x) {
        const p = (i / x) * (Math.PI / 2);
        sample = sample * Math.sin(p) + (noiseSamples[2 * n + i] ?? 0) * Math.cos(p);
      }
      out[i] = (out[i] ?? 0) + sample;
    }
  }
  return out;
}

function bodyFilter(context: OfflineAudioContext, frequencyHz: number): BiquadFilterNode {
  const filter = context.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = frequencyHz;
  filter.Q.value = BODY_Q_DB;
  filter.connect(context.destination);
  return filter;
}

function noiseFilter(context: OfflineAudioContext, filter: NoiseFilter): BiquadFilterNode {
  const node = context.createBiquadFilter();
  node.type = filter.type;
  node.frequency.value = filter.frequencyHz;
  if (filter.q !== undefined) node.Q.value = filter.q;
  return node;
}

/** White noise in `[-1, 1)` from the recipe's seeded generator, so every load renders the same samples. */
function noiseBuffer(context: OfflineAudioContext, frames: number, rng: () => number): AudioBuffer {
  const buffer = context.createBuffer(1, Math.max(1, frames), SAMPLE_RATE);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = rng() * 2 - 1;
  return buffer;
}

/**
 * Schedules a struck envelope on `gain` from `at`: a linear attack to `peak`, an exponential decay,
 * and a short linear fade to exact silence at the envelope's end.
 *
 * @returns The end time, in seconds.
 */
function applyEnvelope(gain: AudioParam, at: number, peak: number, envelope: Envelope): number {
  const attackEnd = at + Math.max(envelope.attackSeconds, MIN_ATTACK_SECONDS);
  const end = Math.max(at + envelope.durationSeconds, attackEnd + END_FADE_SECONDS);
  const fadeStart = end - END_FADE_SECONDS;
  gain.setValueAtTime(0, at);
  gain.linearRampToValueAtTime(peak, attackEnd);
  if (fadeStart > attackEnd) {
    gain.setTargetAtTime(0, attackEnd, envelope.decaySeconds);
    // The value the decay has reached, so the fade starts without a step.
    gain.setValueAtTime(peak * Math.exp(-(fadeStart - attackEnd) / envelope.decaySeconds), fadeStart);
  }
  gain.linearRampToValueAtTime(0, end);
  return end;
}

function addStruckVoice(context: OfflineAudioContext, voice: StruckVoice, offset: number, into: AudioNode): void {
  const at = offset + voice.startSeconds;
  const envelope = context.createGain();
  const end = applyEnvelope(envelope.gain, at, voice.amplitude, voice.envelope);
  envelope.connect(into);
  for (const partial of voice.partials) {
    const oscillator = context.createOscillator();
    oscillator.frequency.setValueAtTime(voice.frequencyHz * partial.ratio, at);
    if (voice.glide !== undefined) {
      oscillator.frequency.exponentialRampToValueAtTime(voice.glide.toHz * partial.ratio, at + voice.glide.seconds);
    }
    const weight = context.createGain();
    weight.gain.value = partial.amplitude;
    oscillator.connect(weight).connect(envelope);
    oscillator.start(at);
    oscillator.stop(end);
  }
}

function addSustainedVoice(
  context: OfflineAudioContext,
  voice: SustainedVoice,
  loopSeconds: number,
  spanSeconds: number,
  into: AudioNode,
): void {
  const level = context.createGain();
  if (voice.modulation === undefined) {
    level.gain.value = voice.amplitude;
  } else {
    const curve = modulationCurve(voice.modulation, loopSeconds, spanSeconds).map((m) => m * voice.amplitude);
    level.gain.setValueCurveAtTime(curve, 0, spanSeconds);
  }
  level.connect(into);
  for (const partial of voice.partials) {
    const oscillator = context.createOscillator();
    oscillator.frequency.value = voice.frequencyHz * partial.ratio;
    const weight = context.createGain();
    weight.gain.value = partial.amplitude;
    oscillator.connect(weight).connect(level);
    oscillator.start(0);
    oscillator.stop(spanSeconds);
  }
}

/** The modulation gain of `Modulation` sampled over `[0, spanSeconds]`, repeating every `loopSeconds`. */
function modulationCurve(modulation: Modulation, loopSeconds: number, spanSeconds: number): Float32Array {
  const points = Math.round(spanSeconds / CURVE_STEP_SECONDS) + 1;
  const step = spanSeconds / (points - 1);
  const curve = new Float32Array(points);
  for (let i = 0; i < points; i++) {
    const t = (i * step) % loopSeconds;
    if (modulation.type === 'wobble') {
      curve[i] = 1 - (modulation.depth * (1 - Math.cos(2 * Math.PI * modulation.rateHz * t))) / 2;
    } else {
      let sum = 0;
      for (const s of modulation.startsSeconds) {
        if (t >= s && t <= s + modulation.widthSeconds) {
          sum += (1 - Math.cos((2 * Math.PI * (t - s)) / modulation.widthSeconds)) / 2;
        }
      }
      curve[i] = Math.min(1, sum);
    }
  }
  return curve;
}

function addStruckNoise(context: OfflineAudioContext, noise: StruckNoise, offset: number, rng: () => number): void {
  const at = offset + noise.startSeconds;
  const envelope = context.createGain();
  const end = applyEnvelope(envelope.gain, at, noise.amplitude, noise.envelope);
  const source = context.createBufferSource();
  // Sized to the envelope's real end, which applyEnvelope may extend, so the noise never stops early.
  source.buffer = noiseBuffer(context, Math.ceil((end - at) * SAMPLE_RATE), rng);
  source.connect(noiseFilter(context, noise.filter)).connect(envelope).connect(context.destination);
  source.start(at);
  source.stop(end);
}

/** Scales `samples` in place to a peak of 0.5 (a silent buffer stays silent) and wraps them in a buffer. */
function toNormalizedBuffer(samples: Float32Array): AudioBuffer {
  let peak = 0;
  for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
  if (peak > 0 && Number.isFinite(peak)) {
    const scale = PEAK / peak;
    for (let i = 0; i < samples.length; i++) samples[i] = (samples[i] ?? 0) * scale;
  }
  const buffer = new AudioBuffer({ length: samples.length, sampleRate: SAMPLE_RATE, numberOfChannels: 1 });
  buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
  return buffer;
}
