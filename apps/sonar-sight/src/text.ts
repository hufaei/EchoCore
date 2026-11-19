// Tab, LF, and CR separate words, so they become spaces before the other controls are removed.
const WORD_SEPARATORS = /[\t\n\r]/g;
// C0 and C1 controls hide text; bidirectional controls can reorder it on screen (R4.8).
const HIDDEN_CHARACTERS = /[\u0000-\u001F\u007F-\u009F\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
const WHITESPACE_RUN = /\s+/g;

/**
 * Cleans untrusted display text: turns tab, LF, and CR into spaces, removes C0, C1, and
 * bidirectional control characters, collapses whitespace runs to one space, and trims.
 * When the result is longer than `maxLength` UTF-16 code units, it keeps the first
 * `maxLength - 1` and appends `…`. The result is plain text; it is not HTML-escaped.
 */
export function cleanText(raw: string, maxLength: number): string {
  const cleaned = raw
    .replace(WORD_SEPARATORS, ' ')
    .replace(HIDDEN_CHARACTERS, '')
    .replace(WHITESPACE_RUN, ' ')
    .trim();
  return cleaned.length > maxLength ? `${cleaned.slice(0, maxLength - 1)}\u2026` : cleaned;
}

/** Formats a count with its noun, adding `s` unless the count is 1: `1 landmark`, `2 exits`. */
export function plural(n: number, word: string): string {
  return `${n} ${n === 1 ? word : `${word}s`}`;
}
