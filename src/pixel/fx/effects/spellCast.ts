/**
 * SpellCast: one controller for a caster's whole spell, on one clock, chained by the sprite's own
 * animation events.
 *
 *   cast_start ──unfold (fills exactly windowMs)──▶ hit ──release──▶ flight ──▶ impact
 *
 *  - Created at `cast_start` with windowMs = hit.atMs − cast_start.atMs from the sprite manifest.
 *    The unfold is stretched to fill that window and is complete at its end.
 *  - `release()` is called from the `hit` event. If hit is late the finished circle holds (charged,
 *    glinting); if it never comes the circle fizzles after `holdMaxMs`.
 *  - Release, flight and impact are laid back to back from the release time (`sequence`), so there
 *    is never a gap or an overlap between them; there are no timers anywhere. The circle collapses
 *    into the orb at the emitter; the orb flies from that same pixel; the impact is centred on the
 *    orb's final pixel.
 *
 * draw(buf, now) is a pure function of (now − startMs, the options, the recorded event times).
 */
import { masked, recoloured, type PixelTarget } from '../buffer';
import { fitRamp, type Ramp } from '../color';
import { dither } from '../raster';
import { noise2 } from '../rng';
import { phaseAt, sequence, type Phase } from '../timeline';
import { pointAt, snap, type FxDrawable, type Point, type PointSource } from '../types';
import {
  circleSpec,
  collapseOrbRadius,
  drawCircleCollapse,
  drawCircleFizzle,
  drawCircleUnfold,
  spinAt,
  type CircleSpec,
  type CircleVariant,
} from './magicCircle';
import { arrivalVelocity, drawFlight, drawOrb, flightPixel, type FlightPath } from './orb';
import { drawImpact, impactDurationMs, type ImpactVariant } from './impact';
import type { CastLook, CastSite } from './castLook';
import { shotPath } from './gun';

export const RELEASE_MS = 96;
export const FIZZLE_MS = 240;
/** An orb whose caster died in mid-flight is gone this long after. */
export const ORB_FIZZLE_MS = 160;

export interface SpellCastOptions {
  /** clock time (ms) of the cast_start tick — the same clock the sprite runs on */
  startMs: number;
  /** hit.atMs − cast_start.atMs from the sprite's manifest */
  windowMs: number;
  /** looks only (`early`): the figure is drawn from this long before startMs on */
  leadMs?: number;
  /** staff tip in layer sprite px; a function gets ms since cast_start (follow the drawing) */
  emitter: PointSource;
  ramp: Ramp;
  circle?: CircleVariant;
  impact?: ImpactVariant;
  /** an enemy's own drawings instead of circle, orb and impact (the clock and the phases stay the same) */
  look?: CastLook;
  /** looks only: which way the caster faces on screen, 1 = right (default), −1 = left */
  dir?: 1 | -1;
  /** looks only: the target's chest in layer sprite px, before anything flies (a sight that locks on); ms since cast_start */
  aim?: PointSource;
  /** looks only: the chest again, where it will be once the target has stopped coming in (a change of scene); without it: `aim` at cast_start */
  stands?: Point;
  /** looks only: ms from the impact to the moment the enemy is seen to fall, null while nobody does; asked again for every frame of the impact */
  fell?: () => number | null;
  /** looks only: there is no enemy (the confirm screen) */
  nobody?: true;
  /** outer ring radius (default 24 → 49 px across) */
  radius?: number;
  /** orb body radius (default 5 → 11 px body, 13 with rim) */
  orbRadius?: number;
  /** default: the look's own (a gun), else RELEASE_MS */
  releaseMs?: number;
  impactMs?: number;
  /** how long a finished circle waits for a late hit before it fizzles */
  holdMaxMs?: number;
  seed?: number;
  id?: string;
}

export interface ReleaseOptions {
  /** where the orb lands; a function gets ms since the flight began (moving target) */
  target: PointSource;
  flightMs: number;
  /** sideways bulge of the path in sprite px; negative = upward (default: the look's own, else −6) */
  arc?: number;
  /** custom path (its ends are pinned to the emitter and the target) */
  path?: (u: number) => Point;
}

export type SpellPhase = 'unfold' | 'hold' | 'release' | 'flight' | 'impact' | 'fizzle';

export interface SpellCastState {
  phase: SpellPhase | 'pending' | 'done';
  /** ms into the phase, and 0..1 through it (hold: 0) */
  local: number;
  u: number;
  /** circle centre pixel while a circle is drawn */
  circle: Point | null;
  /** orb centre pixel and radius while an orb is drawn (release and flight) */
  orb: { x: number; y: number; r: number } | null;
  /** impact centre while the impact is drawn */
  impact: Point | null;
}

interface Released {
  at: number;
  from: Point;
  spin: number;
  flight: FlightPath;
  phases: Phase<'release' | 'flight' | 'impact'>[];
}

let nextId = 1;

export class SpellCast implements FxDrawable {
  readonly id: string;
  readonly startMs: number;
  readonly windowMs: number;
  readonly leadMs: number;
  readonly spec: CircleSpec;
  readonly ramp: Ramp;
  readonly impactVariant: ImpactVariant;
  readonly look: CastLook | null;
  readonly dir: 1 | -1;
  readonly orbRadius: number;
  readonly releaseMs: number;
  readonly impactMs: number;
  readonly holdMaxMs: number;
  readonly seed: number;
  private readonly emitter: PointSource;
  private readonly aim: PointSource | undefined;
  private readonly stands: Point | undefined;
  private readonly fell: (() => number | null) | undefined;
  private released: Released | null = null;
  private cancelledAt: number | null = null;
  private movedAt: number | null = null;
  private readonly nobody: true | undefined;
  private lost: { at: number; position: Point } | null = null;

  constructor(o: SpellCastOptions) {
    this.id = o.id ?? `spell-${nextId++}`;
    this.startMs = o.startMs;
    this.windowMs = Math.max(0, o.windowMs);
    this.leadMs = o.leadMs ?? 0;
    this.spec = circleSpec(o.circle ?? 'rune', o.radius ?? 24);
    this.ramp = fitRamp(o.ramp);
    this.impactVariant = o.impact ?? 'star';
    this.look = o.look ?? null;
    this.dir = o.dir ?? 1;
    this.orbRadius = o.orbRadius ?? 5;
    this.releaseMs = o.releaseMs ?? this.look?.shot?.releaseMs ?? RELEASE_MS;
    this.impactMs = o.impactMs ?? this.look?.impactMs ?? impactDurationMs(this.impactVariant);
    this.holdMaxMs = o.holdMaxMs ?? 1500;
    this.seed = o.seed ?? 1;
    this.emitter = o.emitter;
    this.aim = o.aim;
    this.stands = o.stands ? snap(o.stands) : o.aim && snap(pointAt(o.aim, 0));
    this.fell = o.fell;
    this.nobody = o.nobody;
  }

  /**
   * Emitter pixel while the circle is up. The events come from real animation frames, so `hit` can
   * fire a few ms before or after windowMs. Until it fires the sprite still shows the cast frame, so
   * this never reads the hit frame's emitter.
   */
  emitterAt(nowMs: number): Point {
    return snap(pointAt(this.emitter, Math.max(0, Math.min(nowMs - this.startMs, this.windowMs - 1))));
  }

  /** Where the orb starts when `hit` fires at nowMs: the hit frame's emitter, even if it fires early. */
  releasePoint(nowMs: number): Point {
    return snap(pointAt(this.emitter, Math.max(nowMs - this.startMs, this.windowMs)));
  }

  /**
   * Call from the sprite's `hit` event. Returns when the impact lands (ms from now) so the game
   * can apply damage on the same frame the impact is first drawn. A second call is ignored.
   */
  release(nowMs: number, o: ReleaseOptions): { impactInMs: number; impactAtMs: number } {
    if (!this.released && this.cancelledAt === null) {
      const from = this.releasePoint(nowMs);
      const flight: FlightPath = {
        from,
        to: (tf) => snap(pointAt(o.target, tf)),
        durationMs: Math.max(1, o.flightMs),
        arc: o.arc ?? this.look?.arc ?? -6,
        path: o.path ?? (this.look?.shot && shotPath(this.look.shot)),
      };
      this.released = {
        at: nowMs,
        from,
        spin: spinAt(this.spec, nowMs - this.startMs),
        flight,
        phases: sequence(
          [
            { name: 'release', ms: this.releaseMs },
            { name: 'flight', ms: flight.durationMs },
            { name: 'impact', ms: this.impactMs },
          ],
          nowMs,
        ),
      };
    }
    const impactAtMs = this.released ? this.released.phases[2].start : nowMs;
    return { impactInMs: impactAtMs - nowMs, impactAtMs };
  }

  /** The caster was interrupted before `hit`: the circle fizzles. Ignored after release. */
  cancel(nowMs: number): void {
    if (!this.released && this.cancelledAt === null) this.cancelledAt = nowMs;
  }

  /** The caster begins the next attack at nowMs. What has been let go flies on as ever; a look may ask for it (`moved`). Only the first one counts. */
  moveOn(nowMs: number): void {
    if (this.released && this.movedAt === null) this.movedAt = nowMs;
  }

  /**
   * The caster died: whatever has not landed yet is gone and never lands. Before the orb has left, the circle
   * fizzles; in flight the orb breaks up where it is. Ignored once it has landed. (`cancel` never touches a
   * released orb: a player's orb still lands when the next cast starts.)
   */
  dispel(nowMs: number): void {
    const rel = this.released;
    if (!rel) return this.cancel(nowMs);
    if (this.lost || nowMs >= rel.phases[2].start) return;
    if (nowMs < rel.phases[1].start) {
      this.released = null;
      this.cancelledAt = nowMs;
      return;
    }
    this.lost = { at: nowMs, position: flightPixel(rel.flight, nowMs - rel.phases[1].start) };
  }

  /** When the impact is first drawn; null before the release, and once the orb was dispelled. */
  get impactAtMs(): number | null {
    return this.released && !this.lost ? this.released.phases[2].start : null;
  }

  stateAt(nowMs: number): SpellCastState {
    const t = nowMs - this.startMs;
    const none = { circle: null, orb: null, impact: null };
    if (t < -this.leadMs) return { phase: 'pending', local: 0, u: 0, ...none };
    const lost = this.lost;
    if (lost && nowMs >= lost.at) {
      const local = nowMs - lost.at;
      if (local >= ORB_FIZZLE_MS) return { phase: 'done', local: 0, u: 1, ...none };
      return { phase: 'fizzle', local, u: local / ORB_FIZZLE_MS, circle: null, orb: { ...lost.position, r: this.orbRadius }, impact: null };
    }
    const rel = this.released;
    if (rel && nowMs >= rel.at) {
      const hit = phaseAt(rel.phases, nowMs);
      if (!hit) return { phase: 'done', local: 0, u: 1, ...none };
      const name = hit.phase.name;
      if (name === 'release') {
        return {
          phase: 'release',
          local: hit.local,
          u: hit.u,
          circle: rel.from,
          orb: { ...rel.from, r: collapseOrbRadius(hit.u, this.orbRadius) },
          impact: null,
        };
      }
      if (name === 'flight') {
        return { phase: 'flight', local: hit.local, u: hit.u, circle: null, orb: { ...flightPixel(rel.flight, hit.local), r: this.orbRadius }, impact: null };
      }
      return { phase: 'impact', local: hit.local, u: hit.u, circle: null, orb: null, impact: flightPixel(rel.flight, rel.flight.durationMs) };
    }
    const stopAt = this.cancelledAt ?? this.startMs + this.windowMs + this.holdMaxMs;
    if (nowMs >= stopAt) {
      const local = nowMs - stopAt;
      if (local >= FIZZLE_MS) return { phase: 'done', local: 0, u: 1, ...none };
      return { phase: 'fizzle', local, u: local / FIZZLE_MS, circle: this.emitterAt(stopAt), orb: null, impact: null };
    }
    if (t < this.windowMs) return { phase: 'unfold', local: t, u: Math.max(0, t) / Math.max(1, this.windowMs), circle: this.emitterAt(nowMs), orb: null, impact: null };
    return { phase: 'hold', local: t - this.windowMs, u: 0, circle: this.emitterAt(nowMs), orb: null, impact: null };
  }

  isDone(nowMs: number): boolean {
    return this.stateAt(nowMs).phase === 'done';
  }

  draw(buf: PixelTarget, nowMs: number): void {
    const s = this.stateAt(nowMs);
    const t = nowMs - this.startMs;
    if (this.look) return this.drawLook(buf, this.look, s, t);
    switch (s.phase) {
      case 'unfold':
      case 'hold':
        drawCircleUnfold(buf, s.circle!.x, s.circle!.y, this.spec, this.ramp, t, this.windowMs, this.seed);
        return;
      case 'fizzle': {
        if (s.orb) {
          const u = s.u;
          const target = masked(buf, (x, y) => noise2(x * 0.45, y * 0.45, this.seed) > u * 1.05 && dither(x, y, 1.3 - u));
          drawOrb(target, s.orb.x, s.orb.y, s.orb.r, this.ramp, s.local, { halo: false });
          return;
        }
        const stopT = (this.cancelledAt ?? this.startMs + this.windowMs + this.holdMaxMs) - this.startMs;
        drawCircleFizzle(buf, s.circle!.x, s.circle!.y, this.spec, this.ramp, stopT, this.windowMs, s.u, this.seed);
        return;
      }
      case 'release': {
        const rel = this.released!;
        drawCircleCollapse(buf, rel.from.x, rel.from.y, this.spec, this.ramp, s.u, rel.spin, this.orbRadius, this.seed, this.windowMs);
        drawOrb(buf, rel.from.x, rel.from.y, s.orb!.r, this.ramp, s.local, { halo: s.u > 0.5 });
        return;
      }
      case 'flight':
        drawFlight(buf, this.released!.flight, s.local, this.orbRadius, this.ramp, this.seed);
        return;
      case 'impact': {
        const rel = this.released!;
        drawImpact(
          buf,
          {
            at: s.impact!,
            velocity: arrivalVelocity(rel.flight),
            orbRadius: this.orbRadius,
            ramp: this.ramp,
            variant: this.impactVariant,
            seed: this.seed,
          },
          s.local,
        );
        return;
      }
      default:
        return;
    }
  }

  /** The same phases as draw(), drawn by the look. */
  private drawLook(buf: PixelTarget, look: CastLook, s: SpellCastState, t: number): void {
    const { ramp, seed, dir, windowMs } = this;
    const at = s.circle ?? this.released?.from ?? { x: 0, y: 0 };
    const rel = this.released;
    const site: CastSite = {
      ...at,
      radius: this.spec.radius,
      dir,
      ramp,
      windowMs,
      leadMs: this.leadMs,
      seed,
      aim: this.aim && snap(pointAt(this.aim, t)),
      stands: this.stands,
      shotMs: rel ? this.startMs + t - rel.at : undefined,
      fell: s.phase === 'impact' ? this.fell?.() : undefined,
      nobody: this.nobody,
      moved: this.movedAt !== null && this.startMs + t >= this.movedAt ? this.startMs + t - this.movedAt : undefined,
    };
    switch (s.phase) {
      case 'unfold':
      case 'hold':
        look.unfold(buf, site, t, t, true);
        return;
      case 'release':
        look.release(buf, site, s.u, rel!.at - this.startMs);
        return;
      case 'flight':
        look.flight(buf, site, rel!.flight, s.local);
        return;
      case 'impact':
        look.impact(buf, site, s.impact!, arrivalVelocity(rel!.flight), s.local);
        return;
      case 'fizzle': {
        if (s.orb) {
          const eaten = masked(buf, (x, y) => noise2(x * 0.45, y * 0.45, seed) > s.u * 1.05 && dither(x, y, 1.3 - s.u));
          look.missile(eaten, site, s.orb, this.lost!.at - rel!.phases[1].start);
          return;
        }
        const stopT = (this.cancelledAt ?? this.startMs + windowMs + this.holdMaxMs) - this.startMs;
        const eaten = masked(buf, (x, y) => noise2(x * 0.45, y * 0.45, seed + 7) >= s.u * 1.15 - 0.1);
        const ramps = [ramp, ...(look.otherRamps ?? [])];
        const darker = recoloured(eaten, (c) => {
          const own = ramps.find((r) => r.includes(c));
          return own ? own[Math.max(0, own.indexOf(c) - 1 - Math.floor(s.u * 2))] : c;
        });
        look.unfold(darker, site, stopT, stopT, false);
        return;
      }
      default:
        return;
    }
  }
}

/** Convenience: the unfold window from a sprite action's events. */
export function castWindowMs(events: readonly { name: string; atMs: number }[], start = 'cast_start', hit = 'hit'): number | null {
  const a = events.find((e) => e.name === start);
  const b = events.find((e) => e.name === hit);
  if (!a || !b || b.atMs < a.atMs) return null;
  return b.atMs - a.atMs;
}
