/**
 * The shipped levels. Their files are bundled with Vite's `?raw` (no runtime fetch, R1.7) and are
 * validated like any untrusted text before they can be played (R3.13, R3.14).
 */
import antechamberText from './levels/antechamber.echocrypt.json?raw';
import bellCryptText from './levels/bell-crypt.echocrypt.json?raw';
import ossuaryText from './levels/ossuary.echocrypt.json?raw';
import { parseLevel } from './level';
import type { Level, LevelError } from './level';

/** Shipped level ids in play order. */
export const SHIPPED_LEVEL_IDS = ['antechamber', 'ossuary', 'bell-crypt'] as const;

/** The bundled level texts, in play order. */
export const SHIPPED_LEVEL_TEXTS: readonly { readonly id: string; readonly text: string }[] = [
  { id: 'antechamber', text: antechamberText },
  { id: 'ossuary', text: ossuaryText },
  { id: 'bell-crypt', text: bellCryptText },
];

export type ShippedLevel =
  | { readonly id: string; readonly playable: true; readonly level: Level }
  | { readonly id: string; readonly playable: false; readonly firstError: LevelError };

/** Parses each text; a failed level is unavailable with its first error, and the others stay playable. */
export function loadShippedLevels(texts: readonly { readonly id: string; readonly text: string }[]): readonly ShippedLevel[] {
  return texts.map(({ id, text }): ShippedLevel => {
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      return { id, playable: false, firstError: { path: '', message: 'the level file is not valid JSON' } };
    }
    const result = parseLevel(json);
    if (result.ok) return { id, playable: true, level: result.level };
    // parseLevel always reports at least one error on failure.
    return { id, playable: false, firstError: result.errors[0]! };
  });
}
