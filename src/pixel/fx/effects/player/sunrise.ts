/**
 * priestess: a small sun rises round the head of her staff: a solid golden ring, then its rays, one pair after another
 * from the top down. It never spins or flickers (that is the fire mage's wheel); it only shines. The missile is a sun disc
 * with a long straight beam; where it lands a shaft of light comes down with a halo round it.
 */
import type { PixelTarget } from '../../buffer';
import { at, L } from '../../color';
import { TAU, clamp01, inQuad, lerp, outBack, outCubic, outQuad, seg } from '../../ease';
import { annulus, capsule, checker, disc, dither, ellipsePixels } from '../../raster';
import { randRange } from '../../rng';
import type { Point } from '../../types';
import { charging, writing, FIGURE_DONE, type CastLook, type CastSite } from '../castLook';
import { HERO_FRACTION } from '../magicCircle';
import type { FlightPath } from '../orb';
import { flat, inked, trailPoint, whiteSmear } from '../enemy/brush';

export const LIGHT_IMPACT_MS = 440;

/** A detached ray: a wedge from r0 to r1 at angle a. */
function ray(target: PixelTarget, cx: number, cy: number, a: number, r0: number, r1: number, half: number, white: boolean, s: CastSite): void {
  if (r1 - r0 < 0.6) return;
  capsule(target, cx + Math.cos(a) * r0, cy + Math.sin(a) * r0, cx + Math.cos(a) * r1, cy + Math.sin(a) * r1, (u) => Math.max(0.5, half * (1 - u)), (u) => at(s.ramp, white || u < 0.35 ? L.white : L.hot));
}

function sun(target: PixelTarget, s: CastSite, o: { ring: number; rays: (k: number) => number; size?: number; glow?: number; white?: boolean }): void {
  const { ring, rays, size = 1, glow = -1, white = false } = o;
  const cx = s.x + 0.5;
  const cy = s.y + 0.5;
  const R = s.radius * size;
  inked(target, at(s.ramp, L.dark), (b) => {
    if (ring > 0) {
      // closes from the top, down both sides at once
      annulus(b, cx, cy, R * 0.62, R * 0.62 - 3 * Math.min(1, size * 1.2), (d, a) => {
        const down = Math.abs(((a + TAU / 4 + TAU / 2) % TAU) - TAU / 2) / (TAU / 2);
        if (down > ring) return 0;
        return at(s.ramp, white || Math.abs(down - glow) < 0.12 ? L.white : d > 0.93 ? L.bright : d > 0.82 ? L.hot : L.body);
      });
    }
    for (let i = 0; i < 12; i++) {
      const g = rays(Math.min(i, 12 - i));
      if (g <= 0) continue;
      const a = -TAU / 4 + (i / 12) * TAU;
      const long = i % 3 === 0;
      ray(b, cx, cy, a, R * 0.72, lerp(R * 0.72, R * (long ? 1.02 : 0.88), outBack(g)), (long ? 2 : 1.4) * Math.min(1, size * 1.2), white, s);
    }
  });
}

function disk(target: PixelTarget, s: CastSite, p: Point, size: number): void {
  const X = p.x + 0.5;
  const Y = p.y + 0.5;
  inked(target, at(s.ramp, L.dark), (b) => {
    for (let i = 0; i < 8; i++) ray(b, X, Y, (i / 8) * TAU, 7.5 * size, (i % 2 ? 9.6 : 12) * size, 1.8 * size, false, s);
    disc(b, X, Y, 6.6 * size, (d) => at(s.ramp, d > 0.86 ? L.bright : d > 0.7 ? L.body : d > 0.45 ? L.hot : L.white));
  });
}

/** The straight beam behind the disc: white core, gold edge, a fine point. */
function beam(target: PixelTarget, s: CastSite, f: FlightPath, tf: number): void {
  const LONG = 150;
  const [a, b] = [trailPoint(f, tf, 0)!, trailPoint(f, tf, Math.min(tf, LONG))!];
  if (Math.hypot(a.x - b.x, a.y - b.y) < 3) return;
  const [ax, ay, bx, by] = [a.x + 0.5, a.y + 0.5, b.x + 0.5, b.y + 0.5];
  capsule(target, bx, by, ax, ay, (u) => 4.4 * u ** 0.8 + 0.5, () => at(s.ramp, L.body));
  capsule(target, bx, by, ax, ay, (u) => 3.2 * u - 0.1, () => at(s.ramp, L.hot));
  capsule(target, bx, by, ax, ay, (u) => 1.9 * u - 0.5, () => at(s.ramp, L.white));
}

export const sunrise: CastLook = {
  name: 'sunrise',
  impactMs: LIGHT_IMPACT_MS,

  unfold(target, s, t, motionMs, charge) {
    const c = charge ? charging(s.windowMs, t) : 0;
    const ring = t >= 0 ? Math.max(0.1, outQuad(writing(s.windowMs, t, 0, 0.55))) : 0;
    sun(target, s, { ring, rays: (k) => writing(s.windowMs, t, 0.28 + 0.08 * k, Math.min(FIGURE_DONE, 0.42 + 0.08 * k)), glow: motionMs > 0 && t > s.windowMs * 0.6 ? ((motionMs / 260) % 1.6) - 0.2 : -1 });
    if (c > 0) disk(target, s, s, 0.55 * c);
  },

  release(target, s, u) {
    if (u < HERO_FRACTION) {
      sun(target, s, { ring: 1, rays: () => 1, white: true });
      disk(target, s, s, 0.55);
      return;
    }
    const k = seg(u, HERO_FRACTION, 1);
    if (k < 0.8) sun(target, s, { ring: 1, rays: () => 1 - k, size: 1 - 0.55 * inQuad(k) });
    disk(target, s, s, 0.55 + 0.45 * k);
  },

  flight(target, s, f, tf) {
    beam(target, s, f, tf);
    disk(target, s, trailPoint(f, tf, 0)!, 1);
  },

  missile(target, s, p) {
    disk(target, s, p, 1);
  },

  impact(target, s, p, velocity, t) {
    const X = p.x + 0.5;
    const [TOP, BOTTOM] = [-36, 32];
    // the shaft comes down in 60 ms, stands, then closes to a thread
    const down = outCubic(seg(t, 0, 60));
    const w = 7.5 * outBack(seg(t, 0, 90), 1.2) * (1 - 0.92 * seg(t, 90, 300));
    const halo = (front: boolean) => {
      const open = outCubic(seg(t, 40, 200));
      if (open <= 0 || t > 400) return;
      const lift = Math.round(4 - 12 * outQuad(seg(t, 60, 400)));
      const fade = 1 - seg(t, 290, 400);
      inked(target, at(s.ramp, L.dark), (b) => {
        for (const dy of [0, 1]) {
          for (const q of ellipsePixels(7 + 12 * open, 1, 0.3)) {
            if (q.y >= 0 !== front || !dither(p.x + q.x, p.y + q.y, fade * 1.1)) continue;
            b.put(p.x + q.x, p.y + lift + q.y + dy, at(s.ramp, dy ? L.bright : L.white));
          }
        }
      });
    };
    halo(false);
    if (t < 310 && w >= 0.5) {
      for (let y = TOP; y <= TOP + (BOTTOM - TOP) * down; y++) {
        // both ends dissolve; the foot spreads a little
        const end = Math.min(1, (y - TOP + 1) / 12, (BOTTOM - y + 1) / 14);
        const half = w * (1 + 0.35 * clamp01(y / BOTTOM));
        for (let x = Math.ceil(X - half - 0.5); x <= X + half - 0.5; x++) {
          const q = Math.abs(x + 0.5 - X) / half;
          if (!dither(x, p.y + y, end * 1.1 + (q < 0.4 ? 0.25 : 0))) continue;
          if (q > 0.55 && t > 80 && !checker(x, p.y + y)) continue; // see-through edges: the enemy stays visible
          target.put(x, p.y + y, at(s.ramp, q < 0.4 ? L.white : q < 0.75 ? L.hot : L.bright));
        }
      }
    }
    halo(true);
    // motes of light rise
    for (let i = 0; i < 10; i++) {
      const born = randRange(40, 150, s.seed, 66, i);
      const life = randRange(180, 280, s.seed, 67, i);
      const q = (t - born) / life;
      if (q < 0 || q >= 1) continue;
      const x = Math.round(p.x + randRange(-17, 17, s.seed, 68, i));
      const y = Math.round(p.y + randRange(0, 22, s.seed, 69, i) - 24 * q);
      target.put(x, y, at(s.ramp, q < 0.6 ? L.white : L.bright));
      for (const [dx, dy] of q < 0.6 ? [[1, 0], [-1, 0], [0, 1], [0, -1]] : []) target.put(x + dx, y + dy, at(s.ramp, L.bright));
    }
    if (t < 30) whiteSmear(target, s.ramp, p, velocity, 5, (b, q) => disk(flat(b, at(s.ramp, L.white)), s, q, 1.1));
  },
};
