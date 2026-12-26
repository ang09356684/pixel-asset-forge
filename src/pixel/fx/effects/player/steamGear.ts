/**
 * steamwright: a brass gear is put together tooth by tooth round the mouth of his cannon while the valve on top hisses. White
 * steam blasts out and the gear flies in a low lob, turning, with puffs left hanging behind it. It bites into the target, spins
 * on the spot while the steam it carried blows out low to both sides, and comes apart into three small gears that drop to the ground.
 *
 * Pixel (site.x, site.y) is the middle of the muzzle. Coordinates below are for a cannon that points right.
 */
import type { PixelTarget } from '../../buffer';
import { at, L, RAMPS } from '../../color';
import { TAU, clamp01, lerp, outCubic, outQuad, seg } from '../../ease';
import { disc } from '../../raster';
import { noise2 } from '../../rng';
import type { Point } from '../../types';
import { charging, writing, FIGURE_DONE, type CastLook, type CastSite } from '../castLook';
import { landedAt, onAim, type GunShot } from '../gun';
import { flightPixel } from '../orb';
import { burst, facing, flat, inked, trailPoint } from '../enemy/brush';

const STEAM = RAMPS.steam;
export const GEAR_IMPACT_MS = 460;
/** heavy and slow: the pressure needs two frames, the gear can be followed by eye. He leans back two cells in the drawing that fires; the kick adds one, there is no room for more behind him (gun_kick.test.ts) */
export const STEAM_CANNON: GunShot = { releaseMs: 32, speed: 0.75, flightMs: [160, 340], lob: 9, kick: [[0, 1], [240, 0]] };

const own = (target: PixelTarget, x: number, dir: 1 | -1): PixelTarget => facing(target, x, dir === 1 ? -1 : 1);

// ─── gear and steam ─────────────────────────────────────────────────────────

const GEAR = 5.4;

/** A gear seen from the front: square teeth, a light rim, a dark hole. part 0..1: only that much of it, clockwise from the top. cool: levels darker. */
function gear(target: PixelTarget, s: CastSite, c: Point, r: number, turn: number, o: { teeth?: number; part?: number; cool?: number } = {}): void {
  const { teeth = 8, part = 1, cool = 0 } = o;
  const tip = r + Math.max(1.4, r * 0.34);
  inked(target, at(s.ramp, L.shadow), (b) => {
    for (let y = -Math.ceil(tip); y <= tip; y++) {
      for (let x = -Math.ceil(tip); x <= tip; x++) {
        const d = Math.hypot(x, y);
        const a = Math.atan2(y, x);
        const tooth = ((((a + turn) / TAU) * teeth) % 1 + 1) % 1 <= 0.52;
        if (d > tip || (d > r && !tooth) || d < r * 0.3 || (part < 1 && (a / TAU + 1.25) % 1 > part)) continue;
        const lit = -(x * 0.5 + y) / r;
        const level = d > r * 0.72 ? (lit > 0.35 ? L.white : lit > -0.3 ? L.hot : L.body) : d < r * 0.46 ? L.dark : lit > 0.1 ? L.bright : L.body;
        b.put(c.x + x, c.y + y, at(s.ramp, level - cool));
      }
    }
  });
  if (r > 4 && part >= 1) disc(target, c.x + 0.5, c.y + 0.5, r * 0.28, at(s.ramp, L.shadow));
}

/** One round puff, lit from above; thin 0..1 eats it away. */
function puff(b: PixelTarget, x: number, y: number, r: number, thin: number, seed: number): void {
  if (r < 0.6 || thin >= 1) return;
  disc(b, x, y, r, (d, px, py) => {
    if (thin > 0 && 1 - d + 0.7 * noise2((px - x) * 0.4 + seed, (py - y) * 0.4, seed) < thin * 1.7) return 0;
    const low = (px + 0.5 - x) * 0.5 + (py + 0.5 - y);
    return at(STEAM, d > 0.82 && low > 0 ? L.dim : low < -r * 0.25 ? L.white : low < r * 0.45 ? L.hot : L.bright);
  });
}

/** Two valves on top of the cannon: the front one blows up and back, over the small one behind it, into one drifting cloud (two columns side by side are a pair of footprints). */
const VALVES = [{ x: -13, back: 2, up: 7, r: 2.8 }, { x: -6, back: 9, up: 11, r: 4.4 }] as const;
function valves(b: PixelTarget, s: CastSite, strength: number, motionMs: number): void {
  VALVES.forEach((o, k) => {
    for (let i = 0; i < 5; i++) {
      const v = (motionMs / 240 + i / 5 + k * 0.13) % 1;
      if (v <= strength) puff(b, s.x + o.x - o.back * v, s.y - 8 - o.up * outQuad(v), lerp(1.2, o.r, v), seg(v, 0.75, 1), s.seed + i + k * 7);
    }
  });
}

/** One lump of cloud that rolls up over the barrel (three puffs in a column are a figure 3): where each puff goes, how big, and how it drifts on. */
const CLOUD = [
  { x: -9, y: 5, r: 4, dx: -3, dy: -2 },
  { x: -3, y: 6, r: 4.6, dx: 0, dy: 1 },
  { x: -10, y: -3, r: 4.4, dx: -5, dy: -8 },
  { x: -4, y: -7, r: 5.4, dx: -2, dy: -9 },
  { x: 3, y: 3, r: 5.2, dx: 2, dy: -2 },
  { x: 2, y: -3, r: 5.8, dx: 1, dy: -6 },
  { x: -3, y: 0, r: 6.4, dx: -1, dy: -5 },
] as const;
const TONGUE = [{ a: 0, r: 10 }, { a: 0.8, r: 9 }, { a: -0.8, r: 9 }, { a: 1.7, r: 8 }, { a: -1.7, r: 8 }, { a: Math.PI, r: 3 }];
function blast(target: PixelTarget, s: CastSite): void {
  const t = (s.shotMs ?? -1) - 8;
  if (t < 0 || t >= 440) return;
  const b = own(target, s.x, s.dir);
  const out = outCubic(seg(t, 0, 90));
  const drift = outCubic(seg(t, 0, 380));
  CLOUD.forEach((p, i) => puff(b, s.x + p.x * out + p.dx * drift, s.y + p.y * out + p.dy * drift, lerp(1.5, p.r, out), seg(t, 120 + i * 18, 440), s.seed + i));
  if (t < 60) inked(b, at(s.ramp, L.body), (q) => burst(q, s.x + 1.5, s.y + 0.5, TONGUE, 4, (d) => at(s.ramp, d < 0.6 ? L.white : L.hot)));
}

/** The steam the gear carried lets go like a relief valve: low jets out of both sides of it, then drifting up and thinning. The big one goes back toward the player,
 * where there is room; the small one stays short of the right edge of the stage (24 cells from the nearest target). Nothing goes more than 12 cells above the hit,
 * so no face is covered, and the two sides differ in size and height (matched, they are wings or a moustache). lift: how far it drifts up later. */
const JETS = [
  { x: -10, y: 1, r: 5.2, lift: 3 },
  { x: -15, y: -4, r: 4, lift: 4 },
  { x: -20, y: 1, r: 3, lift: 5 },
  { x: -23, y: -6, r: 2.2, lift: 3 },
  { x: 11, y: -2, r: 3.8, lift: 4 },
  { x: 15, y: -6, r: 3, lift: 3 },
] as const;
function jets(b: PixelTarget, s: CastSite, p: Point, t: number): void {
  const out = outCubic(seg(t, 0, 90));
  const rise = outQuad(seg(t, 90, 420));
  JETS.forEach((q, i) => puff(b, p.x + s.dir * q.x * out, p.y + q.y * out - q.lift * rise, lerp(1.5, q.r, out), seg(t, 150 + ((i * 5) % 7) * 18, 420), s.seed + i * 3));
}

const FLASH = Array.from({ length: 8 }, (_, i) => ({ a: (i * TAU) / 8 + 0.2, r: i % 2 ? 10 : 16 }));
/** the three small gears: how far to the side and how fast up they go before they fall (never up into a face), size */
const PIECES = [{ side: -0.8, up: 0.05, r: 2.8 }, { side: 0.1, up: 0, r: 3.4 }, { side: 0.9, up: 0.07, r: 2.6 }] as const;
const BITE_MS = 150;

const flying = (b: PixelTarget, s: CastSite, p: Point, t: number): void => gear(b, s, p, GEAR, (s.dir * t) / 55);
/** the gear in front of the mouth */
const loaded = (s: CastSite): Point => ({ x: s.x + s.dir, y: s.y });

export const steamGear: CastLook = {
  name: 'steam-gear',
  impactMs: GEAR_IMPACT_MS,
  shot: STEAM_CANNON,
  otherRamps: [STEAM],

  unfold(b, s, t, motionMs, charge) {
    const u = writing(s.windowMs, t, 0, FIGURE_DONE);
    valves(own(b, s.x, s.dir), s, clamp01(u * 1.2), motionMs);
    if (charge && charging(s.windowMs, t) > 0) gear(b, s, loaded(s), GEAR, 0);
    else gear(b, s, loaded(s), GEAR, 0, { part: Math.max(0.1, Math.floor(u * 8 + 1e-6) / 8), cool: 1 });
  },

  release(b, s, u) {
    flying(b, s, loaded(s), u * 20);
    blast(b, s);
  },

  flight(b, s, f, tFlight) {
    // puffs stay behind along the way, swell and rise
    for (let back = 210; back >= 14; back -= 28) {
      const born = Math.ceil((tFlight - back) / 28) * 28;
      const age = tFlight - born;
      const p = born < 0 ? null : trailPoint(f, tFlight, age);
      if (!p) continue;
      const q = onAim(s, p);
      puff(b, q.x, q.y - age / 36, 1.8 + age / 55, seg(age, 90, 230), s.seed + born);
    }
    blast(b, s);
    flying(b, s, onAim(s, flightPixel(f, tFlight)), tFlight);
  },

  missile: (b, s, p, tFlight) => flying(b, s, onAim(s, p), tFlight),

  impact(target, s, chest, _v, t) {
    blast(target, s);
    const p = landedAt(s, chest);
    const b = own(target, p.x, s.dir);
    if (t < 36) {
      burst(b, p.x + 0.5, p.y + 0.5, FLASH, 6, () => at(s.ramp, L.white));
      flying(flat(b, at(s.ramp, L.white)), s, p, 0);
      return;
    }
    jets(b, s, p, t - 36);
    if (t < BITE_MS) {
      // a shade darker than in flight: white teeth in front of white steam leave only their outline, and that reads as letters
      gear(b, s, p, GEAR + 1.1 * seg(t, 36, 90), t / 24, { cool: 1 });
      return;
    }
    const k = t - BITE_MS;
    PIECES.forEach(({ side, up, r }, i) => {
      if (k > 250 + i * 20) return;
      const c = { x: Math.round(p.x + side * (6 + 0.045 * k)), y: Math.round(p.y + 3 - up * k + 0.00035 * k * k) };
      gear(b, s, c, r, (t / 60) * (i % 2 ? 1 : -1), { teeth: 6, cool: 1 });
    });
  },
};
