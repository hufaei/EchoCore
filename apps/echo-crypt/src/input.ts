/**
 * Keyboard and mouse input mapped to commands, latched between simulation steps so a press is
 * never lost and is used exactly once. Bindings use `KeyboardEvent.code` (key position).
 */
import { MAX_MOUSE_TURN_RADIANS, MOUSE_RADIANS_PER_PIXEL } from './config';

export type Command =
  | 'forward' | 'back' | 'left' | 'right' | 'turnLeft' | 'turnRight'
  | 'run' | 'sneak' | 'clap' | 'throw' | 'pause' | 'overlay';

export interface Binding {
  readonly command: Command;
  readonly codes: readonly string[];
  readonly kind: 'held' | 'press';
  /** Text for the controls screen and README. */
  readonly label: string;
}

/** The single binding table for input code, the controls screen, and the README (R16.3). */
export const KEY_BINDINGS: readonly Binding[] = [
  { command: 'forward', codes: ['KeyW', 'ArrowUp'], kind: 'held', label: 'Move forward' },
  { command: 'back', codes: ['KeyS', 'ArrowDown'], kind: 'held', label: 'Move back' },
  { command: 'left', codes: ['KeyA', 'ArrowLeft'], kind: 'held', label: 'Step left' },
  { command: 'right', codes: ['KeyD', 'ArrowRight'], kind: 'held', label: 'Step right' },
  { command: 'turnLeft', codes: ['KeyQ'], kind: 'held', label: 'Turn left' },
  { command: 'turnRight', codes: ['KeyE'], kind: 'held', label: 'Turn right' },
  { command: 'run', codes: ['ShiftLeft', 'ShiftRight'], kind: 'held', label: 'Run (hold)' },
  { command: 'sneak', codes: ['KeyC'], kind: 'held', label: 'Sneak (hold)' },
  { command: 'clap', codes: ['Space'], kind: 'press', label: 'Clap: reveal the room' },
  { command: 'throw', codes: ['KeyF'], kind: 'press', label: 'Throw a stone' },
  { command: 'pause', codes: ['Escape'], kind: 'press', label: 'Pause' },
  { command: 'overlay', codes: ['KeyH'], kind: 'press', label: 'Show what the wraiths hear' },
];

const BY_CODE = new Map<string, Binding>(KEY_BINDINGS.flatMap((b) => b.codes.map((code) => [code, b] as const)));

/** The command bound to a `KeyboardEvent.code`, or `null`. */
export function resolveKey(code: string): Command | null {
  return BY_CODE.get(code)?.command ?? null;
}

export interface InputLatch {
  readonly held: ReadonlySet<Command>;
  /** Press commands latched since the last frame was taken. */
  readonly pressed: ReadonlySet<Command>;
  /** Mouse turn accumulated since the last frame, in radians; positive turns right. */
  readonly mouseTurnRadians: number;
}

export const EMPTY_LATCH: InputLatch = { held: new Set(), pressed: new Set(), mouseTurnRadians: 0 };

/** Handles a keydown. Repeats never re-press a press command. */
export function pressKey(latch: InputLatch, code: string, repeat: boolean): InputLatch {
  const binding = BY_CODE.get(code);
  if (binding === undefined) return latch;
  if (binding.kind === 'held') {
    if (latch.held.has(binding.command)) return latch;
    return { ...latch, held: new Set([...latch.held, binding.command]) };
  }
  if (repeat) return latch;
  return { ...latch, pressed: new Set([...latch.pressed, binding.command]) };
}

/** Handles a keyup. Releasing one of two codes for a command (W and ArrowUp) releases the command. */
export function releaseKey(latch: InputLatch, code: string): InputLatch {
  const binding = BY_CODE.get(code);
  if (binding === undefined || binding.kind !== 'held' || !latch.held.has(binding.command)) return latch;
  const held = new Set(latch.held);
  held.delete(binding.command);
  return { ...latch, held };
}

/** Releases every held command, for `blur` and pause. Latched presses are dropped too. */
export function releaseAll(): InputLatch {
  return EMPTY_LATCH;
}

/** Adds horizontal mouse movement in CSS pixels while the pointer is locked. */
export function addMouseTurn(latch: InputLatch, movementX: number): InputLatch {
  if (!Number.isFinite(movementX)) return latch;
  return { ...latch, mouseTurnRadians: latch.mouseTurnRadians + movementX * MOUSE_RADIANS_PER_PIXEL };
}

/** The input consumed by one simulation step. */
export interface InputFrame {
  /** Forward minus back. */
  readonly forward: -1 | 0 | 1;
  /** Right minus left. */
  readonly strafe: -1 | 0 | 1;
  /** Turn right minus turn left. */
  readonly turnAxis: -1 | 0 | 1;
  /** Clamped to `[-PI / 2, PI / 2]` per step. */
  readonly mouseTurnRadians: number;
  readonly run: boolean;
  readonly sneak: boolean;
  readonly clap: boolean;
  readonly throw: boolean;
}

export const IDLE_FRAME: InputFrame = {
  forward: 0, strafe: 0, turnAxis: 0, mouseTurnRadians: 0, run: false, sneak: false, clap: false, throw: false,
};

const axis = (held: ReadonlySet<Command>, plus: Command, minus: Command): -1 | 0 | 1 =>
  ((held.has(plus) ? 1 : 0) - (held.has(minus) ? 1 : 0)) as -1 | 0 | 1;

/**
 * Takes one step's input. Presses and mouse turn are consumed; mouse turn beyond the per-step
 * clamp carries over to the next step, so a fast flick is not lost.
 */
export function takeFrame(latch: InputLatch): { readonly frame: InputFrame; readonly latch: InputLatch } {
  const turn = Math.max(-MAX_MOUSE_TURN_RADIANS, Math.min(MAX_MOUSE_TURN_RADIANS, latch.mouseTurnRadians));
  const frame: InputFrame = {
    forward: axis(latch.held, 'forward', 'back'),
    strafe: axis(latch.held, 'right', 'left'),
    turnAxis: axis(latch.held, 'turnRight', 'turnLeft'),
    mouseTurnRadians: turn,
    run: latch.held.has('run'),
    sneak: latch.held.has('sneak'),
    clap: latch.pressed.has('clap'),
    throw: latch.pressed.has('throw'),
  };
  return { frame, latch: { held: latch.held, pressed: new Set(), mouseTurnRadians: latch.mouseTurnRadians - turn } };
}
