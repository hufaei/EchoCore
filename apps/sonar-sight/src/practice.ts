import { relativeBearing } from '@jltnoorg/echocore';
import type { Listener } from '@jltnoorg/echocore';
import type { Building } from './building.js';
import { PRACTICE_MIN_DISTANCE_METERS, PRACTICE_PASS_RADIANS, PRACTICE_ROUNDS } from './config.js';
import type { Command } from './keymap.js';
import { createRng } from './rng.js';
import { plural } from './text.js';
import { landmarkPhrase } from './where-am-i.js';

/** One answered question. */
export interface Answer {
  /** `Landmark.index` of the place that was asked about. */
  readonly landmarkIndex: number;
  /** Absolute bearing from the facing to the place, in radians in `[0, PI]`. */
  readonly errorRadians: number;
  /** True when `errorRadians` is at most `PRACTICE_PASS_RADIANS`. */
  readonly correct: boolean;
}

/** A pointing test: the questions in order and the answers given so far. */
export interface Practice {
  /** `Landmark.index` values, in question order. */
  readonly targets: readonly number[];
  readonly answers: readonly Answer[];
}

/**
 * Starts a practice.
 *
 * @param seed - Drives the shuffle; the same seed and building give the same questions.
 * @returns `null` when fewer than 2 places are at least `PRACTICE_MIN_DISTANCE_METERS` from the listener.
 */
export function startPractice(building: Building, listener: Listener, seed: number): Practice | null {
  const { x, y } = listener.position;
  const eligible = building.landmarks
    .filter((l) => Math.hypot(l.position.x - x, l.position.y - y) >= PRACTICE_MIN_DISTANCE_METERS)
    .map((l) => l.index);
  if (eligible.length < 2) return null;
  const random = createRng(seed);
  for (let i = eligible.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [eligible[i], eligible[j]] = [eligible[j]!, eligible[i]!];
  }
  return { targets: eligible.slice(0, PRACTICE_ROUNDS), answers: [] };
}

/** The `Landmark.index` of the open question, or `null` when the practice is finished. */
export function currentTarget(practice: Practice): number | null {
  return practice.targets[practice.answers.length] ?? null;
}

/** True when every question has an answer. */
export function isFinished(practice: Practice): boolean {
  return practice.answers.length === practice.targets.length;
}

/**
 * Answers the open question with the listener's current facing.
 *
 * @throws RangeError when the practice is finished.
 */
export function answerPractice(
  practice: Practice,
  building: Building,
  listener: Listener,
): { readonly practice: Practice; readonly answer: Answer } {
  const index = currentTarget(practice);
  if (index === null) throw new RangeError('The practice is finished.');
  const errorRadians = Math.abs(relativeBearing(listener, building.landmarks[index]!.position));
  const answer: Answer = { landmarkIndex: index, errorRadians, correct: errorRadians <= PRACTICE_PASS_RADIANS };
  return { practice: { targets: practice.targets, answers: [...practice.answers, answer] }, answer };
}

/** Correct answers so far, and the number of questions. */
export function practiceScore(practice: Practice): { readonly correct: number; readonly total: number } {
  return { correct: practice.answers.filter((a) => a.correct).length, total: practice.targets.length };
}

/**
 * The refusal list of a running practice: true for `step`, `ping`, `whereAmI`, `beacons`, `place`, and `face`.
 * Turns, `sweep` (it answers), blackout, volume, help, close, and `practice` keep working. A switch with no
 * default, so a new command type fails to compile until it is classified.
 */
export function isRefusedInPractice(command: Command): boolean {
  switch (command.type) {
    case 'step':
    case 'ping':
    case 'whereAmI':
    case 'beacons':
    case 'place':
    case 'face':
      return true;
    case 'turn':
    case 'sweep':
    case 'blackout':
    case 'help':
    case 'volume':
    case 'close':
    case 'practice':
      return false;
  }
  // Reached only if a command type is missing above: `command` is then not `never` and this fails to compile.
  const unreachable: never = command;
  return unreachable;
}
/** The error in whole degrees; the one rounding rule behind every verdict and card line. */
const wholeDegrees = (answer: Answer): number => Math.round((answer.errorRadians * 180) / Math.PI);

const question = (building: Building, practice: Practice, k: number): string =>
  `Question ${k} of ${practice.targets.length}: face the ${building.landmarks[practice.targets[k - 1]!]!.name}.`;

/** The announcement that opens a practice. */
export function startText(practice: Practice, building: Building): string {
  return (
    `Practice started. ${practice.targets.length} questions. ` +
    `Turn with the arrow keys and press Enter to answer. Press P to stop. ${question(building, practice, 1)}`
  );
}

/**
 * The announcement after an answer: the verdict, where the place really is, and the next question or the result.
 *
 * @param listener - The facing the answer was given at.
 */
export function answerText(
  result: { readonly practice: Practice; readonly answer: Answer },
  building: Building,
  listener: Listener,
): string {
  const { practice, answer } = result;
  const degrees = wholeDegrees(answer);
  const off = plural(degrees, 'degree');
  const verdict = degrees === 0 ? 'Spot on.' : answer.correct ? `Correct, off by ${off}.` : `Off by ${off}.`;
  const place = `${landmarkPhrase(building, listener, building.landmarks[answer.landmarkIndex]!)}.`;
  if (!isFinished(practice)) return `${verdict} ${place} ${question(building, practice, practice.answers.length + 1)}`;
  const { correct, total } = practiceScore(practice);
  const missed = practice.answers.filter((a) => !a.correct).map((a) => building.landmarks[a.landmarkIndex]!.name);
  const missedText = missed.length > 0 ? ` Missed: ${missed.join(', ')}.` : '';
  return `${verdict} ${place} Practice finished. ${correct} of ${total} within 45 degrees.${missedText} Press P to practice again.`;
}

/**
 * The text of the Practice card, so the DOM adapter holds no wording.
 *
 * `lines` has one entry per answer, in question order. While the practice is open, `progress` and `question`
 * describe the open question and `summary` is empty; once finished, `progress` and `question` are empty and
 * `summary` holds the score.
 */
export function practiceView(
  practice: Practice,
  building: Building,
): { readonly progress: string; readonly question: string; readonly lines: readonly string[]; readonly summary: string } {
  const name = (index: number): string => building.landmarks[index]!.name;
  const lines = practice.answers.map((a) => {
    const degrees = wholeDegrees(a);
    if (degrees === 0) return `${name(a.landmarkIndex)}: spot on`;
    return `${name(a.landmarkIndex)}: ${a.correct ? 'correct' : 'missed'}, off by ${plural(degrees, 'degree')}`;
  });
  const target = currentTarget(practice);
  if (target !== null) {
    return {
      progress: `Question ${practice.answers.length + 1} of ${practice.targets.length}`,
      question: `Face the ${name(target)}`,
      lines,
      summary: '',
    };
  }
  const { correct, total } = practiceScore(practice);
  return { progress: '', question: '', lines, summary: `${correct} of ${total} within 45 degrees. Press P to practice again.` };
}
