import { describe, expect, test } from 'vitest';
import { edgeCueAngle, edgeCuePoint, worldToScreen } from '../src/view.js';
import type { Listener, Vec2 } from '../src/index.js';

const p = (x: number, y: number): Vec2 => ({ x, y });

// A non-square canvas, so a mix-up between width and height shows.
const WIDTH = 800;
const HEIGHT = 600;
const CX = WIDTH / 2;
const CY = HEIGHT / 2;
const PPM = 20; // pixels per meter

// World y grows south, so north is heading -PI / 2.
const NORTH = -Math.PI / 2;

describe('worldToScreen', () => {
  const listener: Listener = { position: p(10, 10), heading: NORTH };

  test('the listener is drawn at the canvas center', () => {
    const s = worldToScreen(listener, listener.position, WIDTH, HEIGHT, PPM);
    expect(s.x).toBeCloseTo(CX, 9);
    expect(s.y).toBeCloseTo(CY, 9);
  });

  test('facing north, a point 5 m ahead is 100 px above the center', () => {
    const s = worldToScreen(listener, p(10, 5), WIDTH, HEIGHT, PPM);
    expect(s.x).toBeCloseTo(CX, 9);
    expect(s.y).toBeCloseTo(CY - 100, 9);
  });

  test('facing north, a point 3 m east (positive bearing) is 60 px right of the center', () => {
    const s = worldToScreen(listener, p(13, 10), WIDTH, HEIGHT, PPM);
    expect(s.x).toBeCloseTo(CX + 60, 9);
    expect(s.y).toBeCloseTo(CY, 9);
  });

  // For any heading, a point at relative bearing b and distance d sits d * PPM pixels from the
  // center in the screen direction (sin b, -cos b): ahead is up and positive bearing is right.
  test.each([
    [0.7, 0], // ahead
    [0.7, Math.PI / 2], // right
    [0.7, -Math.PI / 2], // left
    [0.7, Math.PI], // behind
    [2.5, Math.PI / 3], // ahead-right
    [-2, -2.4], // behind-left
  ])('heading %s rad, bearing %s rad: the point lands in the bearing direction on screen', (heading, bearing) => {
    const d = 4;
    const origin = p(30, 12);
    const point = p(origin.x + d * Math.cos(heading + bearing), origin.y + d * Math.sin(heading + bearing));
    const s = worldToScreen({ position: origin, heading }, point, WIDTH, HEIGHT, PPM);
    expect(s.x).toBeCloseTo(CX + d * PPM * Math.sin(bearing), 9);
    expect(s.y).toBeCloseTo(CY - d * PPM * Math.cos(bearing), 9);
  });
});

describe('edgeCuePoint', () => {
  test.each([
    { name: '0 (ahead) is the top border center', bearing: 0, width: WIDTH, height: HEIGHT, x: CX, y: 0 },
    { name: 'PI / 2 (right) is the right border center', bearing: Math.PI / 2, width: WIDTH, height: HEIGHT, x: WIDTH, y: CY },
    { name: 'PI (behind) is the bottom border center', bearing: Math.PI, width: WIDTH, height: HEIGHT, x: CX, y: HEIGHT },
    { name: '-PI / 2 (left) is the left border center', bearing: -Math.PI / 2, width: WIDTH, height: HEIGHT, x: 0, y: CY },
    // On 800 x 200, direction (0.707, -0.707) from the center (400, 100) reaches the top border
    // (100 px up) before the right border (400 px across), so the cue is at (500, 0).
    { name: 'PI / 4 on a wide canvas lands on the top border', bearing: Math.PI / 4, width: 800, height: 200, x: 500, y: 0 },
    // From the center of 400 x 200, the top-right corner is (200, -100) away: sin b : -cos b = 2 : -1.
    { name: 'toward a corner lands on that corner', bearing: Math.atan2(2, 1), width: 400, height: 200, x: 400, y: 0 },
  ])('bearing $name', ({ bearing, width, height, x, y }) => {
    const cue = edgeCuePoint(bearing, width, height);
    expect(cue.x).toBeCloseTo(x, 9);
    expect(cue.y).toBeCloseTo(y, 9);
  });
});
describe('edgeCueAngle', () => {
  // The cue arc must bulge inward from the border point edgeCuePoint picks, so its canvas angle
  // must point the same way as that point's screen direction (sin b, -cos b).
  test.each([0, Math.PI / 2, Math.PI, -Math.PI / 2, 0.6, -2.4])('bearing %s rad points along the screen direction', (bearing) => {
    const a = edgeCueAngle(bearing);
    expect(Math.cos(a)).toBeCloseTo(Math.sin(bearing), 12);
    expect(Math.sin(a)).toBeCloseTo(-Math.cos(bearing), 12);
  });
});
