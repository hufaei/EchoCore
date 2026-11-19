import { hitOpacity, normalizeAngle, revealTime, worldToScreen } from '@jltnoorg/echocore';
import type { Listener } from '@jltnoorg/echocore';
import type { Building, Landmark } from './building.js';
import {
  PIXELS_PER_METER_CSS,
  PULSE_SPEED,
  REMEMBERED_OPACITY,
  REVEAL_FADE_SECONDS,
  REVEAL_HOLD_SECONDS,
  SONAR_COLOR,
} from './config.js';

// Overlay sizes, in CSS pixels; drawing multiplies them by the device pixel ratio.
const BEACON_DOT_RADIUS = 5;
const BEACON_RING_RADIUS = 8;
const RING_WIDTH = 1.5;
const SILENT_RADIUS = 4;
const LABEL_GAP = 8;
const FONT_SIZE = 12;
const LISTENER_SIZE = 12;
const NORTH_INSET = 16;

/** Keeps both explorer canvases at their CSS size times the device pixel ratio. */
export interface CanvasSizer {
  /** The current device pixel ratio. */
  readonly dpr: () => number;
  /** Stops watching size and ratio changes. */
  dispose(): void;
}

/**
 * Sizes `canvases` to `Math.round(clientSize * devicePixelRatio)` now and after every change.
 *
 * A `ResizeObserver` on `explorer` catches box changes (including browser zoom). A window moved
 * to a screen with another ratio keeps its CSS size, so a `(resolution: <dpr>dppx)` media query,
 * re-armed after each change, catches that case. `onResize` runs after each later sizing (not the
 * first one, done before this returns), with `dprChanged` true when the ratio differs from the last
 * sizing, so the caller recreates the sonar renderer with `pixelsPerMeter = 24 * dpr`.
 */
export function createCanvasSizer(
  explorer: HTMLElement,
  canvases: readonly HTMLCanvasElement[],
  onResize: (dpr: number, dprChanged: boolean) => void,
): CanvasSizer {
  let dpr = window.devicePixelRatio;
  let media: MediaQueryList | null = null;

  function resize(): void {
    for (const canvas of canvases) {
      const width = Math.round(canvas.clientWidth * dpr);
      const height = Math.round(canvas.clientHeight * dpr);
      // Assigning a size clears the canvas, so only assign a real change.
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
    }
  }

  function watchRatio(): void {
    media?.removeEventListener('change', sync);
    media = window.matchMedia(`(resolution: ${dpr}dppx)`);
    media.addEventListener('change', sync);
  }

  function sync(): void {
    const next = window.devicePixelRatio;
    const dprChanged = next !== dpr;
    dpr = next;
    if (dprChanged) watchRatio();
    resize();
    onResize(dpr, dprChanged);
  }

  resize();
  watchRatio();
  const observer = new ResizeObserver(sync);
  observer.observe(explorer);

  return {
    dpr: () => dpr,
    dispose() {
      observer.disconnect();
      media?.removeEventListener('change', sync);
      media = null;
    },
  };
}

/** Landmark markers, the listener, and the north indicator, drawn above the sonar canvas. */
export interface Overlay {
  /**
   * Reveals a landmark when the pulse ring reaches it. A landmark revealed again restarts its
   * hold and fade, and stays remembered.
   *
   * @param landmarkIndex - `Landmark.index` in the current building.
   * @param pulseAtSeconds - Time `sonar.pulse` was called for this reveal, in seconds.
   * @param distanceMeters - Distance from the listener to the landmark, in meters.
   */
  reveal(landmarkIndex: number, pulseAtSeconds: number, distanceMeters: number): void;
  /** Forgets every reveal and remembered marker; call on a building load. */
  clear(): void;
  /**
   * Clears the canvas and draws the frame at `nowSeconds` in device pixels.
   *
   * @param pixelsPerMeter - The sonar renderer's scale, `24 * dpr` device pixels per meter.
   */
  draw(nowSeconds: number, building: Building, listener: Listener, pixelsPerMeter: number): void;
}

interface RevealState {
  revealAt: number;
  /** The reveal replaced by a newer one, kept so its fade continues until the new reveal. */
  previousRevealAt: number | null;
  remembered: boolean;
}

/**
 * Creates the overlay for `canvas`. `reducedMotion` must be the value passed to the sonar
 * renderer, so markers fade with its hits (halved fade under reduced motion).
 *
 * @throws Error when the canvas has no 2D context.
 */
export function createOverlay(canvas: HTMLCanvasElement, options: { readonly reducedMotion: boolean }): Overlay {
  const context = canvas.getContext('2d');
  if (context === null) throw new Error('createOverlay could not get a 2D context from the canvas');
  const ctx: CanvasRenderingContext2D = context;
  const fade = options.reducedMotion ? REVEAL_FADE_SECONDS / 2 : REVEAL_FADE_SECONDS;
  // Read once from style.css so the tokens stay the single source of truth.
  const tokens = getComputedStyle(document.documentElement);
  const textColor = tokens.getPropertyValue('--text').trim();
  const mutedColor = tokens.getPropertyValue('--muted').trim();
  const monoFont = tokens.getPropertyValue('--mono').trim();
  const reveals = new Map<number, RevealState>();

  function alphaOf(state: RevealState, now: number): number {
    if (now >= state.revealAt) state.remembered = true;
    const previous =
      state.previousRevealAt === null ? 0 : hitOpacity(now, state.previousRevealAt, REVEAL_HOLD_SECONDS, fade);
    return Math.max(
      hitOpacity(now, state.revealAt, REVEAL_HOLD_SECONDS, fade),
      previous,
      state.remembered ? REMEMBERED_OPACITY : 0,
    );
  }

  function drawMarker(landmark: Landmark, x: number, y: number, scale: number): void {
    let outer: number;
    if (landmark.kind !== null) {
      ctx.fillStyle = SONAR_COLOR;
      ctx.strokeStyle = SONAR_COLOR;
      ctx.beginPath();
      ctx.arc(x, y, BEACON_DOT_RADIUS * scale, 0, 2 * Math.PI);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x, y, BEACON_RING_RADIUS * scale, 0, 2 * Math.PI);
      ctx.stroke();
      outer = BEACON_RING_RADIUS;
    } else {
      ctx.strokeStyle = textColor;
      ctx.beginPath();
      ctx.arc(x, y, SILENT_RADIUS * scale, 0, 2 * Math.PI);
      ctx.stroke();
      outer = SILENT_RADIUS;
    }
    ctx.fillStyle = mutedColor;
    ctx.textAlign = 'left';
    ctx.fillText(landmark.name, x + (outer + RING_WIDTH / 2 + LABEL_GAP) * scale, y);
  }

  function drawListener(cx: number, cy: number, scale: number): void {
    const half = (LISTENER_SIZE / 2) * scale;
    ctx.fillStyle = SONAR_COLOR;
    ctx.beginPath();
    ctx.moveTo(cx, cy - half);
    ctx.lineTo(cx + half, cy + half);
    ctx.lineTo(cx - half, cy + half);
    ctx.closePath();
    ctx.fill();
  }

  function drawNorth(heading: number, width: number, height: number, scale: number): void {
    const bearing = normalizeAngle(-Math.PI / 2 - heading);
    // Same screen direction as the core's edge cues: positive bearing is right, ahead is up.
    const dx = Math.sin(bearing);
    const dy = -Math.cos(bearing);
    const inset = NORTH_INSET * scale;
    // A zero component gives an Infinity reach for that border, so `min` picks the other one.
    const reach = Math.max(0, Math.min((width / 2 - inset) / Math.abs(dx), (height / 2 - inset) / Math.abs(dy)));
    ctx.fillStyle = textColor;
    ctx.textAlign = 'center';
    ctx.fillText('N', width / 2 + dx * reach, height / 2 + dy * reach);
  }

  return {
    reveal(landmarkIndex, pulseAtSeconds, distanceMeters) {
      const revealAt = revealTime(pulseAtSeconds, distanceMeters, PULSE_SPEED);
      const old = reveals.get(landmarkIndex);
      reveals.set(landmarkIndex, {
        revealAt,
        previousRevealAt: old?.revealAt ?? null,
        // The pulse time is "now" for the caller, so an earlier reveal already reached counts.
        remembered: old !== undefined && (old.remembered || pulseAtSeconds >= old.revealAt),
      });
    },
    clear() {
      reveals.clear();
    },
    draw(nowSeconds, building, listener, pixelsPerMeter) {
      const width = canvas.width;
      const height = canvas.height;
      ctx.clearRect(0, 0, width, height);
      if (width === 0 || height === 0) return;
      const scale = pixelsPerMeter / PIXELS_PER_METER_CSS;
      ctx.lineWidth = RING_WIDTH * scale;
      ctx.font = `${FONT_SIZE * scale}px ${monoFont}`;
      ctx.textBaseline = 'middle';

      for (const landmark of building.landmarks) {
        const state = reveals.get(landmark.index);
        if (state === undefined) continue;
        const alpha = alphaOf(state, nowSeconds);
        if (alpha <= 0) continue;
        const point = worldToScreen(listener, landmark.position, width, height, pixelsPerMeter);
        ctx.globalAlpha = alpha;
        drawMarker(landmark, point.x, point.y, scale);
      }
      ctx.globalAlpha = 1;
      drawListener(width / 2, height / 2, scale);
      drawNorth(listener.heading, width, height, scale);
    },
  };
}
