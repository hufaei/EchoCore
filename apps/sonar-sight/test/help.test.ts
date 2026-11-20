import { describe, expect, test } from 'vitest';
import { helpModel } from '../src/help.js';
import { KEY_BINDINGS } from '../src/keymap.js';

describe('helpModel', () => {
  // R12.4: the help is generated from the same table as the key handler, so the two cannot drift.
  test('lists every KEY_BINDINGS row in order, then the Tab row', () => {
    const rows = helpModel().keys.map(({ keys, help }) => ({ keys, help }));
    expect(rows.slice(0, -1)).toEqual(KEY_BINDINGS.map(({ keys, help }) => ({ keys, help })));
    const tab = rows.at(-1);
    expect(tab?.keys).toBe('Tab, Shift + Tab');
    // The design writes the row as "Tab, Shift + Tab: move between controls"; capitalization is copy.
    expect(tab?.help).toMatch(/^move between controls$/i);
  });

  // R12.4: the audio mapping names the sound of each beacon kind.
  test.each([
    ['exit', /\bexits?\b[^.]*\bchime/i],
    ['escalator', /\bescalators?\b[^.]*\bhum/i],
    ['hazard', /\bhazards?\b[^.]*\bpulse/i],
  ])('what you hear describes the %s beacon', (_kind, pattern) => {
    expect(helpModel().hear.some((paragraph) => pattern.test(paragraph))).toBe(true);
  });

  // Product rule: SonarSight must never present itself as a navigation aid.
  test('about says it is not a navigation aid', () => {
    expect(helpModel().about).toMatch(/not a navigation aid/i);
  });
});
