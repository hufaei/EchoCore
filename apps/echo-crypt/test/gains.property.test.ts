import { probe } from '@jltnoorg/echocore';
import type { Listener, SpatialCue, Vec2 } from '@jltnoorg/echocore';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { planEventSounds, planHeadLocked, planLoops, planSyllable } from '../src/audio-plan';
import type { LoopContext, MixContext } from '../src/audio-plan';
import { interpolateListener, STEP_SECONDS } from '../src/clock';
import type { Level } from '../src/level';
import { BUS_IDS, composeGain, snapshotFactor } from '../src/mixer';
import type { ActiveSnapshot, SnapshotId } from '../src/mixer';
import { MURMUR_SEED, SILENT_MURMUR, tickMurmur } from '../src/murmur';
import type { Mood, MurmurState } from '../src/murmur';
import { createRng } from '../src/rng';
import { parseVolume } from '../src/settings';
import { sceneWithoutWall } from '../src/sim';
import type { SimEvent } from '../src/sim';
import { POOLS, RECIPE_LIST } from '../src/synth/recipes';
import { threatCues } from '../src/threat';
import { createVariantPicker } from '../src/variants';
import type { WraithMode } from '../src/wraith';
import { simLevelArb, simRunArb, simulate } from './arbitraries';

// ---------------------------------------------------------------------------
// The engine's cue rule (core `assertCue`, which the public index does not export)
// ---------------------------------------------------------------------------

const finite32 = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(Math.fround(v));

/** Throws, naming the source and the cue, when a cue or its position would make the engine throw. */
function checkCue(cue: SpatialCue, position: Vec2 | null, where: string): void {
  const ok = typeof cue.gain === 'number' && cue.gain >= 0 && cue.gain <= 1
    && finite32(cue.lowpassHz) && cue.lowpassHz > 0
    && finite32(cue.pitchRatio) && cue.pitchRatio > 0
    && finite32(cue.delaySeconds) && cue.delaySeconds >= 0
    && (position === null || (finite32(position.x) && finite32(position.y)));
  if (!ok) {
    const fields = Object.entries({ ...cue, position }).map(([k, v]) => `${k}=${typeof v === 'object' && v !== null ? `(${v.x}, ${v.y})` : String(v)}`);
    throw new Error(`${where} breaks the cue rule: ${fields.join(', ')}`);
  }
}

const checkRequests = (requests: readonly { soundId: string; position: Vec2; cue: SpatialCue }[], where: string): void => {
  for (const r of requests) checkCue(r.cue, r.position, `${where} ${r.soundId}`);
};

// ---------------------------------------------------------------------------
// Mix inputs
// ---------------------------------------------------------------------------

const SNAPSHOT_IDS: readonly SnapshotId[] = ['clapReveal', 'keyPickup', 'death', 'pause'];
const MOODS: readonly Mood[] = ['patrol', 'investigate', 'hunt'];
const MODES: readonly WraithMode[] = ['dormant', 'patrol', 'investigate', 'hunt'];

interface MixInput {
  /** Presentation time of the level start. */
  readonly now0: number;
  readonly snapshots: readonly ActiveSnapshot[];
  readonly reducedIntensity: boolean;
  readonly alpha: number;
  readonly pickerSeed: number;
}

/** Snapshots start and end around the run (some before it, some during, some still holding). */
const mixInputArb: fc.Arbitrary<MixInput> = fc
  .record({
    now0: fc.oneof(fc.constant(0), fc.double({ min: 0, max: 1e6, noNaN: true })),
    snapshots: fc.array(
      fc.record({
        id: fc.constantFrom(...SNAPSHOT_IDS),
        start: fc.double({ min: -20, max: 20, noNaN: true }),
        release: fc.option(fc.double({ min: -20, max: 40, noNaN: true }), { nil: null }),
      }),
      { maxLength: 5 },
    ),
    reducedIntensity: fc.boolean(),
    alpha: fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true }),
    pickerSeed: fc.integer({ min: 0, max: 0xffffffff }),
  })
  .map(({ now0, snapshots, ...rest }) => ({
    now0,
    snapshots: snapshots.map((s) => ({ id: s.id, startSeconds: now0 + s.start, releaseSeconds: s.release === null ? null : now0 + s.release })),
    ...rest,
  }));

const lerp = (a: Vec2, b: Vec2, t: number): Vec2 => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

// ---------------------------------------------------------------------------
// Hand-built events of every kind
// ---------------------------------------------------------------------------

function pointInArb(level: Level): fc.Arbitrary<Vec2> {
  const { width, height } = level.scene.bounds;
  return fc.record({ x: fc.double({ min: 0, max: width, noNaN: true }), y: fc.double({ min: 0, max: height, noNaN: true }) });
}

interface HandBuilt {
  readonly level: Level;
  readonly doorOpen: boolean;
  readonly listener: Listener;
  readonly points: readonly Vec2[];
  readonly gait: 'sneak' | 'walk' | 'run';
  readonly hunting: readonly [boolean, boolean];
  readonly wraiths: readonly { readonly position: Vec2; readonly mode: WraithMode }[];
  readonly doorSince: number | null;
  readonly murmur: readonly { readonly dt: number; readonly mood: Mood | null }[];
}

const handBuiltArb: fc.Arbitrary<HandBuilt> = simLevelArb.chain((level) => {
  const point = pointInArb(level);
  return fc.record({
    level: fc.constant(level),
    doorOpen: fc.boolean(),
    listener: fc.record({ position: point, heading: fc.double({ min: -Math.PI, max: Math.PI, noNaN: true }) }),
    // The listener's own position, a zero-distance case, is mixed into the events as well.
    points: fc.array(point, { minLength: 3, maxLength: 3 }),
    gait: fc.constantFrom('sneak' as const, 'walk' as const, 'run' as const),
    hunting: fc.tuple(fc.boolean(), fc.boolean()),
    wraiths: fc.array(fc.record({ position: point, mode: fc.constantFrom(...MODES) }), { maxLength: 3 }),
    doorSince: fc.option(fc.double({ min: -5, max: 5, noNaN: true }), { nil: null }),
    murmur: fc.array(fc.record({ dt: fc.double({ min: 0, max: 1, noNaN: true }), mood: fc.option(fc.constantFrom(...MOODS), { nil: null }) }), { maxLength: 40 }),
  });
});

function everyEventKind(h: HandBuilt, scene: Level['scene']): SimEvent[] {
  const [p0, p1, p2] = h.points as [Vec2, Vec2, Vec2];
  const self = h.listener.position;
  return [
    { kind: 'footstep', gait: h.gait, position: self, scrape: { wallId: scene.walls[0]!.id, point: p0 } },
    { kind: 'footstep', gait: h.gait, position: self, scrape: { wallId: scene.walls[0]!.id, point: self } },
    { kind: 'footstep', gait: h.gait, position: self, scrape: null },
    { kind: 'clap', listener: h.listener, probe: probe(scene, self, { rayCount: 360, maxDistance: 30 }) },
    { kind: 'clapDenied', remainingSeconds: 1 },
    { kind: 'throw', from: self, landing: p1, flightSeconds: 0.5 },
    { kind: 'throwDenied', first: true },
    { kind: 'stoneImpact', position: p1 },
    { kind: 'stoneImpact', position: self },
    { kind: 'key', position: h.level.key },
    { kind: 'doorLocked' },
    { kind: 'doorOpening' },
    { kind: 'doorOpen' },
    { kind: 'wraithMode', id: 'w', from: 'patrol', to: 'hunt' },
    { kind: 'wraithStep', id: 'w', position: p2 },
    { kind: 'wraithStep', id: 'w', position: self },
    { kind: 'won', seconds: 10 },
    { kind: 'lost', wraithId: 'w', seconds: 10 },
  ];
}

// ---------------------------------------------------------------------------
// Property 7
// ---------------------------------------------------------------------------

describe('gains sent to the engine', () => {
  // echo-crypt Property 7: every gain sent to the engine is in [0, 1]
  it('keeps every planned cue within the engine cue rule, and every gain, factor, strength, and volume in range', () => {
    // Every cue of simulated runs: step events, loops of every state, and murmur syllables.
    fc.assert(
      fc.property(simRunArb, mixInputArb, ({ level, attempt, frames }, m) => {
        const { states, events } = simulate(level, attempt, frames);
        const picker = createVariantPicker(m.pickerSeed, POOLS);
        const rng = createRng(MURMUR_SEED);
        const murmurs: MurmurState[] = level.wraiths.map(() => SILENT_MURMUR);
        let doorSince: number | null = null;
        events.forEach((stepEvents, i) => {
          const prev = states[i]!;
          const next = states[i + 1]!;
          const now = m.now0 + (i + m.alpha) * STEP_SECONDS;
          const mix: MixContext = { now, snapshots: m.snapshots, reducedIntensity: m.reducedIntensity };
          const listener = interpolateListener(prev.player, next.player, m.alpha);
          const where = `step ${i} at ${now}`;

          const plan = planEventSounds(stepEvents, {
            listener, scene: next.scene, level, picker, mix,
            huntingBefore: prev.wraiths.some((w) => w.mode === 'hunt'),
            huntingAfter: next.wraiths.some((w) => w.mode === 'hunt'),
          });
          checkRequests(plan.requests, `${where}: event`);

          if (stepEvents.some((e) => e.kind === 'doorOpening')) doorSince = now;
          if (next.door.state !== 'opening') doorSince = null;
          const wraiths = next.wraiths.map((w, index) => ({ id: w.id, index, position: lerp(prev.wraiths[index]!.position, w.position, m.alpha), mode: w.mode }));
          const loops = planLoops({ listener, scene: next.scene, floor: level.floor, level, wraiths, doorOpeningSinceSeconds: doorSince, levelStartSeconds: m.now0, mix });
          if (loops.length > 8) throw new Error(`${where}: ${loops.length} loops`);
          for (const loop of loops) checkCue(loop.cue, loop.position, `${where}: loop ${loop.loopId}`);

          wraiths.forEach((w, k) => {
            const mood = next.outcome === 'playing' && w.mode !== 'dormant' ? w.mode : null;
            const tick = tickMurmur(murmurs[k]!, now, mood, rng);
            murmurs[k] = tick.state;
            if (tick.syllable !== null) {
              const r = planSyllable(tick.syllable, listener, next.scene, w.position, picker, mix);
              checkCue(r.cue, r.position, `${where}: syllable of ${w.id}`);
            }
          });
        });
      }),
    );

    // Every SimEvent kind, every head-locked sound, loops of every wraith mode, and arbitrary murmur moods.
    fc.assert(
      fc.property(handBuiltArb, mixInputArb, (h, m) => {
        const level = h.level;
        const scene = h.doorOpen ? sceneWithoutWall(level.scene, level.doorWallId) : level.scene;
        const picker = createVariantPicker(m.pickerSeed, POOLS);
        const mix: MixContext = { now: m.now0 + m.alpha, snapshots: m.snapshots, reducedIntensity: m.reducedIntensity };

        const plan = planEventSounds(everyEventKind(h, scene), {
          listener: h.listener, scene, level, picker, mix, huntingBefore: h.hunting[0], huntingAfter: h.hunting[1],
        });
        checkRequests(plan.requests, 'hand-built event');
        for (const r of RECIPE_LIST) {
          const req = planHeadLocked(r.id, h.listener, picker, mix);
          checkCue(req.cue, req.position, `head-locked ${r.id}`);
        }

        const wraiths: LoopContext['wraiths'] = h.wraiths.map((w, index) => ({ id: `w${index}`, index, ...w }));
        const loops = planLoops({
          listener: h.listener, scene, floor: level.floor, level, wraiths,
          doorOpeningSinceSeconds: h.doorSince === null ? null : mix.now + h.doorSince, levelStartSeconds: m.now0, mix,
        });
        expect(loops.length).toBeLessThanOrEqual(8);
        for (const loop of loops) checkCue(loop.cue, loop.position, `loop ${loop.loopId}`);

        const rng = createRng(MURMUR_SEED);
        let state = SILENT_MURMUR;
        let now = mix.now;
        for (const { dt, mood } of h.murmur) {
          now += dt;
          const tick = tickMurmur(state, now, mood, rng);
          state = tick.state;
          if (tick.syllable !== null) {
            const at = h.points[0]!;
            const r = planSyllable(tick.syllable, h.listener, scene, at, picker, { ...mix, now });
            checkCue(r.cue, r.position, `syllable ${tick.syllable.pool}.${tick.syllable.mood}`);
          }
        }
      }),
    );

    // composeGain of up to 8 arbitrary doubles (fc.double includes NaN, +/-Infinity, and -0).
    fc.assert(
      fc.property(fc.array(fc.double(), { maxLength: 8 }), (factors) => {
        const g = composeGain(...factors);
        expect(g >= 0 && g <= 1, `composeGain(${factors.join(', ')}) = ${g}`).toBe(true);
        if (factors.every((f) => f >= 0 && f <= 1)) {
          const product = factors.reduce((a, b) => a * b, 1);
          // `==` so that a product of -0 equals 0.
          expect(g == product, `composeGain(${factors.join(', ')}) = ${g}, product ${product}`).toBe(true);
        }
      }),
    );

    // snapshotFactor for every bus and time, with any start and release times.
    fc.assert(
      fc.property(
        fc.constantFrom(...BUS_IDS),
        fc.double(),
        fc.array(fc.record({ id: fc.constantFrom(...SNAPSHOT_IDS), startSeconds: fc.double(), releaseSeconds: fc.option(fc.double(), { nil: null }) }), { maxLength: 6 }),
        (bus, now, active) => {
          const f = snapshotFactor(bus, now, active);
          expect(f >= 0 && f <= 1, `snapshotFactor(${bus}, ${now}) = ${f}`).toBe(true);
        },
      ),
    );

    // threatCues strength, for wraiths near and far of every mode.
    const coordinate = fc.double({ min: -1e4, max: 1e4, noNaN: true });
    fc.assert(
      fc.property(
        fc.record({ position: fc.record({ x: coordinate, y: coordinate }), heading: fc.double({ min: -Math.PI, max: Math.PI, noNaN: true }) }),
        fc.array(fc.record({
          offset: fc.oneof(
            fc.constant({ x: 0, y: 0 }),
            fc.record({ x: fc.double({ min: -12, max: 12, noNaN: true }), y: fc.double({ min: -12, max: 12, noNaN: true }) }),
            fc.record({ x: coordinate, y: coordinate }),
          ),
          mode: fc.constantFrom(...MODES),
        }), { maxLength: 4 }),
        fc.double({ min: 0, max: 1e6, noNaN: true }),
        (listener, ws, nowSeconds) => {
          const wraiths = ws.map((w) => ({ position: { x: listener.position.x + w.offset.x, y: listener.position.y + w.offset.y }, mode: w.mode }));
          for (const cue of threatCues(listener, wraiths, nowSeconds)) {
            expect(cue.strength >= 0 && cue.strength <= 1, `strength ${cue.strength}`).toBe(true);
          }
        },
      ),
    );

    // parseVolume of any string or null.
    fc.assert(
      fc.property(
        fc.option(fc.oneof(fc.string(), fc.double().map(String), fc.stringMatching(/^\s*\d{1,3}(\.\d{1,20})?\s*$/)), { nil: null }),
        (raw) => {
          const v = parseVolume(raw);
          expect(v >= 0 && v <= 1, `parseVolume(${JSON.stringify(raw)}) = ${v}`).toBe(true);
        },
      ),
    );
  }, 120_000);
});
