import { describe, expect, test } from 'vitest';
import { createSonarRenderer } from '../src/sonar-renderer.js';
import type { SonarRendererOptions } from '../src/sonar-renderer.js';

// Node has no canvas; options are checked before the canvas is touched, so these run without mocks.
// Drawing and the frame loop are covered by the canvas manual checklist in the core-sdk design.
describe('createSonarRenderer', () => {
  const noCanvas = {} as HTMLCanvasElement;

  test.each<[keyof SonarRendererOptions, number]>([
    ['pixelsPerMeter', 0],
    ['pixelsPerMeter', Number.POSITIVE_INFINITY],
    ['pulseSpeed', -12],
    ['pulseSpeed', Number.NaN],
    ['holdSeconds', -0.1],
    ['fadeSeconds', Number.NaN],
  ])('rejects options.%s = %s with a RangeError naming the option', (name, value) => {
    expect(() => createSonarRenderer(noCanvas, { [name]: value })).toThrow(new RegExp(`options\\.${name}`));
    expect(() => createSonarRenderer(noCanvas, { [name]: value })).toThrow(RangeError);
  });
});
