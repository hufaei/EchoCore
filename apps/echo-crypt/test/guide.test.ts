import { describe, expect, it } from 'vitest';
import { CARD_TEXT, CONTROLS_HINT, guideStep, INITIAL_GUIDE_STATE, NOISE_HINT, WAVE_HINT } from '../src/guide';
import type { CardId, GuideObservation, GuideState } from '../src/guide';

/** A quiet frame in level 1: no trigger holds and the player has not clapped. */
const QUIET: GuideObservation = {
  done: false,
  levelIndex: 0,
  outcome: 'playing',
  playSeconds: 0,
  movedMeters: 0,
  clapped: false,
  noiseRaisedSeconds: null,
  waveSeenSeconds: null,
  keyTakenNow: false,
};

const obs = (overrides: Partial<GuideObservation> = {}): GuideObservation => ({ ...QUIET, ...overrides });

/** Feeds the observations one by one, threading the state the way the frame loop does. */
function cardsFrom(observations: readonly GuideObservation[], start: GuideState = INITIAL_GUIDE_STATE): (CardId | null)[] {
  let state = start;
  return observations.map((o) => {
    const result = guideStep(state, o);
    state = result.state;
    return result.card;
  });
}

describe('guideStep light hints', () => {
  it.each([
    ['nothing at 0 s', { playSeconds: 0 }, ''],
    ['nothing just before 2 s', { playSeconds: 1.99 }, ''],
    ['the controls hint at 2 s', { playSeconds: 2 }, CONTROLS_HINT],
    ['the controls hint stays until the first clap, however far the player has moved', { playSeconds: 60, movedMeters: 20 }, CONTROLS_HINT],
    ['the controls hint stays after a clap while the player has moved under 3 m', { playSeconds: 30, movedMeters: 2.99, clapped: true }, CONTROLS_HINT],
    ['the controls hint ends once the player has clapped and moved 3 m', { playSeconds: 30, movedMeters: 3, clapped: true }, ''],
    ['the wave hint while the first wave is under 8 s old', { playSeconds: 30, waveSeenSeconds: 7.99 }, WAVE_HINT],
    ['the wave hint wins over the controls hint', { playSeconds: 10, movedMeters: 0, waveSeenSeconds: 1 }, WAVE_HINT],
    ['no wave hint at exactly 8 s; the controls hint takes over while the player has not clapped and moved', { playSeconds: 30, waveSeenSeconds: 8 }, CONTROLS_HINT],
  ] as [string, Partial<GuideObservation>, string][])('shows %s', (_name, overrides, expected) => {
    expect(guideStep(INITIAL_GUIDE_STATE, obs(overrides)).hint).toBe(expected);
  });

  it('shows the noise hint beside the noise bar from the moment the noise rises until 8 s later', () => {
    const noiseHint = (noiseRaisedSeconds: number | null): string => guideStep(INITIAL_GUIDE_STATE, obs({ noiseRaisedSeconds })).noiseHint;
    expect(noiseHint(null)).toBe('');
    expect(noiseHint(0)).toBe(NOISE_HINT);
    expect(noiseHint(7.99)).toBe(NOISE_HINT);
    expect(noiseHint(8)).toBe('');
  });

  it('does not bring a hint back after it ran its full 8 s, but shows it again after a retry that died early', () => {
    const full = guideStep(INITIAL_GUIDE_STATE, obs({ noiseRaisedSeconds: 8, waveSeenSeconds: 8 }));
    expect(full.state.noiseHintDone).toBe(true);
    expect(full.state.waveHintDone).toBe(true);
    const retry = guideStep(full.state, obs({ noiseRaisedSeconds: 0, waveSeenSeconds: 0, playSeconds: 30, clapped: true, movedMeters: 5 }));
    expect(retry.noiseHint).toBe('');
    expect(retry.hint).toBe('');

    const early = guideStep(INITIAL_GUIDE_STATE, obs({ noiseRaisedSeconds: 3, waveSeenSeconds: 3 }));
    expect(early.state.noiseHintDone).toBe(false);
    expect(guideStep(early.state, obs({ noiseRaisedSeconds: 0 })).noiseHint).toBe(NOISE_HINT);
  });

  it('keeps the hint of the frame when the same call opens a card', () => {
    const result = guideStep(INITIAL_GUIDE_STATE, obs({ keyTakenNow: true, playSeconds: 3 }));
    expect(result.card).toBe('wake');
    expect(result.hint).toBe(CONTROLS_HINT);
  });
});

describe('guideStep cards', () => {
  it('opens the wake card when the key is taken and records it as shown', () => {
    const result = guideStep(INITIAL_GUIDE_STATE, obs({ keyTakenNow: true }));
    expect(result.card).toBe('wake');
    expect(result.state.shown).toEqual(new Set(['wake']));
  });

  it('opens no card for a quiet frame, a noisy one, or a visible wave', () => {
    expect(guideStep(INITIAL_GUIDE_STATE, obs()).card).toBeNull();
    expect(guideStep(INITIAL_GUIDE_STATE, obs({ noiseRaisedSeconds: 0, waveSeenSeconds: 0 })).card).toBeNull();
  });

  it('shows a card once, also when the attempt restarts', () => {
    const cards = cardsFrom([
      obs({ keyTakenNow: true, playSeconds: 40 }),
      obs({ keyTakenNow: true, playSeconds: 40 }),
      obs({ keyTakenNow: true, playSeconds: 0 }), // a retry starts the attempt clock again
    ]);
    expect(cards).toEqual(['wake', null, null]);
  });

  it('starts again from a fresh state, and a used state leaves the shared initial state untouched', () => {
    const key = obs({ keyTakenNow: true });
    expect(cardsFrom([key, key])).toEqual(['wake', null]);
    expect(INITIAL_GUIDE_STATE.shown.size).toBe(0);
    expect(INITIAL_GUIDE_STATE.noiseHintDone).toBe(false);
    expect(cardsFrom([key])).toEqual(['wake']);
  });
});

describe('guideStep when the guide does not apply', () => {
  const everything = {
    playSeconds: 10,
    movedMeters: 0,
    clapped: true,
    noiseRaisedSeconds: 1,
    waveSeenSeconds: 1,
    keyTakenNow: true,
  } as const;

  it.each([
    ['the guide is done', { done: true }],
    ['the player is in level 2', { levelIndex: 1 }],
    ['the player is in level 3', { levelIndex: 2 }],
    ['the attempt was won', { outcome: 'won' }],
    ['the attempt was lost', { outcome: 'lost' }],
  ] as [string, Partial<GuideObservation>][])('gives no card and no hint when %s, and keeps every card for later', (_name, overrides) => {
    const blocked = guideStep(INITIAL_GUIDE_STATE, obs({ ...everything, ...overrides }));
    expect(blocked.card).toBeNull();
    expect(blocked.hint).toBe('');
    expect(blocked.noiseHint).toBe('');
    // A card skipped here must still be available once the guide applies again (the settings
    // checkbox clears the flag; a retry returns to level 1).
    expect(cardsFrom([obs({ ...everything, ...overrides }), obs(everything)])).toEqual([null, 'wake']);
  });
});

describe('guide texts', () => {
  const ids: CardId[] = ['wake'];
  const sentences = (text: string): string[] => text.split(/[.!?](?:\s+|$)/).filter((s) => s.trim() !== '');

  it.each(ids)('has a title and a body of at most three sentences for the %s card', (id) => {
    const { title, body } = CARD_TEXT[id];
    expect(title.trim()).not.toBe('');
    expect(sentences(body).length).toBeGreaterThanOrEqual(1);
    expect(sentences(body).length).toBeLessThanOrEqual(3);
  });
});
