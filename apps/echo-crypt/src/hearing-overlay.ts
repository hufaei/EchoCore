/**
 * The optional hearing overlay (R18.2): what each wraith heard in the last step. Pure: it reads the
 * simulation state and returns drawing primitives; it never writes state.
 */
import type { Vec2 } from '@jltnoorg/echocore';
import type { HearingRecord } from './hearing';
import { cellCenter } from './nav';
import type { SimState } from './sim';

export interface OverlayWraith {
  readonly id: string;
  readonly position: Vec2;
  readonly label: string;
  /** Remaining path through cell centers, starting at the wraith. */
  readonly path: readonly Vec2[];
}

export interface OverlayLine {
  readonly from: Vec2;
  readonly to: Vec2;
  readonly heard: boolean;
  readonly label: string;
}

export interface HearingOverlayModel {
  readonly legend: string;
  readonly wraiths: readonly OverlayWraith[];
  readonly lines: readonly OverlayLine[];
}

const wallWord = (n: number): string => (n === 1 ? '1 wall' : `${n} walls`);

/** For example `presence 0.031 > 0.020 · 1 wall · heard`. */
export function recordLabel(r: HearingRecord): string {
  const relation = r.heard ? '>' : '≤';
  const tail = r.heard ? ' · heard' : '';
  return `${r.sound.kind} ${r.perceived.toFixed(3)} ${relation} ${r.threshold.toFixed(3)} · ${wallWord(r.walls)}${tail}`;
}

export function hearingOverlayModel(state: SimState): HearingOverlayModel {
  const wraiths = state.wraiths
    .filter((w) => w.mode !== 'dormant')
    .map((w) => ({
      id: w.id,
      position: w.position,
      label: `${w.id} · ${w.mode}`,
      path: [w.position, ...w.path.map((i) => cellCenter(state.nav, i))],
    }));
  const byId = new Map(state.wraiths.map((w) => [w.id, w.position]));
  const lines = state.lastHearing.map((r) => ({
    from: byId.get(r.wraithId) ?? r.sound.position,
    to: r.sound.position,
    heard: r.heard,
    label: recordLabel(r),
  }));
  return { legend: 'What the wraiths hear (H)', wraiths, lines };
}
