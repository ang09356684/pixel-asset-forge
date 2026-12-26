/**
 * sorceress: the one player who keeps a circle, but her own: an upright oval gate seen from the side, a dark amethyst
 * frame set with gold gems. A cut amethyst in a gold collar comes out of it, scattering chips; it bursts
 * into splinters of crystal.
 */
import type { PixelTarget } from '../../buffer';
import { at, L, RAMPS } from '../../color';
import { TAU, clamp01, inQuad, outBack, outCubic, seg } from '../../ease';
import { diamond, ellipsePixels } from '../../raster';
import { randRange } from '../../rng';
import type { Point } from '../../types';
import { charging, writing, FIGURE_DONE, type CastLook, type CastSite } from '../castLook';
import { HERO_FRACTION } from '../magicCircle';
import { crumbling, crystal, inked, trailPoint, whiteSmear } from '../enemy/brush';

const GOLD = RAMPS.holy;
export const SHATTER_MS = 430;
/** width of the oval against its height */
const SLIM = 0.62;
const GEMS = 8;

const onOval = (s: CastSite, a: number, r: number): Point => ({ x: s.x + s.dir * Math.round(Math.cos(a) * r * SLIM), y: s.y + Math.round(Math.sin(a) * r) });

interface Gate {
  /** 0..1 of the frame, from the bottom up both sides */
  frame: number;
  gem: (k: number) => number;
  size?: number;
  glint?: number;
  white?: boolean;
}

function gate(target: PixelTarget, s: CastSite, g: Gate): void {
  const { frame, size = 1, glint = -1, white = false } = g;
  const R = (s.radius - 1) * size;
  const c = (l: number) => at(s.ramp, white ? L.white : l);
  // 0 at the bottom … 1 at the top, up both sides
  const up = (x: number, y: number) => Math.abs(Math.atan2((x - s.x) / SLIM, y - s.y)) / (TAU / 2);
  inked(target, at(s.ramp, L.shadow), (b) => {
    for (let y = s.y - Math.ceil(R); y <= s.y + R; y++) {
      for (let x = s.x - Math.ceil(R); x <= s.x + R; x++) {
        const r = Math.hypot((x - s.x) / SLIM, y - s.y);
        if (r > R || up(x, y) > frame) continue;
        if (r > R * 0.72) b.put(x, y, c(L.dim));
      }
    }
    for (const [r, level] of [[R * 0.72, L.bright], [R, L.hot]] as const) {
      for (const q of ellipsePixels(r, SLIM, 1)) {
        const u = up(s.x + q.x, s.y + q.y);
        if (u <= frame) b.put(s.x + q.x, s.y + q.y, c(Math.abs(u - glint) < 0.12 ? L.white : level));
      }
    }
  });
  for (let k = 0; k < GEMS; k++) {
    const u = g.gem(k);
    if (u <= 0) continue;
    const p = onOval(s, TAU / 4 + (k / GEMS) * TAU, R * 0.9);
    const big = k % 2 === 0;
    inked(target, at(GOLD, L.shadow), (b) => diamond(b, p.x, p.y, Math.max(1, Math.round((big ? 3 : 1.4) * Math.min(1.2, outBack(u)) * size)), (d) => at(GOLD, white || d < 0.4 ? L.white : d < 0.8 ? L.hot : L.bright)));
  }
}

/**
 * The missile: a cut amethyst flying point first, held at the back by a gold collar. (The old art's ring with an eye in the
 * middle read as an eyeball at game size, and square on it had the outline of the priestess's sun.)
 */
function jewel(target: PixelTarget, s: CastSite, p: Point, size: number): void {
  const half = (x: number) => (x < -2 ? 7.6 * ((x + 11) / 9) : 7.6 * ((16 - x) / 18));
  const b = { put: (x: number, y: number, c: number) => target.put(p.x + s.dir * (x - p.x), y, c) };
  inked(b, at(s.ramp, L.shadow), (k) => {
    for (let X = Math.floor(-15 * size); X <= 16 * size; X++) {
      const x = X / size;
      const back = x < -8.5;
      const collar = x >= -8.5 && x < -4.5;
      const h = back ? 1 + (x + 15) * 0.3 : collar ? half(x) + 1.2 : half(x);
      for (let Y = -Math.floor(h * size); Y <= h * size; Y++) {
        const v = Y / size / h; // −1 top … 1 bottom
        const gold = v < -0.35 ? L.white : v < 0.35 ? L.hot : L.bright;
        // three facets along the stone, each broken at its widest point
        const stone = v < -0.3 ? (x < -2 ? L.hot : L.white) : v < 0.3 ? (x < -2 ? L.body : L.hot) : x < -2 ? L.dim : L.body;
        k.put(p.x + X, p.y + Y, back || collar ? at(GOLD, x > -5.6 || x < -13 ? L.body : gold) : at(s.ramp, stone));
      }
    }
  });
}

/** The white flash of the hit: a four-pointed star with hollow sides. */
function flash(target: PixelTarget, s: CastSite, p: Point, rx: number, ry: number): void {
  for (let y = -Math.ceil(ry); y <= ry; y++) {
    for (let x = -Math.ceil(rx); x <= rx; x++) if ((Math.abs(x) / rx) ** 0.7 + (Math.abs(y) / ry) ** 0.7 <= 1) target.put(p.x + x, p.y + y, at(s.ramp, L.white));
  }
}

/** Splinters: direction (dir = 1), reach, length, whether it is a piece of the mount. Behind the target only as far as FREE_BEHIND (geometry.ts). */
const SPLINTERS = [
  { a: -2.75, r: 21, l: 9, gold: false },
  { a: -2.1, r: 24, l: 12, gold: false },
  { a: -1.45, r: 20, l: 6, gold: true },
  { a: -0.85, r: 25, l: 12, gold: false },
  { a: -0.2, r: 16, l: 9, gold: false },
  { a: 0.45, r: 20, l: 6, gold: true },
  { a: 0.95, r: 24, l: 11, gold: false },
  { a: 1.75, r: 20, l: 9, gold: false },
  { a: 2.5, r: 23, l: 11, gold: false },
] as const;

export const crystalGate: CastLook = {
  name: 'crystal gate',
  impactMs: SHATTER_MS,
  otherRamps: [GOLD],

  unfold(target, s, t, motionMs, charge) {
    const c = charge ? charging(s.windowMs, t) : 0;
    const frame = writing(s.windowMs, t, 0, 0.66);
    // gems are set as the frame passes them: bottom, both sides, top
    const gem = (k: number) => {
      const up = Math.min(k, GEMS - k) / (GEMS / 2);
      return t >= 0 ? Math.max(k === 0 ? 0.4 : 0, writing(s.windowMs, t, 0.62 * up, Math.min(FIGURE_DONE, 0.62 * up + 0.22))) : 0;
    };
    gate(target, s, { frame, gem, glint: motionMs > 0 && t > s.windowMs * 0.6 ? ((motionMs / 240) % 1.5) - 0.2 : -1 });
    if (c > 0) jewel(target, s, s, 0.6 * c);
  },

  release(target, s, u) {
    if (u < HERO_FRACTION) {
      gate(target, s, { frame: 1, gem: () => 1, white: true });
      jewel(target, s, s, 0.6);
      return;
    }
    const k = seg(u, HERO_FRACTION, 1);
    if (k < 0.85) gate(target, s, { frame: 1, gem: () => 1, size: 1 - 0.6 * inQuad(k) });
    jewel(target, s, s, 0.6 + 0.4 * k);
  },

  flight(target, s, f, tf) {
    // chips of crystal and gold left hanging along the path, sinking a little
    const every = 26;
    for (let k = Math.max(0, Math.floor((tf - 260) / every)); k * every <= tf - 20; k++) {
      const q = (tf - k * every) / 260;
      if (q >= 1) continue;
      const p = trailPoint(f, k * every, 0)!;
      const side = [-5, 4, -1, 6, -3][k % 5];
      const r = q < 0.35 ? 2.4 : q < 0.7 ? 1.2 : 0;
      const ramp = k % 3 === 1 ? GOLD : s.ramp;
      inked(target, at(ramp, L.shadow), (b) => diamond(b, p.x - s.dir * 6, p.y + side + 5 * q * q, r, (d) => at(ramp, d < 0.5 ? L.white : L.bright)));
    }
    jewel(target, s, trailPoint(f, tf, 0)!, 1);
  },

  missile(target, s, p) {
    jewel(target, s, p, 1);
  },

  impact(target, s, p, velocity, t) {
    const u = outCubic(clamp01(t / 330));
    const X = p.x + 0.5;
    const Y = p.y + 0.5;
    if (t < 90) flash(target, s, p, 20 * (1 - 0.75 * seg(t, 25, 90)), 18 * (1 - 0.75 * seg(t, 25, 90)));
    if (t >= 16) {
      SPLINTERS.forEach((n, i) => {
        const gone = seg(t, 260 + i * 8, SHATTER_MS - 10);
        if (gone >= 1) return;
        const ramp = n.gold ? GOLD : s.ramp;
        const d = 5 + (n.r - 5) * u;
        const spin = (i % 2 ? 1 : -1) * 1.1 * seg(t, 60, SHATTER_MS);
        const x = X + s.dir * Math.cos(n.a) * d;
        const y = Y + Math.sin(n.a) * d + 9 * inQuad(t / SHATTER_MS);
        const [hx, hy] = [(s.dir * Math.cos(n.a + spin) * n.l) / 2, (Math.sin(n.a + spin) * n.l) / 2];
        inked(crumbling(target, gone, s.seed + i), at(ramp, L.shadow), (b) => crystal(b, { x: x - hx, y: y - hy }, { x: x + hx, y: y + hy }, n.gold ? 2 : 2.7, 0.35, at(ramp, L.white), at(ramp, L.bright), at(ramp, L.body)));
      });
    }
    for (let i = 0; i < 9; i++) {
      const life = randRange(180, 330, s.seed, 66, i);
      if (t < 30 || t >= life) continue;
      const a = randRange(0, TAU, s.seed, 67, i);
      // slower towards the edge of the stage behind the target, and not up to the number to reach, which stands above it
      const slow = 1 - 0.65 * Math.max(0, s.dir * Math.cos(a));
      const d = Math.min(40, 8 + randRange(0.06, 0.12, s.seed, 68, i) * slow * t);
      target.put(X + Math.cos(a) * d, Y + Math.sin(a) * d, at(i % 3 ? s.ramp : GOLD, t < life * 0.6 ? L.white : L.bright));
    }
    if (t < 25) whiteSmear(target, s.ramp, p, velocity, 5, (b, q) => jewel(b, s, q, 1.1));
  },
};
