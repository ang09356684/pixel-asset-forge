/**
 * What a melee enemy's blow looks like where it lands, one each, in place of the shared spark (hitSpark.ts). All of them
 * are drawn from the moment of contact and are white in their first two frames.
 *
 *  - crack (goblin): a lopsided comic-book star and lumps knocked loose.
 *  - splinters (skeleton_soldier_2): a small flash and four big chips of bone; the scratches of the cut stay the main shape.
 *  - pierce (undead_knight): a small glint on the chest, gone after 60 ms; the cut carries the look.
 *  - shock (death_knight): a heavy ring, open towards the face, and the ground breaks up under the target.
 *  - groundBreak (ogre): blunt wedges off the body, then the ball goes on into the ground: slabs tip up, stones and dust fly.
 */
import type { PixelTarget } from '../../buffer';
import { at, fitRamp, L, RAMPS } from '../../color';
import { TAU, clamp01, lerp, outBack, outCubic, seg, wrapAngle } from '../../ease';
import { annulus, arcBand, capsule, line } from '../../raster';
import { rand01, randRange } from '../../rng';
import type { FxEffect, Struck } from '../../types';
import type { HitSparkParams } from '../hitSpark';
import { burst, crumbling, dustPuff, glyph, inked, palette, STONES } from './brush';
import { maceBall, SLAM_MS } from './meleeCuts';

export interface BlowParams extends HitSparkParams {
  /** which way the attacker faces on screen */
  forward: 1 | -1;
  /** the ground line (layer px): loose pieces come to rest on it, shock breaks it up */
  groundY?: number;
  /** whoever is hit, for a blow that goes around him (`onBody` in playerAttackFx.ts) */
  body?: () => Struck;
  /** as in CutParams */
  wide?: number;
  /** ms from the hit to the `sheathe` event of the attack, for a blow that waits until the sword is home */
  openMs?: number;
  /** ms from the hit to the moment the enemy is seen to fall, null while nobody does (only with `lingers`; killingBlow.ts `fallAfter`): be gone 280 ms after it */
  fell?: () => number | null;
}

const HERO_MS = 30;

/** The star bursts this far below the blade tip (px): its upper points end under the chin of a small hero. */
const CRACK_DROP = 3;

export const crack: FxEffect<BlowParams> = {
  name: 'crack',
  durationMs: () => 300,
  draw(target: PixelTarget, t: number, p: BlowParams) {
    if (t < 0 || t >= 300) return;
    const ramp = fitRamp(p.ramp);
    const k = p.size ?? 1;
    const seed = p.seed ?? 1;
    const [cx, cy] = [p.at.x + 0.5, p.at.y + 0.5 + CRACK_DROP];
    if (t < 190) {
      const grow = t < HERO_MS ? 0.8 : t < 95 ? 1.08 : 1 - 0.4 * seg(t, 95, 190);
      const spikes = Array.from({ length: 9 }, (_, i) => ({ a: (i / 9) * TAU + randRange(-0.2, 0.2, seed, 61, i), r: (i % 2 ? randRange(7, 9, seed, 62, i) : randRange(11, 15, seed, 62, i)) * k * grow }));
      const cool = t < 95 ? 0 : 1;
      inked(crumbling(target, seg(t, 110, 190), seed), at(ramp, L.dark), (b) =>
        burst(b, cx, cy, spikes, 5 * k * grow, (q) => (t < HERO_MS ? at(ramp, L.white) : at(ramp, (q < 0.5 ? L.white : q < 0.75 ? L.hot : L.bright) - cool))));
    }
    for (let i = 0; i < 6; i++) {
      const life = randRange(200, 300, seed, 63, i);
      if (t < HERO_MS || t >= life) continue;
      const a = -TAU / 4 + randRange(-1.5, 1.5, seed, 64, i);
      const v = randRange(0.05, 0.1, seed, 65, i) * k;
      const x = Math.floor(cx + Math.cos(a) * (6 + v * t));
      const y = Math.min(Math.floor(cy + Math.sin(a) * (6 + v * t) + 0.0006 * t * t), (p.groundY ?? Infinity) - 1);
      const c = at(ramp, t < life * 0.55 ? L.hot : L.body);
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) target.put(x + dx, y + dy, c);
    }
  },
};

// half a bone and a bit of rib, each in two positions of its tumble
const CHIPS: readonly (readonly (readonly string[])[])[] = [
  [
    ['.gg.......', 'gggf......', '.gfffffff.', 'ggffeeee..', '.fe..e....'],
    ['.gg.gf.', 'ggggffe', '.gfffe.', '..gfe..', '..gfe..', '..gfe..', '..gfe..', '..ffe..', '...fe..', '...e...'],
  ],
  [
    ['...gggg..', '.gggfffg.', 'ggfe..ffe', 'gfe....fe', 'fe.....e.'],
    ['.ggg.', 'ggf..', 'gfe..', 'gf...', 'gfe..', 'ffe..', '.ffe.', '..fee'],
  ],
];
/**
 * angle (0 = the way the attacker faces, negative = up), speed (px/ms), which piece: well apart, none across the face, and
 * the two that fly past the target slow enough to stay on the stage
 */
const THROWN: readonly (readonly [number, number, number])[] = [
  [0.25, 0.03, 0],
  [1.15, 0.05, 1],
  [-2.2, 0.08, 1],
  [2.6, 0.06, 0],
];

export const splinters: FxEffect<BlowParams> = {
  name: 'splinters',
  durationMs: () => 340,
  draw(target: PixelTarget, t: number, p: BlowParams) {
    if (t < 0 || t >= 340) return;
    const ramp = fitRamp(p.ramp);
    const k = p.size ?? 1;
    const seed = p.seed ?? 1;
    const [cx, cy] = [p.at.x + 0.5, p.at.y + 0.5];
    THROWN.forEach(([dir, v, piece], i) => {
      const life = 340 - i * 22;
      if (t < HERO_MS || t >= life) return;
      const d = 7 + 7 * outCubic(clamp01(t / 90)) + v * t; // knocked clear of the flash at once, then they sail
      const x = Math.round(cx + p.forward * Math.cos(dir) * d * k);
      const rows = CHIPS[piece][(Math.floor(t / 85) + i) % 2];
      const rest = (p.groundY ?? Infinity) - Math.ceil(rows.length / 2);
      const y = Math.min(Math.round(cy + (Math.sin(dir) * d + 0.00055 * t * t) * k), rest);
      const b = crumbling(target, seg(t, life - 70, life), seed + i);
      inked(b, at(RAMPS.bone, L.shadow), (q) => glyph(q, x, y, rows, palette(RAMPS.bone, RAMPS.bone)));
    });
    // a small flash, over before the chips have gone far
    if (t < 80) {
      // the spike under the chin (6) is a short one
      const spikes = Array.from({ length: 8 }, (_, i) => ({ a: (i / 8) * TAU + 0.15, r: (i === 6 ? 5 : i % 2 ? 6 : 10) * k * (t < HERO_MS ? 1 : 1 - 0.65 * seg(t, HERO_MS, 80)) }));
      inked(target, at(ramp, L.dim), (b) => burst(b, cx, cy, spikes, 3.5 * k * (1 - 0.5 * seg(t, HERO_MS, 80)), (q) => at(ramp, t < HERO_MS || q < 0.55 ? L.white : L.hot)));
    }
  },
};

/** The long line of the cut is the look, so the glint is all there is, and it is over at once. */
export const GLINT_MS = 60;

export const pierce: FxEffect<BlowParams> = {
  name: 'pierce',
  durationMs: () => GLINT_MS,
  draw(target: PixelTarget, t: number, p: BlowParams) {
    if (t < 0 || t >= GLINT_MS) return;
    const ramp = fitRamp(p.ramp);
    const thin = 1 - 0.7 * seg(t, HERO_MS, GLINT_MS);
    const size = (p.size ?? 1) * thin;
    const [cx, cy] = [p.at.x + 0.5, p.at.y + 0.5];
    inked(target, at(ramp, L.dim), (b) => {
      for (const [dx, dy, wide] of [[10, 0, 1.9], [-10, 0, 1.9], [0, 6, 1.3], [0, -6, 1.3]]) {
        capsule(b, cx, cy, cx + dx * size, cy + dy * size, (u) => wide * thin * (1 - u) ** 1.3 + 0.45, (u) => at(ramp, t < HERO_MS || u < 0.5 ? L.white : L.hot));
      }
    });
  },
};

/** Half the opening at the top of the ring of shock (radians). */
const SHOCK_OPEN = 0.8;

export const shock: FxEffect<BlowParams> = {
  name: 'shock',
  durationMs: () => 400,
  draw(target: PixelTarget, t: number, p: BlowParams) {
    if (t < 0 || t >= 400) return;
    const ramp = fitRamp(p.ramp);
    const k = p.size ?? 1;
    const seed = p.seed ?? 1;
    const [cx, cy] = [p.at.x + 0.5, p.at.y + 0.5];
    const g = p.groundY;
    if (g !== undefined && t >= 30) {
      // the ground breaks up outwards from under the blow: blades of rock, tallest in the middle
      const b = crumbling(target, seg(t, 250, 400), seed);
      for (const i of [-3, 3, -1, 1, -2, 2, 0]) {
        const age = t - 30 - Math.abs(i) * 26;
        if (age < 0) continue;
        const tall = [19, 10, 13, 6][Math.abs(i)] + randRange(-1.5, 1.5, seed, 71, i + 9);
        const h = tall * k * outBack(clamp01(age / 70), 1.5) * (1 - 0.8 * seg(age, 130, 300));
        const x = cx + i * 6.5;
        const cool = Math.min(2, Math.floor(age / 80));
        // a leaning blade of rock: straight sides, lit on the left
        inked(b, at(ramp, L.shadow), (q) => {
          for (let y = 0; y < h; y++) {
            const half = 3.1 * (1 - y / h);
            const mid = x + i * 0.16 * y;
            for (let px = -half; px <= half; px++) q.put(mid + px, g - y, at(ramp, (px < -half * 0.2 ? L.white : L.bright) - cool - (y < h * 0.35 ? 1 : 0)));
          }
        });
      }
      for (let i = 0; i < 8; i++) {
        const life = randRange(200, 340, seed, 72, i);
        const age = t - 45;
        if (age < 0 || age >= life) continue;
        const x = Math.floor(cx + (i - 3.5) * 5 * (1 + age / 500));
        const y = Math.floor(g - randRange(0.08, 0.16, seed, 73, i) * age + 0.00042 * age * age);
        if (y > g) continue;
        for (const [dx, dy] of [[0, 0], [1, 0], [0, 1]]) target.put(x + dx, y + dy, at(ramp, i % 2 ? L.dim : L.body));
      }
    }
    if (t < 230) {
      const u = outCubic(clamp01(t / 200));
      const r = (5 + 15 * u) * k;
      const b = crumbling(target, seg(t, 110, 230), seed);
      // the wave runs out round the body, open at the top: a whole ring of this size goes across the face
      const thick = 5.5 * (1 - 0.6 * u);
      if (t >= HERO_MS) {
        arcBand(b, {
          cx, cy, radius: r, from: -TAU / 4 + SHOCK_OPEN, span: TAU - 2 * SHOCK_OPEN,
          width: (v) => thick * Math.min(1, 7 * v, 7 * (1 - v)),
          paint: (q) => at(ramp, q * thick < 0.1 * r ? L.white : t < 90 ? L.hot : L.bright),
        });
      }
    }
    if (t < 140) {
      // the spike that points up at the face (6) is a short one
      const spikes = Array.from({ length: 8 }, (_, i) => ({ a: (i / 8) * TAU + 0.2, r: (i === 6 ? 10 : i % 2 ? 8 : 15) * k * (t < HERO_MS ? 0.9 : 1 - 0.6 * seg(t, 60, 140)) }));
      inked(target, at(ramp, L.dim), (b) => burst(b, cx, cy, spikes, 4.5 * k * (1 - 0.5 * seg(t, 60, 140)), (q) => at(ramp, t < HERO_MS || q < 0.5 ? L.white : L.hot)));
    }
  },
};

/**
 * The push off the body: thick, broken pieces of a ring round the ball (start angle; 0 = the way the attacker faces, negative = up),
 * each PIECE wide. None goes up across the face.
 */
const PIECES = [0.45, 1.25, 2.05, 2.85, 3.65] as const;
const PIECE = 0.62;
/** Plates of ground: distance from the slam (forward > 0), width, height of the end that is thrown up. */
const SLABS: readonly (readonly [number, number, number])[] = [
  [-9, 11, 8],
  [8, 12, 12],
  [21, 10, 8],
  [30, 8, 6],
];
/** The crack between them: distance from the slam, rows above the ground line. */
const CRACK: readonly (readonly [number, number])[] = [
  [-19, 0],
  [-13, 3],
  [-6, 0],
  [0, 4],
  [6, 0],
  [13, 4],
  [18, 1],
  [25, 4],
  [31, 0],
  [34, 2],
];
/** angle as above, speed (px/ms), which stone: high and wide, but past the face */
const FLUNG: readonly (readonly [number, number, number])[] = [
  [-2.05, 0.31, 0],
  [-1.75, 0.36, 1],
  [-1.4, 0.33, 0],
  [-1.2, 0.25, 3],
  [-2.45, 0.27, 2],
  [-1.05, 0.19, 1],
];
/** the middle of the ball behind its farthest spike (the hit point), and how far behind it comes down: it swings back under the ogre's fist */
const BALL_BACK = 11;
const SLAM_BACK = 19.5;

export const groundBreak: FxEffect<BlowParams> = {
  name: 'ground-break',
  durationMs: () => 460,
  draw(target: PixelTarget, t: number, p: BlowParams) {
    if (t < 0 || t >= 460) return;
    const ramp = fitRamp(p.ramp);
    const seed = p.seed ?? 1;
    const f = p.forward;
    const g = p.groundY;
    if (g !== undefined && t >= SLAM_MS) {
      const T = t - SLAM_MS;
      const sx = p.at.x + 0.5 - f * SLAM_BACK;
      const late = seg(t, 340, 460);
      const rim = at(ramp, L.shadow);
      // dust rolls out along the ground past both ends of the crack: thin, and low enough to leave the face free
      for (const [side, far, n] of [[1, 29, 5], [-1, 24, 4]] as const) {
        const u = outCubic(clamp01(T / 280));
        const thin = seg(T, 110, 350);
        for (let i = 0; i < n; i++) {
          const r = lerp(1.5, randRange(4, 6, seed, 81, i, side + 1), clamp01(T / 120));
          const x = sx + f * side * (5 + far * u * ((i + 1.5) / (n + 0.5)));
          const y = g - r * 0.6 - randRange(0, 5, seed, 82, i, side + 1) * u;
          dustPuff(target, x, y, r, { ground: g, thin, ramp, seed: seed + 31 * i + side });
        }
      }
      // the ground splits away from the ball, towards the target and under it
      const run = 40 * outCubic(clamp01(T / 110));
      const split = crumbling(target, late, seed + 9);
      CRACK.slice(1).forEach(([d1, y1], i) => {
        const [d0, y0] = CRACK[i];
        if (Math.max(Math.abs(d0), Math.abs(d1)) > run) return;
        line(split, sx + f * d0, g - y0 + 1, sx + f * d1, g - y1 + 1, at(ramp, L.body));
        for (const up of [0, 1]) line(split, sx + f * d0, g - y0 - up, sx + f * d1, g - y1 - up, rim);
      });
      // plates of ground with the near end thrown up: lit on top, broken and brown at the side
      SLABS.forEach(([d, w, h], i) => {
        const age = T - Math.max(0, Math.abs(d) - 8) * 2.4;
        if (age < 0) return;
        const up = h * outBack(clamp01(age / 65), 1.5) * (1 - 0.5 * seg(age, 130, 260));
        const x0 = sx + f * (d - (Math.sign(d) * w) / 2);
        inked(crumbling(target, late, seed + i), rim, (b) => {
          for (let k = 0; k < w; k++) {
            const chip = rand01(seed, 83, i, k) < 0.3 ? 1 : 0;
            const top = Math.round(up * (1 - k / w) ** 0.8 + 1.5) - chip;
            for (let y = 0; y < top; y++) b.put(x0 + f * Math.sign(d) * k, g - y, at(ramp, y >= top - 2 ? (age < 50 ? L.white : L.hot) : y >= top - 4 ? L.body : rand01(seed, 84, k >> 1, y >> 1) < 0.3 ? L.dark : L.dim));
          }
        });
      });
      FLUNG.forEach(([a, v, kind], i) => {
        const y = Math.min(Math.round(g - 4 + Math.sin(a) * v * T + 0.00116 * T * T), g - 2);
        const x = Math.round(sx + f * Math.cos(a) * v * Math.min(T, 290));
        inked(crumbling(target, late, seed + 20 + i), rim, (b) => glyph(b, x, y, STONES[kind], palette(RAMPS.iron)));
      });
    }
    if (t < 150) {
      // on the ball of the hit drawing
      const c = { x: p.at.x + 0.5 - f * BALL_BACK, y: p.at.y + 0.5 };
      const u = outCubic(clamp01((t - HERO_MS) / 110));
      if (t < HERO_MS) maceBall(target, c, f > 0 ? 0 : Math.PI, 1.35, () => at(ramp, L.white)); // one spike on the hit point
      else {
        const r = 14 + 7 * u;
        const thick = 6 * (1 - u ** 3) + 0.6;
        inked(target, at(ramp, L.dark), (b) =>
          annulus(b, c.x, c.y, r, r - thick, (d, a) => {
            const at0 = wrapAngle(f > 0 ? a : Math.PI - a);
            // the pieces drift apart: each keeps its length, so the gaps between them widen
            const on = PIECES.some((s0) => wrapAngle(at0 - s0) < PIECE * (1 - 0.35 * u));
            return on ? at(ramp, t < 65 ? (d > 0.8 ? L.white : L.hot) : d > 0.86 ? L.hot : L.bright) : 0;
          }));
      }
    }
  },
};
