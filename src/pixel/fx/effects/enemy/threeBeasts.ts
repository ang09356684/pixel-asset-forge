/**
 * chimera, one body with three heads: every swing of its mace is all three at once. beastCut: three trails side by side, as wide as the
 * ball of the mace and drawn behind it: the lion's is tan and frays into strands of mane, the goat's is a grey ringed horn, the snake's
 * winds along and has a head. They stop with the ball at the blow and are gone at once.
 * beastMarks: then the three strike one after the other, each alone: the lion's claw, the goat's two horns, the snake's bite.
 */
import type { PixelTarget } from '../../buffer';
import { at, fitRamp, L, RAMPS, type Ramp } from '../../color';
import { clamp01, lerp, outCubic, seg, smoothstep, wrapAngle } from '../../ease';
import { arcBand, disc } from '../../raster';
import type { FxEffect } from '../../types';
import { SLASH_SWEEP_MS, slashPoint } from '../slash';
import { crumbling, facing, glyph, inked, palette, stroke } from './brush';
import type { CutParams } from './meleeCuts';
import type { BlowParams } from './meleeHits';

const GOAT = RAMPS.horn;
const SNAKE = RAMPS.nature;
/** the trails are gone this soon after the blow: what follows belongs to the marks */
const GONE_MS = 68;
const CUT_MS = SLASH_SWEEP_MS + GONE_MS;
/** how much later the second and the third trail set out */
const LATE_MS = 9;
/** the swing comes up from beside the front paw; the trails begin where it is clear of the ground */
const V0 = 0.4;
/** px between the point of the blow and the end of a trail: the lion's runs up along the front of the ball, the others end below it */
const BEHIND = [1, 9, 8] as const;

export const beastCut: FxEffect<CutParams> = {
  name: 'beast-cut',
  durationMs: () => CUT_MS,
  draw(target: PixelTarget, t: number, p: CutParams) {
    if (t < 0 || t >= CUT_MS) return;
    const seed = p.seed ?? 1;
    const lion = fitRamp(p.ramp);
    const span = p.dir > 0 ? wrapAngle(p.to - p.from) : -wrapAngle(p.from - p.to);
    const k = (p.width ?? 10) / 10;
    const band = { cx: p.centre.x + 0.5, cy: p.centre.y + 0.5, sy: p.sy ?? 0.8, rot: p.rot ?? 0 };
    const long = Math.abs(span) * p.radius;
    /** how far along the swing the blow is */
    let blow = 0;
    for (let u = 0, best = Infinity; u <= 1; u += 0.01) {
      const q = slashPoint(p, p.from + span * u, p.radius);
      const d = Math.hypot(q.x - p.hit.x, q.y - p.hit.y);
      if (d < best) [best, blow] = [d, u];
    }
    /** where a trail begins and ends on the swing at this moment, and what it is drawn on */
    const trail = (i: number) => {
      const late = i * LATE_MS;
      const from = V0 - 0.07 * i;
      const stop = blow - (BEHIND[i] * k) / long;
      const head = lerp(from, stop, outCubic(seg(t, late, SLASH_SWEEP_MS)));
      const tail = lerp(from, stop, smoothstep(seg(t, SLASH_SWEEP_MS, CUT_MS)));
      return { head, tail, cool: t < 78 ? 0 : t < 100 ? 1 : 2, on: crumbling(target, seg(t, SLASH_SWEEP_MS + 16, CUT_MS), seed + i) };
    };

    // the snake, innermost and last: it winds, thin at the tail, and has a head
    const s = trail(2);
    if (s.head - s.tail > 0.05) {
      inked(s.on, at(SNAKE, L.shadow), (b) => {
        const n = Math.ceil(long * (s.head - s.tail) * 1.5);
        for (let i = 0; i <= n; i++) {
          const v = i / n;
          const u = lerp(s.tail, s.head, v);
          const wind = Math.sin((u * long) / 4.2) * 2.6 * k * (1 - 0.5 * v);
          const q = slashPoint(p, p.from + span * u, p.radius - 12.5 * k + wind);
          const nose = v > 0.94;
          const scale = Math.floor((u * long) / 3) % 2 === 0;
          disc(b, q.x + 0.5, q.y + 0.5, (nose ? 2.5 : 0.8 + 1.1 * v ** 0.6) * k, at(SNAKE, (nose ? L.hot : scale ? L.bright : L.body) - Math.min(1, s.cool)));
        }
      });
    }

    // the goat's horn: broad at the root, ringed, a sharp point in front
    const g = trail(1);
    if (g.head - g.tail > 0.03) {
      inked(g.on, at(GOAT, L.shadow), (b) =>
        arcBand(b, {
          ...band,
          radius: p.radius - 5 * k,
          from: p.from + span * g.tail,
          span: span * (g.head - g.tail),
          width: (v) => 4.4 * k * Math.min(1, 0.35 + v * 2.2) * Math.sqrt(clamp01((1 - v) * 3.2)),
          paint: (q, v) => {
            const u = lerp(g.tail, g.head, v);
            const ring = (((u * long) / 4.5 + q * 0.5) % 1 + 1) % 1;
            return at(GOAT, ring < 0.3 && v < 0.86 ? L.dim : (q < 0.3 ? L.white : q < 0.7 ? L.hot : L.bright) - g.cool);
          },
        }),
      );
    }

    // the lion, outermost and first: a heavy stroke whose end frays into strands of mane
    const l = trail(0);
    if (l.head - l.tail > 0.02) {
      inked(l.on, at(lion, L.shadow), (b) =>
        arcBand(b, {
          ...band,
          radius: p.radius + 2.5 * k,
          from: p.from + span * l.tail,
          span: span * (l.head - l.tail),
          width: (v) => (1.6 + 4.6 * Math.sin(Math.PI * clamp01(0.12 + 0.8 * v))) * k,
          paint: (q, v) => {
            // three strands, of unequal length
            const strand = Math.min(2, Math.floor(q * 3));
            if (v < [0.06, 0.24, 0.13][strand]) return 0;
            if (v < 0.55 && q * 3 - strand > 0.72 && strand < 2) return at(lion, L.dark);
            return at(lion, (q < 0.3 ? L.white : q < 0.7 ? L.hot : L.bright) - l.cool);
          },
        }),
      );
    }
  },
};

/** the snake's head from the side, facing left, its mouth wide open, and its neck: Y the eye, M the inside of the mouth */
const HEAD = [
  '....33333333....................',
  '..334445555433..................',
  '.33445544YY334333...............',
  '3444444420Y3334333..............',
  '32222222222333434333............',
  '.gg.gfMMMM22333343333...........',
  '.ggMggMMMMM2223334333333........',
  '..gMgfMMMMMM22223343343333......',
  '..gMMgMMMMM2222223333343334333..',
  '..MMMMMMM22244522223333333334333',
  '.2ggMM22224454...2222222333333..',
  '..22224444...........222222.....',
];
const HOLE = ['.3.', '303', '303'];

type Mark = (b: PixelTarget, t: number, x: number, y: number, ramp: Ramp, k: number, f: 1 | -1, groundY: number) => void;

/** three scratches, raked upwards in the direction of the blow; the hindmost goes through the point of contact */
const claw: Mark = (b, t, x, y, ramp, k, f) => {
  const cool = t < 34 ? 0 : t < 50 ? 1 : 2;
  const upTo = 0.55 + 0.45 * outCubic(seg(t, 0, 36));
  [-1, 0, 1].forEach((i) => {
    const [cx, cy] = [x + 0.5 - f * i * 5.4 * k, y + 0.5 - i * 2.4 * k];
    const long = (i === 0 ? 8.5 : 7) * k;
    const pts = [
      { x: cx - f * long * 0.42, y: cy + long },
      { x: cx - f * long * 0.12, y: cy + long * 0.3 },
      { x: cx + f * long * 0.12, y: cy - long * 0.3 },
      { x: cx + f * long * 0.62, y: cy - long },
    ];
    stroke(b, pts, (u) => Math.max(0.55, 1.4 * k * Math.sin(Math.PI * clamp01(0.12 + 0.8 * u))), (u) => at(ramp, t < 30 ? L.white : (u > 0.35 ? L.white : L.hot) - cool), upTo);
  });
};

/** the goat's two horns from the front: side by side at the root, curving up and apart, three dark rings on each, dark points; they ram in from its side */
const HORN = [
  { x: 2.4, y: 0 },
  { x: 4.8, y: -3 },
  { x: 7.4, y: -6.4 },
  { x: 10, y: -9.4 },
  { x: 13.4, y: -11.4 },
] as const;
const horns: Mark = (b, t, x, y, ramp, k, f) => {
  const size = k * (t < 17 ? 1.1 : 1);
  const back = -f * Math.round(7 * k * (1 - outCubic(seg(t, 0, 30))));
  const cool = t < 34 ? -1 : t < 50 ? 0 : 1;
  for (const side of [-1, 1] as const) {
    const pts = (shift: number) => HORN.map((q) => ({ x: x + 0.5 + back + (side * q.x + shift) * size, y: y + 0.5 + q.y * size }));
    const wide = (u: number) => 2.3 * (1 - u) ** 0.5 * size;
    const paint = (light: number) => (u: number) => at(ramp, u > 0.84 ? L.dim : [0.18, 0.38, 0.58].some((r) => u > r && u < r + 0.08) ? L.dim : light - cool);
    stroke(b, pts(0), (u) => Math.max(0.75, wide(u)), paint(L.body));
    // the side that faces the enemy catches the light
    stroke(b, pts(-f * 0.7), (u) => Math.max(0.5, wide(u) - 0.9), paint(L.hot));
  }
};

/** the snake darts in from its side and bites; it leaves two holes that drip */
const BITE_MS = 84;
const bite: Mark = (b, t, x, y, ramp, k, f, groundY) => {
  const colours = palette(ramp, GOAT);
  if (t < BITE_MS) {
    const back = -f * Math.round(12 * k * (1 - outCubic(seg(t, 0, 36))));
    const seen = { ...colours, Y: at(RAMPS.holy, L.hot), M: at(RAMPS.blood, L.dark) };
    glyph(facing(b, x + back, f), x + back + Math.round(9 * k), y, HEAD, t < 12 ? Object.fromEntries(Object.keys(seen).map((c) => [c, at(ramp, c === 'M' ? L.dim : L.hot)])) : seen, k);
    return;
  }
  for (const [ahead, run] of [[5, 7], [0, 4]] as const) {
    const hx = x + Math.round(f * ahead * k);
    const hy = y - Math.round(2 * k);
    const drip = Math.min(run * k * outCubic(seg(t, BITE_MS, BITE_MS + 90)), groundY - hy - 4);
    for (let i = 0; i <= drip; i++) b.put(hx, hy + 1 + i, at(ramp, i > drip - 2 ? L.hot : L.bright));
    disc(b, hx + 0.5, hy + 1 + drip, 1.1 * k, at(ramp, L.hot));
    glyph(b, hx, hy, HOLE, { ...colours, 0: at(ramp, L.dark), 3: at(ramp, L.bright) }, k);
  }
};

interface BeastMark {
  mark: Mark;
  /** null: the blow's own ramp */
  ramp: Ramp | null;
  /** ms after the contact, and how long it stays */
  from: number;
  life: number;
  /** ms it takes to break up at the end of its life */
  fade: number;
  /** where: forwards and down from the point of contact */
  x: number;
  y: number;
}
/** one after the other: when a mark comes, the one before it is all but gone */
const BEAST_MARKS: readonly BeastMark[] = [
  { mark: claw, ramp: null, from: 0, life: 72, fade: 30, x: 5, y: 2 },
  { mark: horns, ramp: GOAT, from: 60, life: 74, fade: 24, x: 4, y: 6 },
  { mark: bite, ramp: SNAKE, from: 120, life: 225, fade: 70, x: 2, y: -1 },
];
const END_MS = Math.max(...BEAST_MARKS.map((m) => m.from + m.life));

export const beastMarks: FxEffect<BlowParams> = {
  name: 'beast-marks',
  durationMs: () => END_MS,
  draw(target: PixelTarget, t: number, p: BlowParams) {
    const k = p.size ?? 1;
    BEAST_MARKS.forEach(({ mark, ramp, from, life, fade, x, y }, i) => {
      const age = t - from;
      if (age < 0 || age >= life) return;
      const own = ramp ?? fitRamp(p.ramp);
      inked(crumbling(target, seg(age, life - fade, life), (p.seed ?? 1) + i), at(own, L.shadow), (b) =>
        mark(b, age, p.at.x + Math.round(p.forward * x * k), p.at.y + Math.round(y * k), own, k, p.forward, p.groundY ?? Infinity),
      );
    });
  },
};
