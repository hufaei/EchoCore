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
    politeRegion: byId('polite-region', HTMLElement),
    assertiveRegion: byId('assertive-region', HTMLElement),
  };
}
