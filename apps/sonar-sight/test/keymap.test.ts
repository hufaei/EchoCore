import { describe, expect, test } from 'vitest';
import { STEP_REPEAT_SECONDS } from '../src/config.js';
import { KEY_BINDINGS, acceptRepeat, resolveKey } from '../src/keymap.js';
import type { Command, KeyBinding, KeyContext, KeyInput } from '../src/keymap.js';

const press = (key: string, mods: Partial<KeyInput> = {}): KeyInput => ({
  key,
  shiftKey: false,
  ctrlKey: false,
  altKey: false,
  metaKey: false,
  repeat: false,
  ...mods,
});
const shift = { shiftKey: true };

interface Row {
  readonly keys: string;
  readonly scope: KeyBinding['scope'];
  readonly command: Command;
  /** The table's Stage column; `null` for the rows the stage strip leaves out. */
  readonly stage: 'learn' | 'walk' | 'test' | 'anytime' | null;
  /** `KeyboardEvent` values that must produce the command. */
  readonly inputs: readonly KeyInput[];
}

// The design's "Keyboard" table, with its Shift row split in two as KEY_BINDINGS does.
// Shift matters only for Left and Right, so every other key must resolve with Shift held too.
// `,` and `.` are typed without Shift, so they have no Shift input.
const ROWS: readonly Row[] = [
  { keys: 'Up arrow', scope: 'explorer', command: { type: 'step', direction: 1 }, stage: 'walk', inputs: [press('ArrowUp'), press('ArrowUp', shift)] },
  { keys: 'Down arrow', scope: 'explorer', command: { type: 'step', direction: -1 }, stage: 'walk', inputs: [press('ArrowDown'), press('ArrowDown', shift)] },
  { keys: 'Left arrow', scope: 'explorer', command: { type: 'turn', steps: -1 }, stage: 'walk', inputs: [press('ArrowLeft')] },
  { keys: 'Right arrow', scope: 'explorer', command: { type: 'turn', steps: 1 }, stage: 'walk', inputs: [press('ArrowRight')] },
  { keys: 'Shift + Left arrow', scope: 'explorer', command: { type: 'turn', steps: -18 }, stage: null, inputs: [press('ArrowLeft', shift)] },
  { keys: 'Shift + Right arrow', scope: 'explorer', command: { type: 'turn', steps: 18 }, stage: null, inputs: [press('ArrowRight', shift)] },
  { keys: 'Space', scope: 'explorer', command: { type: 'ping' }, stage: 'walk', inputs: [press(' '), press(' ', shift)] },
  // Enter stays the `sweep` command; the adapter decides that it answers during a practice (R18.3).
  { keys: 'Enter', scope: 'explorer', command: { type: 'sweep' }, stage: 'walk', inputs: [press('Enter'), press('Enter', shift)] },
  { keys: 'W', scope: 'global', command: { type: 'whereAmI' }, stage: 'walk', inputs: [press('w'), press('W'), press('W', shift)] },
  { keys: 'Minus', scope: 'global', command: { type: 'place', direction: -1 }, stage: 'learn', inputs: [press('-')] },
  { keys: 'Equals or Plus', scope: 'global', command: { type: 'place', direction: 1 }, stage: 'learn', inputs: [press('='), press('+', shift)] },
  { keys: 'F', scope: 'global', command: { type: 'face' }, stage: 'learn', inputs: [press('f'), press('F'), press('F', shift)] },
  { keys: 'P', scope: 'global', command: { type: 'practice' }, stage: 'test', inputs: [press('p'), press('P'), press('P', shift)] },
  { keys: 'B', scope: 'global', command: { type: 'blackout' }, stage: 'anytime', inputs: [press('b'), press('B', shift)] },
  { keys: 'M', scope: 'global', command: { type: 'beacons' }, stage: 'anytime', inputs: [press('m'), press('M', shift)] },
  { keys: '?', scope: 'global', command: { type: 'help' }, stage: 'anytime', inputs: [press('?', shift), press('?')] },
  { keys: 'Page Down', scope: 'global', command: { type: 'volume', delta: -0.1 }, stage: null, inputs: [press('PageDown')] },
  { keys: 'Page Up', scope: 'global', command: { type: 'volume', delta: 0.1 }, stage: null, inputs: [press('PageUp')] },
  { keys: 'Escape', scope: 'global', command: { type: 'close' }, stage: null, inputs: [press('Escape')] },
];

const ALL_INPUTS = ROWS.flatMap((row) => row.inputs.map((input) => ({ row, input })));
const isArrow = (input: KeyInput): boolean => input.key.startsWith('Arrow');
const label = (input: KeyInput, context: KeyContext): string => `${JSON.stringify(input)} in ${context}`;

describe('KEY_BINDINGS', () => {
  // The table drives resolveKey, the help panel, and the stage strip, so it must match the design.
  test('lists the design rows in order with their scope, command, and stage', () => {
    expect(KEY_BINDINGS.map(({ keys, scope, command, stage }) => ({ keys, scope, command, stage }))).toEqual(
      ROWS.map(({ keys, scope, command, stage }) => ({ keys, scope, command, stage })),
    );
  });

  // keymap (study) / R19.2: the strip is built from `cap` and `short`, so a staged row without them
  // would render an empty key. Rows with no stage are left out of the strip and need neither.
  test('every row with a stage has a non-empty cap and short label', () => {
    const staged = KEY_BINDINGS.filter((binding) => binding.stage !== null);
    expect(staged.length).toBeGreaterThan(0);
    for (const binding of staged) {
      expect(binding.cap, `${binding.keys} cap`).toEqual(expect.stringMatching(/\S/));
      expect(binding.short, `${binding.keys} short`).toEqual(expect.stringMatching(/\S/));
    }
  });
});

describe('resolveKey', () => {
  test('every binding resolves to its command in the explorer; global keys also on the page', () => {
    for (const { row, input } of ALL_INPUTS) {
      expect(resolveKey(input, 'explorer'), label(input, 'explorer')).toEqual(row.command);
      const onPage = row.scope === 'global' ? row.command : null;
      // Arrows, Space, and Enter must keep working on the slider and buttons.
      expect(resolveKey(input, 'page'), label(input, 'page')).toEqual(onPage);
    }
  });

  test('a modal dialog handles its own keys, so nothing resolves', () => {
    for (const { input } of ALL_INPUTS) {
      expect(resolveKey(input, 'dialog'), label(input, 'dialog')).toBeNull();
      expect(resolveKey({ ...input, repeat: true }, 'dialog'), label(input, 'dialog')).toBeNull();
    }
  });

  // R12.3: browser and system shortcuts pass through.
  test('Ctrl, Alt, or Meta held gives null', () => {
    for (const { input } of ALL_INPUTS) {
      for (const mod of ['ctrlKey', 'altKey', 'metaKey'] as const) {
        const held = { ...input, [mod]: true };
        expect(resolveKey(held, 'explorer'), label(held, 'explorer')).toBeNull();
        expect(resolveKey(held, 'page'), label(held, 'page')).toBeNull();
      }
    }
  });

  test('auto-repeat resolves only for the arrows', () => {
    for (const { row, input } of ALL_INPUTS) {
      const repeated = { ...input, repeat: true };
      expect(resolveKey(repeated, 'explorer'), label(repeated, 'explorer')).toEqual(isArrow(input) ? row.command : null);
      if (row.scope === 'global') expect(resolveKey(repeated, 'page'), label(repeated, 'page')).toBeNull();
    }
  });

  test('unbound keys give null, and Tab is left to the browser', () => {
    for (const input of [press('x'), press('Tab'), press('Tab', shift), press('Shift', shift), press('F5'), press('Home')]) {
      expect(resolveKey(input, 'explorer'), label(input, 'explorer')).toBeNull();
      expect(resolveKey(input, 'page'), label(input, 'page')).toBeNull();
    }
  });
});

describe('acceptRepeat', () => {
  test('a held arrow is accepted again only after the interval', () => {
    expect(STEP_REPEAT_SECONDS).toBe(0.25);
    expect(acceptRepeat(2, 2.24, STEP_REPEAT_SECONDS, true)).toBe(false);
    expect(acceptRepeat(2, 2.25, STEP_REPEAT_SECONDS, true)).toBe(true);
  });

  test('a fresh press is always accepted', () => {
    expect(acceptRepeat(2, 2.01, STEP_REPEAT_SECONDS, false)).toBe(true);
  });
});
