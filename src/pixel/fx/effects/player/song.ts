/**
 * bard: a song. Notes rise from the lute while a ribbon of music paper (five staff lines) curls around its head into an
 * open spiral, and a treble clef is written into the middle; no runes, no star, no closed ring. The clef flies as a green
 * orb with a gold rim, trailing wavy staff lines and notes that bob behind it; it lands as notes flying apart.
 *
 * Notes and clefs are writing: they are never mirrored. For a caster facing left only their places are.
 */
import type { PixelTarget } from '../../buffer';
import { at, L, RAMPS, type Packed, type Ramp } from '../../color';
import { clamp01, inQuad, lerp, outQuad, seg, wrapAngle } from '../../ease';
import { checker, disc, dither } from '../../raster';
import type { Point } from '../../types';
import { charging, writing, FIGURE_DONE, type CastLook, type CastSite } from '../castLook';
import { HERO_FRACTION } from '../magicCircle';
import type { FlightPath } from '../orb';
import { crumbling, inked, trailPoint, whiteSmear } from '../enemy/brush';

const GOLD: Ramp = RAMPS.holy;
export const SONG_IMPACT_MS = 420;
/** the notes bob one pixel up and down at this pace */
const BEAT_MS = 110;

// ─── writing ────────────────────────────────────────────────────────────────
// '#' = the stroke, '+' = its lit side, '-' = its shaded side

const CLEF = [
  '....+#...',
  '...+#-#..',
  '...#..#..',
  '...#..#..',
  '...#.-#..',
  '...+-#...',
  '...##....',
  '..##.....',
  '.+##.....',
  '+#.#.....',
  '+#.###-..',
  '+-+#.-#-.',
  '+#+#..#-.',
  '.#-#..#..',
  '..##-#-..',
  '....#....',
  '....#....',
  '.+#.#....',
  '.##.-....',
  '..#-.....',
];
const NOTE = [
  '...+...',
  '...##..',
  '...#-#.',
  '...#.-#',
  '...#..#',
  '...#.-.',
  '.+##...',
  '+###...',
  '####...',
  '.#-....',
];
const PAIR = [
  '...+#####',
  '...######',
  '...#....#',
  '...#....#',
  '...#....#',
  '...#....#',
  '.+##.+###',
  '+#####+##',
  '####.####',
  '.#-...#-.',
];
type Sign = readonly string[];

/** A sign centred on pixel p; `white` is the flash; upTo 0..1 writes only its lower part (it grows upwards). */
function sign(target: PixelTarget, rows: Sign, p: Point, ramp: Ramp, white = false, upTo = 1): void {
  const ink: Record<string, Packed> = { '#': at(ramp, white ? L.white : L.hot), '+': at(ramp, L.white), '-': at(ramp, white ? L.white : L.bright) };
  const w = rows[0].length;
  const h = rows.length;
  for (let j = Math.ceil(h * (1 - upTo)); j < h; j++) for (let i = 0; i < w; i++) if (rows[j][i] !== '.') target.put(p.x - (w >> 1) + i, p.y - (h >> 1) + j, ink[rows[j][i]]);
}

// ─── the ribbon ─────────────────────────────────────────────────────────────

/** from below the lute's head, under it, up in front of it and back over it; the gap faces the player's face */
const ROOT = 2.5;
const SWEEP = 4.75;

/** The spiral ribbon: v 0 at the lute … 1 at its free end. `size` winds it up, `turn` rotates it. */
function ribbon(target: PixelTarget, s: CastSite, o: { grown: number; size?: number; turn?: number; motionMs: number; glint?: number; drop?: number }): void {
  const { grown, size = 1, turn = 0, motionMs, glint = -1, drop = 0 } = o;
  if (grown <= 0) return;
  const R = s.radius * size;
  const green = s.ramp;
  const band = at(green, L.dark);
  for (let y = s.y - s.radius - 1; y <= s.y + s.radius + 1; y++) {
    for (let x = s.x - s.radius - 1; x <= s.x + s.radius + 1; x++) {
      const dx = (x - s.x) * s.dir;
      const dy = y - s.y;
      const v = wrapAngle(ROOT + turn - Math.atan2(dy, dx)) / SWEEP;
      if (v > grown) continue;
      // narrow where it leaves the lute, widest in front, a narrow curl at the end
      const w = 0.23 * R * Math.min(1, 0.25 + v * 2.6, 0.2 + (1 - v) * 3.2) * Math.min(1, 0.35 + (grown - v) * 5);
      const mid = R * (0.86 - 0.12 * Math.sin(Math.PI * clamp01(v))) - w * 0.35 + 0.7 * Math.sin(v * 9 - motionMs / 70);
      const d = Math.hypot(dx, dy) - mid;
      if (Math.abs(d) > w + 0.5) continue;
      const gap = w / 2;
      const lanes = gap >= 1.7 ? gap : gap >= 0.85 ? w : Infinity;
      const near = lanes === Infinity ? 0 : Math.round(d / lanes) * lanes;
      const onLine = Math.abs(d - near) <= 0.5;
      const lit = Math.abs(v - glint) < 0.07;
      target.put(x, y, onLine ? at(green, (lit ? L.white : grown - v < 0.06 && grown < 1 ? L.white : L.hot) - drop) : lit ? at(green, L.body) : band);
    }
  }
}

/** The first note flies furthest, so none overtakes another. Where they rest: angle on the ribbon (screen, dir = 1), distance (of the radius), sign, colour, and when they fly there. */
const NOTES = [
  { a: -0.78, r: 0.86, rows: NOTE, gold: false, from: 0, to: 0.62 },
  { a: 0.08, r: 0.84, rows: NOTE, gold: true, from: 0.2, to: 0.76 },
  { a: 0.93, r: 0.9, rows: PAIR, gold: true, from: 0.42, to: FIGURE_DONE },
] as const;

function notes(target: PixelTarget, s: CastSite, grown: (i: number) => number, motionMs: number, white = false): void {
  NOTES.forEach((n, i) => {
    const g = grown(i);
    if (g <= 0) return;
    // out of the lute's neck in a rising curve
    const e = outQuad(g);
    const a = lerp(2.2, n.a, e);
    const r = s.radius * lerp(0.35, n.r, e);
    const bob = Math.floor(motionMs / BEAT_MS + i) % 2;
    const p = { x: s.x + s.dir * Math.round(Math.cos(a) * r), y: s.y + Math.round(Math.sin(a) * r) - (g >= 1 ? bob : 0) };
    // two dark pixels round each: they lie on the ribbon, whose lines would run into them
    const ramp = n.gold ? GOLD : s.ramp;
    inked(target, at(s.ramp, L.shadow), (o) => inked(o, at(ramp, L.shadow), (t) => sign(t, n.rows, p, ramp, white)));
  });
}

// ─── the missile ────────────────────────────────────────────────────────────

/** Green orb with a gold rim, the clef on it. size 0..1 grows the orb, the clef keeps its size. */
function orb(target: PixelTarget, s: CastSite, p: Point, t: number, size: number, clef = 1): void {
  const r = 7 * size;
  const cx = p.x + 0.5;
  const cy = p.y + 0.5;
  if (r >= 1) {
    disc(target, cx, cy, r + 1.6, at(s.ramp, L.shadow));
    disc(target, cx, cy, r + 0.7, at(GOLD, Math.floor(t / 50) % 2 ? L.bright : L.hot));
    disc(target, cx, cy, r - 0.5, at(s.ramp, L.dim));
    disc(target, cx - r * 0.2, cy - r * 0.2, r * 0.62, at(s.ramp, L.body));
  }
  inked(target, at(s.ramp, L.shadow), (b) => sign(b, CLEF, p, GOLD, false, clef));
}

/** Wavy staff lines behind the missile, closing in on each other towards the end, and the notes that bob along behind. */
function wake(target: PixelTarget, s: CastSite, f: FlightPath, tf: number): void {
  const LONG = 110;
  const seen = new Set<string>();
  for (let back = Math.min(LONG, tf); back >= 12; back -= 1) {
    const p = trailPoint(f, tf, back);
    if (!p) continue;
    const u = back / LONG;
    for (let k = -2; k <= 2; k++) {
      const y = p.y + Math.round(k * 2.6 * (1 - 0.55 * u) + 2.2 * u * Math.sin(back / 13 + tf / 45) + 0.6);
      const key = `${p.x},${k}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (u > 0.72 && !checker(p.x, y, k)) continue;
      target.put(p.x, y, k % 2 === 0 ? at(s.ramp, u < 0.45 ? L.hot : L.bright) : at(GOLD, u < 0.45 ? L.bright : L.body));
    }
  }
  const tail = [
    { back: 58, side: -8, rows: NOTE, gold: true },
    { back: 92, side: 7, rows: NOTE, gold: false },
    { back: 128, side: -5, rows: PAIR, gold: true },
  ] as const;
  tail.forEach((n, i) => {
    const p = trailPoint(f, tf, n.back);
    if (!p) return;
    const q = { x: p.x, y: p.y + n.side + Math.round(2 * Math.sin(tf / 48 + i * 2.1)) };
    inked(target, at(n.gold ? GOLD : s.ramp, L.shadow), (t) => sign(t, n.rows, q, n.gold ? GOLD : s.ramp));
  });
}

// ─── the hit ────────────────────────────────────────────────────────────────

/** Notes thrown out by the hit: direction (dir = 1), reach, sign, colour. None goes straight up: that is the enemy's face.
 *  Behind the target only as far as FREE_BEHIND (geometry.ts), and a note is 8 wide. */
const THROWN = [
  { a: -2.7, r: 21, rows: NOTE, gold: true },
  { a: -2.05, r: 22, rows: PAIR, gold: false },
  { a: -0.55, r: 21, rows: NOTE, gold: true },
  { a: 0.22, r: 18, rows: NOTE, gold: false },
  { a: 1.05, r: 20, rows: PAIR, gold: true },
  { a: 2.35, r: 20, rows: NOTE, gold: false },
] as const;

/** While it is written the clef stands in front of and above the lute's head, so the head stays visible. */
const CLEF_AT = { x: 2, y: -4 };
const clefAt = (s: CastSite, k: number): Point => ({ x: s.x + s.dir * Math.round(CLEF_AT.x * (1 - k)), y: s.y + Math.round(CLEF_AT.y * (1 - k)) });

export const song: CastLook = {
  name: 'song',
  impactMs: SONG_IMPACT_MS,
  otherRamps: [GOLD],

  unfold(target, s, t, motionMs, charge) {
    const c = charge ? charging(s.windowMs, t) : 0;
    ribbon(target, s, { grown: writing(s.windowMs, t, 0, 0.8), motionMs, glint: c > 0 ? 1 - c * 1.1 : -1 });
    const clef = writing(s.windowMs, t, 0.3, FIGURE_DONE);
    if (clef > 0) orb(target, s, clefAt(s, c), t, c * 0.55, clef);
    notes(target, s, (i) => writing(s.windowMs, t, NOTES[i].from, NOTES[i].to) || (t >= 0 && i === 0 ? 0.01 : 0), motionMs);
  },

  release(target, s, u, motionMs) {
    if (u < HERO_FRACTION) {
      ribbon(target, s, { grown: 1, motionMs, glint: 0.5 });
      notes(target, s, () => 1, motionMs, true);
      orb(target, s, s, 0, 0.6);
      return;
    }
    const k = seg(u, HERO_FRACTION, 1);
    ribbon(target, s, { grown: 1, size: 1 - 0.8 * inQuad(k), turn: -2.4 * k, motionMs });
    // they fade where they are: pulled in with the ribbon they would run into the clef
    if (k < 0.6) notes(crumbling(target, k / 0.6, s.seed), s, () => 1, motionMs);
    orb(target, s, s, u * 96, 0.6 + 0.4 * k);
  },

  flight(target, s, f, tf) {
    wake(target, s, f, tf);
    orb(target, s, trailPoint(f, tf, 0)!, tf, 1);
  },

  missile(target, s, p, tf) {
    orb(target, s, p, tf, 1);
  },

  impact(target, s, p, velocity, t) {
    const flash = seg(t, 0, 120);
    if (flash < 1) {
      const r = lerp(12, 5, flash);
      disc(target, p.x + 0.5, p.y + 0.5, r, (d, x, y) => (flash > 0.45 && !dither(x, y, 1.45 - flash) ? 0 : d > 0.74 ? at(GOLD, L.bright) : at(s.ramp, L.white)));
    }
    // thrown up and outwards, falling at the end; each hangs in the air a little shorter than the next
    if (t >= 20) THROWN.forEach((n, i) => {
      const u = seg(t, 0, SONG_IMPACT_MS);
      const r = lerp(6, n.r, outQuad(u));
      const q = { x: p.x + Math.round(Math.cos(n.a) * r) * s.dir, y: p.y + Math.round(Math.sin(n.a) * r - 9 * u * (1 - u) + 5 * u * u) };
      const ramp = n.gold ? GOLD : s.ramp;
      const gone = seg(t, 250 + i * 12, SONG_IMPACT_MS - 10);
      if (gone < 1) inked(gone > 0 ? crumbling(target, gone, s.seed + i) : target, at(ramp, L.shadow), (b) => sign(b, n.rows, q, ramp));
    });
    if (t < 20) whiteSmear(target, s.ramp, p, velocity, 6, (b, q) => orb(b, s, q, 0, 1));
  },
};
