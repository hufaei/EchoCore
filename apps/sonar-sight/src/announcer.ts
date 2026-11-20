/** Which live region an announcement goes to. */
export type Priority = 'polite' | 'assertive';

/** An announcement emitted to a live region, at app time `atSeconds`. */
export interface Announcement {
  readonly text: string;
  readonly priority: Priority;
  readonly atSeconds: number;
}

/** The throttle's two independent channels. */
export interface ThrottleState {
  readonly channels: Readonly<
    Record<Priority, { readonly lastEmitSeconds: number | null; readonly pending: string | null }>
  >;
}

/** Minimum time between two polite emissions, in seconds. */
export const POLITE_INTERVAL_SECONDS = 0.8;
/** Minimum time between two assertive emissions, in seconds. */
export const ASSERTIVE_INTERVAL_SECONDS = 1.0;

type Channel = ThrottleState['channels'][Priority];
type Step = { readonly state: ThrottleState; readonly emitted: readonly Announcement[] };

const INTERVAL_SECONDS: Readonly<Record<Priority, number>> = {
  polite: POLITE_INTERVAL_SECONDS,
  assertive: ASSERTIVE_INTERVAL_SECONDS,
};

/** A throttle with nothing pending and nothing emitted yet. */
export function createThrottle(): ThrottleState {
  return {
    channels: {
      polite: { lastEmitSeconds: null, pending: null },
      assertive: { lastEmitSeconds: null, pending: null },
    },
  };
}

/** Queues `text` on its channel (latest wins) and emits it at once when the channel's interval has passed. */
export function submit(state: ThrottleState, nowSeconds: number, text: string, priority: Priority): Step {
  const queued = withChannel(state, priority, { ...state.channels[priority], pending: text });
  return emitDue(queued, nowSeconds, priority);
}

/** Emits each channel's pending text whose interval has passed. Called every frame. */
export function tick(state: ThrottleState, nowSeconds: number): Step {
  const polite = emitDue(state, nowSeconds, 'polite');
  const assertive = emitDue(polite.state, nowSeconds, 'assertive');
  return { state: assertive.state, emitted: [...polite.emitted, ...assertive.emitted] };
}

/** The emit rule for one channel. */
function emitDue(state: ThrottleState, nowSeconds: number, priority: Priority): Step {
  const { lastEmitSeconds, pending } = state.channels[priority];
  if (pending === null || (lastEmitSeconds !== null && nowSeconds - lastEmitSeconds < INTERVAL_SECONDS[priority])) {
    return { state, emitted: [] };
  }
  return {
    state: withChannel(state, priority, { lastEmitSeconds: nowSeconds, pending: null }),
    emitted: [{ text: pending, priority, atSeconds: nowSeconds }],
  };
}

function withChannel(state: ThrottleState, priority: Priority, channel: Channel): ThrottleState {
  return { channels: { ...state.channels, [priority]: channel } };
}
