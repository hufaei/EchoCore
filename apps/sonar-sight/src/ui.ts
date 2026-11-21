import type { HelpModel, Stage, StageKey } from './help.js';
import type { practiceView } from './practice.js';
import type { PlaceRow } from './study.js';

/** The shell elements from `index.html` that the app reads or writes. */
export interface Shell {
  /** The Help button in the header. */
  readonly helpButton: HTMLButtonElement;
  /** The focusable scope (`role="application"`) that holds both canvases. */
  readonly explorer: HTMLElement;
  readonly sonarCanvas: HTMLCanvasElement;
  readonly overlayCanvas: HTMLCanvasElement;
  /** The values of the "You are here" list. */
  readonly status: {
    readonly position: HTMLElement;
    readonly facing: HTMLElement;
    readonly beacons: HTMLElement;
  };
  /** The "Building" button group in the header (`#controls`). */
  readonly controls: HTMLElement;
  /** The stage strip `<section>` (`#stage-strip`), filled by `renderStages`. */
  readonly stageStrip: HTMLElement;
  /** The Places card (`#places-card`); hidden while a practice runs. */
  readonly placesCard: HTMLElement;
  /** The Places card heading (`#places-title`): the building name. */
  readonly placesTitle: HTMLElement;
  /** The places `<ol>` (`#places-list`), filled by `renderPlaces`. */
  readonly placesList: HTMLOListElement;
  /** The Practice card (`#practice-card`, hidden by default), filled by `renderPractice`. */
  readonly practiceCard: HTMLElement;
  /** The caption bar text (`#caption-text`): the latest announcement. It is not a live region. */
  readonly captionText: HTMLElement;
  readonly sampleClinic: HTMLButtonElement;
  readonly sampleSubway: HTMLButtonElement;
  readonly importButton: HTMLButtonElement;
  readonly importInput: HTMLInputElement;
  readonly volumeSlider: HTMLInputElement;
  /** The visible percent next to the slider; screen readers get `aria-valuetext` instead. */
  readonly volumeValue: HTMLElement;
  readonly importProblems: HTMLElement;
  readonly importSummary: HTMLElement;
  readonly importList: HTMLUListElement;
  readonly importDismiss: HTMLButtonElement;
  readonly startNotice: HTMLDialogElement;
  readonly startButton: HTMLButtonElement;
  readonly helpDialog: HTMLDialogElement;
  /** The help heading (`tabindex="-1"`), which takes focus when the dialog opens. */
  readonly helpTitle: HTMLElement;
  readonly helpContent: HTMLElement;
  readonly helpClose: HTMLButtonElement;
  readonly blackout: HTMLElement;
  readonly politeRegion: HTMLElement;
  readonly assertiveRegion: HTMLElement;
}

function byId<T extends HTMLElement>(id: string, type: new () => T): T {
  const element = document.getElementById(id);
  if (!(element instanceof type)) throw new Error(`SonarSight markup is missing #${id}`);
  return element;
}

/** Looks up every shell element; throws when the markup and the code disagree. */
export function getShell(): Shell {
  return {
    helpButton: byId('help-button', HTMLButtonElement),
    explorer: byId('explorer', HTMLElement),
    sonarCanvas: byId('sonar-canvas', HTMLCanvasElement),
    overlayCanvas: byId('overlay-canvas', HTMLCanvasElement),
    status: {
      position: byId('status-position', HTMLElement),
      facing: byId('status-facing', HTMLElement),
      beacons: byId('status-beacons', HTMLElement),
    },
    controls: byId('controls', HTMLElement),
    stageStrip: byId('stage-strip', HTMLElement),
    placesCard: byId('places-card', HTMLElement),
    placesTitle: byId('places-title', HTMLElement),
    placesList: byId('places-list', HTMLOListElement),
    practiceCard: byId('practice-card', HTMLElement),
    captionText: byId('caption-text', HTMLElement),
    sampleClinic: byId('sample-clinic', HTMLButtonElement),
    sampleSubway: byId('sample-subway', HTMLButtonElement),
    importButton: byId('import-button', HTMLButtonElement),
    importInput: byId('import-input', HTMLInputElement),
    volumeSlider: byId('volume', HTMLInputElement),
    volumeValue: byId('volume-value', HTMLElement),
    importProblems: byId('import-problems', HTMLElement),
    importSummary: byId('import-summary', HTMLElement),
    importList: byId('import-list', HTMLUListElement),
    importDismiss: byId('import-dismiss', HTMLButtonElement),
    startNotice: byId('start-notice', HTMLDialogElement),
    startButton: byId('start-button', HTMLButtonElement),
    helpDialog: byId('help-dialog', HTMLDialogElement),
    helpTitle: byId('help-title', HTMLElement),
    helpContent: byId('help-content', HTMLElement),
    helpClose: byId('help-close', HTMLButtonElement),
    blackout: byId('blackout', HTMLElement),
    politeRegion: byId('polite-region', HTMLElement),
    assertiveRegion: byId('assertive-region', HTMLElement),
  };
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string, className?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className !== undefined) node.className = className;
  return node;
}

function list(items: readonly string[]): HTMLUListElement {
  const node = element('ul');
  node.append(...items.map((item) => element('li', item)));
  return node;
}

function keyTable(rows: HelpModel['keys']): HTMLTableElement {
  const head = element('tr');
  for (const label of ['Keys', 'Action']) {
    const cell = element('th', label);
    cell.scope = 'col';
    head.append(cell);
  }
  const body = element('tbody');
  for (const row of rows) {
    const keys = element('th', row.keys);
    keys.scope = 'row';
    const line = element('tr');
    line.append(keys, element('td', row.help));
    body.append(line);
  }
  const table = element('table');
  const thead = element('thead');
  thead.append(head);
  table.append(thead, body);
  return table;
}

/** Fills the help dialog body from `model`, with `textContent` only (design "Help panel content"). */
export function renderHelp(container: HTMLElement, model: HelpModel): void {
  container.replaceChildren(
    element('h3', 'Keys'),
    keyTable(model.keys),
    element('h3', 'What you hear'),
    list(model.hear),
    element('h3', model.study.heading),
    element('p', model.study.text),
    element('h3', 'Tips'),
    list(model.tips),
    element('h3', 'About'),
    element('p', model.about),
  );
}

/** One key of a stage card or the Anytime line: a key cap per space-separated cap, then the short label. */
function stageKey(key: StageKey): HTMLSpanElement {
  const node = element('span', undefined, 'stage-key');
  for (const cap of key.cap.split(' ')) node.append(element('kbd', cap));
  node.append(` ${key.short}`);
  return node;
}

function stageCard(stage: Stage, number: number): HTMLLIElement {
  const disc = element('span', String(number), 'stage-number');
  // The ordered list already announces the position.
  disc.setAttribute('aria-hidden', 'true');
  const head = element('div', undefined, 'stage-head');
  head.append(disc, element('span', stage.title));
  const keys = element('p', undefined, 'stage-keys');
  keys.append(...stage.keys.map(stageKey));
  const card = element('li', undefined, 'stage');
  card.dataset.stage = stage.id;
  card.append(head, element('p', stage.purpose, 'stage-purpose'), keys);
  return card;
}

/** Fills the stage strip from the `stageModel()` data: three cards and the Anytime line. */
export function renderStages(
  container: HTMLElement,
  model: { readonly stages: readonly Stage[]; readonly anytime: readonly StageKey[] },
): void {
  const cards = element('ol', undefined, 'stage-list');
  cards.setAttribute('role', 'list');
  cards.append(...model.stages.map((stage, index) => stageCard(stage, index + 1)));
  const anytime = element('p', 'Anytime: ', 'anytime');
  anytime.append(...model.anytime.map(stageKey));
  container.replaceChildren(cards, anytime);
}

/** Marks the Test card (`data-active="true"`) while a practice runs; the stylesheet dims the other cards. */
export function setTestStageActive(container: HTMLElement, active: boolean): void {
  const card = container.querySelector<HTMLElement>('[data-stage="test"]');
  if (card === null) return;
  if (active) {
    card.dataset.active = 'true';
    card.setAttribute('aria-current', 'step');
  } else {
    delete card.dataset.active;
    card.removeAttribute('aria-current');
  }
}

/** Replaces the places list with one row per entry: kind badge, name, and words. The current row gets `aria-current="true"`. */
export function renderPlaces(listElement: HTMLOListElement, rows: readonly PlaceRow[], scrollToCurrent: boolean): void {
  listElement.replaceChildren(
    ...rows.map((row) => {
      const badge = element('span', row.kindLabel, 'badge');
      badge.dataset.kind = row.kindLabel;
      const item = element('li', undefined, 'place');
      item.append(badge, element('span', row.landmark.name, 'place-name'), element('span', row.words, 'place-words'));
      if (row.current) item.setAttribute('aria-current', 'true');
      return item;
    }),
  );
  // `nearest` scrolls only when the row is outside the panel; no animation. Only a cursor move scrolls: a turn tick must not fight the user's own scrolling.
  if (scrollToCurrent) listElement.querySelector<HTMLElement>('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
}

/** What the Practice card shows: exactly what `practiceView` returns. The hint line shows while `question` is not empty. */
export type PracticeView = ReturnType<typeof practiceView>;

const PRACTICE_HINT = 'Turn with the arrow keys, then press Enter. P stops.';

/** Shows the Practice card for `view`, or hides and empties it when `view` is `null`. */
export function renderPractice(card: HTMLElement, view: PracticeView | null): void {
  card.hidden = view === null;
  if (view === null) {
    card.replaceChildren();
    return;
  }
  const parts: HTMLElement[] = [];
  if (view.progress !== '') parts.push(element('p', view.progress, 'practice-progress'));
  if (view.question !== '') parts.push(element('p', view.question, 'practice-question'));
  if (view.question !== '') parts.push(element('p', PRACTICE_HINT, 'practice-hint'));
  if (view.lines.length > 0) {
    const lines = element('ol', undefined, 'practice-lines');
    lines.append(...view.lines.map((line) => element('li', line)));
    parts.push(lines);
  }
  if (view.summary !== '') parts.push(element('p', view.summary, 'practice-summary'));
  card.replaceChildren(...parts);
}
