import { spatialize } from '@jltnoorg/echocore';
import type { Listener, SpatialCue, Tuning, Vec2 } from '@jltnoorg/echocore';
import { BUS, ECHO_TUNING } from './config.js';
import { composeGain } from './mixer.js';
import type { StepOutcome } from './motion.js';
import { quantizeToScale } from './scale.js';
import { SOUNDS } from './synth/recipes.js';
import type { SoundId } from './synth/recipes.js';
import type { VariantPicker } from './variants.js';

/** A one-shot to play: which sound and variant, from where, with which cue. */
export interface SoundRequest {
  readonly sound: SoundId;
  readonly variant: number;
  /** Meters. */
  readonly position: Vec2;
  readonly cue: SpatialCue;
}

/** Level times bus gain of `sound`, from the sound table. */
const mixOf = (sound: SoundId): readonly [number, number] => [SOUNDS[sound].level, BUS[SOUNDS[sound].bus]];

/**
 * A sound 1 m straight ahead of the listener, unfiltered and undelayed. For UI sounds, the step, and the ping.
 *
 * @returns Gain `composeGain(level, bus, levelFactor)`, pitch ratio the picked `pitchFactor`.
 */
export function headLockedSound(listener: Listener, sound: SoundId, picker: VariantPicker): SoundRequest {
  const { variant, pitchFactor, levelFactor } = picker.next(sound);
  const { position, heading } = listener;
  return {
    sound,
    variant,
    position: { x: position.x + Math.cos(heading), y: position.y + Math.sin(heading) },
    cue: {
      distance: 1,
      bearing: 0,
      pan: 0,
      gain: composeGain(...mixOf(sound), levelFactor),
      lowpassHz: 20000,
      delaySeconds: 0,
      pitchRatio: pitchFactor,
    },
  };
}

/**
 * A sound at `point`, spatialized with `tuning` and `walls` occluding walls, with no delay.
 * For the bump and the beacon enter and exit sounds.
 *
 * @param walls - Occluding walls, a non-negative integer.
 * @param transpose - Playback-rate factor of the beacon kind, `> 0`; `1` otherwise.
 */
export function directSound(
  listener: Listener,
  point: Vec2,
  walls: number,
  sound: SoundId,
  tuning: Tuning,
  picker: VariantPicker,
  transpose = 1,
): SoundRequest {
  const s = spatialize(listener, point, walls, tuning);
  const { variant, pitchFactor, levelFactor } = picker.next(sound);
  return {
    sound,
    variant,
    position: point,
    cue: {
      ...s,
      gain: composeGain(s.gain, ...mixOf(sound), levelFactor),
      delaySeconds: 0,
      pitchRatio: pitchFactor * transpose,
    },
  };
}

/**
 * An echo from a wall hit at `point`, with `ECHO_TUNING`, the distance delay kept, and the pitch
 * quantized to the app scale. `planSweep` sets the delay to `0` itself.
 */
export function echoSound(listener: Listener, point: Vec2, picker: VariantPicker): SoundRequest {
  const s = spatialize(listener, point, 0, ECHO_TUNING);
  const { variant, pitchFactor, levelFactor } = picker.next('echo');
  return {
    sound: 'echo',
    variant,
    position: point,
    cue: {
      ...s,
      gain: composeGain(s.gain, ...mixOf('echo'), levelFactor),
      pitchRatio: quantizeToScale(s.pitchRatio) * pitchFactor,
    },
  };
}

/**
 * The sound of a step attempt: the head-locked `step` for `moved`; otherwise the `bump` from
 * `target` with `ECHO_TUNING`, no walls, and delay `0`.
 */
export function stepSounds(
  listener: Listener,
  outcome: StepOutcome,
  target: Vec2,
  picker: VariantPicker,
): readonly SoundRequest[] {
  if (outcome === 'moved') return [headLockedSound(listener, 'step', picker)];
  return [directSound(listener, target, 0, 'bump', ECHO_TUNING, picker)];
}
