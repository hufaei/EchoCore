import { describe, expect, it } from 'vitest';
import type { BusId } from '../src/mixer';
import { D_MINOR_HZ, KEY_EXCEPTIONS_HZ } from '../src/scale';
import { RECIPE_LIST, RECIPES } from '../src/synth/recipes';
import type { Layer, Recipe } from '../src/synth/recipes';
import { applySoundSet, SOUND_SET_IDS } from '../src/synth/sets';

const FLOORS = ['stone', 'bone', 'water'] as const;
const MOODS = ['patrol', 'investigate', 'hunt'] as const;

/** The design's sound table: id, bus, variants, loop. */
const SOUND_TABLE: readonly (readonly [string, BusId, number, boolean])[] = [
  ['clapSnap', 'player', 4, false],
  ['clapBody', 'player', 4, false],
  ['clapTail', 'player', 3, false],
  ['echo', 'player', 4, false],
  ...FLOORS.flatMap((f) => (['sneak', 'walk', 'run'] as const).map((g) => [`step.${f}.${g}`, 'player', 4, false] as const)),
  ['wallScrape', 'player', 4, false],
  ['stoneThrow', 'player', 3, false],
  ...FLOORS.map((f) => [`impact.${f}`, 'player', 4, false] as const),
  ['keyChime', 'stinger', 2, false],
  ['doorLocked', 'player', 3, false],
  ['doorGrindEnter', 'player', 3, false],
  ['doorGrindLoop', 'player', 1, true],
  ['doorGrindExit', 'player', 3, false],
  ['escape', 'stinger', 2, false],
  ['levelToll', 'stinger', 2, false],
  ['wraithMoan', 'threat', 2, true],
  ['wraithStep', 'threat', 4, false],
  ...MOODS.flatMap((m) => [[`whisperA.${m}`, 'threat', 4, false], [`whisperB.${m}`, 'threat', 4, false], [`whisperC.${m}`, 'threat', 3, false]] as const),
  ['huntEnter', 'threat', 3, false],
  ['huntLoop', 'threat', 1, true],
  ['huntExit', 'threat', 3, false],
  ['deathSting', 'stinger', 2, false],
  ['deathStingSoft', 'stinger', 2, false],
  ...FLOORS.map((f) => [`ambience.${f}`, 'ambience', 1, true] as const),
  ['uiMove', 'ui', 3, false],
  ['uiSelect', 'ui', 3, false],
  ['uiBack', 'ui', 3, false],
  ['uiDenied', 'ui', 3, false],
];

/** Sounds whose recipe names notes; every other sound is unpitched and has no key (design "Key"). */
const PITCHED = new Set([
  'keyChime', 'escape', 'levelToll', 'wraithMoan', 'huntEnter', 'huntLoop', 'huntExit', 'deathSting', 'deathStingSoft',
  'uiMove', 'uiSelect', 'uiBack', ...MOODS.flatMap((m) => ['A', 'B', 'C'].map((p) => `whisper${p}.${m}`)),
]);
/** The named exceptions to the key, per sound. */
const EXCEPTIONS: Readonly<Record<string, readonly number[]>> = {
  escape: [KEY_EXCEPTIONS_HZ['F#5']],
  deathSting: [KEY_EXCEPTIONS_HZ.Eb4],
};
const KEY_HZ: readonly number[] = Object.values(D_MINOR_HZ);

/** Fundamentals and glide targets of every pitched layer. */
function fundamentals(layer: Layer): number[] {
  switch (layer.kind) {
    case 'tone': return layer.glideToHz === undefined ? [layer.hz] : [layer.hz, layer.glideToHz];
    case 'syllable': return [layer.baseHz];
    case 'shepard': return [layer.baseHz];
    case 'noise': return [];
  }
}

/** When a one-shot layer has finished, in seconds from the buffer start. */
function layerEnd(layer: Layer): number {
  switch (layer.kind) {
    case 'tone': return layer.startSeconds + layer.durationSeconds;
    case 'noise': return layer.startSeconds + (layer.repeat?.withinSeconds ?? 0) + layer.durationSeconds;
    case 'syllable': return layer.durationSeconds[1];
    case 'shepard': return 0;
  }
}

/** Every number inside `value`, with the name of the field that holds it (the nearest named one for arrays). */
function numbers(value: unknown, field = ''): [string, number][] {
  if (typeof value === 'number') return [[field, value]];
  if (Array.isArray(value)) return value.flatMap((v) => numbers(v, field));
  if (value !== null && typeof value === 'object') return Object.entries(value).flatMap(([k, v]) => numbers(v, k));
  return [];
}

const isWhole = (cycles: number): boolean => Math.abs(cycles - Math.round(cycles)) <= 1e-6;

/** The shipped recipes, then every other sound set applied to them (crypt is the identity, see sound-sets.test.ts): each set must keep every rule (R21.4). */
const CASES: readonly (readonly [string, readonly Recipe[], Readonly<Record<string, Recipe>>])[] = [
  ['shipped recipes', RECIPE_LIST, RECIPES],
  ...SOUND_SET_IDS.filter((id) => id !== 'crypt').map((id) => {
    const set = applySoundSet(RECIPE_LIST, id);
    return [`sound set ${id}`, set, Object.fromEntries(set.map((r) => [r.id, r]))] as const;
  }),
];

describe.each(CASES)('recipes: %s', (_name, list, byId) => {
  it('has a recipe for every sound of the design table, with its bus, variant count, and loop flag', () => {
    expect(list.map((r) => r.id).sort()).toEqual(SOUND_TABLE.map(([id]) => id).sort());
    for (const [id, bus, variants, loop] of SOUND_TABLE) {
      const r = byId[id]!;
      expect({ id, bus: r.bus, variants: r.variants, loop: r.loop }).toEqual({ id, bus, variants, loop });
    }
  });

  // The example-test row says "at most 0.8"; the design's hearing-safety note (R14.2) says "levels at most 0.6".
  it('keeps every level within the hearing-safety bound of 0.6', () => {
    for (const r of list) {
      expect(r.level, r.id).toBeGreaterThan(0);
      expect(r.level, r.id).toBeLessThanOrEqual(0.6);
    }
  });

  it('gives every layer an attack of at least 2 ms, and every layer of both death stings at least 30 ms', () => {
    // The floor below must reach both stings, or this test would check nothing for them.
    expect(list.filter((r) => r.id.startsWith('deathSting'))).toHaveLength(2);
    for (const r of list) {
      const floor = r.id.startsWith('deathSting') ? 0.03 : 0.002;
      for (const layer of r.layers) expect(layer.attackSeconds, r.id).toBeGreaterThanOrEqual(floor);
    }
  });

  it('ends every one-shot layer inside its buffer, so it can decay to silence', () => {
    for (const r of list.filter((x) => !x.loop)) {
      for (const layer of r.layers) expect(layerEnd(layer), r.id).toBeLessThanOrEqual(r.seconds + 1e-9);
    }
  });

  it('keeps pitched sounds in D minor, except the named exceptions, with the pitched and unpitched offsets', () => {
    for (const r of list) {
      const allowed = [...KEY_HZ, ...(EXCEPTIONS[r.id] ?? [])];
      const hz = r.layers.flatMap(fundamentals);
      if (PITCHED.has(r.id)) {
        for (const f of [...hz, ...r.pitchedHz]) expect(allowed, `${r.id} plays ${f} Hz`).toContain(f);
      } else {
        expect(r.layers.some((l) => l.kind === 'syllable' || l.kind === 'shepard'), r.id).toBe(false);
      }
      if (!r.loop) expect(r.pitchPercent, r.id).toBe(PITCHED.has(r.id) ? 0.01 : 0.03);
    }
  });

  it('holds whole cycles in every loop', () => {
    const loops: Recipe[] = list.filter((r) => r.loop);
    expect(loops.length).toBeGreaterThan(0);
    for (const r of loops) {
      for (const layer of r.layers) {
        const rates = layer.kind === 'tone'
          ? [layer.hz, ...(layer.vibrato === undefined ? [] : [layer.vibrato.hz])]
          : layer.kind === 'noise' && layer.am !== undefined ? [layer.am.hz] : [];
        for (const hz of rates) expect(isWhole(hz * r.seconds), `${r.id}: ${hz} Hz over ${r.seconds} s`).toBe(true);
      }
    }
  });

  // A NaN, or a time or frequency that is not positive, would break the offline render of the sound bank.
  it('has only finite numbers, and positive durations, decay constants, and frequencies', () => {
    for (const r of list) {
      for (const [field, value] of numbers(r)) {
        expect(Number.isFinite(value), `${r.id}.${field} = ${value}`).toBe(true);
        if (/(duration|decay)Seconds$|hz$/i.test(field)) expect(value, `${r.id}.${field}`).toBeGreaterThan(0);
      }
    }
  });
});
