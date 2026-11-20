/**
 * Turns sim events and state into sound requests (R12.1, R13, R14.1). Pure: the adapter `audio.ts`
 * plays what this module plans. Every gain goes through `composeGain`, so it lies in `[0, 1]`.
 */
import { spatialize, wallsBetween } from '@jltnoorg/echocore';
import type { Listener, Scene, SpatialCue, Vec2 } from '@jltnoorg/echocore';
import { AMBIENCE_FADE_IN_SECONDS, BUS, GAME_TUNING, MAX_LOOPS, REDUCED_INTENSITY_FACTOR } from './config';
import type { Floor, Level } from './level';
import { composeGain, lowpassCap, snapshotFactor } from './mixer';
import type { ActiveSnapshot, SnapshotId } from './mixer';
import type { Syllable } from './murmur';
import { planClapReveal } from './reveal';
import type { SimEvent } from './sim';
import { ambienceId, impactId, RECIPES, stepId, whisperId } from './synth/recipes';
import type { VariantPicker } from './variants';
import type { WraithMode } from './wraith';

export interface SoundRequest {
  readonly soundId: string;
  readonly variant: number;
  readonly position: Vec2;
  readonly cue: SpatialCue;
}

export interface LoopRequest {
  readonly loopId: string;
  readonly soundId: string;
  readonly variant: number;
  readonly position: Vec2;
  /** The loop's target cue this frame; `audio.ts` sends it with `updateLoop`. */
  readonly cue: SpatialCue;
}

/** Shared mix inputs of a frame. */
export interface MixContext {
  readonly now: number;
  readonly snapshots: readonly ActiveSnapshot[];
  readonly reducedIntensity: boolean;
}

/** Moan level factor per wraith mode. */
export const MOAN_MODE_FACTOR: Readonly<Record<Exclude<WraithMode, 'dormant'>, number>> = { patrol: 0.7, investigate: 0.85, hunt: 1 };

/** Door grind loop fade: it starts 0.15 s after the enter sound and fades in over 0.3 s. */
export const DOOR_LOOP_DELAY_SECONDS = 0.15;
export const DOOR_LOOP_FADE_SECONDS = 0.3;

const recipe = (soundId: string) => {
  const r = RECIPES[soundId];
  if (r === undefined) throw new Error(`unknown sound id ${soundId}`);
  return r;
};

function intensity(soundId: string, reduced: boolean): number {
  if (!reduced) return 1;
  return recipe(soundId).bus === 'stinger' || soundId.startsWith('hunt') ? REDUCED_INTENSITY_FACTOR : 1;
}

/** The full gain and low-pass of a cue for `soundId`, from its spatial gain and the mix. */
function mixCue(soundId: string, s: SpatialCue, mix: MixContext, layerFactor: number, levelFactor: number): SpatialCue {
  const r = recipe(soundId);
  const gain = composeGain(s.gain, r.level, BUS[r.bus], intensity(soundId, mix.reducedIntensity),
    snapshotFactor(r.bus, mix.now, mix.snapshots), layerFactor, levelFactor);
  return { ...s, gain, lowpassHz: Math.min(s.lowpassHz, lowpassCap(r.bus, mix.now, mix.snapshots)) };
}

/** A position 1 m ahead of the listener, where head-locked sounds play. */
export function aheadOf(listener: Listener): Vec2 {
  return { x: listener.position.x + Math.cos(listener.heading), y: listener.position.y + Math.sin(listener.heading) };
}

/** A cue that sits 1 m ahead and does not move with the world (as SonarSight's `headLockedSound`). */
export function headLockedCue(gain: number, pitch: number): SpatialCue {
  return { distance: 1, bearing: 0, pan: 0, gain, lowpassHz: 20000, delaySeconds: 0, pitchRatio: pitch };
}

function headLocked(soundId: string, listener: Listener, picker: VariantPicker, mix: MixContext): SoundRequest {
  const pick = picker.next(soundId);
  const cue = mixCue(soundId, headLockedCue(1, pick.pitchFactor), mix, 1, pick.levelFactor);
  return { soundId, variant: pick.variant, position: aheadOf(listener), cue };
}

/**
 * A world cue at `point` through the walls between: `spatialize` with `GAME_TUNING`, no delay, and
 * no distance pitch, so pitched sounds stay in key and a loop keeps its pitch as it moves.
 */
export function worldCue(listener: Listener, point: Vec2, walls: number, soundId: string, mix: MixContext, layerFactor: number, pitchFactor: number, levelFactor: number): SpatialCue {
  const s = spatialize(listener, point, walls, GAME_TUNING);
  return mixCue(soundId, { ...s, delaySeconds: 0, pitchRatio: pitchFactor }, mix, layerFactor, levelFactor);
}

function world(soundId: string, listener: Listener, point: Vec2, walls: number, picker: VariantPicker, mix: MixContext): SoundRequest {
  const pick = picker.next(soundId);
  return { soundId, variant: pick.variant, position: point, cue: worldCue(listener, point, walls, soundId, mix, 1, pick.pitchFactor, pick.levelFactor) };
}

export interface EventContext {
  readonly listener: Listener;
  readonly scene: Scene;
  readonly level: Level;
  readonly picker: VariantPicker;
  readonly mix: MixContext;
  /** Whether any wraith hunted before and after the step, for the hunt enter and exit sounds. */
  readonly huntingBefore: boolean;
  readonly huntingAfter: boolean;
}

export interface EventPlan {
  readonly requests: readonly SoundRequest[];
  readonly snapshots: readonly SnapshotId[];
}

function doorMidpoint(level: Level): Vec2 {
  const wall = level.scene.walls.find((w) => w.id === level.doorWallId)!;
  return { x: (wall.a.x + wall.b.x) / 2, y: (wall.a.y + wall.b.y) / 2 };
}

/** The sounds and snapshots of one step's events, in event order. */
export function planEventSounds(events: readonly SimEvent[], ctx: EventContext): EventPlan {
  const { listener, scene, level, picker, mix } = ctx;
  const requests: SoundRequest[] = [];
  const snapshots: SnapshotId[] = [];
  const walls = (p: Vec2): number => wallsBetween(scene, listener.position, p);
  for (const ev of events) {
    switch (ev.kind) {
      case 'footstep':
        requests.push(headLocked(stepId(level.floor, ev.gait), listener, picker, mix));
        // The scrape is a layer on top of the step in the same frame (R13.4).
        if (ev.scrape !== null) requests.push(world('wallScrape', listener, ev.scrape.point, 0, picker, mix));
        break;
      case 'clap': {
        for (const id of ['clapSnap', 'clapBody', 'clapTail']) requests.push(headLocked(id, listener, picker, mix));
        for (const echo of planClapReveal(scene, level, ev, true, mix.now).echoes) {
          const pick = picker.next('echo');
          // Echoes keep the distance pitch and delay, so each is heard as its wall lights up.
          const cue = mixCue('echo', { ...echo.cue, pitchRatio: echo.cue.pitchRatio * pick.pitchFactor }, mix, 1, pick.levelFactor);
          requests.push({ soundId: 'echo', variant: pick.variant, position: echo.point, cue });
        }
        snapshots.push('clapReveal');
        break;
      }
      case 'clapDenied':
      case 'throwDenied':
        requests.push(headLocked('uiDenied', listener, picker, mix));
        break;
      case 'throw':
        requests.push(headLocked('stoneThrow', listener, picker, mix));
        break;
      case 'stoneImpact':
        requests.push(world(impactId(level.floor), listener, ev.position, walls(ev.position), picker, mix));
        break;
      case 'key':
        requests.push(headLocked('keyChime', listener, picker, mix));
        snapshots.push('keyPickup');
        break;
      case 'doorLocked':
      case 'doorOpening':
      case 'doorOpen': {
        const id = ev.kind === 'doorLocked' ? 'doorLocked' : ev.kind === 'doorOpening' ? 'doorGrindEnter' : 'doorGrindExit';
        const mid = doorMidpoint(level);
        requests.push(world(id, listener, mid, walls(mid), picker, mix));
        break;
      }
      case 'wraithStep':
        requests.push(world('wraithStep', listener, ev.position, walls(ev.position), picker, mix));
        break;
      case 'wraithMode':
        break;
      case 'won':
        requests.push(headLocked('escape', listener, picker, mix));
        break;
      case 'lost':
        requests.push(headLocked(mix.reducedIntensity ? 'deathStingSoft' : 'deathSting', listener, picker, mix));
        snapshots.push('death');
        break;
    }
  }
  // A win while hunted also resolves the hunt tone; a loss is covered by the death sting.
  const won = events.some((e) => e.kind === 'won');
  if (!ctx.huntingBefore && ctx.huntingAfter && !won) requests.push(headLocked('huntEnter', listener, picker, mix));
  if (ctx.huntingBefore && (!ctx.huntingAfter || won)) requests.push(headLocked('huntExit', listener, picker, mix));
  return { requests, snapshots };
}

export interface LoopContext {
  readonly listener: Listener;
  readonly scene: Scene;
  readonly floor: Floor;
  readonly level: Level;
  /** Interpolated wraith positions with their level index. */
  readonly wraiths: readonly { readonly id: string; readonly index: number; readonly position: Vec2; readonly mode: WraithMode }[];
  /** Presentation time the door started opening while it is opening, else `null`. */
  readonly doorOpeningSinceSeconds: number | null;
  readonly levelStartSeconds: number;
  readonly mix: MixContext;
}

const clamp01 = (x: number): number => (x > 0 ? (x < 1 ? x : 1) : 0);

/**
 * The loops that should play this frame with their target cues. Fades longer than the engine's
 * 0.05 s ramp (the ambience's 2 s, the door loop's 0.3 s) are computed here from time (R13.13).
 * At most 8 loops.
 */
export function planLoops(ctx: LoopContext): readonly LoopRequest[] {
  const { listener, mix } = ctx;
  const loops: LoopRequest[] = [];
  const ahead = aheadOf(listener);

  const ambience = ambienceId(ctx.floor);
  const ambienceFade = clamp01((mix.now - ctx.levelStartSeconds) / AMBIENCE_FADE_IN_SECONDS);
  loops.push({ loopId: `ambience:${ctx.floor}`, soundId: ambience, variant: 0, position: ahead, cue: mixCue(ambience, headLockedCue(1, 1), mix, ambienceFade, 1) });

  for (const w of ctx.wraiths) {
    if (w.mode === 'dormant') continue;
    const walls = wallsBetween(ctx.scene, listener.position, w.position);
    const variant = w.index % recipe('wraithMoan').variants;
    loops.push({ loopId: `moan:${w.id}`, soundId: 'wraithMoan', variant, position: w.position, cue: worldCue(listener, w.position, walls, 'wraithMoan', mix, MOAN_MODE_FACTOR[w.mode], 1, 1) });
  }

  if (ctx.wraiths.some((w) => w.mode === 'hunt')) {
    loops.push({ loopId: 'hunt', soundId: 'huntLoop', variant: 0, position: ahead, cue: mixCue('huntLoop', headLockedCue(1, 1), mix, 1, 1) });
  }

  if (ctx.doorOpeningSinceSeconds !== null) {
    const mid = doorMidpoint(ctx.level);
    const fade = clamp01((mix.now - ctx.doorOpeningSinceSeconds - DOOR_LOOP_DELAY_SECONDS) / DOOR_LOOP_FADE_SECONDS);
    const walls = wallsBetween(ctx.scene, listener.position, mid);
    loops.push({ loopId: 'doorGrind', soundId: 'doorGrindLoop', variant: 0, position: mid, cue: worldCue(listener, mid, walls, 'doorGrindLoop', mix, fade, 1, 1) });
  }
  return loops.slice(0, MAX_LOOPS);
}

/** A murmur syllable as a world one-shot at the wraith's position. */
export function planSyllable(syllable: Syllable, listener: Listener, scene: Scene, position: Vec2, picker: VariantPicker, mix: MixContext): SoundRequest {
  return world(whisperId(syllable.pool, syllable.mood), listener, position, wallsBetween(scene, listener.position, position), picker, mix);
}

/** A head-locked UI or stinger sound outside the step events (menu sounds, the level toll). */
export function planHeadLocked(soundId: string, listener: Listener, picker: VariantPicker, mix: MixContext): SoundRequest {
  return headLocked(soundId, listener, picker, mix);
}
