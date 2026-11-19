import { describe, expect, it } from 'vitest';
import { controlsModel } from '../src/controls';
import { KEY_BINDINGS } from '../src/input';

describe('controlsModel', () => {
  it('lists every binding of KEY_BINDINGS in order, with readable key names, then the mouse row', () => {
    const rows = controlsModel();
    expect(rows).toHaveLength(KEY_BINDINGS.length + 1);
    // One table feeds the input code and the controls screen (R16.3).
    expect(rows.slice(0, -1).map((r) => r.action)).toEqual(KEY_BINDINGS.map((b) => b.label));
    // Key names per the design's binding table, in its order.
    expect(rows.slice(0, -1).map((r) => r.keys)).toEqual([
      ['W', 'Up'], ['S', 'Down'], ['A', 'Left'], ['D', 'Right'], ['Q'], ['E'],
      ['Shift'], ['C'], ['Space'], ['F'], ['Esc'], ['H'],
    ]);
    expect(rows[rows.length - 1]!.keys).toEqual(['Mouse']);
  });
});
