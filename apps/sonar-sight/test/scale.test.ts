import { describe, expect, test } from 'vitest';
import { spatialize } from '@jltnoorg/echocore';
import { ECHO_TUNING } from '../src/config.js';
import { SCALE_SEMITONES, quantizeToScale } from '../src/scale.js';

const note = (semitones: number): number => 2 ** (semitones / 12);
const A4 = note(-5);
const B4 = note(-3);
const D5 = note(0);
const E5 = note(2);
const FS5 = note(4);
const A5 = note(7);

/** The echo note for a wall `meters` straight ahead, as `echoSound` derives it. */
const echoNote = (meters: number): number =>
  quantizeToScale(spatialize({ position: { x: 0, y: 0 }, heading: 0 }, { x: meters, y: 0 }, 0, ECHO_TUNING).pitchRatio);

describe('quantizeToScale', () => {
  test('snaps to the nearest pentatonic degree', () => {
    expect(quantizeToScale(1.5)).toBe(A5);
    expect(quantizeToScale(0.75)).toBe(A4);
    expect(quantizeToScale(1)).toBe(1);
  });

  test('clamps to the ends of the scale', () => {
    expect(quantizeToScale(4)).toBe(note(12));
    expect(quantizeToScale(0.1)).toBe(note(-12));
  });

  // Distance must stay readable from pitch: a nearer wall never sounds lower.
  test('is non-decreasing in the ratio and returns only scale notes', () => {
    const notes = new Set(SCALE_SEMITONES.map(note));
    let previous = 0;
    for (let ratio = 0.4; ratio <= 2.5; ratio += 0.001) {
      const q = quantizeToScale(ratio);
      expect(notes.has(q), `ratio ${ratio}`).toBe(true);
      expect(q, `ratio ${ratio}`).toBeGreaterThanOrEqual(previous);
      previous = q;
    }
  });

  test('gives the design distance bands with ECHO_TUNING', () => {
    expect(echoNote(3.3)).toBe(A5);
    expect(echoNote(3.5)).toBe(FS5);
    expect(echoNote(6)).toBe(FS5);
    expect(echoNote(10)).toBe(E5);
    expect(echoNote(13.5)).toBe(D5);
    expect(echoNote(17)).toBe(B4);
    expect(echoNote(19.5)).toBe(A4);
    expect(echoNote(20)).toBe(A4);
  });
});
