/** Rows of the controls screen, built from the one binding table (R16.3). */
import { KEY_BINDINGS } from './input';

const KEY_NAMES: Readonly<Record<string, string>> = {
  ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right',
  ShiftLeft: 'Shift', ShiftRight: 'Shift', Space: 'Space', Escape: 'Esc',
};

/** A readable name for a `KeyboardEvent.code`, such as `W` for `KeyW`. */
export function keyName(code: string): string {
  return KEY_NAMES[code] ?? (code.startsWith('Key') ? code.slice(3) : code);
}

export interface ControlRow {
  readonly action: string;
  readonly keys: readonly string[];
}

export function controlsModel(): readonly ControlRow[] {
  const rows = KEY_BINDINGS.map((b) => ({ action: b.label, keys: [...new Set(b.codes.map(keyName))] }));
  return [...rows, { action: 'Turn (click the game to capture the pointer)', keys: ['Mouse'] }];
}

export const SNEAK_HINT = 'Sneak with C: the browser reserves Ctrl+W, which would close the tab.';
