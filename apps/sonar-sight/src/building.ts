import type { Listener, Scene, Vec2 } from '@jltnoorg/echocore';
import { landmarkName, readKind } from './tags.js';
import type { Kind } from './tags.js';
import { cleanText } from './text.js';

/** North as a world heading, in radians (`y` grows south). */
export const DEFAULT_START_HEADING = -Math.PI / 2;

const NAME_LENGTH = 60;

/** An emitter of the loaded scene, as SonarSight sees it. */
export interface Landmark {
  readonly emitterId: string;
  /** Position in `scene.emitters`, used to break ties. */
  readonly index: number;
  /** `null` for a silent landmark. */
  readonly kind: Kind | null;
  /** Display name, already cleaned. */
  readonly name: string;
  /** Meters. */
  readonly position: Vec2;
}

/** A loaded scene plus the app data derived from it. */
export interface Building {
  /** Increases with every load; namespaces loop ids. */
  readonly serial: number;
  /** Cleaned, at most 60 characters. */
  readonly name: string;
  readonly scene: Scene;
  /** One per emitter, in file order. */
  readonly landmarks: readonly Landmark[];
  /** `scene.start`, or the center of the bounds facing north. */
  readonly start: Listener;
}

/** Builds the app's view of a validated scene. */
export function createBuilding(scene: Scene, fallbackName: string, serial: number): Building {
  const name =
    cleanText(scene.meta?.name ?? '', NAME_LENGTH) || cleanText(fallbackName, NAME_LENGTH) || 'Imported building';
  const landmarks = scene.emitters.map((emitter, index) => ({
    emitterId: emitter.id,
    index,
    kind: readKind(emitter.tags),
    name: landmarkName(emitter),
    position: emitter.position,
  }));
  const start = scene.start ?? {
    position: { x: scene.bounds.width / 2, y: scene.bounds.height / 2 },
    heading: DEFAULT_START_HEADING,
  };
  return { serial, name, scene, landmarks, start };
}
