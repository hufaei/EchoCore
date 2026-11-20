/**
 * Synthesis adapter: renders every `(sound id, variant)` of `recipes.ts` with `OfflineAudioContext`
 * into a sound bank at startup (R2.3, R13.9, R13.10). No `AudioContext` is created here.
 */
import { createRng, hashSeed } from '../rng';
import type { Layer, NoiseLayer, Recipe, ShepardLayer, SyllableLayer, ToneLayer } from './recipes';

const SAMPLE_RATE = 48000;
/** Every buffer is peak-normalized to 0.5 (-6 dBFS), below the -1 dBFS bound. */
const PEAK = 0.5;
/** Loops crossfade their last 50 ms into their start, so the seam never clicks. */
const LOOP_CROSSFADE_SECONDS = 0.05;
/** Envelope curve resolution, points per second (1 ms steps keep 2 ms attacks smooth). */
const CURVE_RATE = 1000;

export type SoundBank = ReadonlyMap<string, readonly AudioBuffer[]>;

type Rng = () => number;

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/**
 * Attack, exponential decay, AM, and a 10 ms release to silence at the end, as a gain curve. A layer
 * that spans a whole loop (`flat`) has neither attack nor release: the engine fades loops in and
 * out, and an envelope edge inside the seam crossfade would dip every cycle.
 */
function envelopeCurve(duration: number, attack: number, decay: number | null, gain: number, am?: { hz: number; depth: number }, flat = false): Float32Array {
  const n = Math.max(8, Math.ceil(duration * CURVE_RATE));
  const curve = new Float32Array(n);
  const release = Math.min(0.01, duration / 4);
  for (let i = 0; i < n; i++) {
    const t = (i / (n - 1)) * duration;
    let v = flat ? 1 : t < attack ? t / attack : decay === null ? 1 : Math.exp(-(t - attack) / decay);
    if (!flat && t > duration - release) v *= Math.max(0, (duration - t) / release);
    if (am !== undefined) v *= 1 - am.depth * 0.5 * (1 - Math.cos(2 * Math.PI * am.hz * t));
    curve[i] = v * gain;
  }
  if (!flat) {
    curve[0] = 0;
    curve[n - 1] = 0;
  }
  return curve;
}

function noiseBuffer(ctx: BaseAudioContext, seconds: number, color: 'white' | 'brown', rng: Rng): AudioBuffer {
  const length = Math.max(1, Math.ceil(seconds * SAMPLE_RATE));
  const buffer = ctx.createBuffer(1, length, SAMPLE_RATE);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < length; i++) {
    const white = rng() * 2 - 1;
    if (color === 'white') data[i] = white;
    else {
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.5;
    }
  }
  return buffer;
}

function shaped(ctx: BaseAudioContext, at: number, duration: number, curve: Float32Array): GainNode {
  const g = new GainNode(ctx, { gain: 0 });
  g.gain.setValueCurveAtTime(curve, at, duration);
  return g;
}

function renderNoise(ctx: BaseAudioContext, out: AudioNode, layer: NoiseLayer, rng: Rng, extend: number, flat: boolean): void {
  const jitter = layer.jitter ?? 0.1;
  const count = layer.repeat === undefined ? 1 : layer.repeat.min + Math.floor(rng() * (layer.repeat.max - layer.repeat.min + 1));
  for (let k = 0; k < count; k++) {
    const offset = layer.repeat === undefined ? 0 : (k / Math.max(1, count)) * layer.repeat.withinSeconds * (0.7 + 0.6 * rng());
    const at = layer.startSeconds + offset;
    const duration = layer.durationSeconds + extend;
    const source = new AudioBufferSourceNode(ctx, { buffer: noiseBuffer(ctx, duration, layer.color, rng) });
    const hz = layer.hz * (1 + jitter * (2 * rng() - 1));
    const filter = new BiquadFilterNode(ctx, { type: layer.filter, frequency: hz, Q: layer.q ?? 0.707 });
    if (layer.sweepToHz !== undefined) {
      filter.frequency.setValueAtTime(hz, at);
      filter.frequency.exponentialRampToValueAtTime(layer.sweepToHz * (hz / layer.hz), at + layer.durationSeconds);
    }
    const env = shaped(ctx, at, duration, envelopeCurve(duration, layer.attackSeconds, layer.decaySeconds, layer.gain, layer.am, flat));
    source.connect(filter).connect(env).connect(out);
    source.start(at);
  }
}

/** A factor in `[1 - spread, 1 + spread]` from the variant's RNG. */
const vary = (rng: Rng, spread: number): number => 1 + spread * (2 * rng() - 1);

/**
 * A tonal layer. The variant's RNG moves timbre and timing, never pitch, so every variant stays in
 * key: partial levels by 20 %, decay by 10 %, a later onset by up to 5 ms, formant targets by 10 %,
 * and vibrato depth by 20 % (its rate keeps whole cycles in a loop).
 */
function renderTone(ctx: BaseAudioContext, out: AudioNode, layer: ToneLayer, loop: boolean, flat: boolean, extend: number, rng: Rng): void {
  const at = layer.startSeconds > 0 ? layer.startSeconds + 0.005 * (2 * rng() - 1) : 0;
  const duration = layer.durationSeconds + extend;
  const lowpass = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: layer.lowpassHz, Q: 0.707 });
  if (layer.lowpassToHz !== undefined) {
    lowpass.frequency.setValueAtTime(layer.lowpassHz, at);
    lowpass.frequency.exponentialRampToValueAtTime(layer.lowpassToHz, at + layer.durationSeconds);
  }
  const decay = layer.decaySeconds === null ? null : layer.decaySeconds * vary(rng, 0.1);
  const env = shaped(ctx, at, duration, envelopeCurve(duration, layer.attackSeconds, decay, layer.gain, undefined, flat));
  const partials: readonly (readonly [number, number])[] = [[1, 1], ...(layer.partials ?? []).map(([r, g]) => [r, g * vary(rng, 0.2)] as const)];
  let vibrato: GainNode | null = null;
  if (layer.vibrato !== undefined) {
    const lfo = new OscillatorNode(ctx, { frequency: layer.vibrato.hz });
    vibrato = new GainNode(ctx, { gain: layer.vibrato.cents * vary(rng, 0.2) });
    lfo.connect(vibrato);
    lfo.start(at);
  }
  for (const [ratio, gain] of partials) {
    const osc = new OscillatorNode(ctx, { type: layer.wave, frequency: layer.hz * ratio });
    if (layer.glideToHz !== undefined) {
      osc.frequency.setValueAtTime(layer.hz * ratio, at);
      osc.frequency.exponentialRampToValueAtTime(layer.glideToHz * ratio, at + layer.durationSeconds);
    }
    if (vibrato !== null) vibrato.connect(osc.detune);
    const level = new GainNode(ctx, { gain: gain / partials.length });
    osc.connect(level).connect(lowpass);
    osc.start(at);
  }
  if (layer.formants === undefined) {
    lowpass.connect(env);
  } else {
    // A little of the body plus the formant peaks, sweeping over the layer (there and back in a loop).
    lowpass.connect(new GainNode(ctx, { gain: 0.3 })).connect(env);
    for (const f of layer.formants) {
      const toHz = f.toHz * vary(rng, 0.1);
      const band = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: f.fromHz, Q: f.q });
      band.frequency.setValueAtTime(f.fromHz, at);
      if (loop) {
        band.frequency.linearRampToValueAtTime(toHz, at + layer.durationSeconds / 2);
        band.frequency.linearRampToValueAtTime(f.fromHz, at + layer.durationSeconds);
      } else {
        band.frequency.linearRampToValueAtTime(toHz, at + layer.durationSeconds);
      }
      lowpass.connect(band).connect(new GainNode(ctx, { gain: 2 })).connect(env);
    }
  }
  env.connect(out);
}

/** A window over log position `p` in `[0, 1]`, zero at both ends and 1 at `peak`. */
function shepardWindow(p: number, peak: number): number {
  if (p <= 0 || p >= 1) return 0;
  return p < peak ? 0.5 - 0.5 * Math.cos((Math.PI * p) / peak) : 0.5 + 0.5 * Math.cos((Math.PI * (p - peak)) / (1 - peak));
}

/**
 * Samples of an exactly periodic Shepard-Risset glide, computed directly so the wrap is exact:
 * voice `k` rises from `base * 2^k` to `base * 2^(k+1)` over the loop, and voice `k + 1` starts at
 * the phase voice `k` reaches at the end. The window is zero at both ends of the range, so the
 * voice that leaves the top and the one that enters at the bottom are silent at the seam.
 */
function shepardSamples(layer: ShepardLayer, loopSeconds: number, length: number): Float32Array {
  const samples = new Float32Array(length);
  const peak = Math.log2(layer.centerHz / layer.baseHz) / layer.octaves;
  let startPhase = 0; // cycles
  for (let k = 0; k < layer.octaves; k++) {
    const f0 = layer.baseHz * 2 ** k;
    // Phase of an exponential glide: f0 * L / ln 2 * (2^(t/L) - 1) cycles.
    const span = (f0 * loopSeconds) / Math.LN2;
    for (let i = 0; i < length; i++) {
      const u = i / SAMPLE_RATE / loopSeconds;
      const phase = startPhase + span * (2 ** u - 1);
      samples[i]! += Math.sin(2 * Math.PI * phase) * shepardWindow((k + u) / layer.octaves, peak) * layer.gain;
    }
    startPhase = (startPhase + span) % 1;
  }
  return samples;
}
function renderSyllable(ctx: BaseAudioContext, out: AudioNode, layer: SyllableLayer, rng: Rng): void {
  const [minSeconds, maxSeconds] = layer.durationSeconds;
  const duration = lerp(minSeconds, maxSeconds, rng());
  const base = layer.baseHz;
  const bend = 2 ** (layer.bendSemitones / 12);
  const saw = new OscillatorNode(ctx, { type: 'sawtooth', frequency: base });
  const f = saw.frequency;
  f.setValueAtTime(base, 0);
  if (layer.shape === 'bend') {
    f.linearRampToValueAtTime(base * bend, duration / 2);
    f.linearRampToValueAtTime(base, duration);
  } else if (layer.shape === 'fall') {
    f.exponentialRampToValueAtTime(base / bend ** 2, duration);
  } else if (layer.shape === 'rise') {
    f.exponentialRampToValueAtTime(base * bend ** 2, duration);
  }
  const breath = new AudioBufferSourceNode(ctx, { buffer: noiseBuffer(ctx, duration, 'white', rng) });
  const lowpass = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 3000, Q: 0.707 });
  saw.connect(new GainNode(ctx, { gain: layer.voicing })).connect(lowpass);
  breath.connect(new GainNode(ctx, { gain: 1 - layer.voicing })).connect(lowpass);
  const env = shaped(ctx, 0, duration, envelopeCurve(duration, layer.attackSeconds, null, layer.gain));
  // Two vowel targets by seed: F1 300 to 800 Hz, F2 900 to 2200 Hz, F3 2400 to 2800 Hz.
  const vowel = (): readonly number[] => [lerp(300, 800, rng()), lerp(900, 2200, rng()), lerp(2400, 2800, rng())];
  const from = vowel();
  const to = vowel();
  for (let i = 0; i < 3; i++) {
    const band = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: from[i]!, Q: lerp(8, 12, rng()) });
    band.frequency.setValueAtTime(from[i]!, 0);
    band.frequency.linearRampToValueAtTime(to[i]!, duration);
    lowpass.connect(band).connect(new GainNode(ctx, { gain: [1, 0.7, 0.35][i]! * 3 })).connect(env);
  }
  env.connect(out);
  saw.start(0);
  breath.start(0);
}

function renderLayer(ctx: BaseAudioContext, out: AudioNode, recipe: Recipe, layer: Layer, rng: Rng, extend: number): void {
  // Only a layer that spans the whole loop is flat; drips and creaks inside a loop keep their envelopes.
  const flat = recipe.loop && layer.kind !== 'syllable' && layer.kind !== 'shepard' && layer.startSeconds === 0 && layer.durationSeconds >= recipe.seconds;
  if (layer.kind === 'noise') renderNoise(ctx, out, layer, rng, flat ? extend : 0, flat);
  else if (layer.kind === 'tone') renderTone(ctx, out, layer, recipe.loop, flat, flat ? extend : 0, rng);
  else if (layer.kind === 'syllable') renderSyllable(ctx, out, layer, rng);
  // Shepard layers are summed in JS after rendering (see shepardSamples).
}

/** Renders one variant of a recipe into a peak-normalized mono buffer; loops are crossfaded at the seam. */
export async function renderVariant(recipe: Recipe, variant: number): Promise<AudioBuffer> {
  const rng = createRng((hashSeed(recipe.id) + variant) >>> 0);
  const extend = recipe.loop ? LOOP_CROSSFADE_SECONDS : 0;
  const length = Math.ceil((recipe.seconds + extend) * SAMPLE_RATE);
  const ctx = new OfflineAudioContext(1, length, SAMPLE_RATE);
  const out = new GainNode(ctx, { gain: 1 });
  out.connect(ctx.destination);
  for (const layer of recipe.layers) renderLayer(ctx, out, recipe, layer, rng, extend);
  const rendered = await ctx.startRendering();
  const data = rendered.getChannelData(0);

  const finalLength = Math.ceil(recipe.seconds * SAMPLE_RATE);
  const result = new AudioBuffer({ length: finalLength, numberOfChannels: 1, sampleRate: SAMPLE_RATE });
  const target = result.getChannelData(0);
  target.set(data.subarray(0, finalLength));
  if (recipe.loop) {
    // Noise is uncorrelated across the seam, so it needs an equal-power fade to avoid a dip;
    // periodic tones are correlated, so an equal-gain fade keeps their level.
    const equalPower = recipe.layers.some((l) => l.kind === 'noise');
    const fade = Math.min(Math.floor(LOOP_CROSSFADE_SECONDS * SAMPLE_RATE), data.length - finalLength);
    for (let i = 0; i < fade; i++) {
      const t = i / fade;
      const [inGain, outGain] = equalPower ? [Math.sin((t * Math.PI) / 2), Math.cos((t * Math.PI) / 2)] : [t, 1 - t];
      target[i] = data[i]! * inGain + data[finalLength + i]! * outGain;
    }
  }
  for (const layer of recipe.layers) {
    if (layer.kind !== 'shepard') continue;
    const glide = shepardSamples(layer, recipe.seconds, finalLength);
    for (let i = 0; i < finalLength; i++) target[i] = target[i]! + glide[i]!;
  }
  let peak = 0;
  for (let i = 0; i < target.length; i++) peak = Math.max(peak, Math.abs(target[i]!));
  if (peak > 0) {
    const scale = PEAK / peak;
    for (let i = 0; i < target.length; i++) target[i] = target[i]! * scale;
  }
  return result;
}

/** Renders every variant of every recipe, a few at a time, reporting progress in `[0, 1]`. */
export async function renderBank(recipes: readonly Recipe[], onProgress: (fraction: number) => void): Promise<SoundBank> {
  const jobs = recipes.flatMap((r) => Array.from({ length: r.variants }, (_, v) => ({ r, v })));
  const bank = new Map<string, AudioBuffer[]>(recipes.map((r) => [r.id, new Array<AudioBuffer>(r.variants)]));
  let done = 0;
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < jobs.length) {
      const job = jobs[next++]!;
      bank.get(job.r.id)![job.v] = await renderVariant(job.r, job.v);
      done++;
      onProgress(done / jobs.length);
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
  return bank;
}
