/**
 * hellhound, a hound of volcanic rock that throws its whole body forward and bites. No fire comes out of it (that is abyssal_dragon and
 * fire_mage) and no teeth are drawn (werewolf).
 *
 * - maneLunge, the way of the head down to the bite: a hot line with the spikes of the mane on its back, solid and leaning backwards.
 * - crustBrand, the hit: where it bites, a crust of black rock closes over the target, in uneven plates like cooling lava, and the seams
 *   between them glow. They cool from the outside in, then the plates drop off. The plates are drawn by hand (CRUST).
 */
import type { PixelTarget } from '../../buffer';
import { at, fitRamp, L, RAMPS } from '../../color';
import { clamp01, lerp, outCubic, seg, smoothstep } from '../../ease';
import { disc, linePixels } from '../../raster';
import { randRange } from '../../rng';
import type { FxEffect } from '../../types';
import { SLASH_CONTACT_MS, SLASH_SWEEP_MS } from '../slash';
import { glyph, inked, palette, STONES } from './brush';
import { tooth } from './polygon';
import type { CutParams } from './meleeCuts';
import type { BlowParams } from './meleeHits';

const ROCK = RAMPS.basalt;

/**
 * The way of the head, forward and down (sprite px), a little bent: `sag` px in the middle. In the drawings the snout goes 14 px
 * forward and 17 down, which is steeper; that way the trail runs over the face of spellblade. This is half way to the line of the mane.
 */
const LUNGE = { x: 0.76, y: 0.65, long: 38, sag: 1 } as const;
/** The spikes of the mane along it: how far behind the bite (px) and how high. The first two are low because of the face next to them. */
const SPIKES = [
  { back: 4, high: 3 },
  { back: 10, high: 5 },
  { back: 17, high: 10 },
  { back: 24, high: 10 },
  { back: 31, high: 7 },
] as const;
const GONE_MS = SLASH_CONTACT_MS + 60;

export const maneLunge: FxEffect<CutParams> = {
  name: 'mane-lunge',
  durationMs: () => GONE_MS,
  draw(target: PixelTarget, t: number, p: CutParams) {
    if (t < 0 || t >= GONE_MS) return;
    const ramp = fitRamp(p.ramp);
    const f = p.hit.x < p.centre.x ? -1 : 1;
    const cool = t < SLASH_CONTACT_MS + 20 ? 0 : 1;
    const head = LUNGE.long * (1 - outCubic(seg(t, 0, SLASH_SWEEP_MS))); // px still to go
    const tail = lerp(LUNGE.long, 0, smoothstep(seg(t, SLASH_CONTACT_MS - 5, GONE_MS)));
    /** px behind the bite, px above the line */
    const at2 = (back: number, up: number) => {
      const bent = LUNGE.sag * Math.sin((Math.PI * back) / LUNGE.long) + up;
      return { x: p.hit.x + 0.5 - f * (LUNGE.x * back - LUNGE.y * bent), y: p.hit.y + 0.5 - LUNGE.y * back - LUNGE.x * bent };
    };
    inked(target, at(ramp, L.shadow), (b) => {
      // solid spikes that lean back, dark at the point like the mane itself
      for (const q of SPIKES) {
        if (q.back < head || q.back > tail) continue;
        const grown = q.high * Math.min(1, (q.back - head) / 6 + 0.35);
        tooth(b, at2(q.back - 3.5, 0), at2(q.back + 3.5, 0), at2(q.back + grown * 0.75, grown), (u) => at(ramp, (u < 0.25 ? L.hot : u < 0.55 ? L.bright : u < 0.8 ? L.body : L.dim) - (u < 0.8 ? cool : 0)));
      }
      const n = Math.ceil((tail - head) * 1.5);
      for (let i = 0; i <= n; i++) {
        const back = head + ((tail - head) * i) / Math.max(1, n);
        const u = back / LUNGE.long;
        const q = at2(back, 0);
        disc(b, q.x, q.y, Math.max(0.5, 2.1 * (1 - u) ** 0.7), at(ramp, (u < 0.35 ? L.white : u < 0.65 ? L.hot : L.bright) - cool));
      }
    });
  },
};

// letters: plates; #: the seams between them
const CRUST: readonly string[] = [
  '..............bbb.............',
  '.............bbbbbbbbb........',
  '.....aaa....#bbbbbbbbb##c.....',
  '....aaaaaaa##bbbbbbbb##ccc....',
  '...aaaaaaaa##bbbbbbb##ccccc...',
  '..aaaaaaaaa##bbbbbb##ccccccc..',
  '..aaaaaaaaa##bbbb###ccccccccc.',
  '.aaaaaaaaaa########ccccccccccc',
  'aaaaaaaaaa########ccccccccccc.',
  '####aaaaa###cccccccccccccccc..',
  'dd#####aa##ccccccccccccccccc..',
  '.dddd######cccccccc########...',
  '.ddddddd###ccccc######ff###...',
  '.ddddddd####ccc#####ffffffff..',
  '.ddddddd###########fffffffff..',
  '..ddddd##gg#####h###ffffffff..',
  '..ddddd##gg###hhhh##fffffffff.',
  '........#gg##hhhhhh##ffffff...',
  '........gg##hhhhhhhh##f.......',
  '.........##hhhhhhhhh#.........',
  '.........#hhhhhhhhhh..........',
  '...........hhhhhhhh...........',
  '................hh............',
];
/** The bite: the seams run together here (column, row of CRUST). */
const HEART = { x: 14, y: 10 } as const;
/** How far the crust sits towards the target's back (px): the open jaws of the hit drawing are to be seen next to it. */
const SIDE = 12;
/** The splinters fly from nearer to the bite: from SIDE they would leave the stage behind the player on a 360 px phone. */
const SPLINTERS = 5;
const REACH = 17;
const PLATES = [...'abcdfgh'].map((name, i) => {
  const cells: { x: number; y: number; level: number }[] = [];
  CRUST.forEach((row, y) => [...row].forEach((ch, x) => {
    if (ch !== name) return;
    const same = (dx: number, dy: number) => CRUST[y + dy]?.[x + dx] === name;
    // nearly black, a thin light edge at the upper left: the seams are what one sees (rock_troll has the pale slabs)
    const level = !same(0, -1) || !same(-1, 0) ? L.body : !same(0, 1) || !same(1, 0) ? L.shadow : L.dark;
    cells.push({ x: x - HEART.x, y: y - HEART.y, level });
  }));
  const n = cells.length;
  const mid = { x: cells.reduce((v, c) => v + c.x, 0) / n, y: cells.reduce((v, c) => v + c.y, 0) / n };
  return { cells, mid, far: Math.hypot(mid.x, mid.y), id: i };
});
const SEAMS = CRUST.flatMap((row, y) => [...row].flatMap((ch, x) => {
  if (ch !== '#') return [];
  const c = { x: x - HEART.x, y: y - HEART.y };
  // it lies open until the plate next to it is gone
  const near = PLATES.map((q) => Math.min(...q.cells.map((o) => Math.hypot(o.x - c.x, o.y - c.y))));
  return [{ ...c, plate: near.indexOf(Math.min(...near)) }];
}));

/** Seams that run on out of the crust: from, to (px from HEART); straight and short, each alone. */
const STUBS = [
  { from: { x: -14, y: 0 }, to: { x: -21, y: -3 } },
  { from: { x: -5, y: 7 }, to: { x: -10, y: 15 } },
  { from: { x: 10, y: -7 }, to: { x: 15, y: -11 } },
  { from: { x: 7, y: 8 }, to: { x: 12, y: 14 } },
] as const;

const HERO_MS = 30;
/** The seams have gone dark, the plates come off (the outer ones first). */
const COOL_MS = 185;
const CRUST_MS = 380;

export const crustBrand: FxEffect<BlowParams> = {
  name: 'crust-brand',
  durationMs: () => CRUST_MS,
  draw(target: PixelTarget, t: number, p: BlowParams) {
    if (t < 0 || t >= CRUST_MS) return;
    const ramp = fitRamp(p.ramp);
    const seed = p.seed ?? 1;
    const f = p.forward;
    const [ox, oy] = [p.at.x + f * SIDE, p.at.y + 1];
    // the glyph is drawn for a target that stands on the left
    const X = (x: number) => ox + (f === -1 ? x : -x);

    if (t < HERO_MS) {
      const k = t < 15 ? 0.62 : 1;
      inked(target, at(ramp, L.body), (b) => {
        for (const c of [...PLATES.flatMap((q) => q.cells), ...SEAMS]) if (Math.hypot(c.x, c.y) < REACH * k) b.put(X(c.x), oy + c.y, at(ramp, L.white));
        b.put(p.at.x, p.at.y, at(ramp, L.white));
      });
      return;
    }

    // a few splinters of rock knocked off at the bite
    for (let i = 0; i < 4; i++) {
      const life = randRange(110, 170, seed, 31, i);
      const age = t - HERO_MS;
      if (age >= life) continue;
      const a = [-2.6, -0.5, 2.6, 0.4][i] + randRange(-0.2, 0.2, seed, 32, i);
      // the two on the target's side are slower: the stage ends 37 px behind the hit (bard)
      const v = randRange(0.1, 0.16, seed, 33, i) * (i % 2 ? 1 : 0.6);
      inked(target, at(ROCK, L.shadow), (b) => glyph(b, Math.round(p.at.x + f * SPLINTERS + Math.cos(a) * (13 + v * age)), Math.round(oy + Math.sin(a) * (9 + v * age) + 0.0005 * age * age), STONES[i % STONES.length], palette(ROCK), 0.8));
    }

    // the seams run on a little past the crust while they are hot
    const run = seg(t, HERO_MS, 75);
    const back = seg(t, 105, COOL_MS);
    if (back < 1)
      inked(target, at(ROCK, L.shadow), (b) => {
        for (const s of STUBS) {
          const end = { x: lerp(s.from.x, s.to.x, run * (1 - back)), y: lerp(s.from.y, s.to.y, run * (1 - back)) };
          const px = linePixels(X(s.from.x), oy + s.from.y, X(Math.round(end.x)), Math.round(oy + end.y));
          px.forEach(([x, y], i) => {
            const c = at(ramp, (i < px.length * 0.4 ? L.hot : L.bright) - Math.round(2 * back));
            b.put(x, y, c);
            if (i < px.length * 0.5) b.put(x, y + 1, c);
          });
        }
      });

    const falls = PLATES.map((q) => Math.max(0, t - (COOL_MS + 60 * (1 - Math.min(1, q.far / 11)) + 10 * (q.id % 3))));
    inked(target, at(ROCK, L.shadow), (b) => {
      // glow under the plates, brightest where the jaws closed; it cools from the outside in. Yellow at most: white seams between the
      // black plates look like the white robe of priestess showing through
      for (const c of SEAMS) {
        const far = Math.hypot(c.x, c.y) / REACH;
        const heat = 1.25 - 0.75 * far - 1.15 * seg(t, HERO_MS + 40, COOL_MS + 70) - 0.2 * far * seg(t, HERO_MS, COOL_MS);
        if (heat <= 0.08 && falls[c.plate] > 0) continue;
        b.put(X(c.x), oy + c.y, heat > 0.92 ? at(ramp, L.hot) : heat > 0.5 ? at(ramp, L.bright) : heat > 0.27 ? at(ramp, L.body) : heat > 0.08 ? at(ramp, L.dim) : at(ROCK, L.shadow));
      }
      PLATES.forEach((q, i) => {
        const fall = falls[i];
        const u = clamp01(fall / 95);
        if (u >= 1) return;
        const [dx, dy] = [(q.mid.x / 11) * 3 * u, 0.0016 * fall * fall];
        for (const c of q.cells) {
          // a falling plate goes smaller towards its middle
          if (u > 0 && Math.hypot(c.x - q.mid.x, c.y - q.mid.y) > 7 * (1 - u) + 0.6) continue;
          b.put(X(Math.round(c.x + dx)), Math.round(oy + c.y + dy), at(ROCK, c.level));
        }
      });
    });
  },
};
