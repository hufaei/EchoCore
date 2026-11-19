import type { Emitter } from '@jltnoorg/echocore';
import { cleanText } from './text.js';

/** A landmark kind from SonarSight scene tags v1. */
export type Kind = 'exit' | 'escalator' | 'hazard';

/** When an emitter carries several kind tags, the first kind of this list wins. */
export const KIND_PRIORITY: readonly Kind[] = ['hazard', 'exit', 'escalator'];

const LABEL_PREFIX = 'label:';
const LABEL_LENGTH = 26;
const ID_NAME_LENGTH = 60;
const KIND_NAMES: Readonly<Record<Kind, string>> = { exit: 'Exit', escalator: 'Escalator', hazard: 'Hazard' };

/** The kind named by `tags` (exact, case-sensitive), or `null` for a silent landmark. */
export function readKind(tags: readonly string[] | undefined): Kind | null {
  return KIND_PRIORITY.find((kind) => tags?.includes(kind)) ?? null;
}

/** The cleaned text of the first `label:` tag whose cleaned text is not empty, or `null`. */
export function readLabel(tags: readonly string[] | undefined): string | null {
  for (const tag of tags ?? []) {
    if (!tag.startsWith(LABEL_PREFIX)) continue;
    const label = cleanText(tag.slice(LABEL_PREFIX.length), LABEL_LENGTH);
    if (label !== '') return label;
  }
  return null;
}

/** The display name of an emitter: its label, else its kind's name, else its id as words, else `Landmark`. */
export function landmarkName(emitter: Emitter): string {
  const label = readLabel(emitter.tags);
  if (label !== null) return label;
  const kind = readKind(emitter.tags);
  if (kind !== null) return KIND_NAMES[kind];
  return cleanText(emitter.id.replace(/[-_.]/g, ' '), ID_NAME_LENGTH) || 'Landmark';
}
