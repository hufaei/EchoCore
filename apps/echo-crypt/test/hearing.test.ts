import { describe, expect, it } from 'vitest';
import { parseScene } from '@jltnoorg/echocore';
import type { Scene } from '@jltnoorg/echocore';
import { CLAP_NOISE, GAME_TUNING } from '../src/config';
import { hearSounds } from '../src/hearing';
import type { Hearer, Sound } from '../src/hearing';

function scene(walls: { id: string; a: { x: number; y: number }; b: { x: number; y: number } }[]): Scene {
  const result = parseScene({ format: 'echocore-scene', version: 1, bounds: { width: 40, height: 10 }, walls, emitters: [] });
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.scene;
}

const OPEN = scene([]);
/** One wall across the room, 2 m east of the hearer. */
const ONE_WALL = scene([{ id: 'w', a: { x: 3, y: 0 }, b: { x: 3, y: 10 } }]);

const hearer = (threshold: number): Hearer => ({ id: 'w1', position: { x: 1, y: 5 }, heading: 0, threshold });
const presence = (d: number, loudness: number): Sound => ({ kind: 'presence', position: { x: 1 + d, y: 5 }, loudness });

describe('hearSounds', () => {
  // The design's distance table: a clap from silence (loudness 0.35) is heard closer than
  // dMax = 0.8 * 0.35 * 0.4^walls / threshold: 14 m open and 5.6 m through one wall at 0.02.
  it.each([
    { threshold: 0.02, walls: 0, label: 'open', heardAt: 13.9, unheardAt: 14.1 },
    { threshold: 0.02, walls: 1, label: 'one wall', heardAt: 5.5, unheardAt: 5.7 },
    { threshold: 0.01, walls: 0, label: 'open', heardAt: 27.9, unheardAt: 28.1 },
    { threshold: 0.01, walls: 1, label: 'one wall', heardAt: 11.1, unheardAt: 11.3 },
  ])('threshold $threshold, $label: a clap is heard at $heardAt m and not at $unheardAt m', ({ threshold, walls, heardAt, unheardAt }) => {
    const s = walls === 0 ? OPEN : ONE_WALL;
    const [near, far] = hearSounds(hearer(threshold), [presence(heardAt, CLAP_NOISE), presence(unheardAt, CLAP_NOISE)], s, GAME_TUNING);
    expect([near!.walls, far!.walls]).toEqual([walls, walls]);
    expect(near!.heard).toBe(true);
    expect(far!.heard).toBe(false);
  });

  it('never hears a presence with noise 0, even at zero distance and the lowest threshold', () => {
    const records = hearSounds(hearer(Number.MIN_VALUE), [presence(0, 0), presence(0.5, 0), presence(5, 0)], OPEN, GAME_TUNING);
    expect(records.map((r) => [r.perceived, r.heard])).toEqual([[0, false], [0, false], [0, false]]);
  });
});
