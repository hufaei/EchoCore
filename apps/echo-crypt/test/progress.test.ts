import { describe, expect, it } from 'vitest';
import { isUnlocked, markCleared, parseProgress, serializeProgress } from '../src/progress';

const IDS = ['antechamber', 'ossuary', 'bell-crypt'] as const;

describe('parseProgress', () => {
  it.each([
    ['nothing stored', null],
    ['invalid JSON', '{"cleared": ['],
    ['a JSON array', '["antechamber"]'],
    ['a JSON string', '"antechamber"'],
    ['JSON null', 'null'],
    ['cleared that is not a list', '{"cleared": "antechamber"}'],
    ['no cleared field', '{}'],
  ])('gives no cleared levels for %s', (_, raw) => {
    expect(parseProgress(raw, IDS)).toEqual([]);
  });

  it('keeps known ids once each and drops unknown ids and non-strings', () => {
    const raw = '{"cleared": ["ossuary", "nope", 3, null, "antechamber", "ossuary", "<b>x</b>"]}';
    expect([...parseProgress(raw, IDS)].sort()).toEqual(['antechamber', 'ossuary']);
  });

  it('reads back what serializeProgress writes', () => {
    const cleared = markCleared(markCleared([], 'antechamber'), 'ossuary');
    expect([...parseProgress(serializeProgress(cleared), IDS)].sort()).toEqual(['antechamber', 'ossuary']);
  });
});

describe('markCleared', () => {
  it('adds an id once', () => {
    expect(markCleared(markCleared([], 'antechamber'), 'antechamber')).toEqual(['antechamber']);
  });
});

describe('isUnlocked', () => {
  it.each([
    [0, [], true],
    [1, [], false],
    [1, ['antechamber'], true],
    [2, ['antechamber'], false],
    [2, ['antechamber', 'ossuary'], true],
  ] as const)('level %s with %j cleared is unlocked: %s', (index, cleared, expected) => {
    expect(isUnlocked(index, IDS, cleared)).toBe(expected);
  });
});
