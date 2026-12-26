/**
 * necromancer: soul fire. The skull on the staff catches violet fire from below and three small ghosts are drawn to it.
 * The missile is a burning skull, mouth open, its flames swept back; where it lands a death's head
 * twice as big opens its mouth in the fire and burns away. No crown, no sigil, no blood: that is the lich.
 */
import { masked, type PixelTarget } from '../../buffer';
import { at, L, RAMPS } from '../../color';
import { TAU, inQuad, lerp, outBack, outQuad, seg } from '../../ease';
import { disc } from '../../raster';
import { noise2, rand01, randRange } from '../../rng';
import type { Point } from '../../types';
import { charging, writing, FIGURE_DONE, type CastLook, type CastSite } from '../castLook';
import { HERO_FRACTION } from '../magicCircle';
import { crumbling, facing, flameLevel, flat, glyph, inked, palette, tongue, trailPoint, whiteSmear } from '../enemy/brush';

const EYES = RAMPS.holy;
export const BITE_MS = 440;
/** the death's head is gone this long after the impact began */
const BURNT_MS = 290;
const FLICKER_MS = 50;

// digits: levels of the ramp, f/g: the glowing eyes (looking right)
const SKULL = [
  '....45555554....',
  '..445566665554..',
  '.44555666655555.',
  '.44555566555555.',
  '4444555555555555',
  '4444500055000555',
  '44445gg055gg0555',
  '.3445fg005fg055.',
  '..34455500555 5.',
  '...334550055 5..',
  '....34455555 5..',
  '.....40505050...',
  '.....10101010...',
  '.....111111 1...',
  '.....11111111...',
  '......505050....',
  '......444444....',
].map((r) => r.replace(/ /g, ''));
const WIDTH = 16;
const FACE = SKULL.map((r) => r.padEnd(WIDTH, '.'));

/** Drawn as seen going right. */
const right = (target: PixelTarget, x: number, dir: 1 | -1): PixelTarget => facing(target, x, dir === 1 ? -1 : 1);

function skull(target: PixelTarget, s: CastSite, p: Point, size: number): void {
  inked(right(target, p.x, s.dir), at(s.ramp, L.shadow), (b) => glyph(b, p.x, p.y, FACE, palette(s.ramp, EYES), size));
}

/** The fire round the staff's skull: seven tongues from below it, tallest in the middle. The skull itself stays free. */
function pyre(target: PixelTarget, s: CastSite, grown: number, motionMs: number, size = 1): void {
  if (grown <= 0) return;
  const beat = Math.floor(motionMs / FLICKER_MS);
  const cx = s.x + 0.5;
  const cy = s.y + 0.5;
  const free = masked(target, (x, y) => ((x + 0.5 - cx) / 7) ** 2 + ((y - 0.5 - cy) / 8) ** 2 > 1);
  inked(free, at(s.ramp, L.dark), (b) => {
    for (const i of [-3, 3, -2, 2, -1, 1, 0]) {
      const wild = rand01(s.seed, 81, i + 9, beat);
      const tall = [20, 15, 17, 9][Math.abs(i)] * (0.86 + 0.14 * wild);
      const root = { x: cx + i * 3.1 * size, y: cy + (10 - Math.abs(i) * 1.6) * size };
      const tip = { x: cx + (i * 4.7 + (wild - 0.5) * 3) * size, y: root.y + (-tall - (10 - Math.abs(i) * 1.6)) * grown * size };
      tongue(b, root, tip, i * -1.5 * size, 4.4 * size * (0.5 + 0.5 * grown), (u) => flameLevel(s.ramp, u, i % 2 ? 2 : 1));
    }
  });
}

/** Three ghosts: where they hover round the fire (screen, dir = 1) and when they come. */
const GHOSTS = [
  { x: -14, y: 9, from: 0, to: 0.6 },
  { x: 15, y: 6, from: 0.15, to: 0.75 },
  { x: 14, y: -11, from: 0.35, to: FIGURE_DONE },
] as const;
const GHOST = ['.666.', '66666', '60606', '66666', '55555', '.5.55', '...5.'];

function ghosts(target: PixelTarget, s: CastSite, here: (i: number) => number, motionMs: number, pull = 0): void {
  GHOSTS.forEach((g, i) => {
    const u = here(i);
    if (u <= 0) return;
    // they rise from below in a curve
    const e = outQuad(u);
    const x = lerp(g.x * 0.4, g.x, e) * (1 - pull);
    const y = lerp(18, g.y, e) * (1 - pull) + (u >= 1 ? Math.round(Math.sin(motionMs / 90 + i * 2)) : 0);
    const p = { x: s.x + s.dir * Math.round(x), y: s.y + Math.round(y) };
    inked(target, at(s.ramp, L.dark), (b) => glyph(b, p.x, p.y, GHOST, palette(s.ramp)));
  });
}

function burning(target: PixelTarget, s: CastSite, p: Point, t: number, size: number): void {
  const beat = Math.floor(t / FLICKER_MS);
  const X = p.x + 0.5;
  const Y = p.y + 0.5;
  inked(right(target, p.x, s.dir), at(s.ramp, L.dark), (b) => {
    for (const [i, y0, len] of [[0, -0.95, 17], [1, 0.95, 14], [2, -0.45, 25], [3, 0.5, 22], [4, 0, 28]] as const) {
      const l = len * size * (0.8 + 0.3 * rand01(s.seed, 41, i, beat));
      const lift = (rand01(s.seed, 42, i, beat) - 0.65) * 6 * size;
      tongue(b, { x: X - 2 * size, y: Y + y0 * 6.5 * size }, { x: X - l, y: Y + y0 * 7.5 * size + lift }, lift * -0.6, 3.6 * size, (u) => flameLevel(s.ramp, u, 1));
    }
  });
  skull(target, s, p, size);
}

/** Burnt away from the top down as u goes 0 → 1: a ragged edge, white-hot, runs from row y0 to row y1. */
function burningDown(target: PixelTarget, s: CastSite, u: number, y0: number, y1: number): PixelTarget {
  if (u <= 0) return target;
  const edge = (x: number) => lerp(y0 - 7, y1, u) + 7 * noise2(x * 0.3, 0, s.seed + 5);
  return {
    put(x, y, c) {
      const d = Math.floor(y) - edge(Math.floor(x));
      if (d >= 0) target.put(x, y, d < 1.5 ? at(s.ramp, L.white) : c);
    },
  };
}

/** The death's head of the impact, 25 px wide, seen from the front. `open` = how far the jaw has dropped. */
function deathHead(target: PixelTarget, s: CastSite, cx: number, cy: number, open: number): void {
  const c = (l: number) => at(s.ramp, l);
  inked(target, c(L.shadow), (b) => {
    const row = (y: number, half: number, paint: (x: number) => number) => {
      for (let x = -Math.round(half); x <= Math.round(half); x++) b.put(cx + x, cy + y, c(paint(x)));
    };
    // cranium and cheekbones, lit from the upper left
    for (let y = -15; y <= 6; y++) {
      const half = y < -3 ? 12.4 * Math.sqrt(Math.max(0, 1 - ((y + 3) / 12.6) ** 2)) : y < 3 ? 12.4 - (y + 3) * 0.25 : 9.5 - (y - 3) * 0.7;
      row(y, half, (x) => (x * 0.7 + y < -11 ? L.white : x * 0.8 + y < 1 ? L.hot : x > half - 3 || y > 3 ? L.body : L.bright));
    }
    // mouth, upper teeth, the jaw with its own
    for (let y = 7; y <= 10 + open; y++) row(y, 6, () => L.dark);
    for (let x = -6; x <= 6; x++) {
      if (x % 3 === 0 && Math.abs(x) < 6) continue;
      for (const y of [7, 8, 9 - (Math.abs(x) > 4 ? 0 : 1)]) b.put(cx + x, cy + y, c(L.white));
      for (const y of [10, 11]) b.put(cx + x, cy + y + open, c(L.hot));
    }
    for (let y = 12; y <= 16; y++) row(y + open, 8 - (y - 12) * 0.9, (x) => (x < 0 ? L.bright : L.body));
    for (const y of [7, 8, 9, 10, 11]) for (const x of [-7, 7]) b.put(cx + x, cy + y + open, c(L.body));
  });
  for (const side of [-1, 1]) {
    for (let y = -5; y <= 3; y++) {
      for (let x = -4; x <= 4; x++) {
        // sockets slant towards the nose
        if ((x / 4.1) ** 2 + ((y + 1 - side * x * 0.25) / 4) ** 2 <= 1) target.put(cx + side * 5.5 + x, cy + y, c(L.shadow));
      }
    }
    for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) target.put(cx + Math.floor(side * 5) + x, cy - 1 + y, at(EYES, y ? L.bright : L.white));
  }
  for (const [x, y] of [[0, 3], [-1, 4], [0, 4], [1, 4], [-1, 5], [1, 5]]) target.put(cx + x, cy + y, c(L.shadow));
}

export const soulFire: CastLook = {
  name: 'soul fire',
  impactMs: BITE_MS,
  otherRamps: [EYES],

  unfold(target, s, t, motionMs, charge) {
    const c = charge ? charging(s.windowMs, t) : 0;
    pyre(target, s, Math.max(t >= 0 ? 0.12 : 0, outQuad(writing(s.windowMs, t, 0, 0.7))), motionMs, 0.94 + 0.06 * c);
    ghosts(target, s, (i) => writing(s.windowMs, t, GHOSTS[i].from, GHOSTS[i].to), motionMs, 0.35 * c);
    // the ghost of a skull settles on the one on the staff
    if (c > 0) skull(crumbling(target, 1 - c, s.seed), s, s, 1);
  },

  release(target, s, u, motionMs) {
    if (u < HERO_FRACTION) {
      pyre(flat(target, at(s.ramp, L.white)), s, 1, motionMs);
      skull(target, s, s, 1);
      return;
    }
    const k = seg(u, HERO_FRACTION, 1);
    if (k < 0.75) pyre(target, s, 1 - inQuad(k), motionMs, 1 - 0.4 * k);
    if (k < 0.4) ghosts(target, s, () => 1, motionMs, 0.35 + 1.4 * k);
    burning(target, s, s, u * 96, 1);
  },

  flight(target, s, f, tf) {
    // sparks shed upwards
    for (let k = Math.max(0, Math.floor((tf - 220) / 16)); k * 16 <= tf; k++) {
      const q = (tf - k * 16) / 220;
      if (q >= 1) continue;
      const p = trailPoint(f, k * 16, 0)!;
      const x = p.x - s.dir * randRange(6, 14, s.seed, 21, k);
      const y = p.y + randRange(-7, 5, s.seed, 22, k) - 8 * q;
      target.put(x, y, at(s.ramp, q < 0.5 ? L.bright : L.body));
      if (q < 0.4) target.put(x, y - 1, at(s.ramp, L.body));
    }
    burning(target, s, trailPoint(f, tf, 0)!, tf, 1);
  },

  missile(target, s, p, tf) {
    burning(target, s, p, tf, 1);
  },

  impact(target, s, p, velocity, t) {
    const beat = Math.floor(t / FLICKER_MS);
    const rise = Math.round(8 * inQuad(seg(t, 200, BITE_MS)));
    const cy = p.y - 1 - rise;
    // the fire behind the head: long tongues straight up, the outer ones leaning out
    if (t >= 25) {
      const b = crumbling(target, seg(t, 110, 250), s.seed + 3);
      const up = outBack(seg(t, 25, 110)) * (1 - 0.45 * seg(t, 110, 250));
      inked(b, at(s.ramp, L.dark), (q) => {
        for (const i of [-3, 3, -2, 2, -1, 1, 0]) {
          const tall = [26, 25, 25, 20][Math.abs(i)] * up * (0.85 + 0.25 * rand01(s.seed, 45, i + 9, beat));
          const root = { x: p.x + 0.5 + i * 3.6, y: cy + 6 - Math.abs(i) * 2 };
          tongue(q, root, { x: root.x + i * 2.6, y: root.y - tall }, i * -0.8, 3.8, (u) => at(s.ramp, u < 0.35 ? L.bright : u < 0.7 ? L.body : L.dim));
        }
      });
    }
    // the head snaps its mouth open over the target and at once burns away from the top: the enemy's face is free first
    if (t >= 25 && t < BURNT_MS) deathHead(burningDown(target, s, seg(t, 100, BURNT_MS), cy - 16, cy + 26), s, p.x, cy, Math.round(7 * outBack(seg(t, 35, 95))));
    for (let i = 0; i < 9; i++) {
      const life = randRange(220, 340, s.seed, 66, i);
      const age = t - 60;
      if (age < 0 || age >= life) continue;
      const a = -TAU / 4 + randRange(-1.9, 1.9, s.seed, 67, i);
      const d = 14 + randRange(0.04, 0.08, s.seed, 68, i) * age;
      disc(target, p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, 1.4 - age / life, at(s.ramp, age < life * 0.5 ? L.hot : L.bright));
    }
    if (t < 25) whiteSmear(target, s.ramp, p, velocity, 7, (b, q) => skull(b, s, q, 1.15));
  },
};
