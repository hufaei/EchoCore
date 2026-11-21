// sonar-sight R14.7 and R19.5: every text, control, and focus color pair of the design's token table
// meets WCAG 2.2 AA, computed from the custom properties in style.css. The thresholds are the WCAG
// minimums, not the design's higher target ratios.
import { describe, expect, test } from 'vitest';
import { SCOPE_BACKGROUND, SCOPE_INK, SCOPE_MUTED, SONAR_COLOR } from '../src/config.js';

// `style.css?raw` imports as an empty string under Vitest (its CSS handling blanks every .css module,
// even with ?raw), which would make the test vacuous. Read the file from disk instead. The specifier
// sits in a variable because this package's tsconfig has no Node types.
const nodeFs = 'node:fs';
const { readFileSync } = (await import(nodeFs)) as { readFileSync(url: URL, encoding: 'utf8'): string };
const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');

const TEXT_MIN = 4.5;
const NON_TEXT_MIN = 3;
const WHITE = '#ffffff';
const CAPTION_LABEL = '#c9d3e6';

/** Custom properties declared in every `:root` rule (comments removed; a later declaration wins). */
function rootTokens(source: string): Map<string, string> {
  const tokens = new Map<string, string>();
  const withoutComments = source.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const rule of withoutComments.matchAll(/:root\s*\{([^}]*)\}/g)) {
    for (const declaration of (rule[1] ?? '').matchAll(/(--[\w-]+)\s*:\s*([^;]+?)\s*(?:;|$)/g)) {
      tokens.set(declaration[1] as string, declaration[2] as string);
    }
  }
  return tokens;
}

const tokens = rootTokens(css);

/** Resolves a token name or a literal hex color to `[r, g, b]` in 0..255, or throws naming the token. */
function rgb(colorOrToken: string): [number, number, number] {
  const isToken = colorOrToken.startsWith('--');
  const value = isToken ? tokens.get(colorOrToken) : colorOrToken;
  if (value === undefined) {
    throw new Error(`style.css :root does not declare ${colorOrToken}`);
  }
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim())?.[1];
  if (hex === undefined) {
    throw new Error(`${colorOrToken} is "${value}", expected a #rgb or #rrggbb color`);
  }
  const full = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as [number, number, number];
}

/** WCAG 2.x relative luminance. */
function luminance(colorOrToken: string): number {
  const [r, g, b] = rgb(colorOrToken).map((channel) => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(foreground: string, background: string): number {
  const [light, dark] = [luminance(foreground), luminance(background)].sort((a, b) => b - a) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

// [name, foreground, background, minimum ratio]
type Pair = readonly [string, string, string, number];

const TEXT_PAIRS: readonly Pair[] = [
  ['--ink on --paper', '--ink', '--paper', TEXT_MIN],
  ['--ink on --card', '--ink', '--card', TEXT_MIN],
  ['--ink on --hi (hazard badge, cursor row, question band)', '--ink', '--hi', TEXT_MIN],
  ['--muted on --paper', '--muted', '--paper', TEXT_MIN],
  ['--muted on --card', '--muted', '--card', TEXT_MIN],
  ['--muted on --hi', '--muted', '--hi', TEXT_MIN],
  ['--blue on --paper (Help, links)', '--blue', '--paper', TEXT_MIN],
  ['--blue on --card (Help, links)', '--blue', '--card', TEXT_MIN],
  ['white on --blue (primary button, ESCALATOR badge)', WHITE, '--blue', TEXT_MIN],
  ['white on --green (EXIT badge)', WHITE, '--green', TEXT_MIN],
  ['white on --ink (selected building button, caption text)', WHITE, '--ink', TEXT_MIN],
  ['#c9d3e6 on --ink (caption label)', CAPTION_LABEL, '--ink', TEXT_MIN],
  ['--scope-ink on --scope', '--scope-ink', '--scope', TEXT_MIN],
  ['--scope-muted on --scope', '--scope-muted', '--scope', TEXT_MIN],
  ['--pulse on --scope', '--pulse', '--scope', TEXT_MIN],
];

const NON_TEXT_PAIRS: readonly Pair[] = [
  ['--line on --paper (control border)', '--line', '--paper', NON_TEXT_MIN],
  ['--line on --card (control border)', '--line', '--card', NON_TEXT_MIN],
  ['--blue on --paper (focus ring)', '--blue', '--paper', NON_TEXT_MIN],
  ['--blue on --card (focus ring)', '--blue', '--card', NON_TEXT_MIN],
];

describe('SonarSight contrast (WCAG 2.2 AA)', () => {
  describe.each([
    ['text pairs', TEXT_PAIRS],
    ['control boundary and focus ring pairs', NON_TEXT_PAIRS],
  ] as const)('%s', (_group, pairs) => {
    test.each(pairs)('%s', (_name, foreground, background, minimum) => {
      const ratio = contrast(foreground, background);
      expect(ratio, `${foreground} on ${background} measured ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(minimum);
    });
  });

  // The canvas code reads these colors from config.ts, so each one is a copy of a stylesheet token.
  test.each([
    ['--pulse', 'SONAR_COLOR', SONAR_COLOR],
    ['--scope-ink', 'SCOPE_INK', SCOPE_INK],
    ['--scope-muted', 'SCOPE_MUTED', SCOPE_MUTED],
    ['--scope', 'SCOPE_BACKGROUND', SCOPE_BACKGROUND],
  ] as const)('keeps the %s token equal to the %s constant', (token, constant, value) => {
    expect(tokens.get(token), `style.css :root does not declare ${token}`).toBeDefined();
    expect(tokens.get(token)?.toLowerCase(), `${token} in style.css differs from ${constant} in config.ts`).toBe(
      value.toLowerCase(),
    );
  });
});
