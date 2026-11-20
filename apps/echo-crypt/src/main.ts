/**
 * EchoCrypt entry point: startup, the frame loop, event dispatch, and teardown. Rules live in the
 * pure modules; this file only wires them to the DOM, the audio engine, and the canvases.
 */
import './style.css';
import { relativeBearing, wallsBetween } from '@jltnoorg/echocore';
import type { Listener, Vec2 } from '@jltnoorg/echocore';
import { createEngine, createGameAudio } from './audio';
import type { GameAudio } from './audio';
import { planEventSounds, planHeadLocked, planLoops, planSyllable } from './audio-plan';
import type { MixContext } from './audio-plan';
import { captionFor, EMPTY_CAPTIONS, pushCaption, visibleCaptions } from './captions';
import type { CaptionKind, CaptionQueue } from './captions';
import { advanceClock, interpolateListener, STEP_SECONDS } from './clock';
import { CLAP_COOLDOWN_STEPS, THREAT_RANGE_METERS } from './config';
import { closestPointOnSegment, distance } from './geometry';
import { hearingOverlayModel } from './hearing-overlay';
import { addMouseTurn, EMPTY_LATCH, KEY_BINDINGS, pressKey, releaseAll, releaseKey, resolveKey, takeFrame } from './input';
import type { InputLatch } from './input';
import type { Level } from './level';
import { loadShippedLevels, SHIPPED_LEVEL_TEXTS } from './levels';
import { createRng } from './rng';
import { MURMUR_SEED, SILENT_MURMUR, tickMurmur } from './murmur';
import type { Mood, MurmurState } from './murmur';
import { isUnlocked, markCleared } from './progress';
import { planClapReveal, planStonePulse } from './reveal';
import type { MarkerReveal } from './reveal';
import { createInitialState, doorWall, step } from './sim';
import type { SimEvent, SimState } from './sim';
import { POOLS, RECIPE_LIST } from './synth/recipes';
import { renderBank } from './synth/render';
import type { SoundBank } from './synth/render';
import { threatCues } from './threat';
import {
  $, announce, buildControls, buildSettings, clearEnding, flashHud, formatTime, loadProgress, loadSettings,
  playEnding, renderCaptions, renderHud, renderLevelList, saveProgress, showScreen,
} from './ui';
import type { LevelEntry, ScreenId } from './ui';
import { createVariantPicker, VARIANT_SEED } from './variants';
import { createView } from './view';
import type { GameView, Outline } from './view';

// ---------------------------------------------------------------------------------------------
// Startup state

const reducedMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const settings = loadSettings();
const shipped = loadShippedLevels(SHIPPED_LEVEL_TEXTS);
const orderedIds = shipped.map((s) => s.id);
let cleared = loadProgress(orderedIds);
const attempts = new Map<string, number>();

let bank: SoundBank | null = null;
let bankFailed = false;
let bankProgress = 0;
const bankWaiters: (() => void)[] = [];
let audio: GameAudio = createGameAudio(null, null);
let audioStart: Promise<void> | null = null;
/** Captions turn on for the session when audio fails (R2.8). */
let captionsForced = false;

const picker = createVariantPicker(VARIANT_SEED, POOLS);
const murmurRng = createRng(MURMUR_SEED);

const nowSeconds = (): number => performance.now() / 1000;

// Render the sound bank while the title shows (R2.3); no AudioContext is created here.
void renderBank(RECIPE_LIST, (p) => {
  bankProgress = p;
  const bar = document.getElementById('prepare-bar') as HTMLProgressElement | null;
  if (bar !== null) bar.value = p;
})
  .then((b) => {
    bank = b;
  })
  .catch(() => {
    bankFailed = true;
  })
  .finally(() => {
    for (const w of bankWaiters.splice(0)) w();
  });

// ---------------------------------------------------------------------------------------------
// Menus

let current: ScreenId = 'title';

function goto(id: ScreenId): void {
  current = id;
  showScreen(id);
}

function levelEntries(): LevelEntry[] {
  return shipped.map((s, i) => {
    if (!s.playable) return { id: s.id, name: s.id, state: 'unavailable', detail: s.firstError.message };
    if (!isUnlocked(i, orderedIds, cleared)) return { id: s.id, name: s.level.name, state: 'locked' };
    return { id: s.id, name: s.level.name, state: cleared.includes(s.id) ? 'cleared' : 'open' };
  });
}

function playableIndex(index: number): boolean {
  const s = shipped[index];
  return s !== undefined && s.playable && isUnlocked(index, orderedIds, cleared);
}

/** The first unlocked level not yet cleared, else the last playable one. */
function beginIndex(): number {
  const open = shipped.findIndex((s, i) => playableIndex(i) && !cleared.includes(s.id));
  if (open >= 0) return open;
  for (let i = shipped.length - 1; i >= 0; i--) if (playableIndex(i)) return i;
  return -1;
}

function showLevels(): void {
  renderLevelList(levelEntries(), (i) => void startFromMenu(i));
  goto('levels');
}

/** Menus place the engine listener here, so head-locked menu sounds sit 1 m ahead of it. */
const listenerForMenus: Listener = { position: { x: 0, y: 0 }, heading: -Math.PI / 2 };

function playMenuSound(id: string, listener: Listener = listenerForMenus): void {
  if (!audio.available) return;
  audio.setListener(listener);
  audio.play(planHeadLocked(id, listener, picker, mixNow()));
}

const menuSound = (id: 'uiMove' | 'uiSelect' | 'uiBack'): void => {
  if (current !== 'play') playMenuSound(id);
};

function mixNow(): MixContext {
  const now = nowSeconds();
  return { now, snapshots: audio.snapshots(now), reducedIntensity: settings.reducedIntensity };
}

const settingsUi = buildSettings(settings, {
  onVolume: (v) => {
    audio.setVolume(v);
    menuSound('uiMove');
  },
});
buildControls();

$('btn-begin').addEventListener('click', () => {
  const index = beginIndex();
  if (index >= 0) void startFromMenu(index);
});
$('btn-levels').addEventListener('click', () => {
  menuSound('uiSelect');
  showLevels();
});
$('btn-controls').addEventListener('click', () => {
  menuSound('uiSelect');
  goto('controls');
});
$('btn-settings').addEventListener('click', () => {
  menuSound('uiSelect');
  settingsUi.sync();
  goto('settings');
});
for (const back of document.querySelectorAll<HTMLButtonElement>('[data-back]')) {
  back.addEventListener('click', () => {
    menuSound('uiBack');
    goto('title');
  });
}
document.addEventListener('focusin', (e) => {
  if (e.target instanceof HTMLButtonElement && current !== 'play') menuSound('uiMove');
});

// ---------------------------------------------------------------------------------------------
// Audio start: only inside the gesture that first starts play (R2.2).

function waitForBank(): Promise<void> {
  if (bank !== null || bankFailed) return Promise.resolve();
  // A modal on every screen (R2.4); it also blocks further clicks while it waits.
  const prepare = $<HTMLDialogElement>('dlg-prepare');
  ($('prepare-bar') as HTMLProgressElement).value = bankProgress;
  prepare.addEventListener('cancel', (e) => e.preventDefault());
  prepare.showModal();
  return new Promise((resolve) => bankWaiters.push(() => {
    prepare.close();
    resolve();
  }));
}

function notice(text: string): Promise<void> {
  const dialog = $<HTMLDialogElement>('dlg-notice');
  $('notice-text').textContent = text;
  return new Promise((resolve) => {
    const listeners = new AbortController();
    const done = (e?: Event): void => {
      e?.preventDefault();
      listeners.abort();
      dialog.close();
      resolve();
    };
    const signal = listeners.signal;
    $('btn-notice').addEventListener('click', done, { signal });
    // "Press any key": any key press in the notice is the resuming gesture (R2.5).
    dialog.addEventListener('keydown', done, { signal });
    dialog.addEventListener('cancel', done, { signal });
    dialog.showModal();
  });
}

/** Memoized: the first play gesture creates the engine; later calls wait for the same start. */
function startAudio(): Promise<void> {
  audioStart ??= createAudioOnce();
  return audioStart;
}

async function createAudioOnce(): Promise<void> {
  let engine = null;
  try {
    engine = createEngine(settings.volume);
  } catch {
    engine = null;
  }
  await waitForBank();
  if (engine === null || bank === null) {
    captionsForced = true;
    if (engine !== null) void engine.dispose();
    audio = createGameAudio(null, null);
    await notice('Audio could not start. You can play without sound. Sound captions are on.');
    return;
  }
  audio = createGameAudio(engine, bank);
  if (engine.context.state === 'suspended') {
    // Some browsers keep the context suspended; the next gesture resumes it (R2.5).
    await notice('Press any key to turn on sound.');
    await engine.resume().catch(() => undefined);
  }
}

/** True while a start from a menu waits for audio, so a second click cannot start a second level. */
let starting = false;

async function startFromMenu(index: number): Promise<void> {
  if (starting || !playableIndex(index)) return;
  starting = true;
  try {
    await startAudio();
    startLevel(index);
  } finally {
    starting = false;
  }
}

// ---------------------------------------------------------------------------------------------
// A level in play

interface Session {
  readonly index: number;
  readonly level: Level;
  readonly attempt: number;
  prev: SimState;
  state: SimState;
  acc: number;
  alpha: number;
  latch: InputLatch;
  paused: boolean;
  ended: boolean;
  started: boolean;
  lastFrame: number;
  levelStart: number;
  doorOpeningSince: number | null;
  markers: MarkerReveal[];
  door: { a: Vec2; b: Vec2; revealAt: number } | null;
  doorFlash: Outline | null;
  doorOpening: Outline | null;
  keyGlint: { position: Vec2; at: number } | null;
  scrapes: Outline[];
  murmurs: Map<string, MurmurState>;
  captions: CaptionQueue;
  overlay: boolean;
  doorHintUntil: number;
  playSeconds: number;
  clapped: boolean;
  movedMeters: number;
  pointerWasLocked: boolean;
}

let session: Session | null = null;
let view: GameView | null = null;
let frameId: number | null = null;

const sonarCanvas = $<HTMLCanvasElement>('sonar');
const overlayCanvas = $<HTMLCanvasElement>('overlay');

function onBeforeUnload(e: BeforeUnloadEvent): void {
  e.preventDefault();
  // Safari still needs returnValue to ask.
  e.returnValue = '';
}

function startLevel(index: number): void {
  const entry = shipped[index];
  if (entry === undefined || !entry.playable) return;
  leaveLevel();
  const level = entry.level;
  const attempt = attempts.get(level.id) ?? 0;
  attempts.set(level.id, attempt + 1);
  const state = createInitialState(level, attempt);
  const now = nowSeconds();
  session = {
    index, level, attempt, prev: state, state, acc: 0, alpha: 0, latch: EMPTY_LATCH, paused: false, ended: false,
    started: false, lastFrame: now, levelStart: now, doorOpeningSince: null, markers: [], door: null, doorFlash: null,
    doorOpening: null, keyGlint: null, scrapes: [], murmurs: new Map(), captions: EMPTY_CAPTIONS, overlay: false,
    doorHintUntil: 0, playSeconds: 0, clapped: false, movedMeters: 0, pointerWasLocked: false,
  };
  clearEnding();
  // The level card, with the toll; any key skips it (R16.5).
  $('card-kicker').textContent = `Level ${index + 1}`;
  $('card-name').textContent = level.name;
  goto('card');
  // Head-locked to the player start, where the listener will be when play begins, so the toll does not jump.
  playMenuSound('levelToll', level.player);
  const s = session;
  const end = (): void => {
    window.removeEventListener('keydown', skip, true);
    clearTimeout(timer);
    if (session !== s || s.started) return;
    beginPlay(s);
    // A blur or a hidden tab during the card still pauses (R4.8).
    if (document.visibilityState === 'hidden' || !document.hasFocus()) pause();
  };
  const skip = (e: KeyboardEvent): void => {
    e.preventDefault();
    end();
  };
  const timer = setTimeout(end, 1600);
  window.addEventListener('keydown', skip, true);
}

function beginPlay(s: Session): void {
  s.started = true;
  goto('play');
  view = createView(sonarCanvas, overlayCanvas, reducedMotion);
  const now = nowSeconds();
  s.levelStart = now;
  s.lastFrame = now;
  window.addEventListener('beforeunload', onBeforeUnload);
  frameId = requestAnimationFrame(frame);
}

function leaveLevel(): void {
  if (frameId !== null) cancelAnimationFrame(frameId);
  frameId = null;
  audio.releaseAll(nowSeconds());
  audio.releaseSnapshot('pause', nowSeconds());
  audio.releaseSnapshot('death', nowSeconds());
  window.removeEventListener('beforeunload', onBeforeUnload);
  if (document.pointerLockElement !== null) document.exitPointerLock();
  view?.dispose();
  view = null;
  session = null;
}

function wraithsAt(s: Session) {
  return s.state.wraiths.map((w, i) => {
    const p = s.prev.wraiths[i] ?? w;
    const a = s.alpha;
    return { id: w.id, index: i, mode: w.mode, position: { x: p.position.x + (w.position.x - p.position.x) * a, y: p.position.y + (w.position.y - p.position.y) * a } };
  });
}

function captionsOn(): boolean {
  return settings.captions || captionsForced;
}

function caption(s: Session, kind: CaptionKind, listener: Listener, at: Vec2, now: number, wraithId?: string): void {
  if (!captionsOn()) return;
  const walls = wallsBetween(s.state.scene, listener.position, at);
  const bearing = distance(listener.position, at) < 1e-9 ? 0 : relativeBearing(listener, at);
  s.captions = pushCaption(s.captions, captionFor(kind, bearing, walls), now, wraithId);
}

function dispatch(s: Session, events: readonly SimEvent[], huntingBefore: boolean, now: number): void {
  const listener = { position: s.state.player.position, heading: s.state.player.heading };
  const plan = planEventSounds(events, {
    listener, scene: s.state.scene, level: s.level, picker, mix: mixNow(), huntingBefore,
    huntingAfter: s.state.wraiths.some((w) => w.mode === 'hunt'),
  });
  for (const id of plan.snapshots) audio.startSnapshot(id, now);
  for (const r of plan.requests) audio.play(r);
  const sonar = view?.sonar;
  const wall = doorWall(s.level);
  const mid = { x: (wall.a.x + wall.b.x) / 2, y: (wall.a.y + wall.b.y) / 2 };

  for (const ev of events) {
    switch (ev.kind) {
      case 'clap': {
        // The pulse and the overlay share one origin time.
        sonar?.pulse(ev.probe);
        const reveal = planClapReveal(s.state.scene, s.level, ev, s.state.player.hasKey, now);
        s.markers = [...reveal.markers];
        s.door = reveal.door;
        s.clapped = true;
        break;
      }
      case 'clapDenied':
        flashHud('hud-clap');
        break;
      case 'throwDenied':
        flashHud('hud-stones');
        if (ev.first) announce('No stones left');
        break;
      case 'footstep':
        if (ev.scrape !== null) {
          const w = s.state.scene.walls.find((x) => x.id === ev.scrape?.wallId);
          if (w !== undefined) {
            // A short piece of the touched wall around the contact point.
            const len = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) || 1;
            const ux = (w.b.x - w.a.x) / len;
            const uy = (w.b.y - w.a.y) / len;
            const c = ev.scrape.point;
            const a = closestPointOnSegment({ x: c.x - ux * 0.6, y: c.y - uy * 0.6 }, w);
            const b = closestPointOnSegment({ x: c.x + ux * 0.6, y: c.y + uy * 0.6 }, w);
            s.scrapes = [...s.scrapes.filter((o) => now - o.at < 0.5), { a, b, at: now }];
          }
        }
        break;
      case 'stoneImpact':
        sonar?.pulse(planStonePulse(s.state.scene, ev.position));
        caption(s, 'stone', listener, ev.position, now);
        break;
      case 'key':
        s.keyGlint = { position: ev.position, at: now };
        s.markers = s.markers.filter((m) => m.kind !== 'key');
        announce('Key taken');
        caption(s, 'key', listener, ev.position, now);
        break;
      case 'doorLocked':
        s.doorFlash = { a: wall.a, b: wall.b, at: now };
        s.doorHintUntil = now + 2;
        announce('The door is locked');
        caption(s, 'lockedDoor', listener, mid, now);
        break;
      case 'doorOpening':
        s.doorOpeningSince = now;
        s.doorOpening = { a: wall.a, b: wall.b, at: now };
        announce('The door is opening');
        caption(s, 'door', listener, mid, now);
        break;
      case 'doorOpen':
        s.doorOpeningSince = null;
        s.door = null;
        announce('The door is open');
        break;
      case 'wraithMode':
        if (ev.to === 'hunt') {
          const w = s.state.wraiths.find((x) => x.id === ev.id);
          if (w !== undefined) caption(s, 'wraithHunting', listener, w.position, now);
        }
        break;
      case 'won':
      case 'lost':
        endLevel(s, ev, now);
        break;
      default:
        break;
    }
  }
}

function endLevel(s: Session, ev: Extract<SimEvent, { kind: 'won' | 'lost' }>, now: number): void {
  s.ended = true;
  audio.releaseAll(now);
  window.removeEventListener('beforeunload', onBeforeUnload);
  if (document.pointerLockElement !== null) document.exitPointerLock();
  playEnding(ev.kind, settings.reducedIntensity, reducedMotion);
  if (ev.kind === 'won') {
    cleared = markCleared(cleared, s.level.id);
    saveProgress(cleared);
    announce('Level cleared');
    $('win-detail').textContent = `${s.level.name} · ${formatTime(ev.seconds)}`;
    $('btn-next').hidden = !playableIndex(s.index + 1);
  } else {
    announce('Caught');
  }
  // The screen follows once the ending sound has started.
  setTimeout(() => {
    if (session !== s) return;
    const dialog = $<HTMLDialogElement>(ev.kind === 'won' ? 'dlg-win' : 'dlg-lose');
    dialog.showModal();
    (dialog.querySelector('button:not([hidden])') as HTMLButtonElement | null)?.focus();
  }, ev.kind === 'won' ? 900 : 750);
}

function frame(t: number): void {
  const s = session;
  if (s === null || view === null) return;
  frameId = requestAnimationFrame(frame);
  const now = t / 1000;
  const frameSeconds = now - s.lastFrame;
  s.lastFrame = now;

  if (!s.paused && !s.ended) {
    const clock = advanceClock(s.acc, frameSeconds);
    s.acc = clock.accSeconds;
    for (let i = 0; i < clock.steps && !s.ended; i++) {
      const taken = takeFrame(s.latch);
      s.latch = taken.latch;
      const huntingBefore = s.state.wraiths.some((w) => w.mode === 'hunt');
      const result = step(s.state, taken.frame, STEP_SECONDS);
      s.prev = s.state;
      s.state = result.state;
      s.movedMeters += distance(s.prev.player.position, s.state.player.position);
      dispatch(s, result.events, huntingBefore, now);
    }
    s.alpha = s.ended ? 1 : clock.alpha;
    s.playSeconds += Math.min(frameSeconds, 0.25);
  } else {
    s.acc = 0;
  }

  const listener = interpolateListener(s.prev.player, s.state.player, s.alpha);
  audio.setListener(listener);
  view.sonar.setView(listener);
  const wraiths = wraithsAt(s);
  const mix = mixNow();

  if (!s.ended) {
    audio.syncLoops(planLoops({
      listener, scene: s.state.scene, floor: s.level.floor, level: s.level, wraiths,
      doorOpeningSinceSeconds: s.doorOpeningSince, levelStartSeconds: s.levelStart, mix,
    }), now);
    // Whispers: one murmur scheduler per active wraith (R13.7).
    for (const w of wraiths) {
      const mood: Mood | null = s.paused || w.mode === 'dormant' ? null : w.mode;
      const m = tickMurmur(s.murmurs.get(w.id) ?? SILENT_MURMUR, now, mood, murmurRng);
      s.murmurs.set(w.id, m.state);
      if (m.syllable !== null) audio.play(planSyllable(m.syllable, listener, s.state.scene, w.position, picker, mix));
      if (mood !== null && distance(listener.position, w.position) <= THREAT_RANGE_METERS) {
        caption(s, 'wraith', listener, w.position, now, w.id);
      }
    }
    view.sonar.setDirectionCues(threatCues(listener, wraiths));
  } else {
    audio.syncLoops([], now);
    view.sonar.setDirectionCues([]);
  }

  view.draw({
    listener, now, markers: s.markers, door: s.door, doorFlash: s.doorFlash, doorOpening: s.doorOpening,
    keyGlint: s.keyGlint, scrapes: s.scrapes, hearing: s.overlay ? hearingOverlayModel(s.state) : null,
  });

  const p = s.state.player;
  let hint = '';
  if (s.index === 0 && !s.ended) {
    if (!s.clapped && s.playSeconds > 2) hint = 'Space to clap';
    else if (s.clapped && s.movedMeters < 3) hint = 'W A S D to move, Q and E or the mouse to turn';
  }
  const doorText = s.state.door.state === 'opening' ? 'Door opening' : now < s.doorHintUntil ? 'Needs the key' : '';
  renderHud({
    noise: p.noise, stones: p.stones, hasKey: p.hasKey, clapReady: 1 - p.clapCooldownSteps / CLAP_COOLDOWN_STEPS,
    overlay: s.overlay, hint, door: doorText,
  });
  renderCaptions(visibleCaptions(s.captions, now));
}

// ---------------------------------------------------------------------------------------------
// Pause, resume, and input

const pauseDialog = $<HTMLDialogElement>('dlg-pause');

function pause(): void {
  const s = session;
  if (s === null || !s.started || s.paused || s.ended) return;
  s.paused = true;
  s.pointerWasLocked = document.pointerLockElement === sonarCanvas;
  s.latch = releaseAll();
  audio.startSnapshot('pause', nowSeconds());
  if (document.pointerLockElement !== null) document.exitPointerLock();
  settingsUi.sync();
  // Announced before the modal makes the live region inert.
  announce('Paused');
  pauseDialog.showModal();
  $('btn-resume').focus();
}

function resume(): void {
  const s = session;
  if (s === null || !s.paused) return;
  s.paused = false;
  s.lastFrame = nowSeconds();
  audio.releaseSnapshot('pause', nowSeconds());
  if (pauseDialog.open) pauseDialog.close();
  menuSound('uiBack');
  if (s.pointerWasLocked) requestLock();
}

function requestLock(): void {
  try {
    const result = sonarCanvas.requestPointerLock() as unknown;
    if (result instanceof Promise) result.catch(() => undefined);
  } catch {
    // Pointer lock refused or unavailable: Q and E still turn.
  }
}

pauseDialog.addEventListener('cancel', (e) => {
  e.preventDefault();
  resume();
});
$('btn-resume').addEventListener('click', resume);
$('btn-restart').addEventListener('click', () => {
  const s = session;
  if (s === null) return;
  pauseDialog.close();
  startLevel(s.index);
});
$('btn-quit').addEventListener('click', () => {
  pauseDialog.close();
  leaveLevel();
  menuSound('uiBack');
  goto('title');
});
$('btn-pause-controls').addEventListener('click', () => {
  const dialog = $<HTMLDialogElement>('dlg-controls');
  dialog.showModal();
  $('btn-controls-close').focus();
});
$('btn-controls-close').addEventListener('click', () => {
  $<HTMLDialogElement>('dlg-controls').close();
  $('btn-pause-controls').focus();
});

function closeEndDialogs(): void {
  for (const id of ['dlg-win', 'dlg-lose']) {
    const d = $<HTMLDialogElement>(id);
    if (d.open) d.close();
  }
}

$('btn-next').addEventListener('click', () => {
  const s = session;
  closeEndDialogs();
  if (s !== null && playableIndex(s.index + 1)) startLevel(s.index + 1);
});
$('btn-retry').addEventListener('click', () => {
  const s = session;
  closeEndDialogs();
  if (s !== null) startLevel(s.index);
});
for (const id of ['btn-win-levels', 'btn-lose-levels']) {
  $(id).addEventListener('click', () => {
    closeEndDialogs();
    leaveLevel();
    showLevels();
  });
}
for (const id of ['dlg-win', 'dlg-lose']) {
  $(id).addEventListener('cancel', (e) => e.preventDefault());
}
$('dlg-lose').addEventListener('keydown', (e) => {
  if (e.code === 'KeyR') {
    e.preventDefault();
    $('btn-retry').click();
  }
});

const boundCodes = new Set(KEY_BINDINGS.flatMap((b) => b.codes));

window.addEventListener('keydown', (e) => {
  const s = session;
  if (s === null || !s.started || s.ended || current !== 'play' || s.paused) return;
  if (boundCodes.has(e.code)) e.preventDefault();
  const command = resolveKey(e.code);
  if (command === 'pause') {
    if (!e.repeat) pause();
    return;
  }
  if (command === 'overlay') {
    if (!e.repeat) s.overlay = !s.overlay;
    return;
  }
  s.latch = pressKey(s.latch, e.code, e.repeat);
});
window.addEventListener('keyup', (e) => {
  if (session !== null) session.latch = releaseKey(session.latch, e.code);
});
window.addEventListener('blur', () => {
  if (session !== null) session.latch = releaseAll();
  pause();
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') pause();
});
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement === null) pause();
});
sonarCanvas.parentElement?.addEventListener('click', () => {
  const s = session;
  if (s !== null && s.started && !s.paused && !s.ended && document.pointerLockElement === null) requestLock();
});
document.addEventListener('mousemove', (e) => {
  const s = session;
  if (s !== null && !s.paused && document.pointerLockElement === sonarCanvas) s.latch = addMouseTurn(s.latch, e.movementX);
});

window.addEventListener('pagehide', () => {
  if (frameId !== null) cancelAnimationFrame(frameId);
  frameId = null;
  view?.dispose();
  view = null;
  audio.dispose();
});
// A page restored from the back/forward cache has a disposed engine; start fresh.
window.addEventListener('pageshow', (e) => {
  if (e.persisted) location.reload();
});

// ---------------------------------------------------------------------------------------------

goto('title');
