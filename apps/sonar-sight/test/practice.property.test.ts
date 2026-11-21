import fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { normalizeAngle, relativeBearing } from '@jltnoorg/echocore';
import type { Listener } from '@jltnoorg/echocore';
import { answerPractice, currentTarget, isFinished, practiceScore, startPractice } from '../src/practice.js';
import type { Practice } from '../src/practice.js';
import { eligibleLandmarkIndexes, practiceAnswerCaseArb, practiceCaseArb } from './arbitraries.js';

// sonar-sight Property 11: practice questions are fair and reproducible
describe('sonar-sight Property 11: practice questions are fair and reproducible', () => {
  test('null exactly with fewer than 2 places 1 m away; otherwise distinct eligible targets, reproducible per seed', () => {
    fc.assert(
      fc.property(practiceCaseArb, ({ building, listener, seed }) => {
        const eligible = eligibleLandmarkIndexes(building, listener.position);
        const practice = startPractice(building, listener, seed);
        if (eligible.length < 2) {
          expect(practice).toBeNull();
          return;
        }
        if (practice === null) throw new Error(`${eligible.length} eligible places gave no practice`);
        expect(practice.targets).toHaveLength(Math.min(5, eligible.length));
        expect(new Set(practice.targets).size).toBe(practice.targets.length);
        for (const index of practice.targets) expect(eligible, `target ${index}`).toContain(index);
        expect(practice.answers).toEqual([]);
        expect(currentTarget(practice)).toBe(practice.targets[0]);
        expect(startPractice(building, listener, seed)?.targets).toEqual(practice.targets);
      }),
    );
  });
});

// sonar-sight Property 12: a practice answer is correct exactly within 45 degrees
describe('sonar-sight Property 12: a practice answer is correct exactly within 45 degrees', () => {
  test('each answer carries the core bearing error, correct iff at most PI / 4, and the practice ends after the last question', () => {
    fc.assert(
      fc.property(practiceAnswerCaseArb, ({ building, listener, seed, bearings }) => {
        const { position } = listener;
        let practice: Practice | null = startPractice(building, listener, seed);
        if (practice === null) throw new Error('a case with 2 eligible places gave no practice');
        const { targets } = practice;
        let correctCount = 0;
        for (const [k, bearing] of bearings.slice(0, targets.length).entries()) {
          const index = currentTarget(practice);
          expect(index).toBe(targets[k]);
          const target = building.landmarks[index!]!.position;
          // Only the heading changes during a practice; this one puts the target at `bearing` from straight ahead.
          const facing: Listener = { position, heading: normalizeAngle(Math.atan2(target.y - position.y, target.x - position.x) - bearing) };
          const before: Practice = practice;
          const result = answerPractice(before, building, facing);
          const expectedError = Math.abs(relativeBearing(facing, target));
          expect(result.answer.landmarkIndex).toBe(index);
          expect(result.answer.errorRadians).toBe(expectedError);
          expect(expectedError).toBeGreaterThanOrEqual(0);
          expect(expectedError).toBeLessThanOrEqual(Math.PI);
          expect(result.answer.correct, `error ${expectedError}`).toBe(expectedError <= Math.PI / 4);
          expect(result.practice.answers).toEqual([...before.answers, result.answer]);
          expect(result.practice.targets).toEqual(targets);
          if (result.answer.correct) correctCount++;
          expect(practiceScore(result.practice).correct).toBe(correctCount);
          practice = result.practice;
        }
        expect(isFinished(practice)).toBe(true);
        expect(currentTarget(practice)).toBeNull();
        expect(practiceScore(practice)).toEqual({ correct: correctCount, total: targets.length });
        expect(() => answerPractice(practice!, building, listener)).toThrow(RangeError);
      }),
    );
  });
});
