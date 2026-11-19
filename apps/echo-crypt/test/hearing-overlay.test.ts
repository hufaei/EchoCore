import { describe, expect, it } from 'vitest';
import { IDLE_FRAME } from '../src/input';
import type { HearingRecord } from '../src/hearing';
import { hearingOverlayModel, recordLabel } from '../src/hearing-overlay';
import { cellCenter } from '../src/nav';
import { deepFreeze, labLevel, simulate } from './arbitraries';

const record = (patch: Partial<HearingRecord>): HearingRecord => ({
  wraithId: 'w', sound: { kind: 'presence', position: { x: 1, y: 1 }, loudness: 0.1 }, walls: 0, perceived: 0, threshold: 0.02, heard: false, ...patch,
});

describe('recordLabel', () => {
  it.each([
    [record({ perceived: 0.031, threshold: 0.02, walls: 1, heard: true }), 'presence 0.031 > 0.020 · 1 wall · heard'],
    [record({ sound: { kind: 'impact', position: { x: 1, y: 1 }, loudness: 0.4 }, perceived: 0.004, threshold: 0.01, walls: 2, heard: false }), 'impact 0.004 ≤ 0.010 · 2 walls'],
  ])('labels a record as "%s"', (r, label) => {
    expect(recordLabel(r)).toBe(label);
  });
});

describe('hearingOverlayModel', () => {
  it('draws active wraiths and one line per hearing record of the last step, and leaves the frozen state unchanged', () => {
    // A clap in the lab room: the guard 3 m away hears it; the sleeper is dormant and hears nothing.
    const level = labLevel((j) => {
      j.wraiths = [
        { id: 'guard', activate: 'start', patrol: [{ x: 5, y: 5 }, { x: 5, y: 8 }] },
        { id: 'sleeper', activate: 'key', patrol: [{ x: 10, y: 8 }] },
      ];
    });
    const { states } = simulate(level, 0, [{ ...IDLE_FRAME, clap: true }, IDLE_FRAME]);
    const state = deepFreeze(states[1]!);
    const before = structuredClone(state);

    const model = hearingOverlayModel(state);

    expect(state).toEqual(before);
    expect(state.lastHearing.length).toBeGreaterThan(0);
    const guard = state.wraiths.find((w) => w.id === 'guard')!;
    expect(model.wraiths.map((w) => w.id)).toEqual(['guard']);
    expect(model.wraiths[0]!.path).toEqual([guard.position, ...guard.path.map((i) => cellCenter(state.nav, i))]);
    expect(model.lines).toEqual(state.lastHearing.map((r) => ({
      from: state.wraiths.find((w) => w.id === r.wraithId)!.position,
      to: r.sound.position,
      heard: r.heard,
      label: recordLabel(r),
    })));
    expect(model.lines.some((l) => l.heard)).toBe(true);
  });
});
