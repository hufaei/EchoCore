import { parseScene } from '@jltnoorg/echocore';
import { describe, expect, it } from 'vitest';
import { parseLevel } from '../src/level';
import type { Level, LevelError } from '../src/level';
import { shippedLevelJsons } from './arbitraries';
import type { LevelJson } from './arbitraries';

/** The design's abridged "Level file" example, made valid by adding the door wall it names. */
function readmeExample(): LevelJson {
  return {
    format: 'echocrypt-level',
    version: 1,
    id: 'antechamber',
    name: 'The Antechamber',
    floor: 'stone',
    seed: 1001,
    scene: {
      format: 'echocore-scene',
      version: 1,
      bounds: { width: 18, height: 12 },
      walls: [
        { id: 'w-north', a: { x: 0, y: 0 }, b: { x: 18, y: 0 } },
        { id: 'door', a: { x: 13, y: 5 }, b: { x: 13, y: 7 } },
      ],
      emitters: [],
      meta: { name: 'The Antechamber' },
    },
    player: { position: { x: 3.5, y: 6 }, heading: 0 },
    key: { position: { x: 9, y: 2 } },
    door: { wallId: 'door' },
    exit: { position: { x: 15.5, y: 6 }, radius: 1 },
    stones: 2,
    wraiths: [
      { id: 'warden', activate: 'key', patrol: [{ x: 8.5, y: 10 }, { x: 11.5, y: 10 }], hearingThreshold: 0.02, speedScale: 0.7 },
    ],
  };
}

function parsed(input: unknown): Level {
  const result = parseLevel(input);
  if (!result.ok) throw new Error(`expected ok, got ${JSON.stringify(result.errors)}`);
  return result.level;
}

function errorsOf(input: unknown): readonly LevelError[] {
  const result = parseLevel(input);
  if (result.ok) throw new Error('expected errors, got ok');
  return result.errors;
}

const antechamber = (): LevelJson => shippedLevelJsons()[0]!;

describe('parseLevel', () => {
  it('maps the README example to a Level', () => {
    const input = readmeExample();
    const scene = parseScene(input.scene);
    if (!scene.ok) throw new Error('example scene must be valid');
    expect(parsed(input)).toEqual({
      id: 'antechamber',
      name: 'The Antechamber',
      floor: 'stone',
      seed: 1001,
      scene: scene.scene,
      player: { position: { x: 3.5, y: 6 }, heading: 0 },
      key: { x: 9, y: 2 },
      doorWallId: 'door',
      exit: { position: { x: 15.5, y: 6 }, radiusMeters: 1 },
      stones: 2,
      wraiths: [
        { id: 'warden', activate: 'key', patrol: [{ x: 8.5, y: 10 }, { x: 11.5, y: 10 }], hearingThreshold: 0.02, speedScale: 0.7 },
      ],
    });
  });

  it('defaults a missing hearingThreshold to 0.02 and speedScale to 1', () => {
    const input = readmeExample();
    delete input.wraiths[0]!.hearingThreshold;
    delete input.wraiths[0]!.speedScale;
    expect(parsed(input).wraiths[0]).toMatchObject({ hearingThreshold: 0.02, speedScale: 1 });
  });

  it('stores a heading of 3 * PI as PI', () => {
    const input = readmeExample();
    input.player.heading = 3 * Math.PI;
    expect(parsed(input).player.heading).toBe(Math.PI);
  });

  it('keeps HTML in the name as literal text', () => {
    const input = readmeExample();
    input.name = '<img src=x onerror="alert(1)">&amp;';
    expect(parsed(input).name).toBe('<img src=x onerror="alert(1)">&amp;');
  });

  it.each([null, [], 'level', 42, true])('rejects the non-object root %j with one root error', (input) => {
    expect(errorsOf(input)).toEqual([{ path: '', message: 'a level must be a JSON object' }]);
  });

  it('reports a version other than 1 as unsupported', () => {
    const input = readmeExample();
    input.version = 2;
    expect(errorsOf(input)).toContainEqual({ path: 'version', message: 'unsupported version 2; this build reads version 1' });
  });

  it.each([
    ['root', (l: LevelJson) => l as unknown as Record<string, unknown>, 'extra', 'extra'],
    ['player, bracket form', (l: LevelJson) => l.player as unknown as Record<string, unknown>, 'bad key', 'player["bad key"]'],
  ])('reports an unknown field in the %s', (_, target, key, path) => {
    const input = readmeExample();
    target(input)[key] = 1;
    expect(errorsOf(input)).toContainEqual({ path, message: `unknown field "${key}"` });
  });

  it.each([
    ['format', (l: LevelJson) => delete (l as Partial<LevelJson>).format],
    ['seed', (l: LevelJson) => delete (l as Partial<LevelJson>).seed],
    ['scene', (l: LevelJson) => delete (l as Partial<LevelJson>).scene],
    ['wraiths', (l: LevelJson) => delete (l as Partial<LevelJson>).wraiths],
    ['player.heading', (l: LevelJson) => delete (l.player as Partial<LevelJson['player']>).heading],
    ['exit.radius', (l: LevelJson) => delete (l.exit as Partial<LevelJson['exit']>).radius],
    ['door.wallId', (l: LevelJson) => delete (l.door as Partial<LevelJson['door']>).wallId],
    ['wraiths[0].patrol', (l: LevelJson) => delete (l.wraiths[0] as Partial<LevelJson['wraiths'][0]>).patrol],
  ])('reports the missing required field %s at its path', (path, remove) => {
    const input = readmeExample();
    remove(input);
    const field = path.split('.').pop()!;
    expect(errorsOf(input)).toContainEqual({ path, message: `${field} is required` });
  });

  // Each case changes the scene and names the core path the level error must carry, with the core message.
  it.each([
    ['a wall coordinate', 'walls[3].b.x', 'scene.walls[3].b.x', (s: Record<string, unknown>) => {
      (s.walls as { b: { x: number } }[])[3]!.b.x = 99;
    }],
    ['a non-identifier key', '["b.x"]', 'scene["b.x"]', (s: Record<string, unknown>) => {
      s['b.x'] = 1;
    }],
  ])('prefixes the core path of %s with scene', (_, corePath, levelPath, change) => {
    const input = antechamber();
    change(input.scene as unknown as Record<string, unknown>);
    const core = parseScene(input.scene);
    const coreError = core.ok ? undefined : core.errors.find((e) => e.path === corePath);
    expect(coreError).toBeDefined();
    expect(errorsOf(input)).toContainEqual({ path: levelPath, message: coreError!.message });
  });

  it('reports a core root error at scene', () => {
    const input = antechamber() as unknown as Record<string, unknown>;
    input.scene = 'not a scene';
    const core = parseScene('not a scene');
    expect(core.ok).toBe(false);
    if (core.ok) return;
    expect(errorsOf(input)).toContainEqual({ path: 'scene', message: core.errors[0]!.message });
  });

  it('skips bounds, clearance, and door checks when the scene is invalid, but keeps type checks', () => {
    const input = readmeExample();
    input.scene.version = 2;
    input.player.position.x = 100; // beyond the width
    input.key.position = { x: 9, y: 0.1 }; // 0.1 m from w-north
    input.door.wallId = 'no-such-wall';
    (input.exit.position as unknown as Record<string, unknown>).y = '6';
    expect(errorsOf(input).map((e) => e.path)).toEqual(['scene.version', 'exit.position.y']);
  });

  it('caps 60 errors at 50', () => {
    const input = readmeExample() as unknown as Record<string, unknown>;
    for (let i = 0; i < 60; i++) input[`extra${i}`] = i;
    expect(errorsOf(input)).toHaveLength(50);
  });

  it.each([
    ['player.position', (l: LevelJson) => { l.player.position = { x: 0.257, y: 6 }; }, /^.+ is 0\.26 m from wall "w-west"; it must be at least 0\.3 m away$/],
    ['key.position', (l: LevelJson) => { l.key.position = { x: 9, y: 0.123 }; }, /^.+ is 0\.12 m from wall "w-north"; it must be at least 0\.3 m away$/],
    ['wraiths[0].patrol[1]', (l: LevelJson) => { l.wraiths[0]!.patrol[1] = { x: 11.5, y: 0.2 }; },
      /^patrol point is 0\.20 m from wall "w-north"; it must be at least 0\.35 m away$/],
  ])('names the wall and the distance with 2 decimals when %s is too close to a wall', (path, place, message) => {
    const input = antechamber();
    place(input);
    const error = errorsOf(input).find((e) => e.path === path);
    expect(error?.message).toMatch(message);
  });

  it('quotes an id without bidirectional characters and truncated to 32 characters', () => {
    const input = readmeExample();
    input.door.wallId = `a\u202e${'b'.repeat(40)}`;
    expect(errorsOf(input)).toContainEqual({
      path: 'door.wallId',
      message: `door.wallId "a${'b'.repeat(31)}" does not name a wall of the scene`,
    });
  });
});
