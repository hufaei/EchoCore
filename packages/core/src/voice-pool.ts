/** A slot granted by a {@link VoicePool}. */
export interface VoiceGrant {
  /** Slot index in `[0, maxVoices)`. */
  readonly slot: number;
  /** `true` when the slot was taken from the oldest playing one-shot, which the caller must stop. */
  readonly stolen: boolean;
}

/** A slot granted for a loop. */
export interface LoopGrant extends VoiceGrant {
  /** `true` when the loop id was already playing in `slot`; nothing changed in the pool. */
  readonly existing: boolean;
}

/** Voice allocation policy: free slots first, then the oldest one-shot; loops are never stolen. */
export interface VoicePool {
  /** Grants a slot for a one-shot, or `null` when every slot holds a loop. */
  acquireOneShot(): VoiceGrant | null;
  /** Grants a slot for loop `id`, reusing its slot if it already plays; `null` when every slot holds another loop. */
  acquireLoop(id: string): LoopGrant | null;
  /** Returns the slot of the playing loop `id`, or `undefined`. */
  findLoop(id: string): number | undefined;
  /** Frees `slot`. A no-op when the slot is already free or out of range. */
  release(slot: number): void;
}

type Busy = { readonly seq: number; readonly loopId: string | undefined };

/**
 * Creates a voice pool with `maxVoices` slots.
 *
 * @param maxVoices - Number of slots, an integer of at least 1.
 * @throws RangeError when `maxVoices` is not an integer >= 1.
 */
export function createVoicePool(maxVoices: number): VoicePool {
  if (!Number.isInteger(maxVoices) || maxVoices < 1) {
    throw new RangeError(`createVoicePool expects an integer maxVoices >= 1, got ${maxVoices}`);
  }
  const slots: (Busy | null)[] = new Array<Busy | null>(maxVoices).fill(null);
  let nextSeq = 0;

  // Linear scans: the pool holds about 16 slots.
  function acquire(loopId: string | undefined): VoiceGrant | null {
    let slot = slots.indexOf(null);
    const stolen = slot === -1;
    if (stolen) {
      let oldest = Infinity;
      slots.forEach((busy, i) => {
        if (busy && busy.loopId === undefined && busy.seq < oldest) {
          oldest = busy.seq;
          slot = i;
        }
      });
      if (slot === -1) return null;
    }
    slots[slot] = { seq: nextSeq++, loopId };
    return { slot, stolen };
  }

  function findLoop(id: string): number | undefined {
    const slot = slots.findIndex((busy) => busy?.loopId === id);
    return slot === -1 ? undefined : slot;
  }

  return {
    acquireOneShot: () => acquire(undefined),
    acquireLoop(id) {
      const playing = findLoop(id);
      if (playing !== undefined) return { slot: playing, stolen: false, existing: true };
      const grant = acquire(id);
      return grant && { ...grant, existing: false };
    },
    findLoop,
    release(slot) {
      if (Number.isInteger(slot) && slot >= 0 && slot < maxVoices) slots[slot] = null;
    },
  };
}
