/** An app action bound to a key. */
export type Command =
  | { readonly type: 'step'; readonly direction: 1 | -1 }
  | { readonly type: 'turn'; readonly steps: -18 | -1 | 1 | 18 }
  | { readonly type: 'ping' }
  | { readonly type: 'sweep' }
  | { readonly type: 'whereAmI' }
  | { readonly type: 'blackout' }
  | { readonly type: 'beacons' }
  | { readonly type: 'help' }
  | { readonly type: 'volume'; readonly delta: -0.1 | 0.1 }
  | { readonly type: 'close' }
  | { readonly type: 'place'; readonly direction: 1 | -1 }
  | { readonly type: 'face' }
  | { readonly type: 'practice' };

/** The fields of a `KeyboardEvent` that the key map reads. */
export interface KeyInput {
  readonly key: string;
  readonly shiftKey: boolean;
  readonly ctrlKey: boolean;
  readonly altKey: boolean;
  readonly metaKey: boolean;
  readonly repeat: boolean;
}

/** `dialog` while a modal dialog is open; `explorer` when the explorer or the body has focus; `page` otherwise. */
export type KeyContext = 'explorer' | 'page' | 'dialog';

/** One row of the key table, shared by {@link resolveKey} and the help panel. */
export interface KeyBinding {
  /** Human label shown in help, for example `Up arrow`. */
  readonly keys: string;
  /** `explorer` keys resolve only in the explorer; `global` keys also on the page. */
  readonly scope: 'explorer' | 'global';
  readonly command: Command;
  readonly help: string;
  /** The step of the stage strip this key belongs to, or `null` for rows the strip leaves out. */
  readonly stage: 'learn' | 'walk' | 'test' | 'anytime' | null;
  /** Key cap shown in the stage strip, for example `Space`. Empty when `stage` is `null`. */
  readonly cap: string;
  /** Short label shown beside the cap in the stage strip. Empty when `stage` is `null`. */
  readonly short: string;
}

/** Every key binding, in help order. */
export const KEY_BINDINGS: readonly KeyBinding[] = [
  { keys: 'Up arrow', scope: 'explorer', command: { type: 'step', direction: 1 }, help: 'Step forward 0.5 meters', stage: 'walk', cap: '↑', short: 'step' },
  { keys: 'Down arrow', scope: 'explorer', command: { type: 'step', direction: -1 }, help: 'Step back 0.5 meters', stage: 'walk', cap: '↓', short: 'step' },
  { keys: 'Left arrow', scope: 'explorer', command: { type: 'turn', steps: -1 }, help: 'Turn left 5 degrees', stage: 'walk', cap: '←', short: 'turn' },
  { keys: 'Right arrow', scope: 'explorer', command: { type: 'turn', steps: 1 }, help: 'Turn right 5 degrees', stage: 'walk', cap: '→', short: 'turn' },
  // The design's single "Shift + Left or Right arrow" row has two commands, so it is two rows here.
  { keys: 'Shift + Left arrow', scope: 'explorer', command: { type: 'turn', steps: -18 }, help: 'Turn left 90 degrees', stage: null, cap: '', short: '' },
  { keys: 'Shift + Right arrow', scope: 'explorer', command: { type: 'turn', steps: 18 }, help: 'Turn right 90 degrees', stage: null, cap: '', short: '' },
  { keys: 'Space', scope: 'explorer', command: { type: 'ping' }, help: 'Ping the space ahead. Not available during practice', stage: 'walk', cap: 'Space', short: 'ping' },
  {
    keys: 'Enter',
    scope: 'explorer',
    command: { type: 'sweep' },
    help: 'Sweep all around, clockwise from the front. During practice: submit your answer',
    stage: 'walk',
    cap: 'Enter',
    short: 'sweep',
  },
  {
    keys: 'W',
    scope: 'global',
    command: { type: 'whereAmI' },
    help: 'Where am I: facing, wall ahead, nearest landmarks',
    stage: 'walk',
    cap: 'W',
    short: 'where am I',
  },
  { keys: 'Minus', scope: 'global', command: { type: 'place', direction: -1 }, help: 'Hear the previous place, counterclockwise', stage: 'learn', cap: '-', short: 'previous place' },
  { keys: 'Equals or Plus', scope: 'global', command: { type: 'place', direction: 1 }, help: 'Hear the next place, clockwise', stage: 'learn', cap: '+', short: 'next place' },
  { keys: 'F', scope: 'global', command: { type: 'face' }, help: 'Turn to face the chosen place', stage: 'learn', cap: 'F', short: 'face it' },
  { keys: 'P', scope: 'global', command: { type: 'practice' }, help: 'Start or stop the pointing practice', stage: 'test', cap: 'P', short: 'practice' },
  { keys: 'B', scope: 'global', command: { type: 'blackout' }, help: 'Blackout on or off', stage: 'anytime', cap: 'B', short: 'blackout' },
  { keys: 'M', scope: 'global', command: { type: 'beacons' }, help: 'Beacons on or off', stage: 'anytime', cap: 'M', short: 'beacons' },
  { keys: '?', scope: 'global', command: { type: 'help' }, help: 'Open this help', stage: 'anytime', cap: '?', short: 'help' },
  { keys: 'Page Down', scope: 'global', command: { type: 'volume', delta: -0.1 }, help: 'Volume down', stage: null, cap: '', short: '' },
  { keys: 'Page Up', scope: 'global', command: { type: 'volume', delta: 0.1 }, help: 'Volume up', stage: null, cap: '', short: '' },
  {
    keys: 'Escape',
    scope: 'global',
    command: { type: 'close' },
    help: 'Close the help or the import problems panel',
    stage: null,
    cap: '',
    short: '',
  },
];
/**
 * Maps a key press to a command.
 *
 * @returns `null` in `dialog` context, with Ctrl, Alt, or Meta held, for an auto-repeat of any
 *   key but the arrows, for an explorer key outside the explorer, and for unbound keys.
 */
export function resolveKey(input: KeyInput, context: KeyContext): Command | null {
  // A modal dialog handles its own keys; modifiers belong to browser and system shortcuts (R12.3).
  if (context === 'dialog' || input.ctrlKey || input.altKey || input.metaKey) return null;
  const keys = bindingKeys(input);
  if (keys === null) return null;
  if (input.repeat && !input.key.startsWith('Arrow')) return null;
  const binding = KEY_BINDINGS.find((b) => b.keys === keys);
  if (binding === undefined) return null;
  // Arrows, Space, and Enter must keep working on the slider and buttons.
  if (binding.scope === 'explorer' && context !== 'explorer') return null;
  return binding.command;
}

/** The `keys` label of the binding a key press selects, or `null` for an unbound key. */
function bindingKeys(input: KeyInput): string | null {
  // Shift matters only for Left and Right; with any other bound key it changes nothing.
  switch (input.key) {
    case 'ArrowUp':
      return 'Up arrow';
    case 'ArrowDown':
      return 'Down arrow';
    case 'ArrowLeft':
      return input.shiftKey ? 'Shift + Left arrow' : 'Left arrow';
    case 'ArrowRight':
      return input.shiftKey ? 'Shift + Right arrow' : 'Right arrow';
    case ' ':
      return 'Space';
    case 'Enter':
      return 'Enter';
    case '?':
      return '?';
    case '-':
      return 'Minus';
    case '=':
    case '+':
      return 'Equals or Plus';
    case 'Escape':
      return 'Escape';
    case 'PageUp':
      return 'Page Up';
    case 'PageDown':
      return 'Page Down';
  }
  const letter = input.key.toUpperCase();
  return letter === 'W' || letter === 'B' || letter === 'M' || letter === 'F' || letter === 'P' ? letter : null;
}

/**
 * Rate limit for held arrows.
 *
 * @param lastAcceptedSeconds - Time of the last accepted press, in seconds.
 * @param nowSeconds - Time of this press, in seconds.
 * @param minIntervalSeconds - `STEP_REPEAT_SECONDS` or `TURN_REPEAT_SECONDS`.
 * @param repeat - Whether this press is an auto-repeat.
 * @returns `true` for a press that is not an auto-repeat, and for an auto-repeat only when
 *   `nowSeconds - lastAcceptedSeconds >= minIntervalSeconds`.
 */
export function acceptRepeat(
  lastAcceptedSeconds: number,
  nowSeconds: number,
  minIntervalSeconds: number,
  repeat: boolean,
): boolean {
  return !repeat || nowSeconds - lastAcceptedSeconds >= minIntervalSeconds;
}
