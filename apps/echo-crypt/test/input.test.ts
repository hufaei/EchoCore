import { describe, expect, it } from 'vitest';
import {
  EMPTY_LATCH, IDLE_FRAME, KEY_BINDINGS, addMouseTurn, pressKey, releaseAll, releaseKey, resolveKey, takeFrame,
} from '../src/input';
import type { InputLatch } from '../src/input';
import { gaitOf } from '../src/player';

/** The design's "Input mapping" table: command, codes, kind. */
const DESIGN_BINDINGS = [
  ['forward', ['KeyW', 'ArrowUp'], 'held'],
  ['back', ['KeyS', 'ArrowDown'], 'held'],
  ['left', ['KeyA', 'ArrowLeft'], 'held'],
  ['right', ['KeyD', 'ArrowRight'], 'held'],
  ['turnLeft', ['KeyQ'], 'held'],
  ['turnRight', ['KeyE'], 'held'],
  ['run', ['ShiftLeft', 'ShiftRight'], 'held'],
  ['sneak', ['KeyC'], 'held'],
  ['clap', ['Space'], 'press'],
  ['throw', ['KeyF'], 'press'],
  ['pause', ['Escape'], 'press'],
  ['overlay', ['KeyH'], 'press'],
] as const;

const press = (latch: InputLatch, ...codes: string[]): InputLatch => codes.reduce((l, code) => pressKey(l, code, false), latch);

describe('KEY_BINDINGS', () => {
  it('is the design table, and every listed code resolves to its command', () => {
    expect(KEY_BINDINGS.map((b) => [b.command, b.codes, b.kind])).toEqual(DESIGN_BINDINGS);
    for (const b of KEY_BINDINGS) for (const code of b.codes) expect(resolveKey(code), code).toBe(b.command);
    expect(resolveKey('KeyZ')).toBeNull();
  });
});

describe('takeFrame', () => {
  it.each([
    [['KeyW'], { forward: 1 }],
    [['ArrowDown'], { forward: -1 }],
    [['KeyW', 'KeyS'], { forward: 0 }],
    [['KeyD'], { strafe: 1 }],
    [['ArrowLeft'], { strafe: -1 }],
    [['KeyE'], { turnAxis: 1 }],
    [['KeyQ'], { turnAxis: -1 }],
    [['ShiftRight'], { run: true }],
    [['KeyC'], { sneak: true }],
  ])('maps held %j to %j', (codes, fields) => {
    expect(takeFrame(press(EMPTY_LATCH, ...codes)).frame).toEqual({ ...IDLE_FRAME, ...fields });
  });

  it('gives sneak when sneak and run are both held', () => {
    expect(gaitOf(takeFrame(press(EMPTY_LATCH, 'KeyW', 'ShiftLeft', 'KeyC')).frame)).toBe('sneak');
  });

  it('uses a press made between two steps exactly once, even when the key is already released', () => {
    const latch = releaseKey(press(EMPTY_LATCH, 'Space', 'KeyF'), 'Space');
    const first = takeFrame(latch);
    expect(first.frame).toMatchObject({ clap: true, throw: true });
    expect(takeFrame(first.latch).frame).toMatchObject({ clap: false, throw: false });
  });

  it('ignores key repeat for press commands and keeps held commands held across steps', () => {
    const afterClap = takeFrame(press(EMPTY_LATCH, 'Space', 'KeyW')).latch;
    const repeated = pressKey(pressKey(afterClap, 'Space', true), 'KeyW', true);
    expect(takeFrame(repeated).frame).toEqual({ ...IDLE_FRAME, forward: 1 });
  });

  it('releases every held key, latched press, and mouse turn on blur', () => {
    const { frame, latch } = takeFrame(releaseAll());
    expect(frame).toEqual(IDLE_FRAME);
    expect(takeFrame(latch).frame).toEqual(IDLE_FRAME);
  });

  it('never passes pause or the overlay toggle to the simulation', () => {
    expect(takeFrame(press(EMPTY_LATCH, 'Escape', 'KeyH')).frame).toEqual(IDLE_FRAME);
  });

  it('turns right for positive mouse movement at 0.0025 rad per pixel', () => {
    expect(takeFrame(addMouseTurn(EMPTY_LATCH, 4)).frame.mouseTurnRadians).toBeCloseTo(0.01, 12);
    expect(takeFrame(addMouseTurn(EMPTY_LATCH, -4)).frame.mouseTurnRadians).toBeCloseTo(-0.01, 12);
  });

  it.each([1000, -1000])('clamps %d px of mouse turn to PI / 2 per step and carries the rest over', (pixels) => {
    const sign = Math.sign(pixels);
    const first = takeFrame(addMouseTurn(EMPTY_LATCH, pixels));
    expect(first.frame.mouseTurnRadians).toBe(sign * (Math.PI / 2));
    const second = takeFrame(first.latch);
    expect(second.frame.mouseTurnRadians).toBeCloseTo(sign * (2.5 - Math.PI / 2), 12);
    expect(takeFrame(second.latch).frame.mouseTurnRadians).toBeCloseTo(0, 12);
  });
});
