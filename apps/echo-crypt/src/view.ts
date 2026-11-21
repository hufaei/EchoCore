/**
 * View adapter: canvas sizing, the core sonar renderer, and the overlay canvas (markers, outlines,
 * glints, the player, the wraiths' sound ripples at the screen edge, and the hearing overlay).
 * A wraith itself is drawn only by the hearing overlay.
 */
import { createSonarRenderer, hitOpacity, worldToScreen } from '@jltnoorg/echocore';
import type { Listener, SonarRenderer, Vec2 } from '@jltnoorg/echocore';
import { COLOR, PIXELS_PER_METER_CSS, SONAR_FADE_SECONDS, SONAR_HOLD_SECONDS, WRAITH_RADIUS_METERS } from './config';
import type { HearingOverlayModel } from './hearing-overlay';
import { PULSE_SPEED } from './reveal';
import type { ThreatWave } from './threat';
import type { MarkerReveal } from './reveal';

export interface Outline {
  readonly a: Vec2;
  readonly b: Vec2;
  /** Presentation time it starts showing, in seconds. */
  readonly at: number;
}

/** Everything the overlay draws in one frame. */
export interface OverlayFrame {
  readonly listener: Listener;
  readonly now: number;
  readonly markers: readonly MarkerReveal[];
  /** The door outline revealed by the last clap. */
  readonly door: { readonly a: Vec2; readonly b: Vec2; readonly revealAt: number } | null;
  /** A locked-door flash (opacity 1 to 0 over 0.6 s), drawn even when not revealed. */
  readonly doorFlash: Outline | null;
  /** The door opening: the outline shrinks toward `a` over 1.2 s. */
  readonly doorOpening: Outline | null;
  readonly keyGlint: { readonly position: Vec2; readonly at: number } | null;
  readonly scrapes: readonly Outline[];
  /** One entry per wraith in range, drawn as ripples of sound at the screen edge. */
  readonly threats: readonly ThreatWave[];
  readonly hearing: HearingOverlayModel | null;
}

/**
 * One view per level: the renderer has no "clear pulses", so each level start gets a new, started
 * renderer, and leaving a level disposes it.
 */
export interface GameView {
  readonly sonar: SonarRenderer;
  draw(frame: OverlayFrame): void;
  dispose(): void;
}

/** A `#rrggbb` color as a CSS `rgba()` color with the given opacity. */
function withAlpha(hex: string, alpha: number): string {
  const n = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${Math.min(1, Math.max(0, alpha)).toFixed(3)})`;
}

// The ripples a wraith's sound sends toward the player (CSS pixels unless named otherwise). The look is the owner's to tune.
const WAVE_RINGS = 3;
const WAVE_EDGE_MARGIN_PX = 40;
const WAVE_START_RADIUS_PX = 10;
/** How far a ripple travels from its source: short when the wraith is far, long when it is near. */
const WAVE_MIN_REACH_PX = 70;
const WAVE_MAX_REACH_PX = 260;
/** A ripple never travels farther than this share of the way from its source to the player. */
const WAVE_MAX_REACH_SHARE = 0.6;
/** Opacity of the clearest ripple of the farthest wraith that still shows; 1 for a wraith on top of you. */
const WAVE_MIN_CLARITY = 0.22;
const WAVE_MIN_WIDTH_PX = 1.2;
const WAVE_WIDTH_RANGE_PX = 5.5;
/** Half the angle a ripple spans, in radians: narrow when far, wide when near. */
const WAVE_MIN_HALF_ANGLE = 0.5;
const WAVE_MAX_HALF_ANGLE = 0.85;
/** Seconds one ripple takes from birth to gone; a hunting wraith's come twice as fast. */
const WAVE_PERIOD_SECONDS = 1.8;
const WAVE_HUNT_PERIOD_SECONDS = 0.9;
/** The first share of a ripple's life spent fading in, so it never pops. */
const WAVE_FADE_IN_SHARE = 0.12;
/** Where the ripples rest when motion is reduced: the same glyph, standing still. */
const WAVE_STATIC_PHASES = [0.18, 0.5, 0.82] as const;
/** Spread between two wraiths' ripples so they do not beat in lockstep. */
const WAVE_PHASE_SPREAD = 0.37;

const SCRAPE_SECONDS = 0.5;
const FLASH_SECONDS = 0.6;
const GLINT_SECONDS = 0.9;
const DOOR_OPEN_SECONDS = 1.2;

export function createView(sonarCanvas: HTMLCanvasElement, overlayCanvas: HTMLCanvasElement, reducedMotion: boolean): GameView {
  const ctx = overlayCanvas.getContext('2d');
  if (ctx === null) throw new Error('the overlay canvas has no 2D context');
  const overlay: CanvasRenderingContext2D = ctx;
  let dpr = window.devicePixelRatio || 1;
  // The overlay fades like the renderer, which halves its fade under reduced motion.
  const fade = reducedMotion ? SONAR_FADE_SECONDS / 2 : SONAR_FADE_SECONDS;

  const makeSonar = (): SonarRenderer => {
    const sonar = createSonarRenderer(sonarCanvas, {
      pixelsPerMeter: PIXELS_PER_METER_CSS * dpr,
      pulseSpeed: PULSE_SPEED,
      holdSeconds: SONAR_HOLD_SECONDS,
      fadeSeconds: SONAR_FADE_SECONDS,
      color: COLOR.sonar,
      reducedMotion,
    });
    sonar.start();
    return sonar;
  };
  let sonar = makeSonar();
  let lastListener: Listener | null = null;

  const resize = (): void => {
    for (const canvas of [sonarCanvas, overlayCanvas]) {
      canvas.width = Math.round(canvas.clientWidth * dpr);
      canvas.height = Math.round(canvas.clientHeight * dpr);
    }
  };
  const onSizeOrRatio = (): void => {
    const next = window.devicePixelRatio || 1;
    if (next !== dpr) {
      // A new ratio changes pixelsPerMeter, which only a new renderer can take.
      dpr = next;
      sonar.dispose();
      sonar = makeSonar();
      if (lastListener !== null) sonar.setView(lastListener);
      watchRatio();
    }
    resize();
  };
  const observer = new ResizeObserver(onSizeOrRatio);
  observer.observe(sonarCanvas);
  // A ratio change at the same CSS size (another monitor, zoom) fires no resize, so watch it directly.
  let ratioQuery: MediaQueryList | null = null;
  const watchRatio = (): void => {
    ratioQuery?.removeEventListener('change', onSizeOrRatio);
    ratioQuery = matchMedia(`(resolution: ${dpr}dppx)`);
    ratioQuery.addEventListener('change', onSizeOrRatio);
  };
  watchRatio();
  resize();

  const ppm = (): number => PIXELS_PER_METER_CSS * dpr;
  const at = (listener: Listener, p: Vec2) => worldToScreen(listener, p, overlayCanvas.width, overlayCanvas.height, ppm());

  function line(listener: Listener, a: Vec2, b: Vec2, color: string, alpha: number, width: number, dash: readonly number[] = []): void {
    if (alpha <= 0) return;
    const p = at(listener, a);
    const q = at(listener, b);
    overlay.globalAlpha = Math.min(1, alpha);
    overlay.strokeStyle = color;
    overlay.lineWidth = width * dpr;
    overlay.setLineDash(dash.map((d) => d * dpr));
    overlay.beginPath();
    overlay.moveTo(p.x, p.y);
    overlay.lineTo(q.x, q.y);
    overlay.stroke();
    overlay.setLineDash([]);
  }

  function keyGlyph(x: number, y: number): void {
    const s = 10 * dpr;
    overlay.lineWidth = 1.6 * dpr;
    overlay.beginPath();
    overlay.arc(x - s * 0.35, y, s * 0.3, 0, 2 * Math.PI);
    overlay.moveTo(x - s * 0.05, y);
    overlay.lineTo(x + s * 0.6, y);
    overlay.moveTo(x + s * 0.35, y);
    overlay.lineTo(x + s * 0.35, y + s * 0.3);
    overlay.moveTo(x + s * 0.55, y);
    overlay.lineTo(x + s * 0.55, y + s * 0.25);
    overlay.stroke();
  }

  function archGlyph(x: number, y: number): void {
    const s = 12 * dpr;
    overlay.lineWidth = 1.6 * dpr;
    overlay.beginPath();
    overlay.moveTo(x - s * 0.5, y + s * 0.6);
    overlay.lineTo(x - s * 0.5, y);
    overlay.arc(x, y, s * 0.5, Math.PI, 0);
    overlay.lineTo(x + s * 0.5, y + s * 0.6);
    overlay.stroke();
  }

  /**
   * Each wraith's sound as ripples that leave the screen edge in its direction and travel toward the
   * player, like the clap's rings turned around. The edge position gives the direction (the view is
   * heading-up, so the top is ahead). Closeness gives the rest: clearer, thicker, wider ripples that
   * travel farther. A hunting wraith's ripples come twice as fast. With reduced motion the ripples
   * stand still in a fixed, clear pose.
   */
  function drawThreatWaves(threats: readonly ThreatWave[], w: number, h: number, now: number): void {
    const cx = w / 2;
    const cy = h / 2;
    const margin = WAVE_EDGE_MARGIN_PX * dpr;
    threats.forEach((threat, index) => {
      const c = threat.closeness;
      // Screen direction of the bearing: positive bearing is to the right of the heading, which is up.
      const dx = Math.sin(threat.bearing);
      const dy = -Math.cos(threat.bearing);
      const reachX = dx === 0 ? Infinity : ((dx > 0 ? w - margin : margin) - cx) / dx;
      const reachY = dy === 0 ? Infinity : ((dy > 0 ? h - margin : margin) - cy) / dy;
      const edge = Math.min(reachX, reachY);
      const sourceX = cx + dx * edge;
      const sourceY = cy + dy * edge;
      const clarity = WAVE_MIN_CLARITY + (1 - WAVE_MIN_CLARITY) * c;
      const baseWidth = (WAVE_MIN_WIDTH_PX + WAVE_WIDTH_RANGE_PX * c) * dpr;
      const halfAngle = WAVE_MIN_HALF_ANGLE + (WAVE_MAX_HALF_ANGLE - WAVE_MIN_HALF_ANGLE) * c;
      const reach = Math.min((WAVE_MIN_REACH_PX + (WAVE_MAX_REACH_PX - WAVE_MIN_REACH_PX) * c) * dpr, edge * WAVE_MAX_REACH_SHARE);
      const period = threat.hunting ? WAVE_HUNT_PERIOD_SECONDS : WAVE_PERIOD_SECONDS;
      // The arcs bulge toward the player: they are the player-facing part of circles around the source.
      const towardPlayer = Math.atan2(-dy, -dx);
      let leadPhase: number = WAVE_STATIC_PHASES[0];
      for (let k = 0; k < WAVE_RINGS; k++) {
        const phase = reducedMotion ? WAVE_STATIC_PHASES[k] ?? 0.5 : (now / period + k / WAVE_RINGS + index * WAVE_PHASE_SPREAD) % 1;
        if (k === 0) leadPhase = phase;
        // Strong ease-out: the ripple leaves fast and settles, as the DOM's cubic-bezier(0.23, 1, 0.32, 1) would.
        const radius = WAVE_START_RADIUS_PX * dpr + reach * (1 - (1 - phase) ** 4);
        const fadeIn = Math.min(1, phase / WAVE_FADE_IN_SHARE);
        const alpha = clarity * fadeIn * fadeIn * (3 - 2 * fadeIn) * (1 - phase) ** 1.5;
        if (alpha < 0.01) continue;
        const a0 = towardPlayer - halfAngle;
        const a1 = towardPlayer + halfAngle;
        // The crest is clearest facing the player and thins out toward both tips.
        const crest = overlay.createLinearGradient(
          sourceX + Math.cos(a0) * radius, sourceY + Math.sin(a0) * radius,
          sourceX + Math.cos(a1) * radius, sourceY + Math.sin(a1) * radius,
        );
        crest.addColorStop(0, withAlpha(threat.color, 0));
        crest.addColorStop(0.5, withAlpha(threat.color, alpha));
        crest.addColorStop(1, withAlpha(threat.color, 0));
        overlay.strokeStyle = crest;
        overlay.shadowColor = withAlpha(threat.color, alpha * 0.9);
        overlay.shadowBlur = (4 + 8 * c) * dpr;
        overlay.lineWidth = baseWidth * (1 - 0.5 * phase);
        overlay.lineCap = 'round';
        overlay.beginPath();
        overlay.arc(sourceX, sourceY, radius, a0, a1);
        overlay.stroke();
      }
      // The source beats with each new ripple, so the eye finds where the sound comes from.
      overlay.shadowBlur = 0;
      overlay.fillStyle = withAlpha(threat.color, clarity * (0.55 + 0.45 * (1 - leadPhase) ** 2));
      overlay.beginPath();
      overlay.arc(sourceX, sourceY, (2 + 2.5 * c) * dpr, 0, 2 * Math.PI);
      overlay.fill();
    });
    // Other overlay drawing expects the defaults.
    overlay.shadowBlur = 0;
    overlay.lineCap = 'butt';
  }

  function drawHearing(listener: Listener, model: HearingOverlayModel): void {
    overlay.font = `${12 * dpr}px ui-monospace, "Cascadia Mono", Consolas, monospace`;
    overlay.textAlign = 'center';
    for (const l of model.lines) {
      line(listener, l.from, l.to, l.heard ? COLOR.blood : COLOR.ash, l.heard ? 0.9 : 0.6, 1.2, l.heard ? [] : [2, 4]);
      const mid = at(listener, { x: (l.from.x + l.to.x) / 2, y: (l.from.y + l.to.y) / 2 });
      overlay.globalAlpha = 0.95;
      overlay.fillStyle = l.heard ? COLOR.bone : COLOR.ash;
      overlay.fillText(l.label, mid.x, mid.y - 6 * dpr);
    }
    for (const w of model.wraiths) {
      for (let i = 1; i < w.path.length; i++) line(listener, w.path[i - 1]!, w.path[i]!, COLOR.ash, 0.5, 1, [4, 4]);
      const p = at(listener, w.position);
      overlay.globalAlpha = 0.95;
      overlay.strokeStyle = COLOR.blood;
      overlay.lineWidth = 2 * dpr;
      overlay.beginPath();
      overlay.arc(p.x, p.y, WRAITH_RADIUS_METERS * ppm(), 0, 2 * Math.PI);
      overlay.stroke();
      overlay.fillStyle = COLOR.bone;
      overlay.fillText(w.label, p.x, p.y - WRAITH_RADIUS_METERS * ppm() - 6 * dpr);
    }
    overlay.textAlign = 'left';
    overlay.fillStyle = COLOR.bone;
    overlay.globalAlpha = 0.9;
    overlay.fillText(model.legend, 24 * dpr, 64 * dpr);
  }

  return {
    get sonar() {
      return sonar;
    },
    draw(frame) {
      const { listener, now } = frame;
      lastListener = listener;
      const w = overlayCanvas.width;
      const h = overlayCanvas.height;
      overlay.clearRect(0, 0, w, h);
      if (w === 0 || h === 0) return;

      for (const m of frame.markers) {
        const alpha = m.factor * hitOpacity(now, m.revealAt, SONAR_HOLD_SECONDS, fade);
        if (alpha <= 0) continue;
        const p = at(listener, m.position);
        overlay.globalAlpha = alpha;
        overlay.strokeStyle = COLOR.bone;
        if (m.kind === 'key') keyGlyph(p.x, p.y);
        else archGlyph(p.x, p.y);
      }

      if (frame.door !== null) {
        line(listener, frame.door.a, frame.door.b, COLOR.door, hitOpacity(now, frame.door.revealAt, SONAR_HOLD_SECONDS, fade), 3);
      }
      if (frame.doorFlash !== null) {
        const t = (now - frame.doorFlash.at) / FLASH_SECONDS;
        if (t >= 0 && t < 1) line(listener, frame.doorFlash.a, frame.doorFlash.b, COLOR.door, 1 - t, 3);
      }
      if (frame.doorOpening !== null) {
        const t = Math.min(1, Math.max(0, (now - frame.doorOpening.at) / DOOR_OPEN_SECONDS));
        const { a, b } = frame.doorOpening;
        const end = { x: b.x + (a.x - b.x) * t, y: b.y + (a.y - b.y) * t };
        if (t < 1) line(listener, a, end, COLOR.door, 0.9, 3);
      }
      for (const s of frame.scrapes) {
        const t = (now - s.at) / SCRAPE_SECONDS;
        if (t >= 0 && t < 1) line(listener, s.a, s.b, COLOR.bone, 0.7 * (1 - t), 2);
      }
      if (frame.keyGlint !== null) {
        const t = (now - frame.keyGlint.at) / GLINT_SECONDS;
        if (t >= 0 && t < 1) {
          const p = at(listener, frame.keyGlint.position);
          const r = (6 + 18 * t) * dpr;
          overlay.globalAlpha = 1 - t;
          overlay.strokeStyle = COLOR.bone;
          overlay.lineWidth = 1.5 * dpr;
          overlay.beginPath();
          overlay.moveTo(p.x - r, p.y);
          overlay.lineTo(p.x + r, p.y);
          overlay.moveTo(p.x, p.y - r);
          overlay.lineTo(p.x, p.y + r);
          overlay.stroke();
        }
      }

      // The player: a bone triangle at the center, pointing up (the heading).
      const cx = w / 2;
      const cy = h / 2;
      const s = 10 * dpr;
      overlay.globalAlpha = 0.6;
      overlay.fillStyle = COLOR.bone;
      overlay.beginPath();
      overlay.moveTo(cx, cy - s * 0.7);
      overlay.lineTo(cx + s * 0.5, cy + s * 0.5);
      overlay.lineTo(cx - s * 0.5, cy + s * 0.5);
      overlay.closePath();
      overlay.fill();

      drawThreatWaves(frame.threats, w, h, now);
      if (frame.hearing !== null) drawHearing(listener, frame.hearing);
      overlay.globalAlpha = 1;
    },
    dispose() {
      observer.disconnect();
      ratioQuery?.removeEventListener('change', onSizeOrRatio);
      sonar.dispose();
      overlay.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
    },
  };
}
