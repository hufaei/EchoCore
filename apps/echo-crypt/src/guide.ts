/**
 * The first-time guide (R20): a pure state machine that decides which light hints to show and when
 * to open the one blocking card. It reads one observation per frame and keeps no clock or storage of
 * its own; `main.ts` supplies the observation and `ui.ts` owns the stored `guideDone` flag.
 *
 * The game stops only where reading could cost the player (the wake card, when the key is taken).
 * Everything else is a light hint: it never pauses, takes focus, or blocks input.
 */
import {
  GUIDE_HINT_DELAY_SECONDS,
  GUIDE_MOVED_METERS,
  GUIDE_NOISE_HINT_SECONDS,
  GUIDE_WAVE_HINT_SECONDS,
} from './config';

export type CardId = 'wake';

/** What the guide remembers for one page load, so a retry does not repeat what the player has seen (R20.5). */
export interface GuideState {
  readonly shown: ReadonlySet<CardId>;
  /** The noise hint ran its full time, so it does not return on a retry. */
  readonly noiseHintDone: boolean;
  /** The sound-wave hint ran its full time, so it does not return on a retry. */
  readonly waveHintDone: boolean;
}

export const INITIAL_GUIDE_STATE: GuideState = { shown: new Set<CardId>(), noiseHintDone: false, waveHintDone: false };

export interface GuideObservation {
  /** The stored `guideDone` flag. */
  readonly done: boolean;
  /** 0 is The Antechamber, the only level with a guide. */
  readonly levelIndex: number;
  readonly outcome: 'playing' | 'won' | 'lost';
  /** Play time of this attempt in seconds, excluding the time a card or the pause menu was open. */
  readonly playSeconds: number;
  /** Meters moved this attempt. */
  readonly movedMeters: number;
  /** True once the player has clapped in this attempt. */
  readonly clapped: boolean;
  /** Seconds of play since the noise meter first reached `GUIDE_NOISE_HINT_AT` this attempt; `null` before. */
  readonly noiseRaisedSeconds: number | null;
  /** Seconds of play since the first wraith sound wave was drawn this attempt; `null` before. */
  readonly waveSeenSeconds: number | null;
  /** True in the step the key was taken. */
  readonly keyTakenNow: boolean;
}

export interface GuideResult {
  readonly state: GuideState;
  /** The blocking card to open now, or `null`. */
  readonly card: CardId | null;
  /** The light hint for the centered line, or `''`. */
  readonly hint: string;
  /** The light hint for the line beside the noise bar, or `''`. */
  readonly noiseHint: string;
}

export const CONTROLS_HINT = 'W A S D to move. Q and E or the mouse to turn. Space to clap.';
export const NOISE_HINT = 'This bar is your noise. Clapping and running fill it. Wraiths hear it. Stand still and it falls.';
export const WAVE_HINT = 'Sound waves at the screen edge point to a wraith. Clearer and thicker means closer.';

export const CARD_TEXT: Readonly<Record<CardId, { readonly title: string; readonly body: string }>> = {
  wake: {
    title: 'Something woke',
    body: 'A wraith woke. It cannot see you, it only hears. Hold C to sneak or Shift to run.',
  },
};

/** True while a timed hint is on: started (`seconds` is a number), not over, and not shown in full before. */
const timedHintOn = (seconds: number | null, length: number, done: boolean): boolean =>
  !done && seconds !== null && seconds < length;

/**
 * One guide step. Returns no card and no hints when the guide is done, outside level 1, or when the
 * attempt has ended. Otherwise returns the light hints for this frame and the wake card once, when the
 * key is taken. A timed hint that has run its full time is recorded in the state and never returns.
 * Never mutates its arguments.
 */
export function guideStep(state: GuideState, obs: GuideObservation): GuideResult {
  if (obs.done || obs.levelIndex !== 0 || obs.outcome !== 'playing') {
    return { state, card: null, hint: '', noiseHint: '' };
  }
  const noiseOn = timedHintOn(obs.noiseRaisedSeconds, GUIDE_NOISE_HINT_SECONDS, state.noiseHintDone);
  const waveOn = timedHintOn(obs.waveSeenSeconds, GUIDE_WAVE_HINT_SECONDS, state.waveHintDone);
  const learnedControls = obs.clapped && obs.movedMeters >= GUIDE_MOVED_METERS;
  // The wave hint outranks the controls line, which the player has long since stopped needing.
  const hint = waveOn ? WAVE_HINT : obs.playSeconds >= GUIDE_HINT_DELAY_SECONDS && !learnedControls ? CONTROLS_HINT : '';
  const noiseHint = noiseOn ? NOISE_HINT : '';

  const noiseHintDone = state.noiseHintDone || (obs.noiseRaisedSeconds !== null && obs.noiseRaisedSeconds >= GUIDE_NOISE_HINT_SECONDS);
  const waveHintDone = state.waveHintDone || (obs.waveSeenSeconds !== null && obs.waveSeenSeconds >= GUIDE_WAVE_HINT_SECONDS);
  const card: CardId | null = obs.keyTakenNow && !state.shown.has('wake') ? 'wake' : null;
  const changed = card !== null || noiseHintDone !== state.noiseHintDone || waveHintDone !== state.waveHintDone;
  if (!changed) return { state, card, hint, noiseHint };
  const shown = card === null ? state.shown : new Set([...state.shown, card]);
  return { state: { shown, noiseHintDone, waveHintDone }, card, hint, noiseHint };
}
