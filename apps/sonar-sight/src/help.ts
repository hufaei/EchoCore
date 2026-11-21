import { KEY_BINDINGS } from './keymap.js';
import type { KeyBinding } from './keymap.js';

/** One row of the help panel's key table. */
export interface HelpKeyRow {
  readonly keys: string;
  readonly help: string;
}

/** The content of the help dialog, generated from `KEY_BINDINGS` so it cannot drift from the key handler. */
export interface HelpModel {
  /** Every `KEY_BINDINGS` row in order, then the Tab row. */
  readonly keys: readonly HelpKeyRow[];
  /** "What you hear": the audio mapping, one paragraph per item. */
  readonly hear: readonly string[];
  /** "Study and practice": how to learn the places and take the pointing practice. */
  readonly study: { readonly heading: string; readonly text: string };
  /** "Tips". */
  readonly tips: readonly string[];
  /** "About". */
  readonly about: string;
}

/** Builds the help dialog content. */
export function helpModel(): HelpModel {
  return {
    keys: [
      ...KEY_BINDINGS.map(({ keys, help }) => ({ keys, help })),
      // Tab is never handled by the app; the browser moves focus.
      { keys: 'Tab, Shift + Tab', help: 'Move between controls' },
    ],
    hear: [
      'Echoes come from the wall that returned them. A higher note means a closer wall: the top note means within about 3 meters, the lowest about 19 meters or more. Closer walls also sound louder and answer sooner.',
      'A sweep plays 16 echoes clockwise, starting straight ahead and ending just left of ahead. Silence in a direction means open space for at least 20 meters.',
      'Beacons: exits ring a soft chime, escalators hum low, hazards pulse slowly. A muffled beacon is behind a wall. Sounds behind you are a little duller.',
      'Places: the plus key plays the next place from where it really is, and the minus key the previous one. Exits chime, escalators hum, hazards pulse, and other places knock softly. A muffled sound is behind a wall.',
      'A soft thud means the step was blocked and you did not move. A light tap means you took a step.',
    ],
    study: {
      heading: 'Study and practice',
      text: 'Press plus or minus to hear the places one by one, and F to turn and face the one you chose. When you feel ready, press P. The app names a place and plays nothing; turn to face it and press Enter. It tells you how far off you were and plays the place from where it really is. Five questions, no timer. Press P again to stop.',
    },
    tips: [
      'If you are not sure whether a sound is ahead or behind, turn 90 degrees and listen again. Use W to check.',
      'Headphones work best.',
    ],
    about:
      "SonarSight helps you get to know a building's layout before a visit. It is not a navigation aid. The buildings are fictional.",
  };
}

/** One key of the stage strip: a key cap and what it does. */
export interface StageKey {
  readonly cap: string;
  readonly short: string;
}
/** One step of the stage strip. */
export interface Stage {
  readonly id: 'learn' | 'walk' | 'test';
  readonly title: string;
  readonly purpose: string;
  readonly keys: readonly StageKey[];
}

/** The keys of the rows with `stage`, in table order; adjacent rows with the same `short` merge, caps joined by a space. */
function stageKeys(stage: KeyBinding['stage']): StageKey[] {
  const keys: StageKey[] = [];
  for (const binding of KEY_BINDINGS) {
    if (binding.stage !== stage) continue;
    const last = keys.at(-1);
    if (last !== undefined && last.short === binding.short) keys[keys.length - 1] = { cap: `${last.cap} ${binding.cap}`, short: last.short };
    else keys.push({ cap: binding.cap, short: binding.short });
  }
  return keys;
}

/** Builds the stage strip content (Learn, Walk, Test, and the always-available keys) from `KEY_BINDINGS`. */
export function stageModel(): { readonly stages: readonly Stage[]; readonly anytime: readonly StageKey[] } {
  return {
    stages: [
      { id: 'learn', title: 'Learn', purpose: 'Hear each place once', keys: stageKeys('learn') },
      { id: 'walk', title: 'Walk', purpose: 'Move around and listen', keys: stageKeys('walk') },
      { id: 'test', title: 'Test', purpose: 'Check what you remember', keys: stageKeys('test') },
    ],
    anytime: stageKeys('anytime'),
  };
}