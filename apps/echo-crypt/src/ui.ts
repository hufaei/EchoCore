/**
 * DOM adapter: screens, dialogs, the HUD, captions, the live region, and settings storage.
 * Level text and errors are shown with `textContent` only.
 */
import { controlsModel, SNEAK_HINT } from './controls';
import type { Caption } from './captions';
import { parseFlag, parseVolume, STORAGE_KEYS } from './settings';
import { parseProgress, serializeProgress } from './progress';

export type ScreenId = 'title' | 'levels' | 'controls' | 'settings' | 'card' | 'play';

export const $ = <T extends HTMLElement = HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (el === null) throw new Error(`missing element #${id}`);
  return el as T;
};

export function showScreen(id: ScreenId): void {
  for (const section of document.querySelectorAll<HTMLElement>('main#screens > .screen')) {
    section.hidden = section.id !== `screen-${id}`;
  }
  document.body.classList.toggle('playing', id === 'play');
  const first = document.querySelector<HTMLElement>(`#screen-${id} button:not([hidden])`);
  first?.focus();
}

/** Writes to the polite live region; clearing first makes a repeated message announce again. */
export function announce(text: string): void {
  const live = $('live');
  live.textContent = '';
  requestAnimationFrame(() => {
    live.textContent = text;
  });
}

// Settings storage (R14.5): each field falls back on its own; storage errors keep session-only values.
export interface Settings {
  volume: number;
  reducedIntensity: boolean;
  captions: boolean;
}

export const storage = {
  works: true,
  read(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      this.works = false;
      return null;
    }
  },
  write(key: string, value: string): void {
    try {
      localStorage.setItem(key, value);
    } catch {
      this.works = false;
      renderStorageNote();
    }
  },
};

export function loadSettings(): Settings {
  return {
    volume: parseVolume(storage.read(STORAGE_KEYS.volume)),
    reducedIntensity: parseFlag(storage.read(STORAGE_KEYS.reducedIntensity), false),
    captions: parseFlag(storage.read(STORAGE_KEYS.captions), false),
  };
}

export function loadProgress(ids: readonly string[]): readonly string[] {
  return parseProgress(storage.read(STORAGE_KEYS.progress), ids);
}

export function saveProgress(cleared: readonly string[]): void {
  storage.write(STORAGE_KEYS.progress, serializeProgress(cleared));
}

function renderStorageNote(): void {
  for (const note of document.querySelectorAll<HTMLElement>('[data-storage-note]')) {
    note.hidden = storage.works;
  }
}

export interface SettingsHandlers {
  onVolume(volume: number): void;
  onReducedIntensity(on: boolean): void;
  onCaptions(on: boolean): void;
}

/** Builds the volume slider and the two checkboxes in every `[data-settings]` container. */
export function buildSettings(settings: Settings, handlers: SettingsHandlers): { sync(): void } {
  const containers = [...document.querySelectorAll<HTMLElement>('[data-settings]')];
  const sliders: HTMLInputElement[] = [];
  const intensity: HTMLInputElement[] = [];
  const captions: HTMLInputElement[] = [];
  containers.forEach((container, n) => {
    container.replaceChildren();
    const row = (labelText: string, input: HTMLInputElement): void => {
      const label = document.createElement('label');
      const span = document.createElement('span');
      span.textContent = labelText;
      label.append(span, input);
      container.append(label);
    };
    const volume = document.createElement('input');
    volume.type = 'range';
    volume.min = '0';
    volume.max = '100';
    volume.step = '5';
    volume.id = `volume-${n}`;
    volume.addEventListener('input', () => {
      settings.volume = Number(volume.value) / 100;
      storage.write(STORAGE_KEYS.volume, String(settings.volume));
      handlers.onVolume(settings.volume);
      sync();
    });
    row('Volume', volume);
    sliders.push(volume);

    const ri = document.createElement('input');
    ri.type = 'checkbox';
    ri.addEventListener('change', () => {
      settings.reducedIntensity = ri.checked;
      storage.write(STORAGE_KEYS.reducedIntensity, String(ri.checked));
      handlers.onReducedIntensity(ri.checked);
      sync();
    });
    row('Reduced intensity', ri);
    intensity.push(ri);

    const cap = document.createElement('input');
    cap.type = 'checkbox';
    cap.addEventListener('change', () => {
      settings.captions = cap.checked;
      storage.write(STORAGE_KEYS.captions, String(cap.checked));
      handlers.onCaptions(cap.checked);
      sync();
    });
    row('Sound captions', cap);
    captions.push(cap);

    const note = document.createElement('p');
    note.className = 'note';
    note.dataset['storageNote'] = '';
    note.textContent = 'Settings will not be saved in this browser.';
    container.append(note);
  });
  const sync = (): void => {
    const percent = Math.round(settings.volume * 100);
    for (const s of sliders) {
      s.value = String(percent);
      s.setAttribute('aria-valuetext', `${percent} percent`);
    }
    for (const c of intensity) c.checked = settings.reducedIntensity;
    for (const c of captions) c.checked = settings.captions;
    renderStorageNote();
  };
  sync();
  return { sync };
}

/** Fills both controls tables from the binding table. */
export function buildControls(): void {
  for (const id of ['controls-body', 'dlg-controls-body']) {
    const body = $(id);
    body.replaceChildren();
    for (const row of controlsModel()) {
      const tr = document.createElement('tr');
      const action = document.createElement('td');
      action.textContent = row.action;
      const keys = document.createElement('td');
      for (const k of row.keys) {
        const kbd = document.createElement('kbd');
        kbd.textContent = k;
        keys.append(kbd);
      }
      tr.append(action, keys);
      body.append(tr);
    }
  }
  $('controls-hint').textContent = SNEAK_HINT;
}

export interface LevelEntry {
  readonly id: string;
  readonly name: string;
  readonly state: 'cleared' | 'open' | 'locked' | 'unavailable';
  readonly detail?: string;
}

/** Renders the level list; locked and unavailable levels stay focusable with `aria-disabled`. */
export function renderLevelList(entries: readonly LevelEntry[], onPick: (index: number) => void): void {
  const list = $('level-list');
  list.replaceChildren();
  const buttons: HTMLButtonElement[] = [];
  entries.forEach((entry, index) => {
    const li = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    const name = document.createElement('span');
    name.textContent = `${index + 1}. ${entry.name}`;
    const state = document.createElement('span');
    state.className = `state ${entry.state}`;
    state.textContent = entry.state === 'cleared' ? 'Cleared'
      : entry.state === 'locked' ? 'Locked'
        : entry.state === 'unavailable' ? `Unavailable: ${entry.detail ?? ''}`
          : 'Open';
    button.append(name, state);
    if (entry.state === 'locked' || entry.state === 'unavailable') button.setAttribute('aria-disabled', 'true');
    button.addEventListener('click', () => {
      if (button.getAttribute('aria-disabled') !== 'true') onPick(index);
    });
    button.addEventListener('keydown', (e) => {
      const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
      if (step === 0) return;
      e.preventDefault();
      buttons[(index + step + buttons.length) % buttons.length]?.focus();
    });
    buttons.push(button);
    li.append(button);
    list.append(li);
  });
}

// HUD (aria-hidden; the live region carries the same news).
export interface HudState {
  readonly noise: number;
  readonly stones: number;
  readonly hasKey: boolean;
  /** Fraction of the clap cooldown that has passed, 1 when ready. */
  readonly clapReady: number;
  readonly overlay: boolean;
  readonly hint: string;
  readonly door: string;
}

let lastHud = '';
export function renderHud(hud: HudState): void {
  const key = JSON.stringify(hud);
  if (key === lastHud) return;
  lastHud = key;
  const noise = $('hud-noise');
  noise.style.transform = `scaleX(${hud.noise})`;
  noise.classList.toggle('loud', hud.noise > 0.6);
  $('hud-stones').textContent = `Stones ${hud.stones}`;
  const k = $('hud-key');
  k.textContent = hud.hasKey ? 'Key: taken' : 'Key: none';
  k.classList.toggle('taken', hud.hasKey);
  const clap = $('hud-clap');
  clap.style.setProperty('--ready', String(hud.clapReady));
  clap.classList.toggle('ready', hud.clapReady >= 1);
  $('hud-clap-label').textContent = hud.clapReady >= 1 ? 'Clap ready' : 'Clap';
  $('hud-overlay').hidden = !hud.overlay;
  const hint = $('hud-hint');
  if (hud.hint !== '') hint.textContent = hud.hint;
  hint.classList.toggle('shown', hud.hint !== '');
  $('hud-door').textContent = hud.door;
}

/** Briefly flashes a HUD element (a denied clap or throw). */
export function flashHud(id: 'hud-clap' | 'hud-stones'): void {
  const el = $(id);
  el.classList.remove('denied');
  void el.offsetWidth; // restart the animation
  el.classList.add('denied');
}

let lastCaptions = '';
export function renderCaptions(captions: readonly Caption[]): void {
  const key = captions.map((c) => c.text + c.untilSeconds).join('|');
  if (key === lastCaptions) return;
  lastCaptions = key;
  $('captions').replaceChildren(...captions.map((c) => {
    const p = document.createElement('p');
    p.textContent = c.text;
    return p;
  }));
}

/** The lose flash: blood to 0.35 over 120 ms, then black over 600 ms, with a short shake; or a slow fade. */
export function playEnding(kind: 'won' | 'lost', reducedIntensity: boolean, reducedMotion: boolean): void {
  const flash = $('flash');
  if (kind === 'won') return;
  if (reducedIntensity) {
    flash.animate([{ background: '#030305', opacity: 0 }, { background: '#030305', opacity: 1 }], { duration: 900, fill: 'forwards', easing: 'ease-out' });
    return;
  }
  flash.animate(
    [
      { background: '#b3122e', opacity: 0 },
      { background: '#b3122e', opacity: 0.35, offset: 0.17 },
      { background: '#030305', opacity: 1 },
    ],
    { duration: 720, fill: 'forwards', easing: 'ease-out' },
  );
  if (!reducedMotion) {
    const stage = $('stage');
    stage.classList.remove('shake');
    void stage.offsetWidth;
    stage.classList.add('shake');
  }
}

export function clearEnding(): void {
  const flash = $('flash');
  for (const a of flash.getAnimations()) a.cancel();
  $('stage').classList.remove('shake');
}

export function formatTime(seconds: number): string {
  const s = Math.floor(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
