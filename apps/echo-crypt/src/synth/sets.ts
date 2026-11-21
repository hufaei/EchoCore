/**
 * Sound sets (R21): pure transformations of the recipe table that change timbre and envelope and
 * nothing else, so every sound id, bus, level, variant count, loop length, and pitch stays as
 * `recipes.ts` defines it. A set is a handful of multipliers, so all sets stay in the bundle and
 * promoting a favorite is a one-constant change.
 */
import type { Layer, Recipe } from './recipes';

export const SOUND_SET_IDS = ['crypt', 'hollow', 'glass', 'close'] as const;
export type SoundSetId = (typeof SOUND_SET_IDS)[number];

/** The set a production build plays. Promoting the owner's favorite means changing this id (R21.5). */
export const DEFAULT_SOUND_SET: SoundSetId = 'crypt';

/** Unitless multipliers on the recipe values; `1` leaves a value alone. */
interface Voicing {
  /** Filter centers and cutoffs. */
  readonly brightness: number;
  /** Decay time constants of one-shots. */
  readonly decay: number;
  /** Attack times of one-shots. */
  readonly attack: number;
  /** Partial gains of tone layers. */
  readonly partials: number;
  /** Q of band-pass noise layers. */
  readonly q: number;
}

// Starting values, tuned by ear. `crypt` is the identity.
const VOICINGS: Readonly<Record<SoundSetId, Voicing>> = {
  crypt: { brightness: 1, decay: 1, attack: 1, partials: 1, q: 1 },
  hollow: { brightness: 0.7, decay: 1.4, attack: 1.5, partials: 0.7, q: 0.8 },
  glass: { brightness: 1.4, decay: 0.8, attack: 0.8, partials: 1.5, q: 1 },
  close: { brightness: 1.1, decay: 0.6, attack: 0.7, partials: 1, q: 1.3 },
};

/** Brightness never lifts a filter above this, but never lowers one that the recipe already put higher. */
const BRIGHTNESS_CAP_HZ = 9000;
/** R13.9: every attack is at least 2 ms; the death stings (`deathSting` and `deathStingSoft`) keep a 30 ms swell (R14). */
const MIN_ATTACK_SECONDS = 0.002;
const DEATH_STING_ATTACK_SECONDS = 0.03;

const brighter = (hz: number, k: number): number => Math.min(hz * k, Math.max(BRIGHTNESS_CAP_HZ, hz));

/** Scales a decay constant; a tail that fit in half its layer still does, so it is never clipped. */
function decayed(seconds: number | null, durationSeconds: number, k: number): number | null {
  if (seconds === null) return null;
  const scaled = seconds * k;
  return seconds <= durationSeconds / 2 ? Math.min(scaled, durationSeconds / 2) : scaled;
}

/** Loops keep their attack, decay, and `am`: their seams and whole cycles must not move. */
function voiceLayer(layer: Layer, v: Voicing, loop: boolean, minAttack: number): Layer {
  const attackSeconds = loop ? layer.attackSeconds : Math.max(minAttack, layer.attackSeconds * v.attack);
  switch (layer.kind) {
    case 'tone':
      return {
        ...layer,
        attackSeconds,
        decaySeconds: loop ? layer.decaySeconds : decayed(layer.decaySeconds, layer.durationSeconds, v.decay),
        lowpassHz: brighter(layer.lowpassHz, v.brightness),
        ...(layer.lowpassToHz !== undefined && { lowpassToHz: brighter(layer.lowpassToHz, v.brightness) }),
        ...(layer.partials !== undefined && { partials: layer.partials.map(([ratio, gain]) => [ratio, Math.min(1, Math.max(0, gain * v.partials))] as const) }),
      };
    case 'noise':
      return {
        ...layer,
        attackSeconds,
        decaySeconds: loop ? layer.decaySeconds : decayed(layer.decaySeconds, layer.durationSeconds, v.decay),
        hz: brighter(layer.hz, v.brightness),
        ...(layer.sweepToHz !== undefined && { sweepToHz: brighter(layer.sweepToHz, v.brightness) }),
        ...(layer.filter === 'bandpass' && layer.q !== undefined && { q: layer.q * v.q }),
      };
    case 'syllable':
    case 'shepard':
      return { ...layer, attackSeconds };
  }
}

/**
 * Returns `recipes` voiced for set `id`, as new objects; the input is not mutated. Pitch, levels,
 * durations, variant counts, and layer order are kept, and `crypt` returns equal values.
 */
export function applySoundSet(recipes: readonly Recipe[], id: SoundSetId): readonly Recipe[] {
  const v = VOICINGS[id];
  return recipes.map((r) => {
    const minAttack = r.id.startsWith('deathSting') ? DEATH_STING_ATTACK_SECONDS : MIN_ATTACK_SECONDS;
    return { ...r, layers: r.layers.map((layer) => voiceLayer(layer, v, r.loop, minAttack)) };
  });
}

/** An exact, lowercase, known set id; anything else (including `null`) gives `DEFAULT_SOUND_SET`. */
export function parseSoundSet(raw: string | null): SoundSetId {
  return SOUND_SET_IDS.find((id) => id === raw) ?? DEFAULT_SOUND_SET;
}
