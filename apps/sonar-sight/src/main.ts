import { createAudioEngine, type AudioEngine } from '@jltnoorg/echocore';
import './style.css';
import { getShell } from './ui.js';

// Group 4 replaces this with the stored volume.
const START_MASTER_GAIN = 0.8;
const REPEAT_GAP_MS = 50;
const AUDIO_UNAVAILABLE = 'Audio could not start in this browser. Visual sonar and announcements still work.';

const ui = getShell();
let engine: AudioEngine | null = null;
let started = false;
let frameId: number | null = null;

/** Shows `text` as the panel's Last line and speaks it through the live region for `priority`. */
function announce(text: string, priority: 'polite' | 'assertive'): void {
  ui.status.last.textContent = text;
  const region = priority === 'polite' ? ui.politeRegion : ui.assertiveRegion;
  // Clearing first and writing next frame makes a screen reader repeat identical text (R11.5).
  region.textContent = '';
  // A timeout, not the next animation frame: Chrome may build its accessibility tree after
  // rAF callbacks, so the empty state would never reach the screen reader.
  window.setTimeout(() => {
    region.textContent = text;
  }, REPEAT_GAP_MS);
}

function frame(): void {
  frameId = requestAnimationFrame(frame);
}

function start(): void {
  started = true;
  // The only engine creation: it must run inside the Start gesture (autoplay policy, R2.2).
  let audioFailed = false;
  try {
    engine = createAudioEngine({ masterGain: START_MASTER_GAIN });
  } catch {
    audioFailed = true;
  }
  ui.startNotice.close();
  ui.explorer.focus();
  frameId = requestAnimationFrame(frame);
  // Announced after the modal closes, because content outside an open modal is inert.
  if (audioFailed) announce(AUDIO_UNAVAILABLE, 'assertive');
}

ui.startNotice.addEventListener('cancel', (event) => event.preventDefault());
// Chrome ignores a prevented cancel on a repeated Esc without user activation; Start stays the only way on.
ui.startNotice.addEventListener('close', () => {
  if (!started) ui.startNotice.showModal();
});
ui.startButton.addEventListener('click', start, { once: true });

window.addEventListener('pagehide', () => {
  if (frameId !== null) cancelAnimationFrame(frameId);
  frameId = null;
  void engine?.dispose();
  engine = null;
});
// pagehide tore everything down, so a page restored from the back/forward cache starts over.
window.addEventListener('pageshow', (event) => {
  if (event.persisted) location.reload();
});

ui.startNotice.showModal();
