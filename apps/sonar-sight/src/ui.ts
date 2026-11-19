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
    startNotice: byId('start-notice', HTMLDialogElement),
    startButton: byId('start-button', HTMLButtonElement),
    politeRegion: byId('polite-region', HTMLElement),
    assertiveRegion: byId('assertive-region', HTMLElement),
  };
}
