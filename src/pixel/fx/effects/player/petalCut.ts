/**
 * samurai: one stroke out of the sheath. petalDraw is that stroke, a hair of light that is over at once. It leaves a thin line on the target, and
 * nothing moves while he puts the sword away; the moment it is home (`openMs`, the `sheathe` event of the attack) the line comes open and a few
 * cherry petals blow out of it.
 * Apart from undead_knight (a broad bar that falls forwards), spellblade (a broad blue sheet, then three swords), skeleton_soldier_1 (a steel wire
 * round a jagged wound) and dancer (ribbons, a much deeper pink).
 * (p.at.x, p.at.y) is the tip of the sword and the middle of the line; from the hit on the line goes with whoever was hit (`onBody`).
 * This is a game of sums with hearts for lives, so: the line rises (level it would be a minus) and is bent, its two halves are never parallel (=),
 * the petals are not two heaps above and below it (÷), and the nick in a petal is shallow (a heart).
 */
import type { PixelTarget } from '../../buffer';
import { at, fitRamp, L, type Ramp } from '../../color';
import { TAU, clamp01, inQuad, lerp, outBack, outCubic, outQuad, seg, smoothstep } from '../../ease';
import { randRange } from '../../rng';
import type { FxEffect, Point, Struck } from '../../types';
import { inked } from '../enemy/brush';
import type { CutParams } from '../enemy/meleeCuts';
import type { BlowParams } from '../enemy/meleeHits';
import { SLASH_SWEEP_MS } from '../slash';

/** it rises away from him (radians) */
const SLOPE = -0.44;

/** cells from the tip: how far the line goes back and ahead, and how far its middle hangs down */
interface Line {
  hit: Point;
  forward: 1 | -1;
  back: number;
  ahead: number;
  bow: number;
}
/**
 * How far back the line may begin, cells from the tip of the sword. It lies there while he puts the sword away, and his fist and the hilt come up to
 * 18 cells from where the tip was: a line that begins at them is a sword of light in his hand. The stroke itself begins at the guard.
 */
const [LINE_BACK, STROKE_BACK] = [12, 18];
/** he has walked on into the sword: this much of the line is left behind the hit */
const LEAST_BACK = 6;
/**
 * From in front of whoever is hit to beyond him (`wide`: half his width), but clear of the hand that struck and not over the edge of the stage.
 * It lies where the sword touched him, and from the hit on as far from there as he has moved.
 */
function lineOf(tip: Point, forward: 1 | -1, wide = 26, body?: () => Struck, from = LINE_BACK): Line {
  const c = Math.cos(SLOPE);
  const moved = Math.round(body?.().moved ?? 0);
  const hit = { x: tip.x + moved, y: tip.y };
  const [back, ahead] = [Math.max(LEAST_BACK, Math.min(from, from + forward * moved)) / c, Math.max(20, Math.min(wide - 2, 48)) / c];
  return { hit, forward, back, ahead, bow: -(back + ahead) / 24 };
}
/** a place on the line: s cells from the tip along it, off cells to its upper side */
function onLine(l: Line, s: number, off = 0): Point {
  const v = (s + l.back) / (l.back + l.ahead);
  const v0 = l.back / (l.back + l.ahead);
  const o = off + l.bow * 4 * (v * (1 - v) - v0 * (1 - v0)); // through the tip
  const [c, d] = [Math.cos(SLOPE), Math.sin(SLOPE)];
  return { x: l.hit.x + 0.5 + l.forward * (c * s + d * o), y: l.hit.y + 0.5 + d * s - c * o };
}
/** How many cells a place of the layer is from the line, for the body that comes open along it (defeat.ts); more towards the two ends, so that the gap is pointed there. */
export function petalSeam(p: BlowParams): (x: number, y: number) => number {
  const l = lineOf(p.at, p.forward, p.wide, p.body);
  const [c, d] = [Math.cos(SLOPE), Math.sin(SLOPE)];
  return (x, y) => {
    const [i, j] = [(x - l.hit.x - 0.5) * l.forward, y - l.hit.y - 0.5];
    const s = c * i + d * j;
    if (s <= -l.back || s >= l.ahead) return Infinity;
    const mid = onLine(l, s);
    return Math.abs(d * (x - mid.x) * l.forward - c * (y - mid.y)) / Math.sin(Math.PI * ((s + l.back) / (l.back + l.ahead))) ** 0.6;
  };
}
/** half its thickness: a point at both ends */
const thin = (l: Line, s: number, half: number): number => half * clamp01(Math.min((s + l.back) / 16, (l.ahead - s) / 14)) ** 0.8;

function streak(target: PixelTarget, l: Line, from: number, to: number, half: (s: number) => number, colour: number, off = (_s: number) => 0): void {
  for (let s = from; s <= to; s += 0.35) {
    const w = half(s);
    for (let o = -w; o <= w; o += 0.4) {
      const q = onLine(l, s, off(s) + o);
      target.put(Math.floor(q.x), Math.floor(q.y), colour);
    }
  }
}

const CUT_MS = 96;
/** the draw: a light runs up the line and is at the point of the sword at the hit, not sooner: only then does the line go through whoever is hit (petalBlow) */
export const petalDraw: FxEffect<CutParams> = {
  name: 'petal-draw',
  durationMs: () => CUT_MS,
  draw(target, t, p) {
    if (t < 0 || t >= CUT_MS) return;
    const ramp = fitRamp(p.ramp);
    const l = lineOf(p.hit, p.dir, p.wide, p.body, STROKE_BACK);
    const head = t < SLASH_SWEEP_MS ? lerp(-l.back, -1, outQuad(t / SLASH_SWEEP_MS)) : l.ahead;
    const tail = lerp(-l.back, l.ahead, smoothstep(seg(t, SLASH_SWEEP_MS - 10, CUT_MS)));
    if (head - tail < 1) return;
    const half = (s: number) => Math.max(0.4, 1.3 * clamp01((s - tail) / 34) * Math.min(1, (head - s) / 5 + 0.2));
    inked(target, at(ramp, L.body), (b) => streak(b, l, tail, head, half, at(ramp, L.white)));
  },
};

/** how deep the nick at the end of a petal is, of its length */
const NICK = 0.25;
/**
 * Which way that end points, u = how much of its time a petal has had; (dx, dy) = where it is blown to. With the nick up it is a heart, right under
 * those of the player: so it starts with the nick down, and turns the way that is farther from straight up.
 */
export function petalTurn(dx: number, dy: number, u: number): number {
  const down = Math.atan2(Math.abs(dy), dy < 0 ? -dx : dx);
  return down + (down < Math.PI / 2 ? 1 : -1) * (0.4 + 2 * outQuad(u));
}
/** One petal, its middle at (x, y): `turn` = where the end with the nick points, `long` cells from end to end, `open` 1 = seen flat, 0 = edge-on. */
function petal(target: PixelTarget, x: number, y: number, turn: number, long: number, open: number, ramp: Ramp, cool: number): void {
  let k = Math.round((turn / TAU) * 16);
  if (k % 4 === 0) k++; // straight across it looks like a fish
  const [ux, uy] = [Math.cos((k / 16) * TAU), Math.sin((k / 16) * TAU)];
  const [cx, cy] = [Math.floor(x), Math.floor(y)];
  const wide = Math.max(0.8, long * 0.41 * open);
  const reach = Math.ceil(long * 0.6) + 1;
  for (let j = -reach; j <= reach; j++) {
    for (let i = -reach; i <= reach; i++) {
      const v = (i * ux + j * uy) / long + 0.5; // 0 = where it grew, 1 = the end with the nick
      const w = Math.abs(-i * uy + j * ux);
      if (v < 0 || v > 1) continue;
      const side = wide * (v < 0.6 ? Math.sin((Math.PI / 2) * (v / 0.6)) ** 0.85 : Math.sqrt(1 - ((v - 0.6) / 0.52) ** 2));
      if (w > side + 0.2 || (open > 0.5 && v > 1 - NICK + (1.25 * w) / long)) continue;
      target.put(cx + i, cy + j, at(ramp, (v < 0.2 || (v < 0.46 && w < 1) ? L.body : v < 0.46 ? L.bright : v < 0.8 ? L.hot : L.white) - cool));
    }
  }
}

/**
 * Where the petals go, seen by one who strikes to the right: the place on the line they leave, then cells from the tip (right, down), length, ms late.
 * Set by hand: no two lie on each other, and they keep to the sides and above, so that the face of the target stays free.
 */
const PETALS: ReadonlyArray<readonly [s: number, x: number, y: number, long: number, late: number]> = [
  [-24, -20, -19, 9.4, 6],
  [-17, -17, -34, 8.4, 0],
  [-9, -4, -40, 9.2, 22],
  [8, 14, -37, 9.6, 2],
  [16, 21, -24, 8.4, 18],
  [21, 17, -5, 9.2, 10],
  [-14, -21, 3, 8.6, 30],
  [-20, -13, 15, 9.4, 14],
];
/** no farther back than this (cells from the tip of the sword, wherever the line has gone): behind it is his own face */
const OWN_FACE = -20;
/** `wide` from here on: somebody twice his size, the petals stay below the face up there */
const GIANT = 40;
/** half a petal and its sway: the line ends inside the stage, a petal does so too */
const PETAL_ROOM = 6;

/** ms from the sword being home, when he falls, to the last petal being gone: before the next enemy is there (killingBlow.ts GONE_AT_MS) */
export const PETALS_MS = 280;
/** when the attack has no `sheathe` event (tests, previews without drawings) */
const WAIT_MS = 260;
const HERO_MS = 30;
/** cells a petal has sunk when it goes: little, those above would come down on the face */
const SINK = 11;
/** the middle of a petal stays this far below the upper edge of the stage: hearts and TARGET are right above it */
const HEADROOM = 5;
/** one that would go this many cells beyond that is left out */
const NO_ROOM = 3;

/** t in ms after the line has opened. They are blown out fast, then sink, sway and turn; each ends edge-on, never in crumbs. */
function petals(target: PixelTarget, t: number, p: BlowParams, l: Line, ramp: Ramp): void {
  const seed = p.seed ?? 1;
  const spread = Math.max(0.9, Math.min(1.45, (Math.min((p.wide ?? 26) + 5, 36) / Math.cos(SLOPE) + l.ahead) / 62)); // wider over a wide target
  const behind = Math.min(1, (l.back - 3) / (24 * spread)); // those that leave the near half share what there is of it
  const rise = (p.wide ?? 0) > GIANT ? 0.7 : 1;
  const own = OWN_FACE - Math.min(0, (l.hit.x - p.at.x) * p.forward);
  const ceiling = (p.body?.().top ?? -Infinity) + HEADROOM;
  PETALS.forEach(([s, x, y, long, late], i) => {
    const age = t - late;
    const u = age / ((PETALS_MS - late) * randRange(0.85, 1, seed, 5, i));
    if (age < 0 || u >= 1) return;
    const from = onLine(l, Math.max(3 - l.back, (own - 6) / Math.cos(SLOPE), Math.min(l.ahead - 3, s * spread * (s < 0 ? behind : 1))));
    const [fromX, fromY] = [(from.x - l.hit.x) * p.forward, from.y - l.hit.y];
    const to = x * spread + randRange(-1.5, 1.5, seed, 3, i);
    // one that may not go as far to the side goes higher instead: there is the face of whoever is hit
    const high = y * rise - (y < -10 ? 1.3 * Math.max(0, own - to) : 0) + randRange(-1.5, 1.5, seed, 4, i);
    // no room up there either (it has sunk 3 cells by the time it is up): rather one petal less than two in a lump
    if (high < ceiling - 3 - l.hit.y - NO_ROOM) return;
    const dx = Math.max(own, Math.min(l.ahead * Math.cos(SLOPE) - PETAL_ROOM, to)) - fromX;
    const dy = high - fromY;
    const out = outCubic(clamp01(age / 150));
    const sway = Math.sin(age * 0.016 + randRange(0, TAU, seed, 6, i)) * 2.2 * u;
    const turn = petalTurn(p.forward * dx, dy, u);
    const open = u > 0.86 ? 0.15 : 0.35 + 0.65 * Math.abs(Math.cos(u * 3.4 + randRange(0, 0.7, seed, 8, i)));
    const size = long * Math.min(1, 0.55 + age / 60) * (1 - 0.35 * seg(u, 0.7, 1));
    inked(target, at(ramp, L.dim), (b) =>
      petal(b, from.x + p.forward * (dx * out + sway), Math.min(Math.max(ceiling, from.y + dy * out + SINK * u * u), (p.groundY ?? Infinity) - 5), turn, size, open, ramp, u > 0.8 ? 1 : 0));
  });
}

/** the line, the wait, and what comes out of it */
export const petalBlow: FxEffect<BlowParams> = {
  name: 'petal-blow',
  durationMs: (p) => (p.openMs ?? WAIT_MS) + PETALS_MS,
  draw(target, t, p) {
    const wait = p.openMs ?? WAIT_MS;
    if (t < 0 || t >= wait + PETALS_MS) return;
    const ramp = fitRamp(p.ramp);
    const l = lineOf(p.at, p.forward, p.wide, p.body);
    if (t < wait) {
      // white and broad at the hit, then a hair that lies there and does not move
      const half = t < HERO_MS ? 1.1 : lerp(1.1, 0.5, outCubic(seg(t, HERO_MS, 2 * HERO_MS)));
      inked(target, at(ramp, L.dark), (b) => streak(b, l, -l.back, l.ahead, (s) => thin(l, s, half), at(ramp, L.white)));
      return;
    }
    const u = t - wait;
    if (u < 170) {
      // two hairs bow apart and close again; between them one sees the target, not a wound
      const gape = 4 * outBack(clamp01(u / 70)) * (1 - inQuad(seg(u, 80, 170)));
      const off = (s: number) => gape * Math.sin(Math.PI * clamp01((s + l.back) / (l.back + l.ahead))) ** 1.4;
      inked(target, at(ramp, L.dark), (b) => {
        for (const side of [-1, 1]) streak(b, l, -l.back, l.ahead, (s) => thin(l, s, 0.55 * (1 - seg(u, 90, 170))), at(ramp, u < 60 ? L.white : L.hot), (s) => side * off(s));
      });
    }
    petals(target, u, p, l, ramp);
  },
};
