import { describe, expect, it } from 'vitest';
import { captionFor, describeBearing, EMPTY_CAPTIONS, pushCaption, visibleCaptions } from '../src/captions';
import type { CaptionQueue } from '../src/captions';

const PI = Math.PI;
const E = 1e-9;

describe('describeBearing', () => {
  // SonarSight's bands, with `a = |b|` and positive bearings on the right.
  it.each([
    [0, 'ahead'],
    [PI / 12, 'ahead'],
    [-PI / 12, 'ahead'],
    [PI / 12 + E, 'ahead right'],
    [-(PI / 12 + E), 'ahead left'],
    [(3 * PI) / 8 - E, 'ahead right'],
    [(3 * PI) / 8, 'right'],
    [-(3 * PI) / 8, 'left'],
    [(5 * PI) / 8, 'right'],
    [(5 * PI) / 8 + E, 'behind right'],
    [-((5 * PI) / 8 + E), 'behind left'],
    [(11 * PI) / 12 - E, 'behind right'],
    [(11 * PI) / 12, 'behind'],
    [-(11 * PI) / 12, 'behind'],
    [PI, 'behind'],
  ])('names bearing %s "%s"', (bearing, words) => {
    expect(describeBearing(bearing)).toBe(words);
  });
});

describe('captionFor', () => {
  it.each([
    [0, 'Wraith moaning, ahead left'],
    [1, 'Wraith moaning, ahead left, through a wall'],
    [2, 'Wraith moaning, ahead left, through 2 walls'],
  ])('with %s walls between reads "%s"', (walls, text) => {
    expect(captionFor('wraith', -PI / 4, walls)).toBe(text);
  });
});

describe('caption queue', () => {
  const push = (q: CaptionQueue, text: string, now: number, wraithId?: string) => pushCaption(q, text, now, wraithId);
  const texts = (q: CaptionQueue, now: number) => visibleCaptions(q, now).map((c) => c.text);

  it('captions a wraith at most once per 4 s, per wraith', () => {
    let q = push(EMPTY_CAPTIONS, 'a0', 0, 'a');
    q = push(q, 'b1', 1, 'b');
    q = push(q, 'a3.9', 3.9, 'a');
    q = push(q, 'a4', 4, 'a');
    q = push(q, 'b4.9', 4.9, 'b');
    q = push(q, 'b5', 5, 'b');
    expect(texts(q, 5)).toEqual(['a4', 'b5']);
  });

  it('never throttles captions that are not from a wraith', () => {
    let q = push(EMPTY_CAPTIONS, 'stone', 0);
    q = push(q, 'door', 0.1);
    expect(texts(q, 0.1)).toEqual(['stone', 'door']);
  });

  it('shows each caption for 2.5 s and at most 3 at once, the newest', () => {
    let q = EMPTY_CAPTIONS;
    for (const [i, text] of ['one', 'two', 'three', 'four'].entries()) q = push(q, text, i * 0.1);
    expect(texts(q, 0.3)).toEqual(['two', 'three', 'four']);
    expect(texts(q, 2.49)).toEqual(['two', 'three', 'four']);
    expect(texts(q, 2.5 + 0.1)).toEqual(['three', 'four']);
    expect(texts(q, 2.85)).toEqual([]);
  });
});
