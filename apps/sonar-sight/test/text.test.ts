import { describe, expect, test } from 'vitest';
import { cleanText, plural } from '../src/text.js';

describe('cleanText', () => {
  // Imported names reach the screen and the live regions; a control or bidi override
  // could hide text or spoof its order (R4.8). The table covers the edges of each
  // removed range. Tab, LF, and CR are not in this table: they become spaces (next test).
  test.each([
    ['U+0000', '\u0000'],
    ['U+001F', '\u001F'],
    ['U+007F', '\u007F'],
    ['U+009F', '\u009F'],
    ['U+200E', '\u200E'],
    ['U+200F', '\u200F'],
    ['U+202A', '\u202A'],
    ['U+202E', '\u202E'],
    ['U+2066', '\u2066'],
    ['U+2069', '\u2069'],
  ])('removes %s', (_name, control) => {
    expect(cleanText(`ex${control}it`, 60)).toBe('exit');
  });

  // Tab, LF, and CR separate words, so they turn into spaces instead of being removed;
  // removing them would glue a multi-line label into one word.
  test.each([
    ['LF', 'Main\nentrance', 'Main entrance'],
    ['CR', 'Main\rentrance', 'Main entrance'],
    ['tab', 'Main\tentrance', 'Main entrance'],
    ['a mixed run', 'a\t\r\n b', 'a b'],
  ])('turns %s into one space', (_name, raw, expected) => {
    expect(cleanText(raw, 26)).toBe(expected);
  });

  // Guards against over-broad stripping: printable neighbors of the removed ranges
  // and non-ASCII letters are ordinary text.
  test('keeps printable punctuation and non-ASCII letters', () => {
    expect(cleanText('Café ~ ¡Hola! 出口', 60)).toBe('Café ~ ¡Hola! 出口');
  });

  test('collapses whitespace runs to one space and trims', () => {
    expect(cleanText('   Main     entrance  \u0000  ', 60)).toBe('Main entrance');
  });

  // Label selection skips a label whose cleaned text is empty, so text made only of
  // controls and spaces must clean to the empty string.
  test('text of only controls and spaces becomes empty', () => {
    expect(cleanText(' \u0007 \u202E \u2066 ', 26)).toBe('');
  });

  test('keeps text of exactly maxLength whole', () => {
    const name = 'A'.repeat(26);
    expect(cleanText(name, 26)).toBe(name);
  });

  test('truncates text one longer than maxLength to maxLength - 1 code units plus an ellipsis', () => {
    const result = cleanText(`${'A'.repeat(25)}BC`, 26);
    expect(result).toBe(`${'A'.repeat(25)}\u2026`);
    expect(result).toHaveLength(26);
  });

  // Truncating before cleaning would cut real text because of padding the user never sees.
  test('measures length after cleaning', () => {
    const name = 'B'.repeat(26);
    expect(cleanText(`   ${name}\u202E   `, 26)).toBe(name);
  });

  // R4.8: imported text is shown as text. cleanText must neither strip nor escape markup;
  // safety comes from textContent, and escaping here would show "&lt;" to the user.
  test('leaves HTML-like text literal', () => {
    expect(cleanText('<img src=x onerror=alert(1)>', 60)).toBe('<img src=x onerror=alert(1)>');
  });
});

describe('plural', () => {
  test.each([
    [0, '0 landmarks'],
    [1, '1 landmark'],
    [2, '2 landmarks'],
  ])('plural(%i, "landmark") is %s', (n, expected) => {
    expect(plural(n, 'landmark')).toBe(expected);
  });
});
