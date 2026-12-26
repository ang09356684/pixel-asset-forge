/**
 * BladeWave: the crescent a sword swing throws ("sword energy"). One controller on one clock, like SpellCast but
 * without a circle: created on the sprite's `hit` drawing, it is already there at the blade tip.
 *
 *   hit ──flight (the crescent, convex side forward, dark echoes behind it)──▶ impact (white crescent, sparks, shatter)
 *
 *  - The path, the path pixel and the hit spark are the shared ones (orb.ts FlightPath, hitSpark.ts); only the
 *    crescent itself is drawn here. It flies at a constant speed.
 *  - `position` is the middle of the crescent's leading edge: it starts on the blade tip and ends on the target, so
 *    the first impact frame is the first one where the edge has reached the body.
 *  - `dispel()` (the attacker died or was replaced) breaks the crescent up where it is; it never lands then.
 *
 * draw(buf, now) is a pure function of (now − startMs, the options, the recorded cancel time).
 */
import { masked, type PixelTarget } from '../buffer';
import { at, fitRamp, L, type Ramp } from '../color';
import { clamp01, outCubic, seg } from '../ease';
import { arcBand, checker, dither } from '../raster';
import { noise2, randRange } from '../rng';
import { phaseAt, sequence, type Phase } from '../timeline';
import { pointAt, snap, type FxDrawable, type Point, type PointSource } from '../types';
import { hitSpark, HIT_SPARK_MS } from './hitSpark';
import { flightPixel, type FlightPath } from './orb';

/** The crescent snaps to full size this long after it leaves the blade. */
export const WAVE_GROW_MS = 50;
/** White crescent at the start of the impact: two frames at 60 fps (the hit spark's own white frames). */
const WAVE_HERO_MS = 30;
/** The crescent is eaten away by noise until this long after the impact. */
const WAVE_SHATTER_MS = 150;
export const WAVE_FIZZLE_MS = 160;

/** Half the opening angle of the crescent (radians): its height is 2·sin(this)·(arc radius). */
const HALF_ANGLE = 1.12;

export interface BladeWaveOptions {
  /** clock time (ms) of the hit drawing — the same clock the sprite runs on */
  startMs: number;
  /** the blade tip in layer sprite px (where the leading edge starts) */
  from: Point;
  /** where the leading edge lands; a function gets ms since the flight began (moving target) */
  target: PointSource;
  flightMs: number;
  /** which way it flies on screen: 1 = right, −1 = left */
  dir: 1 | -1;
  /** half the height of the full crescent, sprite px */
  halfHeight: number;
  ramp: Ramp;
  seed?: number;
  id?: string;
}

export type WavePhase = 'pending' | 'flight' | 'impact' | 'fizzle' | 'done';

export interface BladeWaveState {
  phase: WavePhase;
  local: number;
  u: number;
  /** middle of the leading edge (layer px) while something is drawn */
  position: Point | null;
}

let nextId = 1;

/** One crescent: the outer (leading) edge passes through pixel `p`, convex towards `dir`. */
function crescent(
  target: PixelTarget,
  p: Point,
  dir: 1 | -1,
  half: number,
  width: number,
  paint: (q: number, v: number) => number,
): void {
  if (half < 1) return;
  const radius = half / Math.sin(HALF_ANGLE);
  arcBand(target, {
    cx: p.x + 0.5 - dir * (radius - 0.5),
    cy: p.y + 0.5,
    radius,
    from: (dir === 1 ? 0 : Math.PI) - HALF_ANGLE,
    span: 2 * HALF_ANGLE,
    // thick in the middle, one-pixel horns
    width: (v) => Math.max(1.05, width * Math.pow(Math.sin(Math.PI * v), 0.8)),
    paint,
  });
}

export class BladeWave implements FxDrawable {
  readonly id: string;
  readonly startMs: number;
  readonly dir: 1 | -1;
  readonly halfHeight: number;
  readonly ramp: Ramp;
  readonly seed: number;
  private readonly flight: FlightPath;
  private readonly phases: Phase<'flight' | 'impact'>[];
  private cancelled: { at: number; position: Point } | null = null;

  constructor(o: BladeWaveOptions) {
    this.id = o.id ?? `wave-${nextId++}`;
    this.startMs = o.startMs;
    this.dir = o.dir;
    this.halfHeight = o.halfHeight;
    this.ramp = fitRamp(o.ramp);
    this.seed = o.seed ?? 1;
    const durationMs = Math.max(1, o.flightMs);
    this.flight = {
      from: snap(o.from),
      to: (tf) => snap(pointAt(o.target, tf)),
      durationMs,
      arc: 0,
      path: () => ({ x: 0, y: 0 }), // both ends are pinned onto from / to: a straight line at constant speed
    };
    this.phases = sequence([{ name: 'flight', ms: durationMs }, { name: 'impact', ms: HIT_SPARK_MS }], o.startMs);
  }

  /** When the leading edge reaches the target; null once it was cancelled in flight (it never lands). */
  get impactAtMs(): number | null {
    return this.cancelled ? null : this.phases[1].start;
  }

  /** The attacker is gone: break up in place. Ignored once it has landed. */
  dispel(nowMs: number): void {
    if (this.cancelled || nowMs >= this.phases[1].start) return;
    this.cancelled = { at: nowMs, position: flightPixel(this.flight, Math.max(0, nowMs - this.startMs)) };
  }

  stateAt(nowMs: number): BladeWaveState {
    if (nowMs < this.startMs) return { phase: 'pending', local: 0, u: 0, position: null };
    const c = this.cancelled;
    if (c && nowMs >= c.at) {
      const local = nowMs - c.at;
      if (local >= WAVE_FIZZLE_MS) return { phase: 'done', local: 0, u: 1, position: null };
      return { phase: 'fizzle', local, u: local / WAVE_FIZZLE_MS, position: c.position };
    }
    const hit = phaseAt(this.phases, nowMs);
    if (!hit) return { phase: 'done', local: 0, u: 1, position: null };
    const tf = hit.phase.name === 'flight' ? hit.local : this.flight.durationMs;
    return { phase: hit.phase.name, local: hit.local, u: hit.u, position: flightPixel(this.flight, tf) };
  }

  isDone(nowMs: number): boolean {
    return this.stateAt(nowMs).phase === 'done';
  }

  draw(buf: PixelTarget, nowMs: number): void {
    const s = this.stateAt(nowMs);
    if (!s.position) return;
    if (s.phase === 'flight') this.drawFlight(buf, s.position, s.local);
    else if (s.phase === 'fizzle') this.drawBroken(buf, s.position, s.u, 0);
    else {
      const { position, local } = s;
      if (local < WAVE_HERO_MS) crescent(buf, position, this.dir, this.halfHeight, this.width, () => at(this.ramp, L.white));
      else if (local < WAVE_SHATTER_MS) this.drawBroken(buf, position, seg(local, WAVE_HERO_MS, WAVE_SHATTER_MS), 1);
      hitSpark.draw(buf, local, { at: position, angle: this.dir === 1 ? 0 : Math.PI, size: 1.2, ramp: this.ramp, seed: this.seed });
    }
  }

  private get width(): number {
    return Math.max(4, this.halfHeight * 0.42);
  }

  /** Bright 1-pixel rim, red body, dark inner edge; `drop` darkens the whole thing. */
  private body(q: number, drop: number): number {
    const level = q < 0.16 ? L.white : q < 0.34 ? L.hot : q < 0.56 ? L.bright : q < 0.8 ? L.body : L.dim;
    return at(this.ramp, Math.max(L.dark, level - drop));
  }

  private drawFlight(buf: PixelTarget, p: Point, t: number): void {
    const { dir, ramp, seed } = this;
    const grow = 0.55 + 0.45 * outCubic(clamp01(t / WAVE_GROW_MS));
    const half = this.halfHeight * grow;
    const gone = Math.abs(p.x - this.flight.from.x); // nothing trails further back than the blade tip

    // echoes: thinner, shorter, darker crescents behind it; the last one is only a checker
    const echoes: [number, number, number, boolean][] = [
      [0.95, 0.6, L.dark, true],
      [0.65, 0.76, L.dark, false],
      [0.36, 0.9, L.dim, false],
    ];
    for (const [back, size, level, sparse] of echoes) {
      const d = Math.round(back * this.halfHeight);
      if (d > gone) continue;
      const target = sparse ? masked(buf, (x, y) => checker(x, y)) : buf;
      crescent(target, { x: p.x - dir * d, y: p.y }, dir, half * size, 1.6, () => at(ramp, level));
    }

    // streaks torn off the inner edge: 1-pixel lines that flicker as it flies
    const beat = Math.floor(t / 34);
    for (let i = 0; i < 5; i++) {
      const y = p.y + Math.round(randRange(-0.72, 0.72, seed, 91, i, beat) * half);
      const start = Math.round(this.width + randRange(1, 5, seed, 92, i, beat));
      const len = Math.min(gone - start, Math.round(randRange(0.4, 1.1, seed, 93, i, beat) * this.halfHeight));
      for (let k = 0; k < len; k++) {
        const x = p.x - dir * (start + k);
        if (k > len * 0.6 && !checker(x, y)) continue;
        buf.put(x, y, at(ramp, k < len * 0.35 ? L.body : L.dim));
      }
    }

    crescent(buf, p, dir, half, this.width * grow, (q) => this.body(q, 0));
  }

  /** The crescent eaten away by noise, stepping darker (cancelled in flight, or after it has struck). */
  private drawBroken(buf: PixelTarget, p: Point, u: number, drop: number): void {
    const target = masked(buf, (x, y) => noise2(x * 0.45, y * 0.45, this.seed) > u * 1.05 && dither(x, y, 1.3 - u));
    crescent(target, p, this.dir, this.halfHeight, this.width, (q) => this.body(q, drop + Math.floor(u * 3)));
  }
}
