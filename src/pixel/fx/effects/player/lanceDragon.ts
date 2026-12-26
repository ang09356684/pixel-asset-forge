/**
 * dragoon: she thrusts, and out of the lance shoots a dragon of red and gold. It takes the enemy between its open jaws and shuts them at the very moment he is
 * hit; it tears at him once, then it falls apart into its own scales, from the horns to the nose.
 *
 *   -100 ──out of the lance, mouth opens round him── -24 ──snaps── 0 (hit) ──tears down, chips fly from the fangs── 100 ──scale after scale── 250
 *
 * What makes it a bite and not a picture on top of him: the mouth is empty, so that he is seen between the jaws, and it never shuts quite (HELD).
 * Straight ahead along the lance (valkyrie strikes from above, samurai leaves one thin line). A solid thing in 3 tones with an outline, no fire: horns, jaw,
 * one eye. (p.at) = `melee.tip`.
 */
import { HURT_KNOCKBACK_STEPS } from '../../../layout';
import type { PixelTarget } from '../../buffer';
import { at, fitRamp, L, RAMPS, type Packed, type Ramp } from '../../color';
import { clamp01, lerp, outCubic, outQuad, seg, smoothstep } from '../../ease';
import { randRange } from '../../rng';
import type { FxEffect, Point, Struck } from '../../types';
import type { CutParams } from '../enemy/meleeCuts';
import type { BlowParams } from '../enemy/meleeHits';
import { inked, tongue } from '../enemy/brush';
import { polygon } from '../enemy/polygon';

/** cells from where the jaws meet: x forwards, y down */
type P = readonly [x: number, y: number];
type Shape = readonly P[];
type Spike = readonly [root: P, tip: P, bend: number, width: number];

/** The dragon, as with the mouth shut; the upper part turns up round `hinge`, the jaw down. */
interface Dragon {
  hinge: P;
  /** degrees with the mouth wide open */
  up: number;
  down: number;
  skull: Shape;
  /** lit from above, in shade along the lip */
  light: Shape;
  shade: Shape;
  jaw: Shape;
  jawLight: Shape;
  jawShade: Shape;
  /** where the lips are, back to front */
  lipUp: Shape;
  lipLow: Shape;
  /** gold: far ones first */
  horns: readonly Spike[];
  farHorns: readonly Spike[];
  /** red, behind the cheek */
  frill: readonly Spike[];
  beard: readonly Spike[];
  /** x, y of the root, length (cells), how far the point leans back */
  teethUp: readonly (readonly [number, number, number, number])[];
  teethLow: readonly (readonly [number, number, number, number])[];
  eye: Shape;
  brow: Shape;
  pupil: P;
  /** its foremost cell */
  nose: number;
  nostril: P;
  /** the body: from the head (cells from the jaws) back to her hand on the lance, thinner and thinner; half its thickness at the head */
  neck: P;
  thick: number;
  /** it swings to both sides of the lance: cells, and how often */
  swing: number;
  turns: number;
  /** cells from one spine on the back to the next, 0 = none */
  spines: number;
}

const LEVEL = { body: L.body, light: L.bright, shade: L.dim, line: L.shadow } as const;
const RAD = Math.PI / 180;
const turn = ([x, y]: P, [cx, cy]: P, deg: number): P => {
  const [c, s] = [Math.cos(deg * RAD), Math.sin(deg * RAD)];
  return [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c];
};

interface Stand {
  /** where the jaws meet (layer px), which way it goes, its size */
  o: Point;
  f: 1 | -1;
  k: number;
  /** 0 shut … 1 wide open */
  open: number;
  /** the clock of its body, radians */
  wave: number;
  /** where it comes out of the lance */
  hand: Point;
}

/** the moment it bites: everything flares up, the lines stay, so that it is still a dragon and not a white cloud */
const lit = (r: Ramp): Ramp => [r[L.shadow], r[L.dark], r[L.hot], r[L.white], r[L.white], r[L.white], r[L.white]];

/** every colour of it comes from here: red `skin`, gold for horns, belly and eye */
function drawDragon(target: PixelTarget, d: Dragon, skin: Ramp, s: Stand, gold: Ramp = RAMPS.holy): void {
  const { o, f, k, open } = s;
  const q = ([x, y]: P): Point => ({ x: o.x + 0.5 + f * x * k, y: o.y + 0.5 + y * k });
  const up = (p: P) => q(turn(p, d.hinge, -d.up * open));
  const low = (p: P) => q(turn(p, d.hinge, d.down * open));
  const fill = (b: PixelTarget, pts: Shape, by: (p: P) => Point, c: Packed) => polygon(b, pts.map(by), () => c);
  // horns and frill turn less than the skull they grow from, and never reach behind her hand: her face is there
  const swept = (p: P): Point => {
    const t = q(turn(p, d.hinge, -d.up * open * 0.35));
    return (t.x - s.hand.x) * f < 0 ? { x: s.hand.x, y: t.y } : t;
  };
  const spike = (b: PixelTarget, [root, tip, bend, w]: Spike, by: (p: P) => Point, paint: (u: number) => Packed, end = by) => tongue(b, by(root), end(tip), f * bend * k, Math.max(0.6, w * k), paint);
  const line = at(skin, LEVEL.line);

  // the body first, from its end to the neck
  inked(target, line, (b) => body(b, d, skin, gold, s, q));
  inked(target, line, (b) => d.farHorns.forEach((h) => spike(b, h, up, (u) => at(gold, u < 0.6 ? L.dim : L.body), swept)));
  inked(target, line, (b) => d.frill.forEach((h) => spike(b, h, up, (u) => at(skin, u < 0.45 ? L.dim : u < 0.8 ? L.body : L.bright), swept)));
  // the throat, no more: whoever is bitten is seen between the jaws
  if (open > 0.12) {
    const deep = open > 0.5 ? 3 : 2;
    const [u1, l1] = [d.lipUp[deep - 1], d.lipLow[deep - 1]];
    polygon(target, [...d.lipUp.slice(0, deep).map(up), up([u1[0] - 2.4 * deep, u1[1] + 1.3 * deep]), low([l1[0] - 3 * deep, l1[1] - 1.3 * deep]), ...d.lipLow.slice(0, deep).reverse().map(low)], () => at(skin, L.dark));
  }
  const tooth = (b: PixelTarget, [x, y, long, back]: readonly [number, number, number, number], by: (p: P) => Point, way: 1 | -1) =>
    fill(b, [[x - 1.5, y], [x + 1.5, y], [x - back, y + way * long]], by, at(gold, L.white));
  inked(target, line, (b) => {
    d.beard.forEach((h) => spike(b, h, low, (u) => at(skin, u < 0.5 ? L.dim : L.body)));
    fill(b, d.jaw, low, at(skin, LEVEL.body));
    fill(b, d.jawShade, low, at(skin, LEVEL.shade));
    fill(b, d.jawLight, low, at(skin, LEVEL.light));
  });
  inked(target, line, (b) => d.teethLow.forEach((t) => tooth(b, t, low, -1)));
  inked(target, line, (b) => {
    fill(b, d.skull, up, at(skin, LEVEL.body));
    fill(b, d.shade, up, at(skin, LEVEL.shade));
    fill(b, d.light, up, at(skin, LEVEL.light));
  });
  inked(target, line, (b) => d.teethUp.forEach((t) => tooth(b, t, up, 1)));
  inked(target, line, (b) => d.horns.forEach((h) => spike(b, h, up, (u) => at(gold, u < 0.18 ? L.dim : u < 0.5 ? L.body : u < 0.85 ? L.bright : L.hot), swept)));
  fill(target, d.brow, up, line);
  fill(target, d.eye, up, at(gold, L.white));
  const pupil = up(d.pupil);
  target.put(Math.floor(pupil.x), Math.floor(pupil.y), line);
  const n = up(d.nostril);
  for (const dx of [0, 1]) target.put(Math.floor(n.x) - f * dx, Math.floor(n.y), line);
}

function body(b: PixelTarget, d: Dragon, skin: Ramp, gold: Ramp, { f, k, wave, hand }: Stand, q: (p: P) => Point): void {
  const neck = q(d.neck);
  const long = Math.hypot(hand.x - neck.x, hand.y - neck.y);
  if ((neck.x - hand.x) * f < 2) return;
  // it swings most in the middle, and is fast at both ends: the head and the lance
  const point = (s: number): Point => ({
    x: lerp(neck.x, hand.x, s),
    y: lerp(neck.y, hand.y + 0.5, smoothstep(s)) + d.swing * k * Math.min(1, long / 24) * Math.sin(Math.PI * s) ** 0.8 * Math.sin(wave + d.turns * Math.PI * s),
  });
  const half = (s: number) => Math.max(1.6, d.thick * k * (1 - s) ** 0.75);
  const n = Math.ceil(long * 2.6);
  let along = 0;
  const rows: (() => void)[] = [];
  for (let i = 0; i <= n; i++) {
    const s = i / n;
    const [a, z] = [point(Math.max(0, s - 0.012)), point(Math.min(1, s + 0.012))];
    const len = Math.hypot(z.x - a.x, z.y - a.y) || 1;
    const m = point(s);
    if (i) along += Math.hypot(m.x - point((i - 1) / n).x, m.y - point((i - 1) / n).y) / k;
    // the normal that points up, away from the belly
    let [nx, ny] = [(z.y - a.y) / len, -(z.x - a.x) / len];
    if (ny > 0) [nx, ny] = [-nx, -ny];
    const [h, l] = [half(s), along];
    rows.push(() => {
      for (let j = -h; j <= h; j += 0.4) {
        const v = j / h; // -1 belly … 1 back
        const row = Math.floor((v + 1) * 2.5);
        const edge = (l + (row % 2) * 2.6) % 5.2 < 1.1;
        const c = v < -0.42 ? at(gold, l % 4.4 < 1 ? L.dim : L.body) : at(skin, v > 0.62 ? L.bright : edge || v < -0.2 ? L.dim : L.body);
        b.put(Math.floor(m.x + nx * j), Math.floor(m.y + ny * j), c);
      }
    });
    if (d.spines && l > 3 && s < 0.86 && Math.floor(l / d.spines) !== Math.floor((l - long / n / k) / d.spines)) {
      const tall = h + 5.5 * k * (1 - s * 0.6);
      rows.push(() => tongue(b, { x: m.x + nx * h * 0.6, y: m.y + ny * h * 0.6 }, { x: m.x + nx * tall - f * 5 * k * (1 - s * 0.5), y: m.y + ny * tall }, 0, 2.1 * k * (1 - s * 0.4), () => at(gold, L.body)));
    }
  }
  rows.reverse().forEach((r) => r());
}

/** a heavy head, all horn and jaw, on a thick short neck */
const DRAKE: Dragon = {
  hinge: [-13, 1], up: 33, down: 31,
  skull: [[21, 3], [22, -4], [19, -8], [14, -9], [8, -8], [3, -9], [0, -12], [-4, -15], [-12, -15], [-18, -11], [-21, -4], [-19, 3], [-14, 5], [-9, 3], [-4, 0], [4, 1], [10, -1], [16, 1]],
  light: [[21, -5], [19, -8], [14, -9], [8, -8], [3, -9], [0, -12], [-4, -15], [-12, -15], [-15, -12], [-4, -11], [1, -8], [5, -6], [10, -6]],
  shade: [[21, 3], [22, 0], [16, -2], [10, -4], [4, -2], [-4, -3], [-10, 0], [-20, -1], [-19, 3], [-14, 5], [-9, 3], [-4, 0], [4, 1], [10, -1], [16, 1]],
  jaw: [[-15, 1], [-9, 3], [-4, 1], [4, 2], [11, 1], [17, 2], [19, 5], [15, 9], [4, 10], [-6, 11], [-14, 11], [-20, 5]],
  jawLight: [[-9, 3], [-4, 1], [4, 2], [11, 1], [17, 2], [18, 4], [10, 4], [2, 5], [-6, 5]],
  jawShade: [[17, 7], [15, 9], [4, 10], [-6, 11], [-14, 11], [-18, 7], [-8, 8], [4, 8]],
  lipUp: [[-10, 1], [-4, 0], [4, 1], [10, -1], [16, 1]],
  lipLow: [[-10, 3], [-4, 1], [4, 2], [11, 1], [16, 2]],
  horns: [[[-8, -12], [-35, -23], -6, 3.6]],
  farHorns: [[[-1, -12], [-24, -29], -6, 2.8]],
  frill: [[[-17, -7], [-31, -10], -2, 3.4], [[-18, -1], [-32, -1], 1, 3.2], [[-16, 3], [-29, 8], 2, 3]],
  beard: [[[1, 9], [-6, 17], 1, 2.2], [[-9, 9], [-18, 17], 1, 2.6]],
  teethUp: [[17.5, 0, 6.5, 1.5], [11, -1, 3.5, 0.5], [6, 0, 3.5, 0.5], [1, 0, 3, 0.5]],
  teethLow: [[14.2, 2, 6, 1], [8.5, 2, 3, 0.5], [3.5, 2, 3, 0.5]],
  brow: [[-9, -12], [4, -7], [3, -4], [-5, -5], [-8, -8]],
  eye: [[-6, -9], [2, -6], [-1, -5], [-5, -6]], pupil: [-1.4, -6.6], nose: 23,
  nostril: [18, -6],
  neck: [-14, -1], thick: 9.5, swing: 3, turns: 1.6, spines: 8,
};

// ─── time and place ───
export const RUSH_MS = 100;
/** the jaws shut in this time, the last of the rush */
const SNAP_MS = 24;
/** cells before the tip where it comes out of the lance: her front hand */
const HAND = 34;
/** the jaws meet this much before the middle of his body: open wide they go past his front, shut the fangs are in the middle of him, his back stays in sight */
const REACH = 9;
const SHORT = 15;
/** he is thicker than a mouth that is shut: so far it stays open, and he is seen between the teeth */
const HELD = 0.42;
/** it tears at him: [ms, cells down] */
const TEAR: readonly (readonly [number, number])[] = [[0, 0], [30, 2], [80, 1]];
const FALLS_MS = 100;
const DRAGON_MS = 250;
const FALLEN_MS = 70;

/** a small enemy gets a smaller one, a large one is as large as it may be */
const sizeFor = (body?: Struck): number => Math.max(0.82, Math.min(1.15, (body?.tall ?? 72) / 74));
/** low enough for his face: the jaws meet this far down his body, but near enough to the lance: 4 cells lower, and the blade lies on top of the dragon's nose */
const LOWER = 8;
const biteAt = (tip: Point, k: number, ground?: number, body?: Struck): Point => {
  if (!body || ground === undefined) return tip;
  const waist = ground - body.tall * 0.4;
  return { x: tip.x, y: Math.round(Math.max(tip.y, Math.min(tip.y + LOWER * k, waist))) };
};
/** the nose stays on the stage, its outline too: who stands close to the edge is bitten a little further in front */
const within = (x: number, f: 1 | -1, reach: number, body?: Struck): number => (!body ? x : f > 0 ? Math.min(x, Math.floor(body.edge - reach - 4)) : Math.max(x, Math.ceil(body.edge + reach + 4)));
const pushAt = (t: number): number => [...HURT_KNOCKBACK_STEPS].reverse().find(([from]) => t >= from)?.[1] ?? 0;

export const dragonRush: FxEffect<CutParams> = {
  name: 'dragon-rush',
  durationMs: () => RUSH_MS,
  draw(target, t, p) {
    if (t < 0 || t >= RUSH_MS) return;
    const f = p.dir > 0 ? 1 : -1;
    const body = p.body?.();
    const k = sizeFor(body);
    const bite = biteAt(p.hit, k, p.groundY, body);
    const go = outQuad(seg(t, 0, RUSH_MS - SNAP_MS));
    const snap = seg(t, RUSH_MS - SNAP_MS, RUSH_MS);
    const hand = { x: p.hit.x - f * HAND, y: p.hit.y };
    const size = k * lerp(0.3, 1, seg(t, 0, 60));
    const end = within(bite.x - f * lerp(REACH, SHORT, snap) * k, f, DRAKE.nose * k, body);
    const o = { x: Math.round(lerp(hand.x + f * 14 * size, end, go)), y: Math.round(lerp(p.hit.y, bite.y, go)) };
    const open = Math.round((snap ? lerp(1, HELD, snap) : smoothstep(seg(t, 8, 52))) * 8) / 8;
    drawDragon(target, DRAKE, fitRamp(p.ramp), { o, f, k: size, open, wave: -t / 40, hand });
  },
};

/** The cells of the finished dragon, each belonging to one large scale; they leave in the order tail → nose. */
const SCALE_W = 6;
const SCALE_H = 5;
function fallApart(target: PixelTarget, u: number, seed: number, o: Point, f: 1 | -1, k: number, draw: (b: PixelTarget) => void, ground: number, skin: Ramp, hand: Point, edge: number): void {
  const px = new Map<number, [number, number, Packed]>();
  draw({ put: (x, y, c) => void (c && px.set(Math.floor(y) * 4096 + Math.floor(x), [Math.floor(x), Math.floor(y), c])) });
  const loose = new Map<string, { x: number; y: number; age: number; i: number }>();
  const stays: [number, number, Packed][] = [];
  for (const [x, y, c] of px.values()) {
    const j = Math.floor((y - o.y + 400) / SCALE_H);
    const i = Math.floor(((x - o.x) * f + 400 + (j % 2) * (SCALE_W / 2)) / SCALE_W);
    const back = clamp01(((i * SCALE_W - 400) / k + 20) / 42); // 0 behind the horns … 1 the nose
    const go = back * 0.52 + randRange(-0.05, 0.05, seed, i, j);
    if (u < go) stays.push([x, y, c]);
    else if (!loose.has(`${i},${j}`)) loose.set(`${i},${j}`, { x: o.x + f * (i * SCALE_W - 400 - (j % 2) * (SCALE_W / 2) + SCALE_W / 2), y: j * SCALE_H - 400 + o.y + 2, age: u - go, i: i * 31 + j });
  }
  // the last few cells alone would be a speck
  if (stays.length > 14) inked(target, at(skin, L.shadow), (b) => stays.forEach(([x, y, c]) => b.put(x, y, c)));
  for (const { x, y, age, i } of loose.values()) {
    if (randRange(0, 1, seed, i, 5) < 0.45) continue; // half of them would be a cloud
    const life = randRange(0.3, 0.46, seed, i, 6);
    if (age >= life) continue;
    const v = age / life;
    const r = 3.4 * (1 - v ** 1.6) + 0.6;
    if (r < 1.5) continue; // smaller it would be a plus sign
    const [free, cy] = [x - f * randRange(4, 20, seed, i, 7) * outCubic(v), y + randRange(-13, 3, seed, i, 8) * outCubic(v) + 16 * v * v];
    // not over her face, and not off the stage
    const cx = f > 0 ? Math.min(free, edge - r - 3) : Math.max(free, edge + r + 3);
    if (cy > ground - 1 || (cx - hand.x) * f < r) continue;
    const [light, dark] = i % 5 < 3 ? [at(RAMPS.holy, v < 0.5 ? L.hot : L.bright), at(RAMPS.holy, L.body)] : [at(skin, L.bright), at(skin, L.dim)];
    flake(target, cx, cy, r, f * (randRange(-0.7, 0.35, seed, i, 9) + 0.8 * v), light, dark, at(skin, L.shadow));
  }
}

/** a slanting lozenge, one half in the light: round at the top with a point below it would be a red heart, and hearts are lives */
function flake(target: PixelTarget, cx: number, cy: number, r: number, a: number, light: Packed, dark: Packed, line: Packed): void {
  const [ax, ay, bx, by] = [Math.cos(a) * r, Math.sin(a) * r, -Math.sin(a) * r * 0.62, Math.cos(a) * r * 0.62];
  inked(target, line, (b) => {
    polygon(b, [{ x: cx - ax, y: cy - ay }, { x: cx + bx, y: cy + by }, { x: cx + ax, y: cy + ay }], () => dark);
    polygon(b, [{ x: cx - ax, y: cy - ay }, { x: cx - bx, y: cy - by }, { x: cx + ax, y: cy + ay }], () => light);
  });
}

/** what flies off where the fangs go in: a fan above the snout and one below the jaw, gone before the dragon is */
const CHIPS = 8;
function chips(target: PixelTarget, t: number, seed: number, c: Point, f: 1 | -1, k: number, skin: Ramp, edge: number, ground: number): void {
  for (let i = 0; i < CHIPS; i++) {
    const life = randRange(120, 170, seed, i, 21);
    const v = t / life;
    if (v >= 1) continue;
    const a = (i % 2 ? 1 : -1) * (0.3 + (i % 2 ? 0.42 : 0.32) * (i >> 1) + randRange(-0.12, 0.12, seed, i, 22));
    const far = (9 + randRange(12, 20, seed, i, 23) * outCubic(v)) * k;
    const r = 3.8 * (1 - v * v * 0.6);
    const free = c.x + f * Math.cos(a) * far;
    const x = f > 0 ? Math.min(free, edge - r - 3) : Math.max(free, edge + r + 3);
    const y = Math.min(c.y + Math.sin(a) * far + 9 * v * v, ground - r - 1);
    const hot = i % 3 ? RAMPS.holy : skin;
    flake(target, x, y, r, f * a + v, at(hot, v < 0.5 ? L.hot : L.bright), at(hot, v < 0.5 ? L.bright : L.dim), at(skin, L.shadow));
  }
}

export const dragonBite: FxEffect<BlowParams> = {
  name: 'dragon-bite',
  durationMs: () => DRAGON_MS,
  draw(target, t, p) {
    if (t < 0 || t >= DRAGON_MS) return;
    const skin = fitRamp(p.ramp);
    const body = p.body?.();
    const k = sizeFor(body);
    const bite = biteAt(p.at, k, p.groundY, body);
    const f = p.forward;
    const edge = body?.edge ?? f * Infinity;
    const ground = p.groundY ?? Infinity;
    // it has him in its mouth and goes where he goes; towards her only a little, her face is behind the horns
    const goes = f * Math.max(-1, f * (body?.moved ?? 0) + pushAt(t) * (body?.cell ?? 1));
    const tear = [...TEAR].reverse().find(([from]) => t >= from)![1];
    const o = { x: Math.round(within(bite.x - f * SHORT * k + goes, f, DRAKE.nose * k, body)), y: bite.y + tear };
    const hand = { x: p.at.x - f * HAND, y: p.at.y };
    const pose: Stand = { o, f, k, open: t < 30 ? HELD : HELD * 0.8, wave: -(RUSH_MS + Math.min(t, 120)) / 40, hand };
    const fangs = { x: o.x + f * 16 * k, y: o.y + 2 };
    if (t < 30) {
      drawDragon(target, DRAKE, lit(skin), pose, lit(RAMPS.holy));
      target.put(p.at.x, p.at.y, at(skin, L.white));
      return chips(target, t, p.seed ?? 1, fangs, f, k, skin, edge, ground);
    }
    const breaks = Math.min(FALLS_MS, (p.fell?.() ?? Infinity) + FALLEN_MS);
    const u = (t - breaks) / (DRAGON_MS - FALLS_MS);
    if (t < breaks) drawDragon(target, DRAKE, skin, pose);
    else if (u < 1) fallApart(target, u, p.seed ?? 1, o, f, k, (b) => drawDragon(b, DRAKE, skin, pose), ground, skin, hand, edge);
    chips(target, t, p.seed ?? 1, fangs, f, k, skin, edge, ground);
  },
};
