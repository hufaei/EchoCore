import fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { spatialize } from '@jltnoorg/echocore';
import { describeBearing } from '../src/words.js';
import { bearingArb, boundsArb, listenerIn, pointDistanceArb } from './arbitraries.js';

// sonar-sight Property 1: bearing words agree with the pan
describe('sonar-sight Property 1: bearing words agree with the pan', () => {
  test('side words match the pan sign, and ahead and behind match their bands exactly', () => {
    fc.assert(
      fc.property(boundsArb.chain(listenerIn), pointDistanceArb, bearingArb, (listener, d, beta) => {
        const angle = listener.heading + beta;
        const point = { x: listener.position.x + d * Math.cos(angle), y: listener.position.y + d * Math.sin(angle) };
        // The bearing spatialize returns is the one whose pan the audio plays, so no tolerance is needed.
        const cue = spatialize(listener, point, 0);
        const word = describeBearing(cue.bearing);
        const a = Math.abs(cue.bearing);
        if (word.includes('left')) expect(cue.pan, `${word} at bearing ${cue.bearing}`).toBeLessThan(0);
        if (word.includes('right')) expect(cue.pan, `${word} at bearing ${cue.bearing}`).toBeGreaterThan(0);
        expect(word === 'ahead', `${word} at bearing ${cue.bearing}`).toBe(a <= Math.PI / 12);
        expect(word === 'behind', `${word} at bearing ${cue.bearing}`).toBe(a >= (11 * Math.PI) / 12);
      }),
    );
  });
});
