import { describe, expect, it } from 'vitest';
import { RECIPE_LIST } from '../src/synth/recipes';
import type { Layer, Recipe } from '../src/synth/recipes';
import { applySoundSet, DEFAULT_SOUND_SET, parseSoundSet, SOUND_SET_IDS } from '../src/synth/sets';

/** Every set except the identity. */
const VOICED = SOUND_SET_IDS.filter((id) => id !== 'crypt');

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Paths of every value that differs between `before` and `after`; a key present on one side only counts. */
function changedFields(before: unknown, after: unknown, path = ''): string[] {
  if (Array.isArray(before) && Array.isArray(after) && before.length === after.length) {
    return before.flatMap((v, i) => changedFields(v, after[i], `${path}[${i}]`));
  }
  if (isRecord(before) && isRecord(after)) {
    return [...new Set([...Object.keys(before), ...Object.keys(after)])]
      .flatMap((k) => changedFields(before[k], after[k], path === '' ? k : `${path}.${k}`));
  }
  return Object.is(before, after) ? [] : [path];
}

/**
 * The only fields a set may change, from the design's "Sound sets" table: brightness (filter centers
 * and cutoffs), decay and attack (not in loops), partial gains, and the Q of band-pass noise. Anything
 * else (pitch, timing, gain, `am`, formants) must stay as `recipes.ts` has it.
 */
function mayChange(layer: Layer, loop: boolean): (path: string) => boolean {
  const envelope = loop ? [] : ['attackSeconds', 'decaySeconds'];
  switch (layer.kind) {
    case 'tone': return (p) => [...envelope, 'lowpassHz', 'lowpassToHz'].includes(p) || /^partials\[\d+\]\[1\]$/.test(p);
    case 'noise': return (p) => [...envelope, 'hz', 'sweepToHz'].includes(p) || (layer.filter === 'bandpass' && p === 'q');
    case 'syllable':
    case 'shepard': return (p) => !loop && p === 'attackSeconds';
  }
}

/** What R21.1 says every set keeps, per recipe. */
const kept = (r: Recipe) => ({
  id: r.id, bus: r.bus, level: r.level, variants: r.variants, pitchPercent: r.pitchPercent,
  seconds: r.seconds, loop: r.loop, pitchedHz: r.pitchedHz, layerKinds: r.layers.map((l) => l.kind),
});

describe('sound sets', () => {
  it('offers the default set, and crypt as the identity set', () => {
    expect(SOUND_SET_IDS).toContain(DEFAULT_SOUND_SET);
    expect(SOUND_SET_IDS).toContain('crypt');
  });

  it('makes crypt the identity', () => {
    expect(applySoundSet(RECIPE_LIST, 'crypt')).toEqual(RECIPE_LIST);
  });

  it('gives every set its own voice, so no two sets share a recipe table', () => {
    const tables = SOUND_SET_IDS.map((id) => JSON.stringify(applySoundSet(RECIPE_LIST, id)));
    expect(new Set(tables).size).toBe(SOUND_SET_IDS.length);
  });

  it.each(SOUND_SET_IDS)('does not mutate its input when applying %s', (id) => {
    const frozen = deepFreeze(structuredClone(RECIPE_LIST));
    expect(() => applySoundSet(frozen, id)).not.toThrow();
    expect(frozen).toEqual(RECIPE_LIST);
  });

  describe.each(VOICED)('set %s', (id) => {
    const base = RECIPE_LIST;
    const voiced = applySoundSet(RECIPE_LIST, id);

    it('keeps every id, bus, level, variant count, pitch offset, length, loop flag, pitched list, and layer kind', () => {
      expect(voiced.map(kept)).toEqual(base.map(kept));
    });

    // Pitch (hz, glideToHz, baseHz, centerHz, octaves, formants, partial ratios), timing, layer gain, and
    // a loop's attack, decay, and `am` are all outside the allowed list, so any change to them is reported here.
    it('changes only brightness, decay, attack, partial gain, and Q, and never in a loop seam', () => {
      const illegal = base.flatMap((r, i) => r.layers.flatMap((layer, j) =>
        changedFields(layer, voiced[i]!.layers[j]).filter((p) => !mayChange(layer, r.loop)(p)).map((p) => `${r.id} layer ${j}: ${p}`)));
      expect(illegal).toEqual([]);
    });

    it('keeps sustained layers sustained, and a tail that fit in half its layer within half its layer', () => {
      let fitted = 0;
      base.forEach((r, i) => r.layers.forEach((layer, j) => {
        if (layer.kind !== 'tone' && layer.kind !== 'noise') return;
        const out = voiced[i]!.layers[j] as typeof layer;
        expect(out.decaySeconds === null, `${r.id} layer ${j}`).toBe(layer.decaySeconds === null);
        if (layer.decaySeconds !== null && layer.decaySeconds <= layer.durationSeconds / 2) {
          fitted += 1;
          expect(out.decaySeconds!, `${r.id} layer ${j}`).toBeLessThanOrEqual(out.durationSeconds / 2);
        }
      }));
      expect(fitted).toBeGreaterThan(0);
    });
  });

  // The shipped recipes never reach these limits or carry a Q on a non-band-pass noise layer, so a synthetic recipe is the only way to see them.
  it('caps filters at 9000 Hz and partial gains at 1, and scales the Q of band-pass noise only', () => {
    const noise = (filter: 'bandpass' | 'lowpass', hz: number): Layer =>
      ({ kind: 'noise', color: 'white', filter, hz, sweepToHz: hz, q: 2, startSeconds: 0, durationSeconds: 1, attackSeconds: 0.01, decaySeconds: 0.2, gain: 1 });
    const probe: Recipe = {
      id: 'probe', bus: 'player', level: 0.3, variants: 2, pitchPercent: 0.01, seconds: 1, loop: false, pitchedHz: [220],
      layers: [
        { kind: 'tone', wave: 'sine', hz: 220, startSeconds: 0, durationSeconds: 1, attackSeconds: 0.01, decaySeconds: 0.2, gain: 1, lowpassHz: 8000, lowpassToHz: 8000, partials: [[2, 0.9]] },
        noise('lowpass', 8000),
        noise('bandpass', 1000),
      ],
    };
    const [bright] = applySoundSet([probe], 'glass');
    expect(bright!.layers[0]).toMatchObject({ lowpassHz: 9000, lowpassToHz: 9000, partials: [[2, 1]] });
    expect(bright!.layers[1]).toMatchObject({ hz: 9000, sweepToHz: 9000 });
    const [tight] = applySoundSet([probe], 'close');
    expect(tight!.layers[1]).toMatchObject({ q: 2 });
    expect(tight!.layers[2]).toMatchObject({ q: expect.closeTo(2.6, 9) });
  });
});

describe('parseSoundSet', () => {
  it.each([null, '', 'GLASS', ' glass', 'unknown'])('gives the default set for %j', (raw) => {
    expect(parseSoundSet(raw)).toBe(DEFAULT_SOUND_SET);
  });

  it.each(['glass', 'hollow', 'close', 'crypt'] as const)('returns %s for itself', (id) => {
    expect(parseSoundSet(id)).toBe(id);
  });
});
