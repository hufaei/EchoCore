import { createAudioEngine } from '@jltnoorg/echocore';
import type { AudioEngine, Listener, SpatialCue, Vec2 } from '@jltnoorg/echocore';
import type { SoundRequest } from './cues.js';
import type { SoundId } from './synth/recipes.js';
import type { SoundBank } from './synth/render.js';

/**
 * The app's one audio engine and its sound bank. Every call is a no-op while audio is unavailable
 * (the engine failed to start, the bank failed to render, or after `dispose`), so the app runs
 * the same way without sound.
 */
export interface AppAudio {
  /**
   * Creates the engine at `masterGain` (linear, `[0, 1]`). Call only inside the Start gesture (autoplay policy).
   *
   * @returns `false` when the engine could not be created.
   */
  open(masterGain: number): boolean;
  /**
   * Supplies the rendered bank; `null` (a failed render) disposes the engine.
   *
   * @returns Whether audio is available from now on.
   */
  useBank(bank: SoundBank | null): boolean;
  setListener(listener: Listener): void;
  /** Plays every request once; a request refused by a full voice pool is dropped. */
  playSounds(requests: readonly SoundRequest[]): void;
  /**
   * Starts loop `id` with variant 0 of `sound`.
   *
   * @returns `false` only when the engine refused the loop; `true` while audio is unavailable, so the
   *   beacon driver keeps its loops for the visual cues.
   */
  startLoop(id: string, sound: SoundId, position: Vec2, cue: SpatialCue): boolean;
  updateLoop(id: string, position: Vec2, cue: SpatialCue): void;
  stopLoop(id: string): void;
  /** Sets the master gain, a linear gain in `[0, 1]`. */
  setVolume(gain: number): void;
  /** Resumes the context when the browser left it suspended after Start. */
  resumeIfSuspended(): void;
  /** Stops every loop and one-shot and closes the context. */
  dispose(): void;
}

/** Creates the audio adapter with no engine yet. */
export function createAppAudio(): AppAudio {
  let engine: AudioEngine | null = null;
  let bank: SoundBank | null = null;

  const live = (): { readonly engine: AudioEngine; readonly bank: SoundBank } | null =>
    engine !== null && bank !== null ? { engine, bank } : null;

  return {
    open(masterGain) {
      try {
        engine = createAudioEngine({ masterGain });
        return true;
      } catch {
        engine = null;
        return false;
      }
    },
    useBank(next) {
      if (engine === null) return false;
      if (next === null) {
        void engine.dispose();
        engine = null;
        return false;
      }
      bank = next;
      return true;
    },
    setListener(listener) {
      engine?.setListener(listener);
    },
    playSounds(requests) {
      const audio = live();
      if (audio === null) return;
      // A `false` return means every voice holds a loop; with at most 6 loops it cannot happen.
      for (const r of requests) audio.engine.playOneShot(audio.bank.get(r.sound, r.variant), r.position, r.cue);
    },
    startLoop(id, sound, position, cue) {
      const audio = live();
      return audio === null ? true : audio.engine.startLoop(id, audio.bank.get(sound, 0), position, cue);
    },
    updateLoop(id, position, cue) {
      live()?.engine.updateLoop(id, position, cue);
    },
    stopLoop(id) {
      live()?.engine.stopLoop(id);
    },
    setVolume(gain) {
      engine?.setMasterGain(gain);
    },
    resumeIfSuspended() {
      if (engine?.context.state !== 'suspended') return;
      // `resume` rejects only for a closed context, which then has nothing left to play.
      engine.resume().catch(() => undefined);
    },
    dispose() {
      const disposing = engine;
      engine = null;
      bank = null;
      void disposing?.dispose();
    },
  };
}
