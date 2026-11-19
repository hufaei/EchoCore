import { createAudioEngine, type AudioEngine } from '@jltnoorg/echocore';
import './style.css';
import type { Building } from './building.js';
import clinicText from './buildings/clinic-lobby.echocore.json?raw';
import subwayText from './buildings/subway-concourse.echocore.json?raw';
import { failedImport, importSceneText, importSummary, parseBuildingText, sizeProblem } from './import.js';
import type { ImportOutcome } from './import.js';
import { cleanText, plural } from './text.js';
import { getShell } from './ui.js';

// Group 4 replaces this with the stored volume.
const START_MASTER_GAIN = 0.8;
const REPEAT_GAP_MS = 50;
const AUDIO_UNAVAILABLE = 'Audio could not start in this browser. Visual sonar and announcements still work.';
const SAMPLE_FAILED = 'The sample building could not be loaded.';
const FIRST_FILE_ONLY = ' Only the first file was opened.';

const ui = getShell();
let engine: AudioEngine | null = null;
let started = false;
let frameId: number | null = null;
let building: Building | null = null;
let serial = 0;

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

/**
 * The one place a building becomes current (design "Startup", step 5). Groups 3 and 4 add the
 * sweep cancel, renderer recreation, marker clearing, and beacon release here.
 */
function loadBuilding(next: Building, announcement: string, sample: Sample | null = null): void {
  building = next;
  const { position, heading } = next.start;
  ui.headerBuilding.textContent = next.name;
  ui.status.building.textContent = next.name;
  ui.status.position.textContent = `${position.x.toFixed(1)}, ${position.y.toFixed(1)}`;
  ui.status.facing.textContent = facingText(heading);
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
  loadSample(CLINIC);
}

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
  void engine?.dispose();
  engine = null;
});
// pagehide tore everything down, so a page restored from the back/forward cache starts over.
window.addEventListener('pageshow', (event) => {
  if (event.persisted) location.reload();
});

ui.startNotice.showModal();
