/** An app action bound to a key. */
export type Command =
  | { readonly type: 'step'; readonly direction: 1 | -1 }
  | { readonly type: 'turn'; readonly steps: -6 | -1 | 1 | 6 }
  | { readonly type: 'ping' }
  | { readonly type: 'sweep' }
  | { readonly type: 'whereAmI' }
  | { readonly type: 'blackout' }
  | { readonly type: 'beacons' }
  | { readonly type: 'help' }
  | { readonly type: 'volume'; readonly delta: -0.1 | 0.1 }
  | { readonly type: 'close' };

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
}

/** Every key binding, in help order. */
export const KEY_BINDINGS: readonly KeyBinding[] = [
  { keys: 'Up arrow', scope: 'explorer', command: { type: 'step', direction: 1 }, help: 'Step forward 0.5 meters' },
  { keys: 'Down arrow', scope: 'explorer', command: { type: 'step', direction: -1 }, help: 'Step back 0.5 meters' },
  { keys: 'Left arrow', scope: 'explorer', command: { type: 'turn', steps: -1 }, help: 'Turn left 15 degrees' },
  { keys: 'Right arrow', scope: 'explorer', command: { type: 'turn', steps: 1 }, help: 'Turn right 15 degrees' },
  // The design's single "Shift + Left or Right arrow" row has two commands, so it is two rows here.
  { keys: 'Shift + Left arrow', scope: 'explorer', command: { type: 'turn', steps: -6 }, help: 'Turn left 90 degrees' },
  { keys: 'Shift + Right arrow', scope: 'explorer', command: { type: 'turn', steps: 6 }, help: 'Turn right 90 degrees' },
  { keys: 'Space', scope: 'explorer', command: { type: 'ping' }, help: 'Ping the space ahead' },
  { keys: 'Enter', scope: 'explorer', command: { type: 'sweep' }, help: 'Sweep all around, clockwise from the front' },
  {
    keys: 'W',
    scope: 'global',
    command: { type: 'whereAmI' },
    help: 'Where am I: facing, wall ahead, nearest landmarks',
  },
  { keys: 'B', scope: 'global', command: { type: 'blackout' }, help: 'Blackout on or off' },
  { keys: 'M', scope: 'global', command: { type: 'beacons' }, help: 'Beacons on or off' },
  { keys: '?', scope: 'global', command: { type: 'help' }, help: 'Open this help' },
  { keys: 'Minus', scope: 'global', command: { type: 'volume', delta: -0.1 }, help: 'Volume down' },
  { keys: 'Equals or Plus', scope: 'global', command: { type: 'volume', delta: 0.1 }, help: 'Volume up' },
  {
    keys: 'Escape',
    scope: 'global',
    command: { type: 'close' },
    help: 'Close the help or the import problems panel',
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
  }
  const letter = input.key.toUpperCase();
  return letter === 'W' || letter === 'B' || letter === 'M' ? letter : null;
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
