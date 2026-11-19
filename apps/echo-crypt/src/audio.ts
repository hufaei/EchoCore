/**
 * Audio adapter: owns the one `AudioEngine`, plays planned `SoundRequest`s, drives loops with
 * fades, and keeps the active snapshots. With no engine (audio failed), every call is a no-op.
 */
import { createAudioEngine } from '@jltnoorg/echocore';
import type { AudioEngine, Listener } from '@jltnoorg/echocore';
import type { LoopRequest, SoundRequest } from './audio-plan';
import { LOOP_RELEASE_SECONDS, MAX_VOICES } from './config';
import { snapshotEnded } from './mixer';
import type { ActiveSnapshot, SnapshotId } from './mixer';
import type { SoundBank } from './synth/render';

export interface GameAudio {
  readonly available: boolean;
  readonly engine: AudioEngine | null;
  play(request: SoundRequest): void;
  /** Starts new loops silently and ramps them, updates playing ones, and releases the rest. */
  syncLoops(loops: readonly LoopRequest[], now: number): void;
  /** Fades out and stops every loop. */
  releaseAll(now: number): void;
  setListener(listener: Listener): void;
  setVolume(gain: number): void;
  startSnapshot(id: SnapshotId, now: number): void;
  releaseSnapshot(id: SnapshotId, now: number): void;
  snapshots(now: number): readonly ActiveSnapshot[];
  dispose(): void;
}

interface LoopVoice {
  readonly request: LoopRequest;
  /** Presentation time to call `stopLoop`, while releasing. */
  readonly stopAt: number | null;
}

/** Creates the engine inside the caller's user gesture. Throws when Web Audio is unavailable. */
export function createEngine(masterGain: number): AudioEngine {
  return createAudioEngine({ masterGain, maxVoices: MAX_VOICES });
}

export function createGameAudio(engine: AudioEngine | null, bank: SoundBank | null): GameAudio {
  const loops = new Map<string, LoopVoice>();
  let active: ActiveSnapshot[] = [];
  const ok = engine !== null && bank !== null;
  const buffer = (soundId: string, variant: number): AudioBuffer | undefined => bank?.get(soundId)?.[variant];

  const silent = (r: LoopRequest) => ({ ...r.cue, gain: 0 });

  return {
    available: ok,
    engine,
    play(request) {
      if (!ok) return;
      const b = buffer(request.soundId, request.variant);
      // A refused one-shot (every voice holds a loop) is dropped; it cannot happen with at most 8 loops.
      if (b !== undefined) engine.playOneShot(b, request.position, request.cue);
    },
    syncLoops(wanted, now) {
      if (!ok) return;
      const ids = new Set(wanted.map((r) => r.loopId));
      for (const r of wanted) {
        let voice = loops.get(r.loopId);
        if (voice !== undefined && (voice.request.soundId !== r.soundId || voice.request.variant !== r.variant)) {
          // Same id, different sound (a new level reusing "ambience"): replace the old loop.
          engine.stopLoop(r.loopId);
          loops.delete(r.loopId);
          voice = undefined;
        }
        if (voice === undefined) {
          const b = buffer(r.soundId, r.variant);
          // Loops start at gain 0 and ramp to the target in the same frame (R13.13); a refused
          // start is retried next frame because the loop is not recorded.
          if (b !== undefined && engine.startLoop(r.loopId, b, r.position, silent(r))) {
            engine.updateLoop(r.loopId, r.position, r.cue);
            loops.set(r.loopId, { request: r, stopAt: null });
          }
        } else {
          engine.updateLoop(r.loopId, r.position, r.cue);
          loops.set(r.loopId, { request: r, stopAt: null });
        }
      }
      for (const [id, voice] of loops) {
        if (ids.has(id)) continue;
        if (voice.stopAt === null) {
          engine.updateLoop(id, voice.request.position, silent(voice.request));
          loops.set(id, { request: voice.request, stopAt: now + LOOP_RELEASE_SECONDS });
        } else if (now >= voice.stopAt) {
          engine.stopLoop(id);
          loops.delete(id);
        }
      }
      active = active.filter((a) => !snapshotEnded(a, now));
    },
    releaseAll(now) {
      if (!ok) return;
      this.syncLoops([], now);
      // The frame loop may stop now, so the stops after the fade are scheduled here.
      const released = [...loops.keys()];
      setTimeout(() => {
        for (const id of released) {
          if (loops.get(id)?.stopAt == null) continue;
          engine.stopLoop(id);
          loops.delete(id);
        }
      }, LOOP_RELEASE_SECONDS * 1000 + 20);
    },
    setListener(listener) {
      if (ok) engine.setListener(listener);
    },
    setVolume(gain) {
      engine?.setMasterGain(gain);
    },
    startSnapshot(id, now) {
      // A repeated trigger restarts the snapshot rather than stacking a second copy.
      active = [...active.filter((a) => a.id !== id), { id, startSeconds: now, releaseSeconds: null }];
    },
    releaseSnapshot(id, now) {
      active = active.map((a) => (a.id === id && a.releaseSeconds === null ? { ...a, releaseSeconds: now } : a));
    },
    snapshots(now) {
      return active.filter((a) => !snapshotEnded(a, now));
    },
    dispose() {
      loops.clear();
      void engine?.dispose();
    },
  };
}
