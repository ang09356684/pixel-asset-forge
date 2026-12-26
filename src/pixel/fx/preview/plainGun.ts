/**
 * A gun with nothing of its own: the plainest drawing of every phase, to see and to test what gun.ts does (muzzle, flash,
 * shot, kick) before a gunner has a look. Only for tests and preview scripts, never for the game: PLAYER_ATTACK_FX takes
 * looks that belong to one character.
 */
import type { PixelTarget } from '../buffer';
import { at, L } from '../color';
import { outCubic, seg } from '../ease';
import { disc, line, ring } from '../raster';
import { charging, writing, FIGURE_DONE, type CastLook, type CastSite } from '../effects/castLook';
import { muzzleAt, type GunShot } from '../effects/gun';
import { flightPixel } from '../effects/orb';
import type { Point } from '../types';

export type PlainShot = 'bullet' | 'bolt' | 'shell';

/** Starting points for the three gunners: how fast, how high, how hard it kicks. */
export const PLAIN_SHOTS: Record<PlainShot, GunShot> = {
  bullet: { releaseMs: 0, speed: 3, flightMs: [48, 96], lob: 0, kick: [[0, 2], [60, 1], [120, 0]] },
  bolt: { releaseMs: 0, speed: 1.1, flightMs: [120, 260], lob: 0, kick: [[0, 3], [80, 2], [140, 1], [200, 0]] },
  shell: { releaseMs: 32, speed: 0.75, flightMs: [160, 340], lob: 9, kick: [[0, 1], [32, 4], [90, 3], [140, 2], [190, 1], [240, 0]] },
};

const FLASH_MS = 72;
const SMOKE_MS = 260;
const IMPACT_MS = 260;

export function plainGun(kind: PlainShot, shot: GunShot = PLAIN_SHOTS[kind]): CastLook {
  /** four corners that close in on the target, and a bead on the muzzle */
  const sight = (b: PixelTarget, s: CastSite, u: number, lit: boolean) => {
    const c = at(s.ramp, lit ? L.white : L.bright);
    const eye = s.aim ?? s;
    const r = Math.round((s.aim ? 18 : 12) - 8 * outCubic(u));
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (let i = 0; i <= Math.round(1 + 3 * u); i++) {
      b.put(eye.x + sx * (r - i), eye.y + sy * r, c);
      b.put(eye.x + sx * r, eye.y + sy * (r - i), c);
    }
    disc(b, s.x + 0.5, s.y + 0.5, lit ? 2 : 1, at(s.ramp, lit ? L.white : L.hot));
  };
  const smoke = (b: PixelTarget, s: CastSite) => {
    const m = muzzleAt(s, shot);
    const t = (s.shotMs ?? 0) - shot.releaseMs;
    if (t < 0) return;
    if (t < FLASH_MS) {
      const r = 7 - 4 * (t / FLASH_MS);
      line(b, m.x - s.dir * 1, m.y, m.x + s.dir * Math.round(r * 1.6), m.y, at(s.ramp, L.white));
      disc(b, m.x + 0.5 + s.dir * 2, m.y + 0.5, r * 0.6, (d) => at(s.ramp, d < r * 0.3 ? L.white : L.hot));
    }
    // left in the air where the muzzle was when it fired
    const u = seg(t, 24, SMOKE_MS);
    if (u > 0 && u < 1) for (let i = 0; i < 3; i++) disc(b, s.x + s.dir * (3 + i * 4) + 0.5, s.y - Math.round(u * (5 + i * 2)) + 0.5, 3.2 * (1 - u) + 0.5, at(s.ramp, u < 0.5 ? L.body : L.dim));
  };
  const missile = (b: PixelTarget, s: CastSite, p: Point) => {
    if (kind === 'shell') return disc(b, p.x + 0.5, p.y + 0.5, 5, (d) => at(s.ramp, d > 4 ? L.dim : d > 2 ? L.bright : L.shadow));
    const [long, half] = kind === 'bolt' ? [16, 1] : [5, 0];
    for (let i = 0; i < long; i++) for (let y = -half; y <= half; y++) b.put(p.x - s.dir * i, p.y + y, at(s.ramp, i < 3 ? L.white : y ? L.body : L.hot));
  };
  const tracer = (b: PixelTarget, s: CastSite, to: Point, level: number) => {
    if (kind === 'bullet') line(b, s.x, s.y, to.x, to.y, at(s.ramp, level));
  };
  return {
    name: `plain-${kind}`,
    impactMs: IMPACT_MS,
    shot,
    unfold(b, s, t, _motion, charge) {
      sight(b, s, 0.05 + 0.95 * writing(s.windowMs, t, 0, FIGURE_DONE), charge && charging(s.windowMs, t) > 0);
    },
    release(b, s) {
      sight(b, s, 1, true);
      smoke(b, s);
    },
    flight(b, s, f, tf) {
      const p = flightPixel(f, tf);
      tracer(b, s, p, L.hot);
      missile(b, s, p);
      smoke(b, s);
    },
    missile,
    impact(b, s, p, v, t) {
      if (t < 90) tracer(b, s, p, t < 45 ? L.bright : L.dim);
      if (t < 40) missile(b, s, p);
      smoke(b, s);
      const u = t / IMPACT_MS;
      ring(b, p.x, p.y, Math.round(3 + 9 * outCubic(u)), at(s.ramp, u < 0.3 ? L.white : u < 0.6 ? L.hot : L.dim));
      if (u < 0.5) disc(b, p.x + 0.5 + Math.sign(v.x), p.y + 0.5, 4 * (1 - u), at(s.ramp, L.white));
    },
  };
}
