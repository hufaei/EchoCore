/**
 * Manual check page for the core's audio checklist (core-sdk design, "Manual checklists").
 * Dev-only and never published. It imports the core only through the public entry point.
 */
import { createAudioEngine, spatialize, wallsBetween } from '../src/index.js';
import type { AudioEngine, Listener, Scene, Vec2 } from '../src/index.js';

const CENTER: Vec2 = { x: 5, y: 5 };
const EAST: Vec2 = { x: 8, y: 5 };
const AHEAD: Vec2 = { x: 5, y: 2 };
const LOOP_COUNT = 16;
/** Sixteen loops sum to a loud bed; scale them down so the check stays comfortable. */
const LOOP_GAIN_SCALE = 0.25;

const bounds = { width: 10, height: 10 };
const clearScene: Scene = { version: 1, bounds, walls: [], emitters: [] };
const walledScene: Scene = {
  version: 1,
  bounds,
  walls: [{ id: 'between', a: { x: 3, y: 3.5 }, b: { x: 7, y: 3.5 } }],
  emitters: [],
};

/** The engine plus the buffers synthesized on its context. */
interface Rig {
  readonly engine: AudioEngine;
  readonly click: AudioBuffer;
  readonly tick: AudioBuffer;
}

let facingNorth = true;
let rig: Rig | undefined;

const byId = (id: string): HTMLElement => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element #${id}`);
  return el;
};
const statusLine = byId('status');
const headingReadout = byId('heading-readout');
const contextReadout = byId('context-readout');
const volume = byId('volume') as HTMLInputElement;
const volumeReadout = byId('volume-readout');
const masterGain = (): number => Number(volume.value);

// Only an existing engine is changed: creating one here could fall outside a user gesture.
volume.addEventListener('input', () => {
  volumeReadout.textContent = masterGain().toFixed(2);
  rig?.engine.setMasterGain(masterGain());
});

// World y grows south, so north is -PI / 2.
const listener = (): Listener => ({ position: CENTER, heading: facingNorth ? -Math.PI / 2 : Math.PI / 2 });
const say = (text: string): void => {
  statusLine.textContent = text;
};

/** Decaying noise burst: broadband, so the wall's low-pass is easy to hear. */
function noiseBurst(context: BaseAudioContext, lengthSeconds: number, decaySeconds: number): AudioBuffer {
  const buffer = context.createBuffer(1, Math.round(lengthSeconds * context.sampleRate), context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) {
    data[i] = (Math.random() * 2 - 1) * 0.9 * Math.exp(-i / context.sampleRate / decaySeconds);
  }
  return buffer;
}

/** Creates the engine on first use. Only called from click handlers, per the autoplay policy. */
function ensureRig(): Rig {
  if (!rig) {
    // No `context` option: the engine creates the context and closes it on dispose.
    const engine = createAudioEngine({ masterGain: masterGain() });
    const { context } = engine;
    context.onstatechange = () => {
      contextReadout.textContent = context.state;
    };
    contextReadout.textContent = context.state;
    engine.setListener(listener());
    // One-shot: a 120 ms burst. Loop: a short tick inside 500 ms, so loops read as beacons.
    rig = { engine, click: noiseBurst(context, 0.12, 0.02), tick: noiseBurst(context, 0.5, 0.01) };
  }
  return rig;
}

const describePan = (pan: number): string =>
  `pan ${pan.toFixed(2)} (${pan > 0 ? 'right' : pan < 0 ? 'left' : 'center'})`;

function ping(position: Vec2, scene: Scene, label: string): void {
  const { engine, click } = ensureRig();
  const walls = wallsBetween(scene, CENTER, position);
  const cue = spatialize(listener(), position, walls);
  say(
    // A direct sound, not an echo, so it skips the echo delay.
    engine.playOneShot(click, position, { ...cue, delaySeconds: 0 })
      ? `${label}: played. Walls crossed ${walls}, gain ${cue.gain.toFixed(2)}, low-pass ${Math.round(cue.lowpassHz)} Hz, ${describePan(cue.pan)}.`
      : `${label}: REFUSED, every voice holds a loop.`,
  );
}

/** `count` points on a circle of radius `radius` meters around the listener. */
function ring(count: number, radius: number): Vec2[] {
  return Array.from({ length: count }, (_, i) => {
    const angle = (2 * Math.PI * i) / count;
    return { x: CENTER.x + radius * Math.cos(angle), y: CENTER.y + radius * Math.sin(angle) };
  });
}

const actions: Record<string, () => void | Promise<void>> = {
  'ping-east': () => ping(EAST, clearScene, 'East emitter'),
  turn: () => {
    facingNorth = !facingNorth;
    rig?.engine.setListener(listener());
    const facing = facingNorth ? 'north' : 'south';
    headingReadout.textContent = `Facing: ${facing}`;
    say(`Turned. Facing ${facing}.`);
  },
  'ping-wall': () => ping(AHEAD, walledScene, 'Through one wall'),
  'ping-clear': () => ping(AHEAD, clearScene, 'Clear path'),
  burst: () => {
    const { engine, click } = ensureRig();
    const played = ring(20, 2).filter((p) => engine.playOneShot(click, p, { ...spatialize(listener(), p, 0), delaySeconds: 0 })).length;
    say(`Fired 20 one-shots: ${played} accepted, ${20 - played} refused.`);
  },
  loops: () => {
    const { engine, tick } = ensureRig();
    const started = ring(LOOP_COUNT, 3).filter((p, i) => {
      const cue = spatialize(listener(), p, 0);
      return engine.startLoop(`loop-${i}`, tick, p, { ...cue, gain: cue.gain * LOOP_GAIN_SCALE });
    }).length;
    say(`Started ${started} of ${LOOP_COUNT} loops.`);
  },
  'loop-shot': () => ping(EAST, clearScene, 'One-shot over 16 loops'),
  'stop-loops': () => {
    for (let i = 0; i < LOOP_COUNT; i++) rig?.engine.stopLoop(`loop-${i}`);
    say('Stopped the loops.');
  },
  dispose: async () => {
    const disposing = rig;
    if (!disposing) {
      say('No engine to dispose.');
      return;
    }
    rig = undefined;
    await disposing.engine.dispose();
    say('Disposed. The next button press creates a new engine.');
  },
};

for (const [id, action] of Object.entries(actions)) {
  // The action's synchronous part runs inside the click, so the context starts within the user gesture.
  byId(id).addEventListener('click', async () => {
    try {
      await action();
    } catch (error) {
      say(`Error: ${error instanceof Error ? error.message : String(error)}`);
    }
  });
}
