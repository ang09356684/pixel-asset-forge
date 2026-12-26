/**
 * martial_artist: a straight left, a right hook and a palm. The fists only move a little air (threeStrikes); at the palm a bronze
 * temple bell comes down over the enemy (bronzeBell). It is a solid thing, not a ring: knob, raised bands, studs, a mouth that flares.
 * Four parts that must stay apart: it falls (two frames, before the hit) - the palm strikes it, it lights up and leans away - it
 * swings to the other side and back, the lip trembling - it breaks into six large pieces.
 * The blow that fells him: it breaks at once, while it still leans, and is gone before the next one is there (`fell`).
 * It stands around the body of whoever is hit and goes with him when he is pushed back (`body`), not around the point that is hit.
 */
import { HURT_KNOCKBACK_STEPS } from '../../../layout';
import type { PixelTarget } from '../../buffer';
import { at, fitRamp, L, RAMPS, type Ramp } from '../../color';
import { clamp01, inQuad, outCubic, seg, smoothstep } from '../../ease';
import { arcBand, disc } from '../../raster';
import { noise2 } from '../../rng';
import type { FxEffect, Struck } from '../../types';
import type { CutParams } from '../enemy/meleeCuts';
import type { BlowParams } from '../enemy/meleeHits';
import { crumbling, inked } from '../enemy/brush';

// ─── the bell itself: cells at size 1, x from its axis, y down from the crown (the knob is above it, y < 0) ───
const HEIGHT = 57;
const KNOB = 10;
const LIP = 20;
const BANDS = [0.2, 0.46, 0.76];
const STUDS = [0.28, 0.37];
/** a round shoulder, a straight waist, a lip that flares */
const halfAt = (v: number): number => {
  const dome = v < 0.14 ? Math.sqrt(1 - (1 - v / 0.14) ** 2) : 1;
  return Math.max(3, (12 + 2 * clamp01(v / 0.6)) * dome) + (v > 0.6 ? 6 * ((v - 0.6) / 0.4) ** 2 : 0);
};

/** the level (color.ts) of the bell at that place, -1 = beside it. `k` = size: lines stay whole cells */
function bellLevel(x: number, y: number, k: number): number {
  if (y < 0) {
    const up = -y / k;
    const side = Math.abs(x) / k;
    const hole = side < 3.2 && up > 1 && Math.hypot(side / 3.4, (up - 1) / 4.6) < 1;
    return up < KNOB && Math.hypot(side / 7.5, up / KNOB) < 1 && !hole ? (up > 7 ? L.hot : x < 0 ? L.bright : L.dim) : -1;
  }
  const H = HEIGHT * k;
  const w = halfAt(clamp01(y / H)) * k;
  if (Math.abs(x) > w) return -1;
  const q = x / w;
  // it is round: every line across it hangs lower in the middle
  const v = (y - 3 * k * Math.sqrt(1 - q * q) * clamp01(y / H)) / (H - 3 * k);
  if (v > 1) return -1;
  // the light comes from the upper left
  let level: number = q < -0.86 ? L.dim : q < -0.66 ? L.body : q < -0.4 ? L.hot : q < -0.12 ? L.bright : q < 0.36 ? L.body : q < 0.74 ? L.dim : q < 0.92 ? L.dark : L.dim;
  const from = (b: number) => (v - b) * H;
  if (from(1) > -4 * k) level += 1;
  else if (from(1) > -5.2 * k) level = L.dark;
  for (const b of BANDS) {
    const d = from(b);
    if (d >= 0 && d < 2 * k) level += 1;
    else if (d >= 2 * k && d < 2 * k + 1.2) level = L.dark;
  }
  for (const b of STUDS) {
    const d = from(b);
    const turn = ((Math.asin(q) / Math.PI) * 7 + 20) % 1;
    if (d >= 0 && d < 4 * k && turn > 0.25 && turn < 0.75) level = d < 2.6 * k ? level + 1 : level - 2;
  }
  return Math.max(L.shadow, Math.min(L.white, level));
}

/** where it stands: the middle of its mouth on the ground row, its size, and the row it never rises above */
interface Place {
  x: number;
  ground: number;
  k: number;
  top: number;
}

/** As tall as the enemy, never above his head (the hearts and bars are there), and not so wide that it reaches the own face. */
const MAX_SIZE = 1.5;
/** the attacker's face ends this many cells behind his palm: neither the waist of the bell nor a piece above the palm goes further to his side (its lip is at his legs) */
const FACE_GAP = 19;
const WAIST = 14;
function placeOf(p: { hit: { x: number; y: number }; groundY?: number; forward: 1 | -1; body?: () => Struck; size?: number }, sinceHit: number): Place {
  const body = p.body?.();
  const ground = p.groundY ?? p.hit.y + 48;
  const k = body ? Math.min(MAX_SIZE, body.tall / (HEIGHT + KNOB + 4)) : (p.size ?? 1);
  const pushed = sinceHit < 0 ? 0 : ([...HURT_KNOCKBACK_STEPS].reverse().find(([from]) => sinceHit >= from)?.[1] ?? 0);
  let x = Math.round((body?.x ?? p.hit.x) + p.forward * pushed * (body?.cell ?? 1));
  if (body) x = p.forward * Math.max(p.forward * x, Math.ceil(p.forward * p.hit.x - FACE_GAP + WAIST * k + 1));
  // the lip, its rim and its trembling stay on the stage
  if (body) x = p.forward > 0 ? Math.min(x, Math.floor(body.edge - LIP * k - 3)) : Math.max(x, Math.ceil(body.edge + LIP * k + 3));
  return { x, ground, k, top: Math.round(ground - (HEIGHT + KNOB) * k) - 1 };
}

/** `lean`: radians, > 0 = its top goes to the right; it stands on that end of its lip. `sway`: cells the lip is off to the side */
interface Pose {
  lean?: number;
  lift?: number;
  sway?: number;
}
/** every cell of the bell as it stands: where on the stage, where on the bell (as in bellLevel), its level */
function eachCell(at0: Place, { lean = 0, lift = 0, sway = 0 }: Pose, cell: (x: number, y: number, bx: number, by: number, level: number) => void): void {
  const { x: X, ground, k, top } = at0;
  const [sin, cos] = [Math.sin(lean), Math.cos(lean)];
  const foot = clamp01(Math.abs(lean) / 0.03) * Math.sign(lean) * LIP * 0.7 * k;
  const reach = Math.ceil(LIP * k + 8);
  for (let y = top; y <= ground; y++) {
    for (let x = X - reach; x <= X + reach; x++) {
      const dx = x - X - foot;
      const dy = y + lift - ground;
      const by = -dx * sin + dy * cos + HEIGHT * k;
      const bx = dx * cos + dy * sin + foot - (by > HEIGHT * k * 0.88 ? sway : 0);
      const level = bellLevel(bx, by, k);
      if (level >= 0) cell(x, y, bx, by, level);
    }
  }
}
function drawBell(target: PixelTarget, place: Place, ramp: Ramp, { glow = 0, ...pose }: Pose & { glow?: number }): void {
  eachCell(place, pose, (x, y, _bx, _by, level) => target.put(x, y, at(ramp, Math.min(L.white, level + glow))));
}

/**
 * The pieces it breaks into: the middle of each on the bell (cells at size 1) and where it goes, cells. The attacker's face is right beside the upper half:
 * what is there drops, only the lowest one flies to his side (at his legs).
 */
const PIECES = [
  { x: -6, y: 0, dx: -5, dy: -4 },
  { x: 9, y: 9, dx: 11, dy: -6 },
  { x: -10, y: 21, dx: -7, dy: 13 },
  { x: 5, y: 34, dx: 9, dy: -2 },
  { x: -10, y: 49, dx: -17, dy: 3 },
  { x: 13, y: 54, dx: 8, dy: 4 },
] as const;
const LOWEST = 4;
/** Each piece keeps its shape and gets smaller from its edges: no holes in it, no loose dots. u 0 → 1. `free`: from his face to the edge of the stage */
function drawPieces(target: PixelTarget, p: Place, ramp: Ramp, u: number, forward: 1 | -1, lean: number, free: { face: number; edge: number }): void {
  const { ground, k } = p;
  const eaten = 1 + 17 * k * u ** 1.8;
  const parts = PIECES.map(() => [] as [number, number, number][]);
  const ends = PIECES.map(() => [Infinity, -Infinity]); // of the whole piece, forwards
  eachCell(p, { lean }, (x, y, bx, by, level) => {
    let [one, d1, d2] = [0, Infinity, Infinity];
    PIECES.forEach((q, i) => {
      const d = Math.hypot(bx - q.x * k * forward, by - q.y * k) + 2.4 * noise2(bx * 0.3, by * 0.3, i);
      if (d < d1) [one, d1, d2] = [i, d, d1];
      else if (d < d2) d2 = d;
    });
    ends[one] = [Math.min(ends[one][0], x * forward), Math.max(ends[one][1], x * forward)];
    if (d2 - d1 > eaten && d1 < 21 * k * (1 - u) + 2) parts[one].push([x, y, level]);
  });
  parts.forEach((cells, i) => {
    const q = PIECES[i];
    const go = outCubic(u);
    const back = i === LOWEST ? -Infinity : Math.min(0, free.face * forward - ends[i][0]);
    const on = Math.max(0, free.edge * forward - 2 - ends[i][1]);
    const [ox, oy] = [Math.round(forward * Math.max(back, Math.min(on, q.dx * k)) * go), Math.round(q.dy * k * go + 12 * k * u * u)];
    inked(target, at(ramp, L.shadow), (b) => cells.forEach(([x, y, level]) => y + oy <= ground && b.put(x + ox, y + oy, at(ramp, level))));
  });
}

/** ms from the hit */
const LIT_MS = 34;
const BREAK_MS = 225;
const BELL_MS = 390;
/** from the fall of the enemy, if that is sooner; its last piece is gone well before the next one is there (GONE_AT_MS, killingBlow.ts) */
const FALLEN_MS = 70;
/** it is struck and leans away, swings to the other side, back a little, and stands */
const LEANS: readonly (readonly [number, number])[] = [[0, 0.04], [40, 0.14], [75, 0.13], [135, -0.1], [190, 0.045], [225, 0], [Infinity, 0]];
const leanAt = (t: number): number => {
  const i = LEANS.findIndex(([ms]) => ms > t);
  const [[t0, a], [t1, b]] = [LEANS[i - 1], LEANS[i]];
  return t1 === Infinity ? b : a + (b - a) * smoothstep((t - t0) / (t1 - t0));
};

export const bronzeBell: FxEffect<BlowParams> = {
  name: 'bronze-bell',
  durationMs: () => BELL_MS,
  draw(target: PixelTarget, t: number, p: BlowParams) {
    if (t < 0 || t >= BELL_MS) return;
    const ramp = fitRamp(p.ramp);
    const place = placeOf({ ...p, hit: p.at }, t);
    // a big bell swings back less: his own face is right beside it
    const leaning = (ms: number) => p.forward * (leanAt(ms) < 0 ? leanAt(ms) / Math.max(1, place.k) ** 2 : leanAt(ms));
    const breaks = Math.min(BREAK_MS, (p.fell?.() ?? Infinity) + FALLEN_MS);
    if (t >= breaks) {
      const u = (t - breaks) / (BELL_MS - BREAK_MS);
      return u < 1 ? drawPieces(target, place, ramp, u, p.forward, leaning(Math.max(0, breaks)), { face: p.at.x - p.forward * FACE_GAP, edge: p.body?.().edge ?? p.forward * Infinity }) : undefined;
    }
    const tremble = t < LIT_MS ? 0 : Math.floor(t / 33) % 2 ? 1 : -1;
    inked(target, at(ramp, L.shadow), (b) => drawBell(b, place, ramp, { lean: leaning(t), glow: t < LIT_MS ? 1 : 0, sway: tremble }));
    // the trembling lip shows once more beside itself
    if (t >= LIT_MS && t < 190) {
      const { x, ground, k } = place;
      const w = Math.round(LIP * k) + (tremble > 0 ? 2 : 1);
      for (let y = 2; y < 12 * k; y++) if ((y + (tremble > 0 ? 0 : 3)) % 6 < 4) for (const side of [-1, 1]) target.put(x + side * (w - Math.round(y * 0.3)), ground - y, at(ramp, t < 110 ? L.hot : L.body));
    }
    // the air of the palm is squeezed flat between hand and bell: small, uneven, and gone before it looks like dirt on the bronze
    if (t < 60) {
      const u = outCubic(t / 60);
      const thin = seg(t, 28, 60);
      for (const [n, [dx, dy, r]] of ([[0, 0, 4], [-1, -5, 2.6], [-2, 4, 3.1], [1, 7, 1.9], [0, -9, 1.6]] as const).entries())
        disc(target, p.at.x + p.forward * dx + 0.5, p.at.y + dy * (0.6 + 0.9 * u) + 0.5, r, (d, px, py) => (noise2(px * 0.55, py * 0.55, (p.seed ?? 1) + n) < thin * 1.05 ? 0 : at(ramp, t < 30 || d < 0.6 ? L.white : L.hot)));
    }
  },
};

/** the fists and the palm's push, ms before the hit they land or begin */
const STRAIGHT_MS = 320;
const HOOK_MS = 210;
const PALM_MS = 40;
const FALL_MS = 34;
/** threeStrikes begins with the first fist, not SLASH_CONTACT_MS before the hit (`cutLeadMs` in playerAttackFx.ts) */
export const STRIKES_LEAD_MS = STRAIGHT_MS;
/** Where each lands and where the palm starts from is read off the drawings (`before`); without them: cells from the palm, x forwards. */
const UNREAD = [{ x: -3, y: -9 }, { x: 0, y: -13 }, { x: -18, y: 0 }] as const;

/**
 * What the body does shows in the air: the left goes straight in (a dart), the right hook comes round from the viewer's side (a short,
 * low crescent), the palm pushes a mass of air ahead of it while the bell falls. The first two are small and take nothing off the enemy.
 * No even line and no wedge open to one side: those are a minus and a "less than".
 */
export const threeStrikes: FxEffect<CutParams> = {
  name: 'three-strikes',
  durationMs: () => STRAIGHT_MS,
  draw(target: PixelTarget, t: number, p: CutParams) {
    if (t < 0 || t >= STRAIGHT_MS) return;
    const air = RAMPS.bone;
    const f = p.dir > 0 ? 1 : -1;
    const [straight, round, pushed] = UNREAD.map((u, i) => p.before?.[i] ?? { x: p.hit.x + f * u.x, y: p.hit.y + u.y });
    if (t < 85) {
      const u = outCubic(t / 85);
      const [x, y] = [straight.x + f * 8 * u, straight.y];
      const long = 15 * (1 - 0.7 * seg(t, 25, 85));
      const b = crumbling(target, seg(t, 45, 85), 5);
      // blunt in front, a point behind
      for (let d = long; d >= 0; d -= 0.5) disc(b, x - f * d + 0.5, y + 0.5, Math.max(0.5, 3.3 * (1 - d / long) ** 0.7), at(air, t < 24 || d < long * 0.3 ? L.white : d < long * 0.65 ? L.hot : L.bright));
    }
    const hook = t - (STRAIGHT_MS - HOOK_MS);
    if (hook >= 0 && hook < 105) {
      const head = outCubic(seg(hook, 0, 45));
      const tail = inQuad(seg(hook, 28, 105)) * 0.96;
      if (head - tail > 0.03)
        arcBand(crumbling(target, seg(hook, 60, 105), 6), {
          cx: round.x - f * 11 + 0.5,
          cy: round.y + 0.5,
          radius: 15,
          sy: 0.5,
          rot: -0.12 * f,
          from: (f > 0 ? 2.2 : Math.PI - 2.2) - f * 2.6 * tail,
          span: -f * 2.6 * (head - tail),
          width: (v) => Math.max(1.1, 6.5 * Math.sin(Math.PI * clamp01(0.08 + 0.86 * v ** 1.5)) ** 0.8),
          paint: (q) => at(air, hook < 20 || q < 0.4 ? L.white : q < 0.75 ? L.hot : L.bright),
        });
    }
    const fall = t - (STRAIGHT_MS - FALL_MS);
    if (fall >= 0) {
      const ramp = fitRamp(p.ramp);
      const place = placeOf({ ...p, forward: f }, -1);
      // two frames: the lower half, then nearly all of it. What is still above his head is not drawn
      inked(target, at(ramp, L.shadow), (b) => drawBell(b, place, ramp, { lift: Math.round((fall < FALL_MS / 2 ? 34 : 13) * place.k) }));
    }
    const palm = t - (STRAIGHT_MS - PALM_MS);
    if (palm >= 0) {
      // it leaves the hand that is half way out, and is always ahead of it
      const u = palm / PALM_MS;
      const from = pushed.x + f * 7;
      const x = from + (p.hit.x - from) * u;
      for (const [dx, dy, r] of [[-7, 0, 3], [-4, -4, 3.4], [-4, 4, 3.4], [0, 0, 5.6]] as const)
        disc(target, x + f * dx + 0.5, pushed.y + (p.hit.y - pushed.y) * u + dy * (0.6 + 0.5 * u) + 0.5, r * (0.55 + 0.45 * u), (d) => at(air, d < 0.55 ? L.bright : d < 0.85 ? L.body : L.dim)); // no white yet: that is the hit
    }
  },
};
