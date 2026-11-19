import { createAudioEngine, createSonarRenderer } from '@jltnoorg/echocore';
import type { AudioEngine, DirectionCue, Listener, SonarRenderer } from '@jltnoorg/echocore';
import './style.css';
import type { Building } from './building.js';
import clinicText from './buildings/clinic-lobby.echocore.json?raw';
import subwayText from './buildings/subway-concourse.echocore.json?raw';
import {
  BUMP_FLASH_SECONDS,
  PIXELS_PER_METER_CSS,
  PULSE_SPEED,
  SONAR_COLOR,
  STEP_REPEAT_SECONDS,
  SWEEP_HANDOFF_SECONDS,
  TURN_REPEAT_SECONDS,
  VARIANT_PICKER_SEED,
} from './config.js';
import { stepSounds, type SoundRequest } from './cues.js';
import { failedImport, importSceneText, importSummary, parseBuildingText, sizeProblem } from './import.js';
import type { ImportOutcome } from './import.js';
import { acceptRepeat, resolveKey, type Command, type KeyContext } from './keymap.js';
import type { Snapshot } from './mixer.js';
import { createExplorer, headingOf, listenerOf, step, turn, type Explorer } from './motion.js';
import { createCanvasSizer, createOverlay, type CanvasSizer, type Overlay } from './overlay.js';
import { planPing, planSweep, type Reveal, type SweepPlan } from './sonar-plan.js';
import { cleanText, plural } from './text.js';
import { getShell } from './ui.js';
import { createVariantPicker } from './variants.js';

// Group 4 replaces this with the stored volume.
const START_MASTER_GAIN = 0.8;
const REPEAT_GAP_MS = 50;
const AUDIO_UNAVAILABLE = 'Audio could not start in this browser. Visual sonar and announcements still work.';
const SAMPLE_FAILED = 'The sample building could not be loaded.';
const FIRST_FILE_ONLY = ' Only the first file was opened.';

/** A sweep whose sectors are still being handed over and pulsed (design "Sweep", "Scheduling"). */
interface SweepRun {
  /** Key press time, in seconds. */
  readonly t0: number;
  readonly plan: SweepPlan;
  /** Per sector: the echo went to the audio adapter, so the sector has started and must pulse. */
  readonly handedOver: boolean[];
  /** Per sector: `sonar.pulse` was called. */
  readonly pulsed: boolean[];
}

/** The bump flash: one accent edge cue that fades over `BUMP_FLASH_SECONDS`. */
interface BumpFlash {
  readonly startSeconds: number;
  /** `0` for a blocked step forward, `PI` for one back. */
  readonly bearing: number;
}

// Read once, so every renderer and the overlay fade agree (design "Visual design").
const reducedMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

const ui = getShell();
const picker = createVariantPicker(VARIANT_PICKER_SEED);
let engine: AudioEngine | null = null;
let started = false;
let frameId: number | null = null;
let building: Building | null = null;
let serial = 0;
let explorer: Explorer | null = null;
let listener: Listener | null = null;
/** Set by an accepted step or turn; the next frame hands `listener` to the engine and the renderer. */
let viewDirty = false;
let sizer: CanvasSizer | null = null;
let overlay: Overlay | null = null;
let sonar: SonarRenderer | null = null;
let pixelsPerMeter = PIXELS_PER_METER_CSS;
let sweep: SweepRun | null = null;
/** The interval of the current or last ping or sweep: the busy rule and the beacon duck (group 4). */
let snapshot: Snapshot = null;
let bump: BumpFlash | null = null;
let lastStepSeconds = -Infinity;
let lastTurnSeconds = -Infinity;

interface Sample {
  readonly button: HTMLButtonElement;
  readonly name: string;
  readonly text: string;
}

const CLINIC: Sample = { button: ui.sampleClinic, name: 'Clinic lobby', text: clinicText };
const SUBWAY: Sample = { button: ui.sampleSubway, name: 'Subway concourse', text: subwayText };
const SAMPLES = [CLINIC, SUBWAY];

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

// Placeholder until group 5 adds formatHeading: the compass bearing in whole degrees, north 0, east 90.
function facingText(heading: number): string {
  const degrees = Math.round(((heading + Math.PI / 2) * 180) / Math.PI);
  return `${((degrees % 360) + 360) % 360} degrees`;
}

/** The "Building loaded" announcement, after `firstSentence`. */
function loadedText(next: Building, firstSentence: string): string {
  const beacons = next.landmarks.filter((landmark) => landmark.kind !== null).length;
  return (
    `${firstSentence} Facing ${facingText(next.start.heading)}. ` +
    `${plural(next.landmarks.length, 'landmark')}, ${plural(beacons, 'beacon')}. ` +
    'Press W for where am I, or question mark for help.'
  );
}

/** Hands sounds to the audio adapter. Group 4 (task 4.4) fills this in; until then it is silent. */
function playSounds(requests: readonly SoundRequest[]): void {
  void requests;
}

function updatePanelPose(): void {
  if (explorer === null) return;
  const { position } = explorer;
  ui.status.position.textContent = `${position.x.toFixed(1)}, ${position.y.toFixed(1)}`;
  ui.status.facing.textContent = facingText(headingOf(explorer));
}

/** Gives the engine and the renderer the same listener object (R6.9). */
function syncView(): void {
  viewDirty = false;
  if (listener === null) return;
  engine?.setListener(listener);
  sonar?.setView(listener);
}

/** Disposes the sonar renderer and creates a new one at the current device pixel ratio. */
function recreateRenderer(): void {
  sonar?.dispose();
  sonar = null;
  if (sizer === null) return;
  pixelsPerMeter = PIXELS_PER_METER_CSS * sizer.dpr();
  sonar = createSonarRenderer(ui.sonarCanvas, {
    pixelsPerMeter,
    pulseSpeed: PULSE_SPEED,
    color: SONAR_COLOR,
    reducedMotion,
  });
  sonar.start();
  if (listener !== null) sonar.setView(listener);
}

function isBusy(now: number): boolean {
  return snapshot !== null && now < snapshot.endSeconds;
}

function revealAll(reveals: readonly Reveal[], pulseAtSeconds: number): void {
  for (const reveal of reveals) overlay?.reveal(reveal.landmarkIndex, pulseAtSeconds, reveal.distance);
}

function pulseSector(run: SweepRun, index: number, now: number): void {
  const sector = run.plan.sectors[index];
  if (sector === undefined) return;
  run.pulsed[index] = true;
  sonar?.pulse(sector.probe);
  // `now` is the sector's actual pulse time, so its markers light up with the renderer's hits.
  revealAll(
    run.plan.reveals.filter((reveal) => reveal.sectorIndex === sector.index),
    now,
  );
}

/**
 * Move or turn cancel (R8.3): every handed-over sector pulses at once, because its echo is
 * already queued in the engine and cannot be recalled; the rest are dropped. The sweep is over,
 * so the busy interval and the duck end now.
 */
function cancelSweepOnMove(now: number): void {
  if (sweep === null) return;
  const run = sweep;
  run.plan.sectors.forEach((_, index) => {
    if (run.handedOver[index] === true && run.pulsed[index] !== true) pulseSector(run, index, now);
  });
  sweep = null;
  if (snapshot !== null && snapshot.endSeconds > now) snapshot = { startSeconds: snapshot.startSeconds, endSeconds: now };
}

/** Hands sweep echoes over just before their start and pulses each sector once it is due. */
function advanceSweep(now: number): void {
  if (sweep === null) return;
  const run = sweep;
  let pending = false;
  run.plan.sectors.forEach((sector, index) => {
    const start = run.t0 + sector.startOffsetSeconds;
    // After a frame stall (a hidden tab), overdue sectors are dropped, not played together out of order.
    if (run.handedOver[index] !== true && now > start + SWEEP_HANDOFF_SECONDS) {
      run.handedOver[index] = true;
      run.pulsed[index] = true;
      return;
    }
    if (run.handedOver[index] !== true && now >= start - SWEEP_HANDOFF_SECONDS) {
      run.handedOver[index] = true;
      // The engine's clock places the echo at its start, so the voice pool never holds more than two.
      if (sector.echo !== null) {
        const delaySeconds = Math.max(0, start - now);
        playSounds([{ ...sector.echo, cue: { ...sector.echo.cue, delaySeconds } }]);
      }
    }
    // Never before `start`: the renderer starts a pulse's clock when `pulse` is called.
    if (run.handedOver[index] === true && run.pulsed[index] !== true && now >= start) pulseSector(run, index, now);
    if (run.pulsed[index] !== true) pending = true;
  });
  if (!pending) sweep = null;
}

function ping(now: number): void {
  if (building === null || listener === null || isBusy(now)) return;
  if (viewDirty) syncView();
  const plan = planPing(building, listener, picker);
  snapshot = { startSeconds: now, endSeconds: now + plan.endsAfterSeconds };
  sonar?.pulse(plan.probe);
  revealAll(plan.reveals, now);
  playSounds(plan.sounds);
}

function startSweep(now: number): void {
  if (building === null || listener === null || isBusy(now)) return;
  if (viewDirty) syncView();
  const plan = planSweep(building, listener, picker);
  snapshot = { startSeconds: now, endSeconds: now + plan.endsAfterSeconds };
  sweep = {
    t0: now,
    plan,
    handedOver: plan.sectors.map(() => false),
    pulsed: plan.sectors.map(() => false),
  };
  playSounds([plan.start]);
}

/** Makes `next` the explorer after an accepted step or turn. */
function poseChanged(next: Explorer, now: number): void {
  explorer = next;
  listener = listenerOf(next);
  viewDirty = true;
  cancelSweepOnMove(now);
  updatePanelPose();
}

function stepCommand(direction: 1 | -1, now: number): void {
  if (explorer === null) return;
  const result = step(explorer, direction);
  if (result.outcome === 'moved') {
    poseChanged(result.explorer, now);
  } else {
    bump = { startSeconds: now, bearing: direction === 1 ? 0 : Math.PI };
    const where = direction === 1 ? 'ahead' : 'behind';
    announce(result.outcome === 'wall' ? `Wall ${where}, step blocked.` : `Edge of the plan ${where}, step blocked.`, 'polite');
  }
  if (listener !== null) playSounds(stepSounds(listener, result.outcome, result.target, picker));
}

function turnCommand(steps: number, now: number): void {
  if (explorer === null) return;
  const next = turn(explorer, steps);
  poseChanged(next, now);
  // Group 5 swaps the placeholder for formatHeading.
  announce(`Facing ${facingText(headingOf(next))}.`, 'polite');
}

function dispatch(command: Command, repeat: boolean, now: number): void {
  switch (command.type) {
    case 'step':
      if (!acceptRepeat(lastStepSeconds, now, STEP_REPEAT_SECONDS, repeat)) return;
      lastStepSeconds = now;
      stepCommand(command.direction, now);
      return;
    case 'turn':
      if (!acceptRepeat(lastTurnSeconds, now, TURN_REPEAT_SECONDS, repeat)) return;
      lastTurnSeconds = now;
      turnCommand(command.steps, now);
      return;
    case 'ping':
      ping(now);
      return;
    case 'sweep':
      startSweep(now);
      return;
    // Group 4 (tasks 4.7 and 4.8) wires beacons and volume.
    case 'beacons':
    case 'volume':
      return;
    // Group 5 (tasks 5.3 and 5.4) wires where am I, blackout, help, and close.
    case 'whereAmI':
    case 'blackout':
    case 'help':
    case 'close':
      return;
  }
}

/** The key context rule of the design's "Keyboard" section. */
function keyContext(): KeyContext {
  // Group 5 adds the help dialog here.
  if (ui.startNotice.open) return 'dialog';
  const active = document.activeElement;
  return active === null || active === ui.explorer || active === document.body ? 'explorer' : 'page';
}

/**
 * The one place a building becomes current (design "Startup", step 5). Group 4 adds the beacon
 * release here.
 */
function loadBuilding(next: Building, announcement: string, sample: Sample | null = null): void {
  // The old renderer and markers are cleared below, so no sector of the old sweep needs a pulse.
  sweep = null;
  snapshot = null;
  bump = null;
  building = next;
  explorer = createExplorer(next);
  listener = listenerOf(explorer);
  overlay?.clear();
  recreateRenderer();
  syncView();
  ui.headerBuilding.textContent = next.name;
  ui.status.building.textContent = next.name;
  updatePanelPose();
  ui.status.beacons.textContent = 'On';
  for (const s of SAMPLES) s.button.setAttribute('aria-pressed', String(s === sample));
  ui.importProblems.hidden = true;
  announce(announcement, 'polite');
}

function loadSample(sample: Sample): void {
  serial += 1;
  const result = parseBuildingText(sample.text, sample.name, serial);
  if (!result.ok) {
    announce(SAMPLE_FAILED, 'assertive');
    return;
  }
  loadBuilding(result.building, loadedText(result.building, `${result.building.name} loaded.`), sample);
}

function showImportProblems(outcome: ImportOutcome & { readonly ok: false }): void {
  ui.importSummary.textContent = importSummary(outcome);
  ui.importList.replaceChildren(
    ...outcome.problems.map((problem) => {
      const item = document.createElement('li');
      item.textContent = problem;
      return item;
    }),
  );
  ui.importProblems.hidden = false;
}

/** Imports `file`; `more` says it was the first of several dropped files. */
async function openFile(file: File, more: boolean): Promise<void> {
  if (building === null) return;
  const note = more ? FIRST_FILE_ONLY : '';
  let outcome: ImportOutcome;
  const tooLarge = sizeProblem(file.name, file.size);
  if (tooLarge !== null) {
    outcome = failedImport(building, file.name, [tooLarge]);
  } else {
    let text: string | null = null;
    try {
      text = await file.text();
    } catch {
      // The file can vanish or lose permission between choosing and reading.
    }
    // Read `building` again: a sample may have loaded while the file was being read.
    const current = building;
    serial += 1;
    outcome =
      text === null
        ? failedImport(current, file.name, [`${cleanText(file.name, 60)} could not be read.`])
        : importSceneText(current, file.name, text, serial);
  }
  if (outcome.ok) {
    loadBuilding(outcome.building, loadedText(outcome.building, `${outcome.building.name} loaded from ${outcome.fileName}.`) + note);
  } else {
    showImportProblems(outcome);
    announce(importSummary(outcome) + note, 'assertive');
  }
}

/** The bump flash cue at `now`, or `null` once it has faded (design "Visual design"). */
function bumpCue(now: number): DirectionCue | null {
  if (bump === null) return null;
  const strength = 1 - (now - bump.startSeconds) / BUMP_FLASH_SECONDS;
  if (strength <= 0) {
    bump = null;
    return null;
  }
  return { bearing: bump.bearing, strength: Math.min(1, strength), color: SONAR_COLOR };
}

/** Design "Startup, frame loop, and teardown", step 4. */
function frame(): void {
  frameId = requestAnimationFrame(frame);
  if (building === null || listener === null) return;
  const now = performance.now() / 1000;
  if (viewDirty) syncView();
  advanceSweep(now);
  // Group 4 (task 4.7) adds one cue per playing beacon to this list.
  const cues: DirectionCue[] = [];
  const flash = bumpCue(now);
  if (flash !== null) cues.push(flash);
  sonar?.setDirectionCues(cues);
  overlay?.draw(now, building, listener, pixelsPerMeter);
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
  // Sized synchronously here, so the first renderer below gets the real device pixel ratio.
  sizer = createCanvasSizer(ui.explorer, [ui.sonarCanvas, ui.overlayCanvas], (_dpr, dprChanged) => {
    // The renderer bakes `pixelsPerMeter` in at creation; its pulses are lost, which is accepted.
    if (dprChanged) recreateRenderer();
  });
  overlay = createOverlay(ui.overlayCanvas, { reducedMotion });
  ui.explorer.focus();
  frameId = requestAnimationFrame(frame);
  // Announced after the modal closes, because content outside an open modal is inert.
  if (audioFailed) announce(AUDIO_UNAVAILABLE, 'assertive');
  loadSample(CLINIC);
}

document.addEventListener('keydown', (event) => {
  const command = resolveKey(event, keyContext());
  if (command === null) return;
  // Space and the arrows must never scroll the page or press a focused button twice.
  event.preventDefault();
  // Before Start, or if the first sample failed, there is nothing to act on.
  if (building === null) return;
  dispatch(command, event.repeat, performance.now() / 1000);
});

for (const sample of SAMPLES) sample.button.addEventListener('click', () => loadSample(sample));
ui.importButton.addEventListener('click', () => ui.importInput.click());
ui.importInput.addEventListener('change', () => {
  const file = ui.importInput.files?.[0];
  // Cleared so that choosing the same file again fires `change` again.
  ui.importInput.value = '';
  if (file !== undefined) void openFile(file, false);
});
ui.importDismiss.addEventListener('click', () => {
  ui.importProblems.hidden = true;
  // Dismiss had focus and is now hidden; the Import button is the control the panel belongs to.
  ui.importButton.focus();
});
// Without preventDefault on both events, the browser opens a dropped file and leaves the app.
window.addEventListener('dragover', (event) => event.preventDefault());
window.addEventListener('drop', (event) => {
  event.preventDefault();
  const files = event.dataTransfer?.files;
  const file = files?.[0];
  if (files === undefined || file === undefined) return;
  void openFile(file, files.length > 1);
});

ui.startNotice.addEventListener('cancel', (event) => event.preventDefault());
// Chrome ignores a prevented cancel on a repeated Esc without user activation; Start stays the only way on.
ui.startNotice.addEventListener('close', () => {
  if (!started) ui.startNotice.showModal();
});
ui.startButton.addEventListener('click', start, { once: true });

window.addEventListener('pagehide', () => {
  if (frameId !== null) cancelAnimationFrame(frameId);
  frameId = null;
  sonar?.dispose();
  sonar = null;
  sizer?.dispose();
  sizer = null;
  void engine?.dispose();
  engine = null;
});
// pagehide tore everything down, so a page restored from the back/forward cache starts over.
window.addEventListener('pageshow', (event) => {
  if (event.persisted) location.reload();
});

ui.startNotice.showModal();
