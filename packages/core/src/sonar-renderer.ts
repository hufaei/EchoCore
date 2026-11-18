/**
 * Canvas adapter: draws sonar pulses, the wall outlines they reveal, and direction cues.
 *
 * Timing comes from `sonar-schedule.ts` and placement from `view.ts`, so this module does no
 * math beyond unit conversion (meters to pixels, seconds to milliseconds).
 *
 * @packageDocumentation
 */
import { assertFinitePoint, assertListener } from './geometry.js';
import type { ProbeResult, RayHit } from './probe.js';
import type { Listener, Vec2 } from './scene.js';
import {
  hitOpacity,
  pulseEndTime,
  raysCloseCircle,
  revealTime,
  ringOpacity,
  ringRadius,
  trailPairs,
} from './sonar-schedule.js';
import { DEFAULT_TUNING } from './spatial.js';
import { edgeCueAngle, edgeCuePoint, worldToScreen } from './view.js';

/** Options for {@link createSonarRenderer}. */
export interface SonarRendererOptions {
  /** Drawing scale, in pixels per meter, finite and `> 0`. Default 20. */
  readonly pixelsPerMeter?: number;
  /**
   * Ring growth speed, in meters per second, finite and `> 0`.
   * Default `1 / DEFAULT_TUNING.delayPerMeter` (about 33.3), so a hit at distance `d` is revealed
   * after `d * delayPerMeter` seconds, in step with the echo delay `spatialize` gives it.
   * With a custom tuning, pass `1 / tuning.delayPerMeter` (when `delayPerMeter > 0`) to stay in
   * step. Echo delay is capped at `maxDelaySeconds` and the reveal is not, so hits beyond
   * `maxDelaySeconds / delayPerMeter` meters (40 m by default) are revealed after their echoes.
   */
  readonly pulseSpeed?: number;
  /** Time a revealed hit stays at full opacity, in seconds, finite and `>= 0`. Default 0.3. */
  readonly holdSeconds?: number;
  /** Time a hit takes to fade to zero after the hold, in seconds, finite and `>= 0`. Default 1.2. */
  readonly fadeSeconds?: number;
  /** CSS color for rings, hits, trails, and cues without their own color. Default `"#00e5ff"`. */
  readonly color?: string;
  /**
   * Skip the ring and halve `fadeSeconds`; hits still appear at their reveal time.
   * Default: whether `matchMedia("(prefers-reduced-motion: reduce)")` matches when the renderer
   * is created, or `false` where `matchMedia` is unavailable.
   */
  readonly reducedMotion?: boolean;
}

/** An arc drawn on the canvas edge, pointing toward something the listener should notice. */
export interface DirectionCue {
  /** Relative bearing, in radians, finite; `0` is ahead (up) and positive is to the right. */
  readonly bearing: number;
  /** Opacity of the arc, as alpha in `[0, 1]`. */
  readonly strength: number;
  /** CSS color of the arc. Default: the renderer color. */
  readonly color?: string;
}

/**
 * Draws sonar pulses on a canvas, in a view centered on the listener with its heading up.
 * Every method is a no-op after {@link SonarRenderer.dispose}.
 */
export interface SonarRenderer {
  /**
   * Centers the view on `listener` (meters) and turns it so its heading (radians) points up.
   * Nothing is drawn before the first call. Earlier pulses stay where they are in the world.
   *
   * @throws RangeError when `listener.position` or `listener.heading` is not finite; the view is unchanged then.
   */
  setView(listener: Listener): void;
  /**
   * Starts a pulse from `result.origin` now (`performance.now() / 1000`, seconds).
   * Each first hit appears when the ring reaches it and then fades; bounced segments are not drawn.
   * The pulse is dropped once its farthest first hit has faded. When no ray hit a wall, the
   * pulse lasts until the ring has passed the canvas half-diagonal, measured when the pulse starts.
   *
   * @throws RangeError when `result.origin` is not finite or a first hit's `distance` is not a
   *   finite number `>= 0` meters; no pulse is added then.
   */
  pulse(result: ProbeResult): void;
  /**
   * Replaces the direction cues. The array and its cues are copied.
   *
   * @throws RangeError when a cue's `bearing` is not finite or its `strength` is not in `[0, 1]`;
   *   the previous cues stay then.
   */
  setDirectionCues(cues: readonly DirectionCue[]): void;
  /** Draws on every animation frame until {@link SonarRenderer.stop}. A second call while running does nothing. */
  start(): void;
  /**
   * Cancels the pending animation frame. The last drawn frame stays visible on the canvas, and
   * pulses and cues are kept.
   */
  stop(): void;
  /** Stops, clears every pulse and cue, and clears the canvas. Later calls to any method do nothing. */
  dispose(): void;
}

interface Pulse {
  /** Start time, in seconds. */
  readonly t0: number;
  /** Time after which the pulse draws nothing, in seconds. */
  readonly end: number;
  /** Ring center, in meters. */
  readonly origin: Vec2;
  /** First hit of each ray, in ray order. */
  readonly hits: readonly (RayHit | null)[];
  /** Hit index pairs joined by a wall trail, from `trailPairs`; both hits are non-null. */
  readonly trails: readonly [number, number][];
}

/** Line widths and the dot radius, in pixels. */
const RING_WIDTH = 1;
const TRAIL_WIDTH = 2;
const DOT_RADIUS = 2;
const CUE_RADIUS = 28;
const CUE_WIDTH = 4;

function assertPositive(value: number, name: string): void {
  if (!(Number.isFinite(value) && value > 0)) {
    throw new RangeError(`createSonarRenderer expects options.${name} to be a finite number > 0, got ${value}`);
  }
}

function assertNonNegative(value: number, name: string): void {
  if (!(Number.isFinite(value) && value >= 0)) {
    throw new RangeError(`createSonarRenderer expects options.${name} to be a finite number >= 0, got ${value}`);
  }
}

function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Creates a sonar renderer that draws on `canvas` with a Canvas 2D context.
 *
 * Each frame clears the canvas to transparent (the page styles the background) and draws in the
 * canvas's current pixel size; the app owns sizing and device pixel ratio. A frame with a zero
 * width or height draws nothing. Frames run only between {@link SonarRenderer.start} and
 * {@link SonarRenderer.stop}.
 *
 * @throws RangeError when `pixelsPerMeter` or `pulseSpeed` is not finite and `> 0`, or
 *   `holdSeconds` or `fadeSeconds` is not finite and `>= 0`. Options are checked before the canvas is touched.
 * @throws Error when the canvas has no 2D context.
 */
export function createSonarRenderer(canvas: HTMLCanvasElement, options: SonarRendererOptions = {}): SonarRenderer {
  const {
    pixelsPerMeter = 20,
    pulseSpeed = 1 / DEFAULT_TUNING.delayPerMeter,
    holdSeconds = 0.3,
    fadeSeconds = 1.2,
    color = '#00e5ff',
  } = options;
  assertPositive(pixelsPerMeter, 'pixelsPerMeter');
  assertPositive(pulseSpeed, 'pulseSpeed');
  assertNonNegative(holdSeconds, 'holdSeconds');
  assertNonNegative(fadeSeconds, 'fadeSeconds');
  const context = canvas.getContext('2d');
  if (context === null) throw new Error('createSonarRenderer could not get a 2D context from the canvas');
  // Typed without null, because the hoisted helpers below do not see the narrowing above.
  const ctx: CanvasRenderingContext2D = context;
  const reducedMotion = options.reducedMotion ?? prefersReducedMotion();
  const fade = reducedMotion ? fadeSeconds / 2 : fadeSeconds;

  let view: Listener | null = null;
  let pulses: Pulse[] = [];
  let cues: DirectionCue[] = [];
  let frameId: number | null = null;
  let disposed = false;

  /** Drops finished pulses in place, so memory stays bounded even while stopped. */
  function prune(t: number): void {
    let kept = 0;
    for (const p of pulses) if (t < p.end) pulses[kept++] = p;
    pulses.length = kept;
  }

  function drawPulse(listener: Listener, p: Pulse, t: number, w: number, h: number): void {
    if (!reducedMotion) {
      const radius = ringRadius(t, p.t0, pulseSpeed) * pixelsPerMeter;
      const alpha = ringOpacity(t, p.t0, p.end);
      if (radius > 0 && alpha > 0) {
        const center = worldToScreen(listener, p.origin, w, h, pixelsPerMeter);
        ctx.globalAlpha = alpha;
        ctx.lineWidth = RING_WIDTH;
        ctx.beginPath();
        ctx.arc(center.x, center.y, radius, 0, 2 * Math.PI);
        ctx.stroke();
      }
    }

    const opacityOf = (hit: RayHit) => hitOpacity(t, revealTime(p.t0, hit.distance, pulseSpeed), holdSeconds, fade);

    for (const hit of p.hits) {
      if (hit === null) continue;
      const opacity = opacityOf(hit);
      if (opacity <= 0) continue;
      const s = worldToScreen(listener, hit.point, w, h, pixelsPerMeter);
      ctx.globalAlpha = opacity;
      ctx.beginPath();
      ctx.arc(s.x, s.y, DOT_RADIUS, 0, 2 * Math.PI);
      ctx.fill();
    }

    ctx.lineWidth = TRAIL_WIDTH;
    for (const [i, j] of p.trails) {
      const a = p.hits[i]!;
      const b = p.hits[j]!;
      const alpha = Math.min(opacityOf(a), opacityOf(b));
      if (alpha <= 0) continue;
      const sa = worldToScreen(listener, a.point, w, h, pixelsPerMeter);
      const sb = worldToScreen(listener, b.point, w, h, pixelsPerMeter);
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.moveTo(sa.x, sa.y);
      ctx.lineTo(sb.x, sb.y);
      ctx.stroke();
    }
  }

  function drawCues(w: number, h: number): void {
    ctx.lineWidth = CUE_WIDTH;
    for (const cue of cues) {
      if (cue.strength <= 0) continue;
      const e = edgeCuePoint(cue.bearing, w, h);
      const outward = edgeCueAngle(cue.bearing);
      ctx.globalAlpha = cue.strength;
      ctx.strokeStyle = cue.color ?? color;
      ctx.beginPath();
      // The inward half circle, so the arc bulges into the canvas.
      ctx.arc(e.x, e.y, CUE_RADIUS, outward + Math.PI / 2, outward + (3 * Math.PI) / 2);
      ctx.stroke();
    }
  }

  function draw(t: number): void {
    prune(t);
    const w = canvas.width;
    const h = canvas.height;
    if (w === 0 || h === 0) return;
    ctx.clearRect(0, 0, w, h);
    if (view === null) return;
    ctx.save();
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    for (const p of pulses) drawPulse(view, p, t, w, h);
    drawCues(w, h);
    ctx.restore();
  }

  function frame(timeMs: number): void {
    // Cleared first, so a draw that throws does not leave a stale id that makes start() a no-op.
    frameId = null;
    // The frame timestamp shares performance.now()'s clock, so pulse times compare directly.
    draw(timeMs / 1000);
    frameId = requestAnimationFrame(frame);
  }

  function cancelFrame(): void {
    if (frameId !== null) cancelAnimationFrame(frameId);
    frameId = null;
  }

  return {
    setView(listener) {
      if (disposed) return;
      assertListener(listener);
      view = { position: { x: listener.position.x, y: listener.position.y }, heading: listener.heading };
    },

    pulse(result) {
      if (disposed) return;
      assertFinitePoint(result.origin, 'result.origin');
      result.rays.forEach(({ hit }, i) => {
        if (hit !== null && !(Number.isFinite(hit.distance) && hit.distance >= 0)) {
          throw new RangeError(`result.rays[${i}].hit.distance must be a finite number >= 0 meters, got ${hit.distance}`);
        }
      });
      const t0 = performance.now() / 1000;
      prune(t0);
      const hits = result.rays.map((ray) => ray.hit);
      let maxDistance = -1;
      for (const hit of hits) if (hit !== null && hit.distance > maxDistance) maxDistance = hit.distance;
      if (maxDistance < 0) maxDistance = Math.hypot(canvas.width, canvas.height) / 2 / pixelsPerMeter;
      pulses.push({
        t0,
        end: pulseEndTime(t0, maxDistance, pulseSpeed, holdSeconds, fade),
        origin: { x: result.origin.x, y: result.origin.y },
        hits,
        trails: trailPairs(
          hits.map((hit) => (hit === null ? null : hit.wallId)),
          raysCloseCircle(result.rays),
        ),
      });
    },

    setDirectionCues(next) {
      if (disposed) return;
      next.forEach((cue, i) => {
        if (!Number.isFinite(cue.bearing)) {
          throw new RangeError(`cues[${i}].bearing must be a finite angle in radians, got ${cue.bearing}`);
        }
        if (!(cue.strength >= 0 && cue.strength <= 1)) {
          throw new RangeError(`cues[${i}].strength must be an alpha in [0, 1], got ${cue.strength}`);
        }
      });
      cues = next.map(({ bearing, strength, color: cueColor }) =>
        cueColor === undefined ? { bearing, strength } : { bearing, strength, color: cueColor },
      );
    },

    start() {
      if (disposed || frameId !== null) return;
      frameId = requestAnimationFrame(frame);
    },

    stop() {
      if (!disposed) cancelFrame();
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      cancelFrame();
      pulses = [];
      cues = [];
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    },
  };
}
