import { createSonarRenderer, relativeBearing, wallsBetween } from '@jltnoorg/echocore';
import type { DirectionCue, Listener, SonarRenderer, SpatialCue } from '@jltnoorg/echocore';
import './style.css';
import { createAppAudio } from './audio.js';
import {
  beaconCue,
  beaconTranspose,
  createBeaconDriver,
  forgetBeacon,
  loopId,
  loopSoundFor,
  selectBeacons,
  updateBeacons,
  type BeaconAction,
  type BeaconDriver,
} from './beacons.js';
import type { Building, Landmark } from './building.js';
import clinicText from './buildings/clinic-lobby.echocore.json?raw';
import subwayText from './buildings/subway-concourse.echocore.json?raw';
import {
  BEACON_TUNING,
  BUMP_FLASH_SECONDS,
  PIN_CUE_SECONDS,
  PIN_CUE_STRENGTH,
  PLACE_DUCK_FACTOR,
  PLACE_GAP_SECONDS,
  PIXELS_PER_METER_CSS,
  PRACTICE_TEXT_HOLD_SECONDS,
  PULSE_SPEED,
  SCOPE_INK,
  SONAR_COLOR,
  STEP_REPEAT_SECONDS,
  SWEEP_HANDOFF_SECONDS,
  TURN_REPEAT_SECONDS,
  VARIANT_PICKER_SEED,
} from './config.js';
import { directSound, headLockedSound, stepSounds, type SoundRequest } from './cues.js';
import { failedImport, importSceneText, importSummary, parseBuildingText, sizeProblem } from './import.js';
import type { ImportOutcome } from './import.js';
import { acceptRepeat, resolveKey, type Command, type KeyContext } from './keymap.js';
import { duckFactor, type Snapshot } from './mixer.js';
import { createExplorer, headingOf, listenerOf, step, turn, type Explorer } from './motion.js';
import { createCanvasSizer, createOverlay, type CanvasSizer, type Overlay } from './overlay.js';
import { answerPractice, answerText, isFinished, isRefusedInPractice, practiceView, startPractice, startText, type Practice } from './practice.js';
import { planPing, planSweep, type Reveal, type SweepPlan } from './sonar-plan.js';
import { parseStoredVolume, stepVolume, VOLUME_KEY } from './settings.js';
import type { SoundId } from './synth/recipes.js';
import { renderSoundBank, type SoundBank } from './synth/render.js';
import { cleanText, plural } from './text.js';
import { createThrottle, submit, tick, type Announcement, type Priority, type ThrottleState } from './announcer.js';
import { helpModel, stageModel } from './help.js';
import { faceSteps, isAtPlace, landmarkSound, placeRows, stepCursor } from './study.js';
import { getShell, renderHelp, renderPlaces, renderPractice, renderStages, setTestStageActive } from './ui.js';
import { createVariantPicker } from './variants.js';
import { landmarkPhrase, whereAmI } from './where-am-i.js';
import { compassDegrees, compassName, formatHeading, formatPosition } from './words.js';

const REPEAT_GAP_MS = 50;
const AUDIO_UNAVAILABLE = 'Audio could not start in this browser. Visual sonar and announcements still work.';
const SAMPLE_FAILED = 'The sample building could not be loaded.';
const FIRST_FILE_ONLY = ' Only the first file was opened.';
/** The commands that stop an `F` turn in progress: every move, probe, and place or practice change. */
const CANCELS_FACE: ReadonlySet<Command['type']> = new Set(['step', 'turn', 'ping', 'sweep', 'place', 'practice']);
const NOT_DURING_PRACTICE = 'Not available during practice. Press P to stop.';
const NO_PLACES = 'No places in this building.';
const CHOOSE_A_PLACE = 'Choose a place first: plus for the next, minus for the previous.';
const PRACTICE_NEEDS_PLACES = 'Practice needs at least 2 places that are 1 meter or more away.';
const PRACTICE_STOPPED = 'Practice stopped.';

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

/** A loop the beacon driver holds, kept with its building so release and stop still work after a load. */
interface HeldLoop {
  readonly building: Building;
  readonly landmark: Landmark;
  /** The last cue sent to the engine; a release fades from it. */
  cue: SpatialCue;
}

const ui = getShell();
const picker = createVariantPicker(VARIANT_PICKER_SEED);
const audio = createAppAudio();
// Rendering needs no user gesture, so it runs while the start notice is shown (design "Startup", step 1).
const bankReady: Promise<SoundBank | null> = renderSoundBank().catch((error: unknown) => {
  console.error('SonarSight could not render its sounds.', error);
  return null;
});
let volume = readStoredVolume();
let started = false;
let frameId: number | null = null;
let building: Building | null = null;
let serial = 0;
let explorer: Explorer | null = null;
let listener: Listener | null = null;
/** Set by an accepted step or turn; the next frame hands `listener` to the engine and the renderer. */
let viewDirty = false;
/** The places list needs a redraw, and whether that redraw scrolls the current row into view. */
let placesDirty = false;
let placesScroll = false;
let sizer: CanvasSizer | null = null;
let overlay: Overlay | null = null;
let sonar: SonarRenderer | null = null;
let pixelsPerMeter = PIXELS_PER_METER_CSS;
let sweep: SweepRun | null = null;
/** The interval of the current or last ping or sweep: the busy rule and the beacon duck. */
let snapshot: Snapshot = null;
let bump: BumpFlash | null = null;
let lastStepSeconds = -Infinity;
let lastTurnSeconds = -Infinity;
/**
 * The arrow keys that are down now. The frame loop repeats them (see `advanceHeldArrows`), because the
 * OS repeats only the last key pressed: pressing Space during a walk would otherwise stop the walk.
 */
const heldArrows = new Set<string>();
/** Whether Shift is down now, so a held turn changes between 5 and 90 degrees when Shift changes. */
let shiftHeld = false;
let beaconsOn = true;
/** The place the Learn step is on, by `emitterId`; cleared by a building load and a practice start. */
let cursor: string | null = null;
/** The practice in progress. */
let practice: Practice | null = null;
/** Until this time, in seconds, a practice text keeps the announcement slot (`PRACTICE_TEXT_HOLD_SECONDS`). */
let practiceTextHoldUntilSeconds = -Infinity;
let beaconsBeforePractice = true;
/** The pin edge cue; one at a time, the newest wins. */
let pinCue: { readonly landmarkIndex: number; readonly startSeconds: number } | null = null;
/**
 * The `F` turn in progress: the signed 5-degree steps still to take toward `landmark`. It runs over time
 * (one step per `TURN_REPEAT_SECONDS`) so the user watches the place come ahead; any other move cancels it.
 */
let faceRun: { readonly remainingSteps: number; readonly landmark: Landmark } | null = null;
/** When the place sound now playing ends, in app seconds; the next place sound waits for it. */
let placeBusyUntilSeconds = -Infinity;
/** The newest place whose sound waits for the one playing; a place browsed past meanwhile loses its sound. */
let pendingPlaceSound: Landmark | null = null;
/** The duck of the beacon loops while a place sound plays, so the loops do not mask it. */
let placeSnapshot: Snapshot = null;
/** Off on every page load and never persisted (R13.5); a building load leaves it as it is. */
let blackoutOn = false;
let throttle: ThrottleState = createThrottle();
/** The element that had focus when the help dialog opened; it gets focus back on close. */
let helpOpener: Element | null = null;
let driver: BeaconDriver = createBeaconDriver();
/** The current building's beacon landmarks by loop id. */
let beaconLandmarks = new Map<string, Landmark>();
/** Every loop the driver holds, by loop id, including releasing loops of an earlier building. */
const heldLoops = new Map<string, HeldLoop>();

interface Sample {
  readonly button: HTMLButtonElement;
  readonly name: string;
  readonly text: string;
}

const CLINIC: Sample = { button: ui.sampleClinic, name: 'Clinic lobby', text: clinicText };
const SUBWAY: Sample = { button: ui.sampleSubway, name: 'Subway concourse', text: subwayText };
const SAMPLES = [CLINIC, SUBWAY];

/** Writes an emitted announcement to the live region for its priority. */
function speak(announcement: Announcement): void {
  const region = announcement.priority === 'polite' ? ui.politeRegion : ui.assertiveRegion;
  // Clearing first and writing later makes a screen reader repeat identical text (R11.5).
  region.textContent = '';
  // A timeout, not the next animation frame: Chrome may build its accessibility tree after
  // rAF callbacks, so the empty state would never reach the screen reader. The throttle keeps
  // emissions on one region at least 0.8 s apart, so two writes never overlap.
  window.setTimeout(() => {
    region.textContent = announcement.text;
  }, REPEAT_GAP_MS);
}

function applyThrottle(result: { readonly state: ThrottleState; readonly emitted: readonly Announcement[] }): void {
  throttle = result.state;
  for (const announcement of result.emitted) speak(announcement);
}

/**
 * Shows `text` in the caption bar at once (R11.6) and hands it to the throttle, which speaks
 * it now or from a later frame's `tick` (latest wins per priority).
 */
function announce(text: string, priority: Priority): void {
  ui.captionText.textContent = text;
  applyThrottle(submit(throttle, performance.now() / 1000, text, priority));
}

/** The panel's Facing value, for example `North-east 045°`. */
function panelFacing(heading: number): string {
  return `${compassName(heading)} ${String(compassDegrees(heading)).padStart(3, '0')}°`;
}

/** The "Building loaded" announcement, after `firstSentence`. */
function loadedText(next: Building, firstSentence: string): string {
  const beacons = next.landmarks.filter((landmark) => landmark.kind !== null).length;
  return (
    `${firstSentence} Facing ${formatHeading(next.start.heading)}. ` +
    `${plural(next.landmarks.length, 'landmark')}, ${plural(beacons, 'beacon')}. ` +
    'Press plus to hear the places, W for where am I, or question mark for help.'
  );
}

/** Hands sounds to the audio adapter; silent while audio is unavailable. */
function playSounds(requests: readonly SoundRequest[]): void {
  audio.playSounds(requests);
}

/** Plays a head-locked UI sound. */
function playUi(sound: SoundId): void {
  if (listener !== null) playSounds([headLockedSound(listener, sound, picker)]);
}

/** The stored master volume, or the default when storage is unavailable or holds no valid value. */
function readStoredVolume(): number {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(VOLUME_KEY);
  } catch {
    // Storage can be disabled or blocked; the default applies and nothing persists.
  }
  return parseStoredVolume(raw);
}

function showVolume(): void {
  const percent = String(Math.round(volume * 100));
  ui.volumeSlider.value = percent;
  ui.volumeSlider.setAttribute('aria-valuetext', `${percent} percent`);
  ui.volumeValue.textContent = percent;
}

/** Makes `next` the volume: slider, engine, and storage. */
function applyVolume(next: number): void {
  volume = next;
  showVolume();
  audio.setVolume(next);
  try {
    localStorage.setItem(VOLUME_KEY, String(next));
  } catch {
    // No persistence without storage, and no message (design "Error handling").
  }
}

function volumeCommand(delta: number): void {
  applyVolume(stepVolume(volume, delta));
  playUi('uiTick');
  announce(`Volume ${Math.round(volume * 100)} percent.`, 'polite');
}

/** Sets `beaconsOn` and the panel's Beacons value together. */
function setBeacons(on: boolean): void {
  beaconsOn = on;
  ui.status.beacons.textContent = on ? 'On' : 'Off';
}

function toggleBeacons(): void {
  // Turning off releases every loop through the driver on the next frame, with its exit sound.
  setBeacons(!beaconsOn);
  playUi(beaconsOn ? 'toggleOn' : 'toggleOff');
  announce(beaconsOn ? 'Beacons on.' : 'Beacons off.', 'polite');
}

/** The `beaconEnter` or `beaconExit` one-shot at `landmark`, through its current walls. */
function playBeaconSound(sound: 'beaconEnter' | 'beaconExit', current: Building, landmark: Landmark, who: Listener): void {
  if (landmark.kind === null) return;
  const walls = wallsBetween(current.scene, who.position, landmark.position);
  playSounds([directSound(who, landmark.position, walls, sound, BEACON_TUNING, picker, beaconTranspose(landmark.kind))]);
}

function applyBeaconAction(action: BeaconAction, current: Building, who: Listener, duck: number): void {
  switch (action.type) {
    case 'start': {
      const landmark = beaconLandmarks.get(action.id);
      if (landmark === undefined || landmark.kind === null) {
        // Not a beacon of the current building; selectBeacons never asks for one.
        driver = forgetBeacon(driver, action.id);
        return;
      }
      const { position, cue } = beaconCue(current, landmark, who, duck);
      // Silent start; the per-frame update below ramps it to `cue` in this frame (the fade in).
      if (!audio.startLoop(action.id, loopSoundFor(landmark.kind), position, { ...cue, gain: 0 })) {
        driver = forgetBeacon(driver, action.id);
        return;
      }
      heldLoops.set(action.id, { building: current, landmark, cue });
      playBeaconSound('beaconEnter', current, landmark, who);
      return;
    }
    case 'resume':
      // Playing again: the per-frame update ramps it back to its cue.
      return;
    case 'release': {
      const loop = heldLoops.get(action.id);
      if (loop === undefined) return;
      audio.updateLoop(action.id, loop.landmark.position, { ...loop.cue, gain: 0 });
      // A loop of an earlier building only fades: its position means nothing in the new plan.
      if (loop.building === current) playBeaconSound('beaconExit', current, loop.landmark, who);
      return;
    }
    case 'stop':
      audio.stopLoop(action.id);
      heldLoops.delete(action.id);
      return;
  }
}

/**
 * Moves the beacon driver toward the beacons that should play, updates every playing loop, and
 * returns one edge cue per playing beacon (design "Beacons", "Visual design"). Runs without audio
 * too, because the edge cues are the beacons' visual counterpart.
 */
function updateBeaconLoops(now: number, current: Building, who: Listener): DirectionCue[] {
  const duck = Math.min(duckFactor(now, snapshot), duckFactor(now, placeSnapshot));
  const next = updateBeacons(driver, now, selectBeacons(current, who, beaconsOn));
  driver = next.driver;
  for (const action of next.actions) applyBeaconAction(action, current, who, duck);
  const cues: DirectionCue[] = [];
  for (const [id, phase] of driver.held) {
    const loop = heldLoops.get(id);
    if (phase.phase !== 'playing' || loop === undefined || loop.building !== current) continue;
    const { position, cue, spatialGain } = beaconCue(current, loop.landmark, who, duck);
    audio.updateLoop(id, position, cue);
    loop.cue = cue;
    const strength = 0.15 + 0.45 * Math.min(1, Math.max(0, spatialGain / BEACON_TUNING.maxGain));
    cues.push({ bearing: cue.bearing, strength, color: SCOPE_INK });
  }
  return cues;
}

function updatePanelPose(): void {
  if (explorer === null) return;
  const { position } = explorer;
  ui.status.position.textContent = formatPosition(position);
  ui.status.facing.textContent = panelFacing(headingOf(explorer));
}

/** Gives the engine and the renderer the same listener object (R6.9). */
function syncView(): void {
  viewDirty = false;
  if (listener === null) return;
  audio.setListener(listener);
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
  showPlaces();
}

/** Marks the places list stale; a held turn key changes the words about 20 times a second, so rame redraws it once. */
function showPlaces(scrollToCurrent = false): void {
  placesDirty = true;
  placesScroll ||= scrollToCurrent;
}

/** Rewrites the places list if stale; the Places card is hidden while a practice runs, so it is skipped then. */
function renderPlacesIfDirty(): void {
  if (!placesDirty) return;
  placesDirty = false;
  const scrollToCurrent = placesScroll;
  placesScroll = false;
  if (building === null || listener === null || practice !== null) return;
  renderPlaces(ui.placesList, placeRows(building, listener, cursor), scrollToCurrent);
}

/** Pins `landmark` on the scope and starts its edge cue; a newer pin replaces the cue. */
function pinLandmark(landmark: Landmark, now: number): void {
  overlay?.pin(landmark.index, now);
  pinCue = { landmarkIndex: landmark.index, startSeconds: now };
}

/** The pin's edge cue at `now`, or `null` once it has faded (design "Visual design", Direction cues). */
function pinEdgeCue(now: number, current: Building, who: Listener): DirectionCue | null {
  if (pinCue === null) return null;
  const elapsed = now - pinCue.startSeconds;
  const landmark = current.landmarks[pinCue.landmarkIndex];
  if (elapsed >= PIN_CUE_SECONDS || landmark === undefined) {
    pinCue = null;
    return null;
  }
  // Recomputed every frame, so the cue follows a turn.
  return {
    bearing: relativeBearing(who, landmark.position),
    strength: PIN_CUE_STRENGTH * (1 - elapsed / PIN_CUE_SECONDS),
    color: SCOPE_INK,
  };
}

/**
 * Plays the sound of `landmark` (browse, `F` arrival, practice feedback) so that place sounds never
 * overlap: while one plays, the newest request waits for it (latest wins), and the continuous beacon
 * loops duck for its length so they cannot mask it.
 */
function playPlaceSound(landmark: Landmark, now: number): void {
  if (now < placeBusyUntilSeconds) {
    pendingPlaceSound = landmark;
    return;
  }
  pendingPlaceSound = null;
  if (building === null || listener === null) return;
  if (viewDirty) syncView();
  playSounds([landmarkSound(building, listener, landmark, picker)]);
  placeBusyUntilSeconds = now + PLACE_GAP_SECONDS;
  placeSnapshot = { startSeconds: now, endSeconds: placeBusyUntilSeconds, factor: PLACE_DUCK_FACTOR };
}

/** Starts the waiting place sound once the one playing has ended. */
function advancePlaceSound(now: number): void {
  if (pendingPlaceSound !== null && now >= placeBusyUntilSeconds) playPlaceSound(pendingPlaceSound, now);
}

function placeCommand(direction: 1 | -1, now: number): void {
  if (building === null || listener === null) return;
  if (viewDirty) syncView();
  const landmark = stepCursor(building, listener, cursor, direction);
  if (landmark === null) {
    announce(NO_PLACES, 'polite');
    return;
  }
  cursor = landmark.emitterId;
  playPlaceSound(landmark, now);
  announce(`${landmarkPhrase(building, listener, landmark)}.`, 'polite');
  showPlaces(true);
  pinLandmark(landmark, now);
}

function faceCommand(now: number): void {
  if (building === null || explorer === null || listener === null) return;
  const landmark = building.landmarks.find((l) => l.emitterId === cursor);
  if (landmark === undefined) {
    announce(CHOOSE_A_PLACE, 'polite');
    return;
  }
  if (isAtPlace(listener, landmark.position)) {
    announce(`You are at ${landmark.name}.`, 'polite');
    return;
  }
  const steps = faceSteps(listener, landmark.position);
  if (steps === 0) {
    // Already ahead: nothing to turn, but the user still hears and sees which place is ahead.
    pinLandmark(landmark, now);
    announce(`Facing ${landmark.name}, ${formatHeading(headingOf(explorer))}.`, 'polite');
    return;
  }
  faceRun = { remainingSteps: steps, landmark };
  pinLandmark(landmark, now);
}

/** Takes the next step of the `F` turn when it is due, keeps the place lit, and announces the arrival. */
function advanceFaceRun(now: number): void {
  if (faceRun === null || building === null || explorer === null) return;
  const { remainingSteps, landmark } = faceRun;
  // The ring, the name, and the edge cue stay on the place for the whole turn.
  pinLandmark(landmark, now);
  if (now - lastTurnSeconds < TURN_REPEAT_SECONDS) return;
  lastTurnSeconds = now;
  const direction = remainingSteps > 0 ? 1 : -1;
  const arrived = remainingSteps === direction;
  poseChanged(turn(explorer, direction), now);
  faceRun = arrived ? null : { remainingSteps: remainingSteps - direction, landmark };
  if (arrived && listener !== null) {
    // The place is now ahead, so its sound comes from the front.
    playPlaceSound(landmark, now);
    announce(`Facing ${landmark.name}, ${formatHeading(headingOf(explorer))}.`, 'polite');
  }
}

/** Ends the practice mode: beacons, markers, the Places card, and the Test stage go back (R18.7, R18.9). */
function endPracticeMode(): void {
  setBeacons(beaconsBeforePractice);
  ui.placesCard.hidden = false;
  overlay?.setMarkersVisible(true);
  setTestStageActive(ui.stageStrip, false);
  showPlaces();
}

function practiceCommand(now: number): void {
  if (building === null || listener === null) return;
  if (practice !== null) {
    practice = null;
    endPracticeMode();
    renderPractice(ui.practiceCard, null);
    announce(PRACTICE_STOPPED, 'polite');
    return;
  }
  const started = startPractice(building, listener, (Math.random() * 2 ** 32) >>> 0);
  if (started === null) {
    announce(PRACTICE_NEEDS_PLACES, 'polite');
    return;
  }
  practice = started;
  cancelSweepOnMove(now);
  cursor = null;
  // A pin from before the practice must not mark a place.
  pinCue = null;
  pendingPlaceSound = null;
  overlay?.clearPins();
  // The next frame releases the beacon loops with their usual exit sounds, as for M.
  beaconsBeforePractice = beaconsOn;
  setBeacons(false);
  ui.placesCard.hidden = true;
  overlay?.setMarkersVisible(false);
  setTestStageActive(ui.stageStrip, true);
  renderPractice(ui.practiceCard, practiceView(started, building));
  announcePracticeText(startText(started, building), now);
}

/** Announces a practice text and keeps the announcement slot for it (`PRACTICE_TEXT_HOLD_SECONDS`). */
function announcePracticeText(text: string, now: number): void {
  practiceTextHoldUntilSeconds = now + PRACTICE_TEXT_HOLD_SECONDS;
  announce(text, 'polite');
}

function answerCommand(now: number): void {
  if (building === null || listener === null || practice === null) return;
  if (viewDirty) syncView();
  const result = answerPractice(practice, building, listener);
  const target = building.landmarks[result.answer.landmarkIndex]!;
  playPlaceSound(target, now);
  pinLandmark(target, now);
  announcePracticeText(answerText(result, building, listener), now);
  if (isFinished(result.practice)) {
    practice = null;
    endPracticeMode();
    renderPractice(ui.practiceCard, practiceView(result.practice, building));
  } else {
    practice = result.practice;
    renderPractice(ui.practiceCard, practiceView(practice, building));
  }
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
  if (now >= practiceTextHoldUntilSeconds) announce(`Facing ${formatHeading(headingOf(next))}.`, 'polite');
}

function whereAmICommand(): void {
  if (building === null || listener === null) return;
  playUi('whereAmI');
  announce(whereAmI(building, listener), 'polite');
}

function toggleBlackout(): void {
  blackoutOn = !blackoutOn;
  ui.blackout.hidden = !blackoutOn;
  playUi(blackoutOn ? 'toggleOn' : 'toggleOff');
  announce(blackoutOn ? 'Blackout on. Sound and keys still work. Press B to turn it off.' : 'Blackout off.', 'polite');
}

/** Opens the help dialog and moves focus to its heading (design "Help panel content"). */
function openHelp(): void {
  if (ui.helpDialog.open) return;
  helpOpener = document.activeElement;
  ui.helpDialog.showModal();
  ui.helpTitle.focus();
  playUi('uiTick');
}

/** Hides the Import problems panel; `moveFocus` says focus was inside it and must not be lost. */
function closeImportProblems(moveFocus: boolean): void {
  ui.importProblems.hidden = true;
  playUi('uiTick');
  // The Import button is the control the panel belongs to.
  if (moveFocus) ui.importButton.focus();
}


function dispatch(command: Command, repeat: boolean, now: number): void {
  // The user takes over: any of these stops the `F` turn where it is.
  if (faceRun !== null && CANCELS_FACE.has(command.type)) faceRun = null;
  if (practice !== null && isRefusedInPractice(command)) {
    // Once per key press, and not over a practice text that waits for the throttle.
    if (!repeat && now >= practiceTextHoldUntilSeconds) announce(NOT_DURING_PRACTICE, 'polite');
    return;
  }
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
      // During a practice Enter answers.
      if (practice === null) startSweep(now);
      else answerCommand(now);
      return;
    case 'place':
      placeCommand(command.direction, now);
      return;
    case 'face':
      faceCommand(now);
      return;
    case 'practice':
      practiceCommand(now);
      return;
    case 'beacons':
      toggleBeacons();
      return;
    case 'volume':
      volumeCommand(command.delta);
      return;
    case 'whereAmI':
      whereAmICommand();
      return;
    case 'blackout':
      toggleBlackout();
      return;
    case 'help':
      openHelp();
      return;
    case 'close':
      // Esc inside the help dialog never gets here: the dialog context resolves no keys.
      if (!ui.importProblems.hidden) closeImportProblems(ui.importProblems.contains(document.activeElement));
      return;
  }
}

/** The key context rule of the design's "Keyboard" section. */
function keyContext(): KeyContext {
  if (ui.startNotice.open || ui.helpDialog.open) return 'dialog';
  const active = document.activeElement;
  return active === null || active === ui.explorer || active === document.body ? 'explorer' : 'page';
}

/**
 * The one place a building becomes current (design "Startup", step 5). The old building's loops
 * are released by the next frame: their ids carry the old serial, so they are no longer desired.
 */
function loadBuilding(next: Building, announcement: string, sample: Sample | null = null): void {
  // The old renderer and markers are cleared below, so no sector of the old sweep needs a pulse.
  sweep = null;
  snapshot = null;
  bump = null;
  building = next;
  setBeacons(true);
  cursor = null;
  practice = null;
  pinCue = null;
  faceRun = null;
  pendingPlaceSound = null;
  beaconLandmarks = new Map(
    next.landmarks.filter((landmark) => landmark.kind !== null).map((landmark) => [loopId(next, landmark), landmark]),
  );
  explorer = createExplorer(next);
  listener = listenerOf(explorer);
  overlay?.clear();
  // `clear` keeps the visibility flag, so a load during a practice shows the markers again.
  overlay?.setMarkersVisible(true);
  recreateRenderer();
  syncView();
  ui.placesTitle.textContent = next.name;
  ui.placesCard.hidden = false;
  renderPractice(ui.practiceCard, null);
  setTestStageActive(ui.stageStrip, false);
  updatePanelPose();
  showPlaces();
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
    playUi('error');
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

/**
 * Repeats every arrow that is down, at the step and turn intervals that `dispatch` enforces. A key that
 * stopped resolving (a dialog opened, focus moved to a control) is forgotten.
 */
function advanceHeldArrows(now: number): void {
  for (const key of heldArrows) {
    const command = resolveKey(
      { key, shiftKey: shiftHeld, ctrlKey: false, altKey: false, metaKey: false, repeat: false },
      keyContext(),
    );
    if (command === null) heldArrows.delete(key);
    else dispatch(command, true, now);
  }
}

/** Design "Startup, frame loop, and teardown", step 4. */
function frame(): void {
  frameId = requestAnimationFrame(frame);
  const now = performance.now() / 1000;
  // Before the building check, so a pending "audio unavailable" or sample failure still gets out.
  // Not while help is open: the modal makes the live regions inert, so the text waits for the close.
  if (!ui.helpDialog.open) applyThrottle(tick(throttle, now));
  if (building === null || listener === null) return;
  advanceHeldArrows(now);
  advanceFaceRun(now);
  advancePlaceSound(now);
  if (viewDirty) syncView();
  renderPlacesIfDirty();
  advanceSweep(now);
  const cues = updateBeaconLoops(now, building, listener);
  const flash = bumpCue(now);
  if (flash !== null) cues.push(flash);
  const pinned = pinEdgeCue(now, building, listener);
  if (pinned !== null) cues.push(pinned);
  sonar?.setDirectionCues(cues);
  overlay?.draw(now, building, listener, pixelsPerMeter);
}

async function start(): Promise<void> {
  started = true;
  // The only engine creation: it must run inside the Start gesture (autoplay policy, R2.2),
  // before awaiting the bank, which may still be rendering.
  audio.open(volume);
  ui.startNotice.close();
  // Sized synchronously here, so the first renderer below gets the real device pixel ratio.
  sizer = createCanvasSizer(ui.explorer, [ui.sonarCanvas, ui.overlayCanvas], (_dpr, dprChanged) => {
    // The renderer bakes `pixelsPerMeter` in at creation; its pulses are lost, which is accepted.
    if (dprChanged) recreateRenderer();
  });
  overlay = createOverlay(ui.overlayCanvas, { reducedMotion });
  ui.explorer.focus();
  frameId = requestAnimationFrame(frame);
  // A failed open or a failed render both mean audio unavailable; `useBank` disposes the engine then.
  const audioAvailable = audio.useBank(await bankReady);
  // pagehide clears the frame loop; nothing may start after that teardown.
  if (frameId === null) return;
  // Announced after the modal closes, because content outside an open modal is inert.
  if (!audioAvailable) announce(AUDIO_UNAVAILABLE, 'assertive');
  // A sample or import chosen while the bank was rendering wins over the default.
  if (building === null) loadSample(CLINIC);
  // The first sound after Start is the quiet start chime (hearing safety).
  playUi('start');
}

document.addEventListener('keydown', (event) => {
  shiftHeld = event.shiftKey;
  const command = resolveKey(event, keyContext());
  if (command === null) return;
  // Space and the arrows must never scroll the page or press a focused button twice.
  event.preventDefault();
  // Before Start, or if the first sample failed, there is nothing to act on.
  if (building === null) return;
  // A key press is a user gesture, so a context the browser left suspended can resume now.
  audio.resumeIfSuspended();
  if (event.key.startsWith('Arrow')) {
    // The frame loop repeats a held arrow, so the OS key repeat is not needed and not used.
    heldArrows.add(event.key);
    if (event.repeat) return;
  }
  dispatch(command, event.repeat, performance.now() / 1000);
});
document.addEventListener('keyup', (event) => {
  shiftHeld = event.shiftKey;
  heldArrows.delete(event.key);
});
// A key released while the window has no focus never sends its keyup.
window.addEventListener('blur', () => heldArrows.clear());

ui.volumeSlider.addEventListener('input', () => applyVolume(Number(ui.volumeSlider.value) / 100));

for (const sample of SAMPLES) sample.button.addEventListener('click', () => loadSample(sample));
ui.importButton.addEventListener('click', () => ui.importInput.click());
ui.importInput.addEventListener('change', () => {
  const file = ui.importInput.files?.[0];
  // Cleared so that choosing the same file again fires `change` again.
  ui.importInput.value = '';
  if (file !== undefined) void openFile(file, false);
});
// Dismiss had focus (or was clicked) and is now hidden, so focus moves on.
ui.importDismiss.addEventListener('click', () => closeImportProblems(true));

ui.helpButton.addEventListener('click', openHelp);
ui.helpClose.addEventListener('click', () => ui.helpDialog.close());
// One handler for Close and Esc: the native dialog fires `close` for both.
ui.helpDialog.addEventListener('close', () => {
  playUi('uiTick');
  const opener = helpOpener;
  helpOpener = null;
  // Focus on the body means the explorer context, so the explorer is the useful place to return to.
  if (opener instanceof HTMLElement && opener !== document.body && opener.isConnected) opener.focus();
  else ui.explorer.focus();
});
// Without preventDefault on both events, the browser opens a dropped file and leaves the app.
window.addEventListener('dragover', (event) => event.preventDefault());
window.addEventListener('drop', (event) => {
  event.preventDefault();
  // Behind a modal its outcome could be neither seen nor heard.
  if (ui.helpDialog.open || ui.startNotice.open) return;
  const files = event.dataTransfer?.files;
  const file = files?.[0];
  if (files === undefined || file === undefined) return;
  void openFile(file, files.length > 1);
});

renderHelp(ui.helpContent, helpModel());
renderStages(ui.stageStrip, stageModel());

ui.startNotice.addEventListener('cancel', (event) => event.preventDefault());
// Chrome ignores a prevented cancel on a repeated Esc without user activation; Start stays the only way on.
ui.startNotice.addEventListener('close', () => {
  if (!started) ui.startNotice.showModal();
});
ui.startButton.addEventListener('click', () => void start(), { once: true });

window.addEventListener('pagehide', () => {
  if (frameId !== null) cancelAnimationFrame(frameId);
  frameId = null;
  heldArrows.clear();
  sonar?.dispose();
  sonar = null;
  sizer?.dispose();
  sizer = null;
  // Stops every beacon loop and one-shot and closes the context.
  audio.dispose();
});
// pagehide tore everything down, so a page restored from the back/forward cache starts over.
window.addEventListener('pageshow', (event) => {
  if (event.persisted) location.reload();
});

showVolume();
ui.startNotice.showModal();
