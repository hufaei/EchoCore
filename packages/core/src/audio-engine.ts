/**
 * Web Audio adapter: plays spatial cues through HRTF panners and one limited master chain.
 *
 * The cue already carries gain, cutoff, delay, and pitch, and coordinates go through
 * `audio-space.ts`, so this module does no math beyond unit conversion.
 *
 * @packageDocumentation
 */
import { listenerOrientation, toAudioPosition } from './audio-space.js';
import type { Listener, Vec2 } from './scene.js';
import type { SpatialCue } from './spatial.js';
import { createVoicePool } from './voice-pool.js';

/** Options for {@link createAudioEngine}. */
export interface AudioEngineOptions {
  /** A context to reuse. When absent, the engine creates one and closes it on dispose. */
  readonly context?: AudioContext;
  /** Maximum simultaneous voices, an integer of at least 1. Default 16. */
  readonly maxVoices?: number;
  /** Master gain before the limiter, as linear gain in `[0, 1]`. Default 0.8. */
  readonly masterGain?: number;
}

/** A small spatial audio engine. Every method is a no-op (or returns `false`) after {@link AudioEngine.dispose}. */
export interface AudioEngine {
  /** The context the engine plays through. */
  readonly context: AudioContext;
  /**
   * Resumes the context. Resolves once the context is running. It may stay pending until a user
   * gesture if the browser blocks autoplay, and rejects if the context is closed.
   * Check `context.state` for the current state.
   */
  resume(): Promise<void>;
  /** Moves and turns the Web Audio listener to match a world listener (meters, radians). */
  setListener(listener: Listener): void;
  /**
   * Plays `buffer` once from world `position` (meters), shaped by `cue`.
   * Starts `cue.delaySeconds` seconds from now at playback rate `cue.pitchRatio`.
   *
   * @returns `false` when refused because every voice holds a loop; nothing is created then.
   */
  playOneShot(buffer: AudioBuffer, position: Vec2, cue: SpatialCue): boolean;
  /**
   * Starts looping `buffer` for emitter `id` at world `position` (meters), immediately
   * (`cue.delaySeconds` is ignored) at playback rate `cue.pitchRatio`.
   * When `id` is already playing, this updates it like {@link AudioEngine.updateLoop} and ignores `buffer`.
   *
   * @returns `false` when refused because every voice holds another loop.
   */
  startLoop(id: string, buffer: AudioBuffer, position: Vec2, cue: SpatialCue): boolean;
  /**
   * Ramps the gain and cutoff of loop `id` toward `cue` and moves it to `position` (meters).
   * The playback rate is not changed. A no-op when `id` is not playing.
   */
  updateLoop(id: string, position: Vec2, cue: SpatialCue): void;
  /** Stops loop `id`. A no-op when `id` is not playing. */
  stopLoop(id: string): void;
  /**
   * Stops every source, disconnects every node the engine created, and closes the context
   * only if the engine created it. Later calls resolve without doing anything.
   */
  dispose(): Promise<void>;
}

/** Fixed -6 dB trim after the limiter; it cancels the limiter's automatic makeup gain (see the core-sdk design). */
const OUTPUT_TRIM = 0.5;
/** Time constant for loop gain and cutoff ramps, in seconds; short enough to track, long enough not to click. */
const RAMP_SECONDS = 0.05;

interface Voice {
  readonly source: AudioBufferSourceNode;
  readonly filter: BiquadFilterNode;
  readonly gain: GainNode;
  readonly panner: PannerNode;
}

/**
 * Creates a spatial audio engine.
 *
 * Must be called inside a user gesture handler (a click or key press), because browsers only
 * allow an `AudioContext` to start from one (autoplay policy). Nothing is created and nothing
 * plays before this call. It creates an `AudioContext` unless `options.context` is given, and
 * calls `resume()` on it. That call may stay pending until a user gesture if the browser blocks
 * autoplay; check `context.state` for the current state.
 *
 * Graph per voice: source -> low-pass filter -> gain -> HRTF panner -> master gain ->
 * limiter -> fixed 0.5 output trim -> destination.
 *
 * @throws RangeError when `options.maxVoices` is not an integer >= 1, or `options.masterGain`
 *   is not a number in `[0, 1]`. Options are checked before any context is created.
 */
export function createAudioEngine(options: AudioEngineOptions = {}): AudioEngine {
  const { maxVoices = 16, masterGain = 0.8 } = options;
  if (!Number.isInteger(maxVoices) || maxVoices < 1) {
    throw new RangeError(`createAudioEngine expects options.maxVoices to be an integer >= 1, got ${maxVoices}`);
  }
  if (typeof masterGain !== 'number' || !(masterGain >= 0 && masterGain <= 1)) {
    throw new RangeError(`createAudioEngine expects options.masterGain to be a number in [0, 1], got ${masterGain}`);
  }
  const pool = createVoicePool(maxVoices);
  const ownsContext = options.context === undefined;
  const context = options.context ?? new AudioContext();
  // resume() may stay pending under autoplay blocking and rejects only if the context is closed;
  // callers read context.state, so this early call must not raise an unhandled rejection.
  context.resume().catch(() => undefined);

  const master = new GainNode(context, { gain: masterGain });
  const limiter = new DynamicsCompressorNode(context, {
    threshold: -6,
    knee: 0,
    ratio: 20,
    attack: 0.003,
    release: 0.25,
  });
  const trim = new GainNode(context, { gain: OUTPUT_TRIM });
  master.connect(limiter).connect(trim).connect(context.destination);

  const voices: (Voice | undefined)[] = new Array<Voice | undefined>(maxVoices).fill(undefined);
  let disposed = false;

  const setNow = (param: AudioParam, value: number): void => {
    param.setValueAtTime(value, context.currentTime);
  };

  function movePanner(panner: PannerNode, position: Vec2): void {
    const p = toAudioPosition(position);
    setNow(panner.positionX, p.x);
    setNow(panner.positionY, p.y);
    setNow(panner.positionZ, p.z);
  }

  /** Stops and disconnects the voice in `slot` without touching the pool. */
  function silence(slot: number): void {
    const voice = voices[slot];
    if (!voice) return;
    voices[slot] = undefined;
    // Detach first: `ended` fires asynchronously after stop() and must not free a slot that a new voice now owns.
    voice.source.onended = null;
    try {
      voice.source.stop();
    } catch {
      // stop() can throw InvalidStateError in some source states; disconnecting below still silences it.
    }
    voice.source.disconnect();
    voice.filter.disconnect();
    voice.gain.disconnect();
    voice.panner.disconnect();
  }

  function free(slot: number): void {
    silence(slot);
    pool.release(slot);
  }

  /** Wires a new voice into `slot` and starts it at `when` (context time, seconds). */
  function play(slot: number, stolen: boolean, buffer: AudioBuffer, position: Vec2, cue: SpatialCue, loop: boolean, when: number): void {
    if (stolen) silence(slot);
    try {
      const source = new AudioBufferSourceNode(context, { buffer, loop, playbackRate: cue.pitchRatio });
      const filter = new BiquadFilterNode(context, { type: 'lowpass', frequency: cue.lowpassHz });
      const gain = new GainNode(context, { gain: cue.gain });
      const panner = new PannerNode(context, { panningModel: 'HRTF', distanceModel: 'linear', rolloffFactor: 0 });
      movePanner(panner, position);
      source.connect(filter).connect(gain).connect(panner).connect(master);
      if (!loop) source.onended = () => free(slot);
      voices[slot] = { source, filter, gain, panner };
      source.start(when);
    } catch (error) {
      // A bad cue must not leave the slot busy forever.
      free(slot);
      throw error;
    }
  }

  function update(slot: number, position: Vec2, cue: SpatialCue): void {
    const voice = voices[slot];
    if (!voice) return;
    const now = context.currentTime;
    voice.gain.gain.setTargetAtTime(cue.gain, now, RAMP_SECONDS);
    voice.filter.frequency.setTargetAtTime(cue.lowpassHz, now, RAMP_SECONDS);
    movePanner(voice.panner, position);
  }

  return {
    context,

    async resume() {
      if (!disposed) await context.resume();
    },

    setListener(listener) {
      if (disposed) return;
      const p = toAudioPosition(listener.position);
      const { forward: f, up: u } = listenerOrientation(listener.heading);
      const l = context.listener;
      // Firefox has no AudioParam fields on AudioListener; feature-detect instead of sniffing the browser.
      if ((l as Partial<Pick<AudioListener, 'positionX'>>).positionX) {
        setNow(l.positionX, p.x);
        setNow(l.positionY, p.y);
        setNow(l.positionZ, p.z);
        setNow(l.forwardX, f.x);
        setNow(l.forwardY, f.y);
        setNow(l.forwardZ, f.z);
        setNow(l.upX, u.x);
        setNow(l.upY, u.y);
        setNow(l.upZ, u.z);
      } else {
        l.setPosition(p.x, p.y, p.z);
        l.setOrientation(f.x, f.y, f.z, u.x, u.y, u.z);
      }
    },

    playOneShot(buffer, position, cue) {
      if (disposed) return false;
      const grant = pool.acquireOneShot();
      if (!grant) return false;
      play(grant.slot, grant.stolen, buffer, position, cue, false, context.currentTime + cue.delaySeconds);
      return true;
    },

    startLoop(id, buffer, position, cue) {
      if (disposed) return false;
      const grant = pool.acquireLoop(id);
      if (!grant) return false;
      if (grant.existing) update(grant.slot, position, cue);
      else play(grant.slot, grant.stolen, buffer, position, cue, true, context.currentTime);
      return true;
    },

    updateLoop(id, position, cue) {
      const slot = pool.findLoop(id);
      if (!disposed && slot !== undefined) update(slot, position, cue);
    },

    stopLoop(id) {
      const slot = pool.findLoop(id);
      if (!disposed && slot !== undefined) free(slot);
    },

    async dispose() {
      if (disposed) return;
      disposed = true;
      for (let slot = 0; slot < maxVoices; slot++) free(slot);
      master.disconnect();
      limiter.disconnect();
      trim.disconnect();
      if (ownsContext) await context.close();
    },
  };
}
