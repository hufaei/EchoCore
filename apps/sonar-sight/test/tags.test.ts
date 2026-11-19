import { describe, expect, test } from 'vitest';
import type { Emitter } from '@jltnoorg/echocore';
import { landmarkName, readKind } from '../src/tags.js';
import type { Kind } from '../src/tags.js';

// SonarSight scene tags v1 is the contract echocore-map-scout writes to (R5), so each
// rule of the vocabulary gets its own row.
describe('readKind', () => {
  test.each<[string, Kind | null, readonly string[] | undefined]>([
    ['exit', 'exit', ['exit']],
    ['escalator', 'escalator', ['escalator']],
    ['hazard', 'hazard', ['hazard']],
    // R5.3: matching is exact and case-sensitive.
    ['a capitalized kind', null, ['Exit']],
    ['a plural kind', null, ['exits']],
    ['a kind with a leading space', null, [' exit']],
    ['unknown tags only', null, ['door', 'beacon']],
    ['a label naming a kind', null, ['label:exit']],
    ['no tags', null, []],
    ['absent tags', null, undefined],
    // R5.2: priority hazard, exit, escalator, whatever order the tags are in.
    ['escalator then hazard', 'hazard', ['escalator', 'hazard']],
    ['exit then escalator', 'exit', ['exit', 'escalator']],
    ['escalator then exit', 'exit', ['escalator', 'exit']],
    ['exit then hazard', 'hazard', ['exit', 'hazard']],
  ])('%s gives %s', (_name, expected, tags) => {
    expect(readKind(tags)).toBe(expected);
  });
});

const emitter = (id: string, tags?: readonly string[]): Emitter => ({ id, position: { x: 1, y: 1 }, ...(tags === undefined ? {} : { tags }) });

describe('landmarkName', () => {
  test.each<[string, Emitter, string]>([
    ['a label names it', emitter('exit-main', ['exit', 'label:Main entrance']), 'Main entrance'],
    // R5.4: a label whose cleaned text is empty is skipped for the next label tag.
    ['empty labels are skipped', emitter('a', ['label:', 'label:   ', 'label:Side door', 'label:Other']), 'Side door'],
    // R4.8: names are shown as text, so markup stays literal (no stripping, no escaping).
    ['markup stays literal', emitter('a', ['label:<img src=x>']), '<img src=x>'],
    ['the label text is cleaned', emitter('a', ['label:  Main\u202E\nentrance ']), 'Main entrance'],
    ['the prefix is exact', emitter('front-door', ['Label:Front']), 'front door'],
    // R5.5: without a usable label, the kind's name, then the id as words, then "Landmark".
    ['an exit without a label', emitter('exit-1', ['exit']), 'Exit'],
    ['an escalator without a label', emitter('esc', ['escalator']), 'Escalator'],
    ['a hazard without a label', emitter('h', ['hazard']), 'Hazard'],
    ['a kind with only an empty label', emitter('exit-1', ['exit', 'label:']), 'Exit'],
    ['a silent landmark uses its id', emitter('info-desk'), 'info desk'],
    ['underscores and dots become spaces', emitter('help_point.2', ['door']), 'help point 2'],
    ['an id of separators only', emitter('---', []), 'Landmark'],
    // Ids may hold 64 characters; a name made from one is cut to 60 like a building name.
    ['a long id is cut to 60 characters', emitter('b'.repeat(64)), `${'b'.repeat(59)}\u2026`],
  ])('%s', (_name, e, expected) => {
    expect(landmarkName(e)).toBe(expected);
  });
});
