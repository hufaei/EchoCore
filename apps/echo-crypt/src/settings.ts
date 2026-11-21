/** Settings stored in `localStorage` as strings; parsing is pure, storage access lives in `ui.ts` (R14.5). */
import { DEFAULT_VOLUME } from './config';

export const STORAGE_KEYS = {
  volume: 'echo-crypt.volume',
  reducedIntensity: 'echo-crypt.reducedIntensity',
  captions: 'echo-crypt.captions',
  progress: 'echo-crypt.progress',
  guideDone: 'echo-crypt.guideDone',
  devSoundSet: 'echo-crypt.dev.soundSet',
} as const;

const DECIMAL = /^\d+(\.\d+)?$/;

/** A stored master gain: a trimmed decimal string in `[0, 1]`, rounded to 0.05; anything else is 0.8. */
export function parseVolume(raw: string | null): number {
  if (raw === null) return DEFAULT_VOLUME;
  const text = raw.trim();
  if (!DECIMAL.test(text)) return DEFAULT_VOLUME;
  const n = Number(text);
  if (!(n >= 0 && n <= 1)) return DEFAULT_VOLUME;
  return Math.round(n * 20) / 20;
}

/** A stored flag: exactly `"true"` or `"false"`, else the fallback. */
export function parseFlag(raw: string | null, fallback: boolean): boolean {
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  return fallback;
}

/** Steps a volume by `delta` (for example 0.05), clamped to `[0, 1]` and rounded to 0.05. */
export function stepVolume(volume: number, delta: number): number {
  return Math.min(1, Math.max(0, Math.round((volume + delta) * 20) / 20));
}
