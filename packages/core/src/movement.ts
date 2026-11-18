import { assertFinitePoint } from './geometry.js';
import { wallsBetween } from './occlusion.js';
import type { Scene, Vec2, Wall } from './scene.js';

/** Smallest accepted radius, in meters; a smaller circle would sit within rounding of a wall line. */
const MIN_RADIUS = 0.001;
/** Contacts handled per move; in a concave corner the rest of the move is dropped after this many. */
const MAX_CONTACTS = 4;
/** Distance kept short of a contact, in meters. */
const SKIN = 1e-6;
/** Relative threshold below which a move counts as tangent to a wall rather than approaching it. */
const APPROACH_EPS = 1e-12;
/** Clearance below which the mover counts as on the wall line, in meters. */
const ON_LINE = 1e-12;

interface Contact {
  t: number;
  nx: number;
  ny: number;
}

/**
 * Moves a circle of `radius` meters from `from` toward `to`, sliding along walls it touches.
 *
 * On contact the move stops just short of the wall and continues with the rest of the
 * displacement projected along it, for up to 4 contacts; in a concave corner the rest is dropped.
 * The straight path from `from` to the result never crosses a wall
 * (`wallsBetween(scene, from, result) === 0`). A mover that starts at least `radius` from every
 * wall stays that far, within `1e-6` m. A mover that starts closer to a wall can move along or
 * away from it, but not toward it. When no wall comes within `radius` of the straight path, the
 * result equals `to` exactly. If a slide would bend around a wall's end so that the straight path
 * crosses it, the result is an earlier contact point instead, so a long move may need several
 * calls (small per-frame steps are not affected). Points may lie outside the scene bounds.
 *
 * @param scene - The walls to move among.
 * @param from - Start position of the circle's center, in meters.
 * @param to - Requested end position, in meters.
 * @param radius - Circle radius in meters, finite and at least `0.001`.
 * @returns A new point, in meters, no farther from `from` than `to` is.
 * @throws RangeError when `from` or `to` is not finite, or `radius` is not a finite number `>= 0.001`.
 */
export function slideMove(scene: Scene, from: Vec2, to: Vec2, radius: number): Vec2 {
  assertFinitePoint(from, 'slideMove from');
  assertFinitePoint(to, 'slideMove to');
  if (typeof radius !== 'number' || !(Number.isFinite(radius) && radius >= MIN_RADIUS)) {
    throw new RangeError(`slideMove expects radius to be a finite number >= ${MIN_RADIUS} meters, got ${String(radius)}`);
  }
  let px = from.x;
  let py = from.y;
  let dx = to.x - from.x;
  let dy = to.y - from.y;
  let waypoints: Vec2[] | null = null;
  const best: Contact = { t: Infinity, nx: 0, ny: 0 };
  const hit: Contact = { t: Infinity, nx: 0, ny: 0 };

  for (let contacts = 0; contacts < MAX_CONTACTS; contacts++) {
    if (dx === 0 && dy === 0) break;
    best.t = Infinity;
    for (const wall of scene.walls) {
      if (contact(wall, px, py, dx, dy, radius, hit) && hit.t < best.t) {
        best.t = hit.t;
        best.nx = hit.nx;
        best.ny = hit.ny;
      }
    }
    if (best.t === Infinity) {
      if (waypoints === null) {
        // `from + (to - from)` can miss `to` in the last bit, and a free move must land on `to` exactly.
        px = to.x;
        py = to.y;
      } else {
        px += dx;
        py += dy;
      }
      break;
    }
    const t = Math.max(0, best.t - SKIN / Math.hypot(dx, dy));
    px += t * dx;
    py += t * dy;
    (waypoints ??= [from]).push({ x: px, y: py });
    dx *= 1 - t;
    dy *= 1 - t;
    const into = dx * best.nx + dy * best.ny;
    if (into < 0) {
      dx -= into * best.nx;
      dy -= into * best.ny;
    }
  }

  // A slide of several legs can bend around a wall's end so that the chord crosses that wall, and
  // a tangent move by a mover within rounding of a wall line can drift across it. Either way, step
  // back to the latest waypoint with a clear chord; `from` itself always qualifies.
  const path = waypoints ?? [from];
  let end: Vec2 = { x: px, y: py };
  for (let i = path.length; wallsBetween(scene, from, end) > 0; ) end = path[--i] as Vec2;
  return { x: end.x, y: end.y };
}

/**
 * Earliest contact of the moving circle with one wall, seen as a capsule (see the core-sdk design, "Movement").
 * Writes into `out` and returns `true` on contact, so the per-wall loop allocates nothing.
 */
function contact(wall: Wall, px: number, py: number, dx: number, dy: number, r: number, out: Contact): boolean {
  const { a, b } = wall;
  const ex = b.x - a.x;
  const ey = b.y - a.y;
  const lengthSquared = ex * ex + ey * ey;
  const length = Math.sqrt(lengthSquared);
  const apx = px - a.x;
  const apy = py - a.y;
  const moveLength = Math.hypot(dx, dy);
  // Unit perpendicular, flipped to the mover's side, and the signed distance to the wall line.
  let mx = -ey / length;
  let my = ex / length;
  let s0 = apx * mx + apy * my;
  if (s0 < 0) {
    mx = -mx;
    my = -my;
    s0 = -s0;
  }
  const along = (apx * ex + apy * ey) / lengthSquared;
  const interior = along > 0 && along < 1;
  // Next to the interior the clearance is `s0` exactly. `p - closestPoint` would carry rounding
  // along the wall that swamps a clearance of about 1e-9 m and can flip the approach test.
  const wx = interior ? s0 * mx : along <= 0 ? apx : px - b.x;
  const wy = interior ? s0 * my : along <= 0 ? apy : py - b.y;
  const c = interior ? s0 : Math.hypot(wx, wy);

  if (c < ON_LINE) {
    const dm = dx * mx + dy * my;
    if (Math.abs(dm) <= APPROACH_EPS * moveLength) return false;
    const sign = dm > 0 ? -1 : 1;
    return set(out, 0, sign * mx, sign * my);
  }
  if (c < r) {
    if (dx * wx + dy * wy >= -APPROACH_EPS * moveLength * c) return false;
    return set(out, 0, wx / c, wy / c);
  }

  out.t = Infinity;
  const sd = dx * mx + dy * my;
  if (sd < -APPROACH_EPS * moveLength) {
    // Beside the segment's ends `s0` may be below `r`; the clamp makes that a contact at 0, which
    // the projection test then rejects, leaving the end discs to decide.
    const t = Math.max(0, (r - s0) / sd);
    const ut = ((apx + t * dx) * ex + (apy + t * dy) * ey) / lengthSquared;
    if (t <= 1 && ut >= 0 && ut <= 1) set(out, t, mx, my);
  }
  endDisc(a, px, py, dx, dy, r, moveLength, out);
  endDisc(b, px, py, dx, dy, r, moveLength, out);
  return out.t !== Infinity;
}

function endDisc(e: Vec2, px: number, py: number, dx: number, dy: number, r: number, moveLength: number, out: Contact): void {
  const ox = px - e.x;
  const oy = py - e.y;
  const along = ox * dx + oy * dy;
  if (along >= -APPROACH_EPS * moveLength * Math.hypot(ox, oy)) return;
  const qa = dx * dx + dy * dy;
  const qb = 2 * along;
  const qk = ox * ox + oy * oy - r * r;
  const disc = qb * qb - 4 * qa * qk;
  if (disc < 0) return;
  // The stable form of the smaller root: `qa` underflows to 0 for moves below about 1e-160 m,
  // while `-qb > 0` here and `qk >= 0` (the center is at least `r` from `e`).
  const t = Math.max(0, (2 * qk) / (-qb + Math.sqrt(disc)));
  if (t > 1 || t >= out.t) return;
  const nx = ox + t * dx;
  const ny = oy + t * dy;
  const n = Math.hypot(nx, ny);
  set(out, t, nx / n, ny / n);
}

function set(out: Contact, t: number, nx: number, ny: number): true {
  out.t = t;
  out.nx = nx;
  out.ny = ny;
  return true;
}
