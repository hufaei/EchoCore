/**
 * Wraith hearing through the core (R8): a wraith is a core listener, and it hears a sound exactly
 * when `spatialize(...).gain * loudness` exceeds its threshold, with the walls counted by
 * `wallsBetween` on the active scene. There is no other rule (R8.5).
 */
import { spatialize, wallsBetween } from '@jltnoorg/echocore';
import type { Listener, Scene, Tuning, Vec2 } from '@jltnoorg/echocore';

export interface Sound {
  readonly kind: 'presence' | 'impact' | 'door';
  readonly position: Vec2;
  /** In `[0, 1]`. */
  readonly loudness: number;
}

/** The part of a wraith that hearing reads. */
export interface Hearer {
  readonly id: string;
  readonly position: Vec2;
  readonly heading: number;
  readonly threshold: number;
}

export interface HearingRecord {
  readonly wraithId: string;
  readonly sound: Sound;
  readonly walls: number;
  readonly perceived: number;
  readonly threshold: number;
  readonly heard: boolean;
}

/** The perceived level of `sound` for `listener` through `walls` walls. */
export function perceivedLevel(listener: Listener, sound: Sound, walls: number, tuning: Tuning): number {
  return spatialize(listener, sound.position, walls, tuning).gain * sound.loudness;
}

/** One record per sound, in sound order. */
export function hearSounds(hearer: Hearer, sounds: readonly Sound[], scene: Scene, tuning: Tuning): readonly HearingRecord[] {
  const listener = { position: hearer.position, heading: hearer.heading };
  return sounds.map((sound) => {
    const walls = wallsBetween(scene, hearer.position, sound.position);
    const perceived = perceivedLevel(listener, sound, walls, tuning);
    return { wraithId: hearer.id, sound, walls, perceived, threshold: hearer.threshold, heard: perceived > hearer.threshold };
  });
}
