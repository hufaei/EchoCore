/** Sound captions (R12.4): the source, its direction relative to the player, and walls between. */
import { CAPTION_SECONDS, MAX_CAPTIONS, WRAITH_CAPTION_THROTTLE_SECONDS } from './config';

/** Direction words with SonarSight's bands; positive bearings are on the right. */
export function describeBearing(bearing: number): string {
  const a = Math.abs(bearing);
  const side = bearing > 0 ? 'right' : 'left';
  if (a <= Math.PI / 12) return 'ahead';
  if (a < (3 * Math.PI) / 8) return `ahead ${side}`;
  if (a <= (5 * Math.PI) / 8) return side;
  if (a < (11 * Math.PI) / 12) return `behind ${side}`;
  return 'behind';
}

export type CaptionKind = 'wraith' | 'wraithHunting' | 'stone' | 'door' | 'lockedDoor' | 'key';

const SOURCE: Readonly<Record<CaptionKind, string>> = {
  wraith: 'Wraith moaning',
  wraithHunting: 'Wraith hunting',
  stone: 'Stone landed',
  door: 'Door grinding',
  lockedDoor: 'Locked door',
  key: 'Key',
};

/** For example `Wraith moaning, ahead left, through a wall`. */
export function captionFor(kind: CaptionKind, bearing: number, walls: number): string {
  const through = walls === 0 ? '' : walls === 1 ? ', through a wall' : `, through ${walls} walls`;
  return `${SOURCE[kind]}, ${describeBearing(bearing)}${through}`;
}

export interface Caption {
  readonly text: string;
  readonly untilSeconds: number;
}

/** At most 3 captions, each for 2.5 s; a wraith's moan is captioned at most once per 4 s. */
export interface CaptionQueue {
  readonly captions: readonly Caption[];
  /** Last moan caption time per wraith id. */
  readonly lastWraithSeconds: Readonly<Record<string, number>>;
}

export const EMPTY_CAPTIONS: CaptionQueue = { captions: [], lastWraithSeconds: {} };

/** Adds a caption at `now`. A `wraithId` applies the per-wraith throttle. */
export function pushCaption(queue: CaptionQueue, text: string, now: number, wraithId?: string): CaptionQueue {
  if (wraithId !== undefined) {
    const last = queue.lastWraithSeconds[wraithId];
    if (last !== undefined && now - last < WRAITH_CAPTION_THROTTLE_SECONDS) return queue;
  }
  const live = visibleCaptions(queue, now);
  const captions = [...live, { text, untilSeconds: now + CAPTION_SECONDS }].slice(-MAX_CAPTIONS);
  const lastWraithSeconds = wraithId === undefined ? queue.lastWraithSeconds : { ...queue.lastWraithSeconds, [wraithId]: now };
  return { captions, lastWraithSeconds };
}

/** Captions still showing at `now`. */
export function visibleCaptions(queue: CaptionQueue, now: number): readonly Caption[] {
  return queue.captions.filter((c) => c.untilSeconds > now);
}
