/**
 * shaman: no circle. A horned totem mask painted in the air with thick, rough strokes, one per drum beat; the paint
 * keeps twitching like a hand-drawn film. The missile is the mask's beast, running and snapping; it lands as three
 * claw marks.
 */
import type { PixelTarget } from '../../buffer';
import { at, L } from '../../color';
import { TAU, inQuad, outCubic, seg } from '../../ease';
import { capsule, disc } from '../../raster';
import { rand01, randRange } from '../../rng';
import type { Point } from '../../types';
import { charging, writing, FIGURE_DONE, type CastLook, type CastSite } from '../castLook';
import { HERO_FRACTION } from '../magicCircle';
import { crumbling, facing, flat, glyph, inked, palette, stroke, tongue, trailPoint, whiteSmear } from './brush';

const CLAW_IMPACT_MS = 420;
/** the painted lines are redrawn with another wobble this often */
const TWITCH_MS = 110;

/** The mask, one stroke per beat, in fractions of the radius (0,0 = the staff's stone, between the eyes). */
const STROKES: readonly { pts: readonly [number, number][]; w: number; level: number }[] = [
  // horns
  { pts: [[-0.36, -0.42], [-0.78, -0.5], [-0.98, -0.98]], w: 1.35, level: L.bright },
  { pts: [[0.36, -0.42], [0.78, -0.5], [0.98, -0.98]], w: 1.35, level: L.bright },
  // brow
  { pts: [[-0.74, -0.24], [-0.3, -0.12], [0, 0.0], [0.3, -0.12], [0.74, -0.24]], w: 1.2, level: L.hot },
  // cheeks and jaw
  { pts: [[-0.74, -0.2], [-0.62, 0.34], [-0.36, 0.92]], w: 1.25, level: L.bright },
  { pts: [[0.74, -0.2], [0.62, 0.34], [0.36, 0.92]], w: 1.25, level: L.bright },
  // teeth
  { pts: [[-0.46, 0.62], [-0.26, 0.86], [-0.1, 0.58], [0.1, 0.86], [0.26, 0.58], [0.46, 0.8]], w: 0.95, level: L.hot },
];
const EYES: readonly [number, number][] = [[-0.38, 0.2], [0.38, 0.2]];

// the beast: a wolf's head, looking left; digits are spirit levels
const BEAST_OPEN = [
  '...........6.....6....',
  '..........66....66....',
  '.........6524..6524...',
  '.........55245552444..',
  '........6555555554443.',
  '......666555004444443.',
  '....66665500600444433.',
  '.0666666555005544433..',
  '66666555555555444433..',
  '666555555544444443333.',
  '.6.66.6.6554444443333.',
  '.6..6.0005544444333...',
  '...00000055444443333..',
  '.6..6.600554444333....',
  '.66.66.655544443333...',
  '..66555555444433......',
  '....44444444333.......',
];
const BEAST_SHUT = [
  '...........6.....6....',
  '..........66....66....',
  '.........6524..6524...',
  '.........55245552444..',
  '........6555555554443.',
  '......666555004444443.',
  '....66665500600444433.',
  '.0666666555005544433..',
  '66666555555555444433..',
  '666555555544444443333.',
  '.6060606055444443333..',
  '.0606060655444433333..',
  '..65555555444433......',
  '....44444444333.......',
];

function mask(target: PixelTarget, s: CastSite, R: number, painted: number, eyes: number, motionMs: number, hot: number): void {
  const beat = Math.floor(motionMs / TWITCH_MS);
  const place = ([x, y]: readonly [number, number], i: number, k: number): Point => ({
    x: s.x + 0.5 + x * R + (rand01(s.seed, i, k, beat) - 0.5) * 1.1,
    y: s.y + 0.5 + y * R + (rand01(s.seed, i, k + 50, beat) - 0.5) * 1.1,
  });
  inked(target, at(s.ramp, L.shadow), (t) => {
    STROKES.forEach((st, i) => {
      const u = painted * STROKES.length - i;
      if (u <= 0) return;
      const wet = u < 1;
      const pts = st.pts.map((p, k) => place(p, i, k));
      // a loaded brush: thick where it lands, dry and thin where it leaves
      stroke(t, pts, (v) => st.w * (wet ? 1.35 : 1.15 - 0.3 * v), () => at(s.ramp, wet ? L.white : st.level + hot), u * 2);
    });
    if (eyes > 0) {
      EYES.forEach((e, i) => {
        const p = place(e, 20 + i, 0);
        const side = i === 0 ? 1 : -1;
        capsule(t, p.x - side * 1.6, p.y - 1.2, p.x + side * 1.4, p.y + 0.6, 1.2, at(s.ramp, L.white));
      });
    }
  });
}

function beast(target: PixelTarget, s: CastSite, p: Point, t: number, size: number): void {
  const open = Math.floor(t / 70) % 2 === 0;
  inked(facing(target, p.x, s.dir), at(s.ramp, L.shadow), (b) => glyph(b, p.x + Math.round(3 * size), p.y, open ? BEAST_OPEN : BEAST_SHUT, palette(s.ramp), size));
}

/** The beast's neck is smoke: wisps that lash behind it. */
function wisps(target: PixelTarget, s: CastSite, p: Point, t: number): void {
  const beat = Math.floor(t / 50);
  inked(facing(target, p.x, s.dir), at(s.ramp, L.shadow), (b) => {
    for (let i = 0; i < 4; i++) {
      const y = -3 + i * 2.8;
      const l = randRange(7, 15, s.seed, 41, i, beat);
      const lash = Math.sin(t / 45 + i * 1.7) * 3;
      tongue(b, { x: p.x + 9, y: p.y + y }, { x: p.x + 10 + l, y: p.y + y * 1.3 + lash }, lash * 0.8, 2.1, (u) => at(s.ramp, u < 0.4 ? L.bright : u < 0.7 ? L.body : L.dim));
    }
  });
}

/** Its forelegs, reaching out in turn as it runs; the claws show when a paw is stretched. */
function paws(target: PixelTarget, s: CastSite, p: Point, t: number): void {
  const b = facing(target, p.x, s.dir);
  for (const far of [true, false]) {
    const swing = Math.sin(t / 32 + (far ? Math.PI : 0)); // −1 tucked … 1 stretched
    const shoulder = { x: p.x + (far ? 9 : 12), y: p.y + 6 };
    const paw = { x: p.x + 2 - 7 * swing, y: p.y + 13 - 2.5 * swing };
    const elbow = { x: (shoulder.x + paw.x) / 2 + 2, y: p.y + 12 };
    inked(b, at(s.ramp, L.shadow), (q) => {
      stroke(q, [shoulder, elbow, paw], (u) => 2.2 - 0.7 * u, () => at(s.ramp, far ? L.dim : L.body));
      disc(q, paw.x, paw.y, 1.9, at(s.ramp, far ? L.body : L.bright));
      if (swing > -0.2) for (const k of [-1, 0, 1]) capsule(q, paw.x - 2, paw.y + k * 1.6, paw.x - 4.5, paw.y + k * 2 + 0.8, 0.5, at(s.ramp, far ? L.bright : L.white));
    });
  }
}

export const totem: CastLook = {
  name: 'totem',
  impactMs: CLAW_IMPACT_MS,

  unfold(target, s, t, motionMs, charge) {
    const c = charge ? charging(s.windowMs, t) : 0;
    const painted = Math.max(0.06, writing(s.windowMs, t, 0, 0.8));
    const eyes = writing(s.windowMs, t, 0.8, FIGURE_DONE) >= 1 ? 1 : 0;
    mask(target, s, s.radius, painted, eyes, motionMs, c > 0 ? 1 : 0);
    if (c > 0) disc(target, s.x + 0.5, s.y + 0.5, 1 + 2 * c, at(s.ramp, c > 0.5 ? L.white : L.hot));
  },

  release(target, s, u, motionMs) {
    if (u < HERO_FRACTION) {
      mask(flat(target, at(s.ramp, L.white)), s, s.radius, 1, 1, motionMs, 0);
      return;
    }
    const k = seg(u, HERO_FRACTION, 1);
    if (k < 0.7) mask(target, s, Math.max(6, s.radius * (1 - inQuad(k))), 1, 0, motionMs, 1);
    beast(target, s, s, 0, 0.45 + 0.55 * k);
  },

  flight(target, s, f, tf) {
    const p = trailPoint(f, tf, 0)!;
    if (tf > 40) wisps(target, s, p, tf);
    if (tf > 20) paws(target, s, p, tf);
    beast(target, s, p, tf, 1);
  },

  missile(target, s, p, tf) {
    beast(target, s, p, tf, 1);
  },

  impact(target, s, p, velocity, t) {
    // three claws rake down and away from the shaman, one just after the other
    const b = facing(target, p.x, s.dir);
    for (let i = 0; i < 3; i++) {
      const age = t - i * 28;
      if (age < 0) continue;
      const cut = outCubic(Math.min(1, age / 60));
      const x = p.x + 0.5 + (i - 1) * 8;
      const y = p.y + 0.5 + (i - 1) * 2;
      const from = { x: x + 7, y: y - 13 };
      const to = { x: x - 6, y: y + 13 };
      const close = seg(age, 130, 330);
      const level = age < 50 ? L.white : age < 120 ? L.hot : age < 220 ? L.bright : L.body;
      const pts = Array.from({ length: 9 }, (_, k) => {
        const v = k / 8;
        return { x: from.x + (to.x - from.x) * v + Math.sin(v * Math.PI) * 3.5, y: from.y + (to.y - from.y) * v };
      });
      inked(crumbling(b, seg(age, 200, 380) * 0.95, s.seed + i), at(s.ramp, L.shadow), (q) => {
        stroke(q, pts, (v) => 0.5 + 2.4 * Math.sin(Math.PI * Math.min(1, v + 0.06)) ** 0.8 * (1 - 0.7 * close), () => at(s.ramp, level), cut);
        if (age < 200) stroke(q, pts.slice(1, -1), 0.6, () => at(s.ramp, L.white), cut);
      });
    }
    // torn shreds
    for (let i = 0; i < 9; i++) {
      const life = randRange(200, 380, s.seed, 61, i);
      const age = t - 30;
      if (age < 0 || age >= life) continue;
      const a = TAU / 4 + randRange(-1.2, 1.2, s.seed, 62, i);
      const d = randRange(0.05, 0.12, s.seed, 63, i) * age;
      const x = p.x + randRange(-9, 9, s.seed, 64, i) + Math.cos(a) * d;
      const y = p.y + randRange(-6, 8, s.seed, 65, i) + Math.sin(a) * d;
      const c = at(s.ramp, age < life * 0.5 ? L.hot : L.body);
      target.put(x, y, c);
      target.put(x + 1, y - 1, c);
    }
    if (t < 30) whiteSmear(target, s.ramp, p, velocity, 5, (q, at0) => beast(q, s, at0, 0, 1));
  },
};
