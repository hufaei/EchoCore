import { parseScene } from '@jltnoorg/echocore';
import { createBuilding } from './building.js';
import type { Building } from './building.js';
import { cleanText, plural } from './text.js';

/** Files above this size are refused before their text is read (5 MB). */
export const MAX_IMPORT_BYTES = 5242880;

/** At most this many scene errors are listed; the rest are counted. */
export const MAX_LISTED_PROBLEMS = 10;

const BYTES_PER_MB = 1048576;
const FILE_NAME_LENGTH = 60;
const JSON_DETAIL_LENGTH = 160;
const PROBLEM_LINE_LENGTH = 200;
const SCENE_EXTENSION = /(\.echocore)?\.json$/i;

/** The result of importing a file: a failed import keeps `current` as its building. */
export type ImportOutcome =
  | { readonly ok: true; readonly building: Building; readonly fileName: string }
  | {
      readonly ok: false;
      readonly building: Building;
      readonly fileName: string;
      /** The lines to show, at most `MAX_LISTED_PROBLEMS + 1`. */
      readonly problems: readonly string[];
      /** The number of problems found, for the summary. */
      readonly problemCount: number;
    };

type ParseResult =
  | { readonly ok: true; readonly building: Building }
  | { readonly ok: false; readonly problems: readonly string[]; readonly problemCount: number };

const fileLabel = (fileName: string): string => cleanText(fileName, FILE_NAME_LENGTH);
const line = (text: string): string => cleanText(text, PROBLEM_LINE_LENGTH);
const oneProblem = (text: string): ParseResult => ({ ok: false, problems: [line(text)], problemCount: 1 });

/** The assertive announcement for a failed import. */
export function importSummary(outcome: ImportOutcome & { readonly ok: false }): string {
  return `Could not open ${fileLabel(outcome.fileName)}: ${plural(outcome.problemCount, 'problem')}. The current building is still loaded.`;
}

/** The size message for a file larger than `MAX_IMPORT_BYTES`, or `null` when the size is allowed. */
export function sizeProblem(fileName: string, byteLength: number): string | null {
  if (byteLength <= MAX_IMPORT_BYTES) return null;
  const size = (byteLength / BYTES_PER_MB).toFixed(1);
  return line(`${fileLabel(fileName)} is ${size} MB. SonarSight opens scene files up to 5 MB.`);
}

/** Parses `text`, naming the file `label` in messages and the building `fallbackName` when it has no name. */
function parseText(text: string, label: string, fallbackName: string, serial: number): ParseResult {
  if (text.trim() === '') return oneProblem(`${label} is empty.`);
  let value: unknown;
  try {
    // JSON.parse only: imported text is data, never code (R4.9).
    value = JSON.parse(text);
  } catch (error) {
    const detail = cleanText(error instanceof Error ? error.message : String(error), JSON_DETAIL_LENGTH);
    return oneProblem(`${label} is not valid JSON: ${detail}.`);
  }
  const parsed = parseScene(value);
  if (parsed.ok) return { ok: true, building: createBuilding(parsed.scene, fallbackName, serial) };
  const listed = parsed.errors
    .slice(0, MAX_LISTED_PROBLEMS)
    .map((error) => line(`${error.path === '' ? '(file)' : error.path}: ${error.message}`));
  const rest = parsed.errors.length - listed.length;
  const problems = rest > 0 ? [...listed, `and ${plural(rest, 'more problem')}.`] : listed;
  return { ok: false, problems, problemCount: parsed.errors.length };
}

/** Parses and validates scene text into a building, or lists the problems. */
export function parseBuildingText(
  text: string,
  fallbackName: string,
  serial: number,
):
  | { readonly ok: true; readonly building: Building }
  | { readonly ok: false; readonly problems: readonly string[]; readonly problemCount: number } {
  return parseText(text, fileLabel(fallbackName), fallbackName, serial);
}

/** Imports a file's text; on failure the outcome's building is `current` itself. */
export function importSceneText(current: Building, fileName: string, text: string, serial: number): ImportOutcome {
  const baseName = cleanText(fileName.replace(SCENE_EXTENSION, ''), FILE_NAME_LENGTH);
  const result = parseText(text, fileLabel(fileName), baseName, serial);
  if (result.ok) return { ok: true, building: result.building, fileName: fileLabel(fileName) };
  return { ok: false, building: current, fileName: fileLabel(fileName), problems: result.problems, problemCount: result.problemCount };
}

/** A failed outcome that keeps `current`, for problems found before the text is parsed. */
export function failedImport(current: Building, fileName: string, problems: readonly string[]): ImportOutcome {
  return { ok: false, building: current, fileName: fileLabel(fileName), problems, problemCount: problems.length };
}
