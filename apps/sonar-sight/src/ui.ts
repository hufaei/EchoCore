import type { HelpModel } from './help.js';

/** The shell elements from `index.html` that the app reads or writes. */
export interface Shell {
  readonly helpButton: HTMLButtonElement;
  readonly headerBuilding: HTMLElement;
  readonly explorer: HTMLElement;
  readonly sonarCanvas: HTMLCanvasElement;
  readonly overlayCanvas: HTMLCanvasElement;
  readonly status: {
    readonly building: HTMLElement;
    readonly position: HTMLElement;
    readonly facing: HTMLElement;
    readonly beacons: HTMLElement;
    readonly last: HTMLElement;
  };
  readonly controls: HTMLElement;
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
    headerBuilding: byId('header-building', HTMLElement),
    explorer: byId('explorer', HTMLElement),
    sonarCanvas: byId('sonar-canvas', HTMLCanvasElement),
    overlayCanvas: byId('overlay-canvas', HTMLCanvasElement),
    status: {
      building: byId('status-building', HTMLElement),
      position: byId('status-position', HTMLElement),
      facing: byId('status-facing', HTMLElement),
      beacons: byId('status-beacons', HTMLElement),
      last: byId('status-last', HTMLElement),
    },
    controls: byId('controls', HTMLElement),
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

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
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
    element('h3', 'Tips'),
    list(model.tips),
    element('h3', 'About'),
    element('p', model.about),
  );
}
