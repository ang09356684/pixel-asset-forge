/**
 * arcanist: a page out of his book. It rises over his open hand and six golden signs light up round it one after another. At `hit` the page flies,
 * and the signs follow it one by one; it sticks to the target, each sign takes its place round it, and when the last one is there they all flash.
 *
 * The signs are small pictures (leaf, flame, flower, comet, fish, mushroom), all lopsided. They must never look like letters, digits or operators:
 * this is a game about sums. Keep them filled; thin strokes that cross read as X, Y or 2.
 */
import type { PixelTarget } from '../../buffer';
import { at, L, RAMPS, type Packed, type Ramp } from '../../color';
import { TAU, clamp01, inQuad, seg } from '../../ease';
import type { Point } from '../../types';
import { charging, writing, FIGURE_DONE, type CastLook, type CastSite } from '../castLook';
import { crumbling, flat, inked } from '../enemy/brush';
import { HERO_FRACTION } from '../magicCircle';
import { flightPoint, type FlightPath } from '../orb';
import { RELEASE_MS } from '../spellCast';

const GOLD = RAMPS.holy;
const SIGNS: readonly (readonly string[])[] = [
  ['...#...', '..##..#', '.##..##', '.##.##.', '#.####.', '##.###.', '.####..'],
  ['..#..#.', '#.##.##', '######.', '.####.#', '..###..', '.##.#..', '##.....'],
  ['....#.#', '..#..#.', '...#..#', '.##.#..', '####..#', '####...', '.##..#.'],
  ['..##..#', '.####.#', '##.####', '######.', '.####.#', '..#...#', '.#.....'],
  ['..###..', '.#####.', '######.', '#.##..#', '..##...', '..###..', '.#..##.'],
  ['....##.', '..####.', '.#####.', '.####..', '####.#.', '.###...', '##..#..'],
];
const N = SIGNS.length;
const ARC = -6;
/** Sign i leaves the hand this long after the page. */
const leaves = (i: number) => 46 + 34 * i;
/** before that it is drawn in to the hand for this long */
const GATHER_MS = 80;
const LANDED_MS = leaves(N - 1);
const FLASH_MS = [LANDED_MS + 12, LANDED_MS + 46] as const;
const HELD_MS = LANDED_MS + 110;
const PAGE_MS = HELD_MS + 110;

/** On the way they fly in two rows, one up, one down: in a single row they touch, and nobody can tell what they are. */
const apart = (i: number, t: number) => (i % 2 ? 5 : -5) + Math.sin(t / 45 + i * 1.1);

const angle = (i: number) => (i / N) * TAU - Math.PI / 2;
/** the place of sign i round the hand (each floats a little on its own), and round the target */
const overHand = (s: CastSite, i: number, motionMs: number): Point => ({
  x: s.x - s.dir + Math.cos(angle(i)) * 13.5,
  y: s.y - 4 + Math.sin(angle(i)) * 15.5 + Math.sin(motionMs / 170 + i * 2.2) * 0.8,
});
const onTarget = (p: Point, i: number): Point => ({ x: Math.round(p.x + Math.cos(angle(i)) * 14), y: Math.round(p.y + Math.sin(angle(i)) * 14) });

function sign(target: PixelTarget, i: number, p: Point, c: Packed): void {
  const [x0, y0] = [Math.round(p.x) - 3, Math.round(p.y) - 3];
  inked(target, at(GOLD, L.shadow), (b) => {
    SIGNS[i].forEach((row, y) => [...row].forEach((ch, x) => ch === '#' && b.put(x0 + x, y0 + y, c)));
  });
}

/** One sheet, bent a little: lines of writing, the first letter in gold. `glow` = the writing is alight. */
function sheet(target: PixelTarget, paper: Ramp, p: Point, tilt: number, size: number, glow: boolean): void {
  const [w, h] = [9 * size, 12 * size];
  const [c, s] = [Math.cos(tilt), Math.sin(tilt)];
  const r = Math.ceil(Math.hypot(w, h) / 2) + 1;
  inked(target, at(paper, L.dark), (b) => {
    for (let y = -r; y <= r; y++) {
      for (let x = -r; x <= r; x++) {
        const lx = x * c + y * s;
        const ly = -x * s + y * c + 1.1 * size * Math.sin((lx / w) * Math.PI);
        if (Math.abs(lx) > w / 2 || Math.abs(ly) > h / 2) continue;
        const [u, v] = [lx / w + 0.5, ly / h + 0.5];
        const row = Math.floor(v * h);
        const first = u > 0.16 && u < 0.42 && v > 0.14 && v < 0.36;
        const text = row % 2 === 0 && row >= 2 && row <= h - 3 && u > 0.18 && u < (row > h - 5 ? 0.55 : 0.84);
        const ink = first ? at(GOLD, glow ? L.white : L.body) : text ? (glow ? at(GOLD, L.bright) : at(paper, L.body)) : at(paper, u > 0.88 || v > 0.92 ? L.bright : L.white);
        b.put(p.x + x, p.y + y, ink);
      }
    }
  });
}

/** The signs that are still in the hand, being drawn in to it, or on their way, `tf` ms after the page has left (negative: before). */
function following(target: PixelTarget, s: CastSite, durationMs: number, middle: Point | null, tf: number, motionMs: number): void {
  for (let i = N - 1; i >= 0; i--) {
    const t = tf - leaves(i);
    if (t >= durationMs) continue;
    if (t < 0 || !middle) {
      const [from, k] = [overHand(s, i, motionMs), inQuad(seg(t, -GATHER_MS, 0))];
      sign(target, i, { x: from.x + (s.x - from.x) * k, y: from.y + (s.y - from.y) * k }, at(GOLD, L.white));
      continue;
    }
    const f: FlightPath = { from: { x: s.x, y: s.y }, to: () => onTarget(middle, i), durationMs, arc: ARC };
    const p = flightPoint(f, t);
    const off = apart(i, t) * clamp01(Math.min(t / 40, (durationMs - t) / 40));
    sign(target, i, { x: p.x, y: p.y + off }, at(GOLD, i < 3 ? L.hot : L.bright));
  }
}

export const signPage: CastLook = {
  name: 'sign-page',
  impactMs: PAGE_MS,
  arc: ARC,
  otherRamps: [GOLD],

  unfold(target, s, t, motionMs, charge) {
    const c = charge ? charging(s.windowMs, t) : 0;
    const done = Math.max(0.12, writing(s.windowMs, t, 0, FIGURE_DONE)) * (N + 1);
    for (let i = 0; i < N; i++) if (done > i) sign(target, i, overHand(s, i, motionMs), at(GOLD, done < i + 2 || i / N < c ? L.white : L.bright));
    sheet(target, s.ramp, { x: s.x, y: s.y - 4 }, 0.12 * Math.sin(motionMs / 200), 0.6 + 0.4 * clamp01(done / 2), c > 0);
  },

  release(target, s, u, motionMs) {
    const w = seg(u, HERO_FRACTION, 1);
    const pen = u < HERO_FRACTION ? flat(target, at(s.ramp, L.white)) : target;
    following(pen, s, 1, null, (u - 1) * RELEASE_MS, motionMs * (1 - w));
    // it sinks into the hand and turns towards the target
    sheet(pen, s.ramp, { x: s.x, y: s.y - Math.round(4 * (1 - w)) }, s.dir * 0.25 * w, 1, true);
  },

  flight(target, s, f, tFlight) {
    following(target, s, f.durationMs, f.to(tFlight), tFlight, 0);
    const p = flightPoint(f, tFlight);
    sheet(target, s.ramp, { x: Math.round(p.x), y: Math.round(p.y) }, s.dir * (0.25 + 0.2 * Math.sin(tFlight / 50)), 1, false);
  },

  missile(target, s, p, tFlight) {
    for (let i = 3; i >= 0; i--) sign(target, i, { x: p.x - s.dir * leaves(i) * 0.3, y: p.y + apart(i, tFlight) }, at(GOLD, i < 3 ? L.hot : L.bright));
    sheet(target, s.ramp, p, s.dir * (0.25 + 0.2 * Math.sin(tFlight / 50)), 1, false);
  },

  impact(target, s, p, _velocity, t) {
    const out = crumbling(target, seg(t, HELD_MS, PAGE_MS), s.seed);
    const flash = t >= FLASH_MS[0] && t < FLASH_MS[1];
    sheet(t < 28 || flash ? flat(out, at(s.ramp, L.white)) : out, s.ramp, p, s.dir * 0.12, 1.15, t >= FLASH_MS[0]);
    for (let i = 0; i < N; i++) {
      const age = t - leaves(i);
      if (age >= 0) sign(out, i, onTarget(p, i), at(GOLD, age < 30 || flash ? L.white : L.bright));
    }
    // the others are still on their way
    if (s.shotMs !== undefined && t < LANDED_MS) following(target, s, Math.max(1, s.shotMs - t - RELEASE_MS), p, s.shotMs - RELEASE_MS, 0);
  },
};
