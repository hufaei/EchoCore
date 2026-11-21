import { hitOpacity, normalizeAngle, revealTime, worldToScreen } from '@jltnoorg/echocore';
import type { Listener } from '@jltnoorg/echocore';
import type { Building, Landmark } from './building.js';
import {
  PIN_FADE_SECONDS,
  PIN_HOLD_SECONDS,
  PIXELS_PER_METER_CSS,
  PULSE_SPEED,
  REMEMBERED_OPACITY,
  REVEAL_FADE_SECONDS,
  REVEAL_HOLD_SECONDS,
  SCOPE_BACKGROUND,
  SCOPE_INK,
  SCOPE_KIND_COLORS,
  SCOPE_MUTED,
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
const PIN_RING_RADIUS = 12;
const PIN_RING_WIDTH = 2.5;
const PIN_CHIP_PADDING = 6;
// Used when the stylesheet's --mono is missing or empty, so the canvas never gets an invalid font string.
const MONO_FALLBACK = 'ui-monospace, "Cascadia Mono", Consolas, monospace';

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

/** Landmark markers, pins, the listener, and the north indicator, drawn above the sonar canvas. */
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
  /**
   * Pins a landmark: its marker lights at once and stays remembered (a reveal at distance 0), and
   * a ring and name chip show for PIN_HOLD_SECONDS, then fade over PIN_FADE_SECONDS (halved
   * under reduced motion). A pin ignores walls and is skipped while its landmark, with its ring, is entirely off screen.
   * Pinning a landmark again restarts its timing.
   *
   * @param landmarkIndex - Landmark.index in the current building.
   * @param nowSeconds - Current time, in seconds, on the clock draw receives.
   */
  pin(landmarkIndex: number, nowSeconds: number): void;
  /**
   * Shows or hides every landmark marker, name, and remembered marker. Pins, the listener, and the
   * N indicator always draw. Visible by default; clear does not change it.
   */
  setMarkersVisible(visible: boolean): void;
  /** Forgets every reveal, remembered marker, and pin; call on a building load. */
  clear(): void;
  /** Drops every pin only; reveals, remembered markers, and the markers-visible flag stay. */
  clearPins(): void;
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
  const pinFade = options.reducedMotion ? PIN_FADE_SECONDS / 2 : PIN_FADE_SECONDS;
  const monoFont = getComputedStyle(document.documentElement).getPropertyValue('--mono').trim() || MONO_FALLBACK;
  const reveals = new Map<number, RevealState>();
  /** Start time of each active pin, by landmark index. */
  const pins = new Map<number, number>();
  let markersVisible = true;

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
      // The color matches the kind's badge in the places list; the shape (circle, square, triangle) also
      // names the kind, so it never depends on color alone.
      ctx.fillStyle = SCOPE_KIND_COLORS[landmark.kind];
      ctx.strokeStyle = SCOPE_INK;
      const r = BEACON_DOT_RADIUS * scale;
      ctx.beginPath();
      if (landmark.kind === 'exit') {
        ctx.arc(x, y, r, 0, 2 * Math.PI);
      } else if (landmark.kind === 'escalator') {
        ctx.rect(x - r, y - r, 2 * r, 2 * r);
      } else {
        ctx.moveTo(x, y - r * 1.2);
        ctx.lineTo(x + r * 1.15, y + r * 0.9);
        ctx.lineTo(x - r * 1.15, y + r * 0.9);
        ctx.closePath();
      }
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x, y, BEACON_RING_RADIUS * scale, 0, 2 * Math.PI);
      ctx.stroke();
      outer = BEACON_RING_RADIUS;
    } else {
      ctx.strokeStyle = SCOPE_INK;
      ctx.beginPath();
      ctx.arc(x, y, SILENT_RADIUS * scale, 0, 2 * Math.PI);
      ctx.stroke();
      outer = SILENT_RADIUS;
    }
    ctx.fillStyle = SCOPE_MUTED;
    ctx.textAlign = 'left';
    ctx.fillText(landmark.name, x + (outer + RING_WIDTH / 2 + LABEL_GAP) * scale, y);
  }

  function drawListener(cx: number, cy: number, scale: number): void {
    const half = (LISTENER_SIZE / 2) * scale;
    ctx.fillStyle = SCOPE_INK;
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
    ctx.fillStyle = SCOPE_MUTED;
    ctx.textAlign = 'center';
    ctx.fillText('N', width / 2 + dx * reach, height / 2 + dy * reach);
  }

  function drawPin(name: string, x: number, y: number, scale: number): void {
    ctx.strokeStyle = SCOPE_INK;
    ctx.lineWidth = PIN_RING_WIDTH * scale;
    ctx.beginPath();
    ctx.arc(x, y, PIN_RING_RADIUS * scale, 0, 2 * Math.PI);
    ctx.stroke();
    const padding = PIN_CHIP_PADDING * scale;
    const left = x + (PIN_RING_RADIUS + PIN_RING_WIDTH / 2 + 2) * scale;
    const chipWidth = ctx.measureText(name).width + 2 * padding;
    const chipHeight = (FONT_SIZE + 8) * scale;
    ctx.fillStyle = SCOPE_BACKGROUND;
    ctx.fillRect(left, y - chipHeight / 2, chipWidth, chipHeight);
    ctx.lineWidth = scale;
    ctx.strokeRect(left, y - chipHeight / 2, chipWidth, chipHeight);
    ctx.fillStyle = SCOPE_INK;
    ctx.textAlign = 'left';
    ctx.fillText(name, left + padding, y);
    ctx.lineWidth = RING_WIDTH * scale;
  }

  function reveal(landmarkIndex: number, pulseAtSeconds: number, distanceMeters: number): void {
    const revealAt = revealTime(pulseAtSeconds, distanceMeters, PULSE_SPEED);
    const old = reveals.get(landmarkIndex);
    reveals.set(landmarkIndex, {
      revealAt,
      previousRevealAt: old?.revealAt ?? null,
      // The pulse time is "now" for the caller, so an earlier reveal already reached counts.
      remembered: old !== undefined && (old.remembered || pulseAtSeconds >= old.revealAt),
    });
  }

  return {
    reveal,
    pin(landmarkIndex, nowSeconds) {
      reveal(landmarkIndex, nowSeconds, 0);
      pins.set(landmarkIndex, nowSeconds);
    },
    setMarkersVisible(visible) {
      markersVisible = visible;
    },
    clear() {
      reveals.clear();
      pins.clear();
    },
    clearPins() {
      pins.clear();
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
        const point = worldToScreen(listener, landmark.position, width, height, pixelsPerMeter);
        const state = reveals.get(landmark.index);
        if (markersVisible && state !== undefined) {
          const alpha = alphaOf(state, nowSeconds);
          if (alpha > 0) {
            ctx.globalAlpha = alpha;
            drawMarker(landmark, point.x, point.y, scale);
          }
        }
      }
      // Second pass, so a later landmark's marker never paints over an earlier pin. The ring radius
      // widens the bounds so a ring that still reaches the screen draws; the canvas clips the chip.
      const reach = (PIN_RING_RADIUS + PIN_RING_WIDTH / 2) * scale;
      for (const landmark of building.landmarks) {
        const pinStart = pins.get(landmark.index);
        if (pinStart === undefined) continue;
        const pinAlpha = hitOpacity(nowSeconds, pinStart, PIN_HOLD_SECONDS, pinFade);
        if (pinAlpha <= 0 && nowSeconds >= pinStart) pins.delete(landmark.index);
        const point = worldToScreen(listener, landmark.position, width, height, pixelsPerMeter);
        const visible = point.x >= -reach && point.x <= width + reach && point.y >= -reach && point.y <= height + reach;
        if (pinAlpha <= 0 || !visible) continue;
        ctx.globalAlpha = pinAlpha;
        drawPin(landmark.name, point.x, point.y, scale);
      }
      ctx.globalAlpha = 1;
      drawListener(width / 2, height / 2, scale);
      drawNorth(listener.heading, width, height, scale);
    },
  };
}
