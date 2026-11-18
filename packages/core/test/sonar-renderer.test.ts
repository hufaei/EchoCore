import { describe, expect, test } from 'vitest';
import { createSonarRenderer } from '../src/sonar-renderer.js';
import type { SonarRendererOptions } from '../src/sonar-renderer.js';
import type { ProbeResult, RayHit } from '../src/probe.js';

// Node has no canvas; options are checked before the canvas is touched, so the options tests run without mocks.
// Drawing and the frame loop are covered by the canvas manual checklist in the core-sdk design.
// The default pulseSpeed (1 / DEFAULT_TUNING.delayPerMeter) is only observable through drawing,
// so it is not tested here: that would need a recording Canvas 2D and animation-frame fake.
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

// A non-finite hit distance gives a pulse that never ends, so the pulse list would grow without bound (R9.7).
describe('SonarRenderer.pulse', () => {
  // pulse() never draws, so a context with no methods is enough; it is only needed to create the renderer.
  const canvas = { width: 0, height: 0, getContext: () => ({}) } as unknown as HTMLCanvasElement;
  const hit = (distance: number): RayHit => ({ wallId: 'w', point: { x: 1, y: 0 }, distance, normal: { x: -1, y: 0 } });
  const result = (origin: { x: number; y: number }, ...hits: (RayHit | null)[]): ProbeResult => ({
    origin,
    rays: hits.map((h) => ({ angle: 0, hit: h, segments: [] })),
  });

  test.each<[string, ProbeResult, RegExp]>([
    ['a NaN origin', result({ x: Number.NaN, y: 0 }, hit(1)), /result\.origin/],
    ['an infinite origin', result({ x: 0, y: Number.POSITIVE_INFINITY }), /result\.origin/],
    ['an infinite hit distance', result({ x: 0, y: 0 }, hit(1), null, hit(Number.POSITIVE_INFINITY)), /rays\[2\]\.hit\.distance/],
    ['a NaN hit distance', result({ x: 0, y: 0 }, hit(Number.NaN)), /rays\[0\]\.hit\.distance/],
    ['a negative hit distance', result({ x: 0, y: 0 }, hit(-1)), /rays\[0\]\.hit\.distance/],
  ])('rejects %s with a RangeError naming the field', (_name, bad, field) => {
    const renderer = createSonarRenderer(canvas);
    expect(() => renderer.pulse(bad)).toThrow(RangeError);
    expect(() => renderer.pulse(bad)).toThrow(field);
  });

  test('accepts hits at distance 0 and rays that miss', () => {
    const renderer = createSonarRenderer(canvas);
    expect(() => renderer.pulse(result({ x: 0, y: 0 }, hit(0), null, hit(3)))).not.toThrow();
  });
});
