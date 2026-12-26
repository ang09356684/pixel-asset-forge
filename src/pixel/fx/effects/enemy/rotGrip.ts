/**
 * zombie, unarmed: both hands go out, seize and drag down. rotDrops: no arc and no trail, only lumps of rot that fly off the two
 * hands. rotPrint: the print of one big rotten hand is left on the target; it slides down and leaves the tracks of its five fingers.
 */
import type { PixelTarget } from '../../buffer';
import { at, fitRamp, L } from '../../color';
import { lerp, seg, smoothstep } from '../../ease';
import { disc } from '../../raster';
import { rand01, randRange } from '../../rng';
import type { FxEffect } from '../../types';
import { SLASH_CONTACT_MS } from '../slash';
import { crumbling, glyph, inked, palette } from './brush';
import type { CutParams } from './meleeCuts';
import type { BlowParams } from './meleeHits';

const DROPS_MS = 330;
/** lumps of rot: where they leave the hands (px from the contact, towards him and down), speed (px/ms, forward and up), radius */
const LUMPS = [
  [17, 3, 0.28, 0.05, 2.4],
  [20, 9, 0.12, 0.15, 2.1],
  [15, 1, 0.07, 0.19, 1.6],
  [22, 6, 0.2, 0.2, 1.6],
  [18, 12, 0.02, 0.08, 2],
  [24, 10, 0.05, 0.14, 1.4],
] as const;

/** Nothing but a few lumps of rot that come off the two hands as they shoot forward, and fall. */
export const rotDrops: FxEffect<CutParams> = {
  name: 'rot-drops',
  durationMs: () => DROPS_MS,
  draw(target: PixelTarget, t: number, p: CutParams) {
    if (t < 0 || t >= DROPS_MS) return;
    const ramp = fitRamp(p.ramp);
    const seed = p.seed ?? 1;
    const k = (p.width ?? 10) / 10;
    const fwd = p.dir > 0 ? 1 : -1;
    LUMPS.forEach(([away, down, fast, up, size], i) => {
      const life = DROPS_MS - 24 * i;
      const ms = t - (i ? 6 + 7 * i : 0);
      if (ms < 0 || t >= life) return;
      // the first one stays where it hits: it is part of the print
      if (!i && t > SLASH_CONTACT_MS + 20) return;
      const v = fast * randRange(0.92, 1.08, seed, i, 51);
      const at0 = (m: number) => ({ x: p.hit.x + 0.5 + fwd * (v * m - away) * k, y: p.hit.y + 0.5 + (down - up * m + 0.0009 * m * m) * k });
      const [q, was] = [at0(ms), at0(Math.max(0, ms - 9))];
      const rad = size * k * (t > life - 50 ? 0.6 : 1);
      inked(target, at(ramp, L.shadow), (b) => {
        disc(b, was.x, was.y, rad * 0.6, at(ramp, L.bright));
        disc(b, q.x, q.y, rad, (_q, px, py) => at(ramp, py + 0.5 < q.y ? (px + 0.5 < q.x ? L.white : L.hot) : L.bright));
      });
    });
  },
};

/** the print: long bony fingers, a thumb, a palm with two dark creases. Row 0 is up. */
const HAND = [
  '...........44...........',
  '...........54...........',
  '....44.....54.....44....',
  '....54.....54.....54....',
  '....554....54....554....',
  '.....54....54....54...44',
  '.....54....54....54...54',
  '.....554...54...554..554',
  '......54...54...54...54.',
  '......54...54...54..554.',
  '......554..54..554..54..',
  '.......54.4554.54..554..',
  '44.....5545555455.554...',
  '554....55555555555554...',
  '.554...5511555115555....',
  '..554.55551115551155....',
  '...5555555551115555.....',
  '....5551155555555554....',
  '.....55511155555554.....',
  '......555555555544......',
  '.......4445555444.......',
];
/** the column of every fingertip in the print, and the row it begins in */
const TIPS = [[0, 12], [4, 2], [11, 0], [18, 2], [22, 5]] as const;
const PRINT_MS = 390;

export const rotPrint: FxEffect<BlowParams> = {
  name: 'rot-print',
  durationMs: () => PRINT_MS,
  draw(target: PixelTarget, t: number, p: BlowParams) {
    if (t < 0 || t >= PRINT_MS) return;
    const ramp = fitRamp(p.ramp);
    const seed = p.seed ?? 1;
    const k = p.size ?? 1;
    const [w, h] = [HAND[0].length, HAND.length];
    const cool = t < 250 ? 0 : 1;
    const colours = palette(ramp);
    const seen = Object.fromEntries(Object.keys(colours).map((c) => [c, t < 26 ? at(ramp, L.white) : c === '1' ? at(ramp, L.dark) : at(ramp, Math.max(L.dim, Number(c) - cool))]));
    const x = p.at.x; // the middle finger is on the point of contact
    const y0 = p.at.y + Math.round(2 * k);
    const slide = Math.round(17 * k * smoothstep(seg(t, 96, 235)));
    const y = Math.min(y0 + slide, (p.groundY ?? Infinity) - Math.ceil((h * k) / 2) - 2);
    const b = crumbling(target, seg(t, 275, PRINT_MS), seed);
    inked(b, at(ramp, L.shadow), (q) => {
      // the tracks: from where each fingertip was to where it is now, worn thin at the top
      if (slide > 1) {
        TIPS.forEach(([col, row], i) => {
          const fx = x + Math.round((col - (w >> 1)) * k);
          const top = y0 + Math.round((row - (h >> 1)) * k);
          const now = y + Math.round((row - (h >> 1)) * k);
          const wear = 0.55 * seg(t, 170, 330) * (0.6 + 0.8 * rand01(seed, i, 21));
          for (let r = Math.round(lerp(top, now, wear)); r <= now; r++) {
            if (rand01(seed, i, r, 22) < 0.14) continue;
            q.put(fx, r, at(ramp, L.bright));
            if (r > lerp(top, now, 0.4)) q.put(fx + 1, r, at(ramp, L.body - cool));
          }
        });
      }
      glyph(q, x, y, HAND, seen, k * (t < 26 ? 1.12 : 1));
    });
  },
};
