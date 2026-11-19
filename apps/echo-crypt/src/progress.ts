/** Cleared levels, stored as `{ "cleared": [...] }` (R16.1). */

/** Reads stored progress; invalid JSON gives no cleared levels, and unknown ids are dropped. */
export function parseProgress(raw: string | null, knownIds: readonly string[]): readonly string[] {
  if (raw === null) return [];
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return [];
  }
  if (typeof json !== 'object' || json === null || Array.isArray(json)) return [];
  const cleared = (json as { cleared?: unknown }).cleared;
  if (!Array.isArray(cleared)) return [];
  return knownIds.filter((id) => cleared.includes(id));
}

/** Adds `id` once. */
export function markCleared(cleared: readonly string[], id: string): readonly string[] {
  return cleared.includes(id) ? cleared : [...cleared, id];
}

export function serializeProgress(cleared: readonly string[]): string {
  return JSON.stringify({ cleared });
}

/** Level 0 is always unlocked; a later level unlocks when its predecessor is cleared. */
export function isUnlocked(index: number, orderedIds: readonly string[], cleared: readonly string[]): boolean {
  if (index === 0) return true;
  const previous = orderedIds[index - 1];
  return previous !== undefined && cleared.includes(previous);
}
