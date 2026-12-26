/**
 * fire_mage: a wheel of fire. A small ring catches light, tongue after tongue around it, and turns while they flicker.
 * The missile is a fireball with tongues lapping back (the old art's comet); it lands as a small explosion with smoke.
 */
import type { PixelTarget } from '../../buffer';
import { at, L, RAMPS } from '../../color';
import { TAU, clamp01, inQuad, outCubic, outQuad, seg } from '../../ease';
import { annulus, disc } from '../../raster';
import { rand01, randRange } from '../../rng';
import type { Point } from '../../types';
import { charging, writing, type CastLook, type CastSite } from '../castLook';
import { HERO_FRACTION } from '../magicCircle';
import { crumbling, facing, flameLevel, flat, inked, tongue, trailPoint, whiteSmear } from './brush';

const FIRE_IMPACT_MS = 420;
const TONGUES = 8;
const FLICKER_MS = 50;
/** turns per second */
const SPIN = 0.55;

function wheel(target: PixelTarget, s: CastSite, R: number, ring: number, lit: (i: number) => number, motionMs: number): void {
  const spin = (motionMs / 1000) * SPIN * TAU;
  const beat = Math.floor(motionMs / FLICKER_MS);
  const cx = s.x + 0.5;
  const cy = s.y + 0.5;
  const r0 = R * 0.46;
  inked(target, at(s.ramp, L.dark), (t) => {
    for (let i = 0; i < TONGUES; i++) {
      const g = lit(i);
      if (g <= 0) continue;
      const a = -TAU / 4 + (i / TONGUES) * TAU + spin;
      const long = i % 2 === 0 ? 1 : 0.8;
      const reach = r0 + (R - r0 - 0.5) * long * g * (0.86 + 0.14 * rand01(s.seed, 11, i, beat));
      const lean = a + 0.55;
      tongue(t, { x: cx + Math.cos(a) * r0, y: cy + Math.sin(a) * r0 }, { x: cx + Math.cos(lean) * reach, y: cy + Math.sin(lean) * reach }, -1.6, 2.3 * (0.5 + 0.5 * g), (u) => flameLevel(s.ramp, u, g < 1 ? 0 : 1));
    }
    // the ring burns round from the top
    if (ring > 0) annulus(t, cx, cy, r0 + 0.6, r0 - 1.1, (_d, a) => (((a + TAU / 4) % TAU) / TAU <= ring ? at(s.ramp, L.hot) : 0));
  });
}

function fireball(target: PixelTarget, s: CastSite, p: Point, t: number, size: number): void {
  const beat = Math.floor(t / FLICKER_MS);
  const X = p.x + 0.5;
  const Y = p.y + 0.5;
  const r = 6 * size;
  inked(facing(target, p.x, s.dir), at(s.ramp, L.shadow), (b) => {
    for (const [i, y0, len] of [[0, -0.75, 13], [1, 0.75, 12], [2, -0.3, 19], [3, 0.35, 17]] as const) {
      const l = len * size * (0.8 + 0.35 * rand01(s.seed, 41, i, beat));
      const lift = (rand01(s.seed, 42, i, beat) - 0.6) * 5 * size;
      tongue(b, { x: X, y: Y + y0 * r }, { x: X + l, y: Y + y0 * r * 0.9 + lift }, lift * 0.5, 2.9 * size, (u) => flameLevel(s.ramp, u, 1));
    }
    disc(b, X, Y, r, at(s.ramp, L.bright));
    disc(b, X - 0.12 * r, Y, r * 0.78, at(s.ramp, L.hot));
    disc(b, X - 0.25 * r, Y - 0.1 * r, r * 0.45, at(s.ramp, L.white));
  });
}

export const sunWheel: CastLook = {
  name: 'sun wheel',
  impactMs: FIRE_IMPACT_MS,

  unfold(target, s, t, motionMs, charge) {
    const c = charge ? charging(s.windowMs, t) : 0;
    const ring = writing(s.windowMs, t, 0, 0.45);
    const lit = (i: number) => outQuad(writing(s.windowMs, t, 0.08 + 0.085 * i, 0.3 + 0.085 * i));
    wheel(target, s, s.radius, Math.max(0.06, ring), lit, motionMs);
    if (c > 0) fireball(target, s, s, t, 0.2 + 0.25 * c);
  },

  release(target, s, u, motionMs) {
    if (u < HERO_FRACTION) {
      wheel(flat(target, at(s.ramp, L.white)), s, s.radius, 1, () => 1, motionMs);
      return;
    }
    const k = seg(u, HERO_FRACTION, 1);
    if (k < 0.8) wheel(target, s, Math.max(5, s.radius * (1 - inQuad(k))), 1, () => 1, motionMs + k * 260);
    fireball(target, s, s, u * 96, 0.45 + 0.55 * k);
  },

  flight(target, s, f, tf) {
    // embers: shed behind it, rising and cooling
    const every = 12;
    for (let k = Math.max(0, Math.floor((tf - 240) / every)); k * every <= tf; k++) {
      const age = tf - k * every;
      if (age >= 240) continue;
      const p = trailPoint(f, k * every, 0)!;
      const x = p.x - s.dir * randRange(2, 9, s.seed, 21, k);
      const y = p.y + randRange(-5, 5, s.seed, 22, k) - 0.035 * age;
      const q = age / 240;
      if (q < 0.4 && k % 2 === 0) disc(target, x, y, 1, at(s.ramp, L.bright));
      else target.put(x, y, at(s.ramp, q < 0.5 ? L.bright : q < 0.8 ? L.body : L.dim));
    }
    fireball(target, s, trailPoint(f, tf, 0)!, tf, 1);
  },

  missile(target, s, p, tf) {
    fireball(target, s, p, tf, 1);
  },

  impact(target, s, p, velocity, t) {
    const X = p.x + 0.5;
    const Y = p.y + 0.5;
    const smoke = RAMPS.ash;
    // balls of fire roll outwards and turn into smoke that lifts and thins
    const puffs = 9;
    for (let i = 0; i < puffs; i++) {
      const a = (i / puffs) * TAU + randRange(-0.25, 0.25, s.seed, 61, i);
      const born = randRange(0, 40, s.seed, 62, i);
      const life = randRange(290, FIRE_IMPACT_MS - 45, s.seed, 63, i);
      const age = t - born;
      if (age < 0 || age >= life) continue;
      const q = age / life;
      const d = randRange(7, 12, s.seed, 64, i) * outCubic(clamp01(q * 1.6));
      const r = randRange(4, 5.6, s.seed, 65, i) * (q < 0.25 ? 0.6 + 1.6 * q : 1 - 0.75 * seg(q, 0.35, 1));
      const x = X + Math.cos(a) * d;
      const y = Y + Math.sin(a) * d * 0.9 - 9 * inQuad(q);
      const hot = q < 0.4;
      const b = crumbling(target, seg(q, 0.6, 1) * 0.9, s.seed + i);
      if (hot) {
        const drop = q < 0.14 ? 0 : q < 0.27 ? 1 : 2;
        disc(b, x, y, r, at(s.ramp, L.bright - drop));
        disc(b, x - 0.6, y - 0.8, r * 0.62, at(s.ramp, L.white - drop));
      } else {
        disc(b, x, y, r, at(q < 0.55 ? s.ramp : smoke, q < 0.55 ? L.dark : L.dim));
        disc(b, x - 0.6, y - 1, r * 0.6, at(q < 0.55 ? s.ramp : smoke, q < 0.55 ? L.dim : L.body));
      }
    }
    // the core burns out first
    if (t < 130) {
      const u = t / 130;
      disc(target, X, Y, 8 - 5 * u, at(s.ramp, u < 0.5 ? L.white : L.hot));
    }
    for (let i = 0; i < 12; i++) {
      const life = randRange(220, 400, s.seed, 66, i);
      if (t >= life) continue;
      const a = randRange(0, TAU, s.seed, 67, i);
      const v = randRange(0.08, 0.17, s.seed, 68, i);
      const d = 4 + v * t * (1 - t / (2.6 * life));
      const x = X + Math.cos(a) * d;
      const y = Y + Math.sin(a) * d - 0.012 * t;
      const q = t / life;
      target.put(x, y, at(s.ramp, q < 0.4 ? L.white : q < 0.7 ? L.bright : L.body));
      if (q < 0.5) target.put(x - Math.cos(a), y - Math.sin(a), at(s.ramp, L.bright));
    }
    if (t < 30) whiteSmear(target, s.ramp, p, velocity, 6, (b, q) => disc(b, q.x + 0.5, q.y + 0.5, 9, at(s.ramp, L.white)));
  },
};
