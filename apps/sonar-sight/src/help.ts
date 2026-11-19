import { KEY_BINDINGS } from './keymap.js';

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
      'A soft thud means the step was blocked and you did not move. A light tap means you took a step.',
    ],
    tips: [
      'If you are not sure whether a sound is ahead or behind, turn 90 degrees and listen again. Use W to check.',
      'Headphones work best.',
    ],
    about:
      "SonarSight helps you get to know a building's layout before a visit. It is not a navigation aid. The buildings are fictional.",
  };
}
