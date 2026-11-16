const TWO_PI = 2 * Math.PI;

/**
 * Normalizes an angle to the range `(-PI, PI]`.
 *
 * Every angle the core returns goes through this function, so callers can compare
 * angles directly.
 *
 * @param radians - Any finite angle, in radians.
 * @returns The equivalent angle in `(-PI, PI]`, in radians. Never `-0`.
 * @throws RangeError when `radians` is `NaN` or infinite.
 */
export function normalizeAngle(radians: number): number {
  if (!Number.isFinite(radians)) {
    throw new RangeError(`normalizeAngle expects a finite number of radians, got ${radians}`);
  }
  // `%` is exact, and the single correction below is exact by Sterbenz's lemma,
  // so the result differs from the input by a whole number of TWO_PI turns.
  let a = radians % TWO_PI;
  if (a <= -Math.PI) a += TWO_PI;
  else if (a > Math.PI) a -= TWO_PI;
  // Avoid -0 so that callers comparing with Object.is (or checking pan sign) see 0.
  return a === 0 ? 0 : a;
}
