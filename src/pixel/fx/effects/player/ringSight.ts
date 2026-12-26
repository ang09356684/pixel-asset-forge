/**
 * sniper: a round sight turns in on the target, pale while it is still looking; in the charge it goes red and its marks white:
 * locked. The shot is one thin straight line, there at once and gone at once. It goes in at the front and out at the back,
 * the ring flies apart into its four quarters and a small hole is left.
 *
 * The sight stands on the TARGET (aimedAt; in tests without one, on the muzzle). On the rifle there is only a glint, then a
 * small cross of flame and a thread of smoke.
 */
import type { PixelTarget } from '../../buffer';
import { at, L, RAMPS } from '../../color';
import { TAU, clamp01, lerp, outCubic, outQuad, seg } from '../../ease';
import { arcBand, disc, line, linePixels, sparkle } from '../../raster';
import { FREE_BEHIND } from '../../geometry';
import { randRange } from '../../rng';
import type { Point } from '../../types';
import { charging, writing, FIGURE_DONE, type CastLook, type CastSite } from '../castLook';
import { aimedAt, landedAt, muzzleAt, onAim, type GunShot } from '../gun';
import { flightPixel } from '../orb';
import { crumbling, facing, inked, stroke } from '../enemy/brush';

const SMOKE = RAMPS.steam;
export const RIFLE_IMPACT_MS = 320;
/** a bullet: no time to see it go, a light kick */
export const RIFLE: GunShot = { releaseMs: 0, speed: 3, flightMs: [48, 96], lob: 0, kick: [[0, 2], [60, 1], [120, 0]] };

/** Everything on the rifle is drawn for one that points right; mirrored about pixel column x for one that points left. */
const own = (target: PixelTarget, x: number, dir: 1 | -1): PixelTarget => facing(target, x, dir === 1 ? -1 : 1);

// ─── the sight ──────────────────────────────────────────────────────────────

/** radius of the ring when it starts to turn in and when it has found its target; the marks reach 3 px out and 4 px in */
const WIDE = 18;
const LOCKED = 9;

/**
 * Four arcs with a mark across each gap, centred on pixel c. found 0..1: turning in and closing. open 0..1: after the shot the
 * four arcs fly apart, without their marks (with them they are four plus signs).
 */
function sight(target: PixelTarget, s: CastSite, c: Point, o: { found: number; locked: boolean; open?: number }): void {
  const { found, locked, open = 0 } = o;
  const e = outCubic(found);
  const r = lerp(WIDE, LOCKED, e);
  const turn = ((1 - e) * TAU) / 5;
  const span = clamp01(0.62 + 0.38 * found);
  inked(target, at(s.ramp, L.shadow), (b) => {
    for (let q = 0; q < 4; q++) {
      const a = turn + (q * TAU) / 4;
      // whole, an arc is centred on its mark; loose, it goes out along its own middle
      const mid = a + (open > 0 ? TAU / 8 : 0);
      const [cx, cy] = [c.x + 0.5 + Math.cos(mid) * 10 * open, c.y + 0.5 + Math.sin(mid) * 10 * open];
      const half = (TAU / 8 - 0.12) * span * (1 - 0.5 * open);
      arcBand(b, { cx, cy, radius: r + 0.5, from: mid - half, span: 2 * half, width: () => (locked ? 2.2 : 1.7), paint: () => at(s.ramp, locked || open > 0 ? L.body : L.hot) });
      if (open > 0) continue;
      const [ux, uy] = [Math.cos(a), Math.sin(a)];
      stroke(b, [{ x: cx + ux * (r + 3), y: cy + uy * (r + 3) }, { x: cx + ux * (r + 3 - 7 * found), y: cy + uy * (r + 3 - 7 * found) }], 0.75, () => at(s.ramp, L.white));
    }
    if (found > 0.6 && open === 0) for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) b.put(c.x + x, c.y + y, at(s.ramp, locked ? L.white : L.bright));
  });
}

// ─── the shot ───────────────────────────────────────────────────────────────

/** A cross of flame that stays on the barrel while it kicks, and a thread of smoke left where the muzzle was. */
function flash(target: PixelTarget, s: CastSite): void {
  const t = s.shotMs ?? -1;
  if (t < 0) return;
  const m = muzzleAt(s, RIFLE);
  const b = own(target, m.x, s.dir);
  if (t < 64) {
    const k = 1 - 0.6 * (t / 64);
    const x = m.x + 2;
    for (const [dx, dy, l] of [[1, 0, 8], [0, 1, 6], [0, -1, 6], [-1, 0, 2]]) {
      for (let i = 1; i <= Math.round(l * k); i++) b.put(x + dx * i, m.y + dy * i, at(s.ramp, i < l * k * 0.6 ? L.white : L.hot));
    }
    for (const [dx, dy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      for (let i = 1; i <= Math.round(3 * k); i++) b.put(x + dx * i, m.y + dy * i, at(s.ramp, i < 2 ? L.white : L.bright));
    }
    disc(b, x + 0.5, m.y + 0.5, 1.6, at(s.ramp, L.white));
  }
  // three small puffs one above the other (a thin bent line is a sign of arithmetic: < or 7)
  for (let i = 0; i < 3; i++) {
    const u = seg(t, 48 + i * 22, 250 + i * 35);
    if (u <= 0 || u >= 1) continue;
    const [x, y] = [s.x + s.dir * (3 + 1.5 * Math.sin(i * 2 + u * 3)), s.y - 2 - 7 * outQuad(u) - 2.5 * i];
    disc(crumbling(target, seg(u, 0.3, 1), s.seed + i), x + 0.5, y + 0.5, lerp(1, 3, outQuad(u)), (_d, _px, py) => at(SMOKE, py < y ? L.hot : L.body));
  }
}

const TRACER_MS = 170;
/** The way of the bullet from a to z, `age` ms after it was there: white with a red rim, then one thin line, then broken. */
function tracer(b: PixelTarget, s: CastSite, a: Point, z: Point, age: number): void {
  if (age > TRACER_MS) return;
  linePixels(a.x, a.y, z.x, z.y).forEach(([x, y], i) => {
    if (age < 50) {
      b.put(x, y - 1, at(s.ramp, L.body));
      b.put(x, y + 1, at(s.ramp, L.body));
      b.put(x, y, at(s.ramp, L.white));
    } else if (age < 100) b.put(x, y, at(s.ramp, L.hot));
    else if ((i + Math.floor(age / 25)) % 7 < lerp(5, 1, seg(age, 100, TRACER_MS))) b.put(x, y, at(s.ramp, L.bright));
  });
}

/** The bullet lies along its way, however steep that is. */
function bullet(target: PixelTarget, s: CastSite, p: Point): void {
  const b = own(target, p.x, s.dir);
  const slope = (p.y - s.y) / Math.max(1, Math.abs(p.x - s.x));
  for (let i = 0; i < 11; i++) {
    const y = Math.round(p.y + slope * (2 - i));
    b.put(p.x + 2 - i, y, at(s.ramp, L.white));
    if (i > 0 && i < 7) for (const d of [-1, 1]) b.put(p.x + 2 - i, y + d, at(s.ramp, L.hot));
  }
}

export const ringSight: CastLook = {
  name: 'ring-sight',
  impactMs: RIFLE_IMPACT_MS,
  shot: RIFLE,
  otherRamps: [SMOKE],

  unfold(b, s, t, _motionMs, charge) {
    const found = writing(s.windowMs, t, 0, FIGURE_DONE);
    const locked = charge && charging(s.windowMs, t) > 0;
    sight(b, s, aimedAt(s), { found, locked });
    if (found > 0.5) sparkle(b, s.x, s.y, locked ? 3 : 2, at(s.ramp, L.white), at(s.ramp, L.hot), at(s.ramp, L.bright));
  },

  release(b, s) {
    sight(b, s, aimedAt(s), { found: 1, locked: true });
  },

  flight(b, s, f, tFlight) {
    sight(b, s, aimedAt(s), { found: 1, locked: true });
    // on the very frame of the hit there is only the flash
    if (tFlight >= 16) {
      const p = onAim(s, flightPixel(f, tFlight));
      tracer(b, s, s, p, tFlight);
      bullet(b, s, p);
    }
    flash(b, s);
  },

  missile: (b, s, p) => bullet(b, s, onAim(s, p)),

  impact(b, s, chest, _v, t) {
    const p = landedAt(s, chest);
    const len = Math.hypot(p.x - s.x, p.y - s.y) || 1;
    const n = { x: (p.x - s.x) / len, y: (p.y - s.y) / len };
    // straight through: the line goes on behind the target, and sparks come out of the back only
    const out = FREE_BEHIND.enemy * outCubic(seg(t, 0, 60));
    tracer(b, s, s, { x: Math.round(p.x + n.x * out), y: Math.round(p.y + n.y * out) }, t + 20);
    const ahead = Math.atan2(n.y, n.x);
    for (let i = 0; i < 9; i++) {
      const life = randRange(130, 260, s.seed, 5, i);
      if (t < 25 || t > life) continue;
      const a = ahead + randRange(-0.55, 0.55, s.seed, 6, i);
      const d = 4 + randRange(0.75, 1, s.seed, 7, i) * Math.min(30, FREE_BEHIND.enemy / Math.abs(Math.cos(a)) - 6) * outQuad(t / life);
      const l = 7 * (1 - t / life) + 1;
      line(b, p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, p.x + Math.cos(a) * (d + l), p.y + Math.sin(a) * (d + l), (u) => at(s.ramp, u > 0.6 ? L.white : i % 3 ? L.bright : L.hot));
    }
    sight(crumbling(b, seg(t, 190, RIFLE_IMPACT_MS), s.seed), s, p, { found: 1, locked: t < 45, open: outCubic(seg(t, 45, 300)) });
    if (t < 200) {
      disc(b, p.x + 0.5, p.y + 0.5, t < 40 ? 4.6 : 3.4, at(s.ramp, L.white));
      if (t >= 40) disc(b, p.x + 0.5, p.y + 0.5, 1.9, at(s.ramp, L.shadow));
    }
    flash(b, s);
  },
};
