import { describe, expect, test } from 'vitest';
import { helpModel, stageModel } from '../src/help.js';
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

  // R17.4: the audio mapping says how places sound; other places knock softly.
  test('what you hear describes how places sound', () => {
    const hear = helpModel().hear.join('\n');
    expect(hear).toMatch(/\bplus\b/i);
    expect(hear).toMatch(/\bminus\b/i);
    expect(hear).toMatch(/\bknock/i);
  });

  // Design "Help panel content", item 3: the section teaches the Learn keys and the practice (R17, R18).
  // The design's text for the section never uses the word "practice"; the heading carries it.
  test('the study and practice section has its heading and names the plus and minus keys, F, P, and Enter', () => {
    const { heading, text } = helpModel().study;
    expect(heading).toBe('Study and practice');
    expect(text).toMatch(/\bplus\b/i);
    expect(text).toMatch(/\bminus\b/i);
    expect(text).toMatch(/\bF\b/);
    expect(text).toMatch(/\bP\b/);
    expect(text).toMatch(/\bEnter\b/);
  });
  // Product rule: SonarSight must never present itself as a navigation aid.
  test('about says it is not a navigation aid', () => {
    expect(helpModel().about).toMatch(/not a navigation aid/i);
  });
});

describe('stageModel', () => {
  // R19.2 and the design's "Help panel content": the exact strip, with adjacent rows of one `short` merged.
  test('returns Learn, Walk, and Test in order with their merged keys, and the anytime keys', () => {
    expect(stageModel()).toEqual({
      stages: [
        {
          id: 'learn',
          title: 'Learn',
          purpose: 'Hear each place once',
          keys: [
            { cap: '-', short: 'previous place' },
            { cap: '+', short: 'next place' },
            { cap: 'F', short: 'face it' },
          ],
        },
        {
          id: 'walk',
          title: 'Walk',
          purpose: 'Move around and listen',
          keys: [
            { cap: '↑ ↓', short: 'step' },
            { cap: '← →', short: 'turn' },
            { cap: 'Space', short: 'ping' },
            { cap: 'Enter', short: 'sweep' },
            { cap: 'W', short: 'where am I' },
          ],
        },
        {
          id: 'test',
          title: 'Test',
          purpose: 'Check what you remember',
          keys: [{ cap: 'P', short: 'practice' }],
        },
      ],
      anytime: [
        { cap: 'B', short: 'blackout' },
        { cap: 'M', short: 'beacons' },
        { cap: '?', short: 'help' },
      ],
    });
  });

  // R19.2: the strip comes from KEY_BINDINGS, so a staged row cannot be dropped or doubled.
  test('every KEY_BINDINGS row with a stage appears exactly once, and rows without one never appear', () => {
    const { stages, anytime } = stageModel();
    // A merged key joins its caps with a space, and no cap contains one.
    const shown = [...stages.flatMap((stage) => stage.keys), ...anytime].flatMap(({ cap }) => cap.split(' '));
    const staged = KEY_BINDINGS.filter((binding) => binding.stage !== null);
    expect([...shown].sort()).toEqual(staged.map((binding) => binding.cap).sort());
  });
});
