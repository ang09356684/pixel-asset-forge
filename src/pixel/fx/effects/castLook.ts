/**
 * CastLook: how one caster's spell is drawn. SpellCast keeps the clock, the phases, the path and every hand-off
 * (late hit, cancel, dispel); a look only answers "what does this phase look like at this time".
 *
 * Without a look SpellCast draws the shared rune circle, orb and impact (all players).
 *
 *  - Everything stays inside `site.radius` of the centre pixel, apart from what a look says it lets out.
 *  - The middle of the figure stays open while it is drawn on: that pixel is the caster's hand. The missile appears
 *    there in the charge (the last CHARGE_MS of the window), and leaves from it.
 *  - `motionMs` drives what keeps moving once the figure is complete (spin, flicker, shiver); `t` drives the drawing on.
 *    With the same motionMs the figure is the same picture from structureCompleteAt to the end of the window.
 */
import type { PixelTarget } from '../buffer';
import type { Ramp } from '../color';
import type { Point } from '../types';
import { track } from '../timeline';
import { unfoldPhases } from './magicCircle';
import type { GunShot } from './gun';
import type { FlightPath } from './orb';

export interface CastSite {
  /** centre pixel: the hand while the figure is up, the missile's start in flight */
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  /** which way the spell goes on screen: 1 = right, −1 = left */
  readonly dir: 1 | -1;
  readonly ramp: Ramp;
  readonly windowMs: number;
  /** an `early` look in the battle: ms from the first drawing to cast_start. Without it (the select page) the attack is only shown from cast_start on */
  readonly leadMs?: number;
  readonly seed: number;
  /** where the target's chest is now, in the same pixels; only when the game gives it (players) */
  readonly aim?: Point;
  /** where the chest is once the target has come to its place, asked at cast_start (without it: where it was then). What a look puts on the stage takes its place from this one and stays there */
  readonly stands?: Point;
  /** ms since `hit`, through release, flight and impact (undefined before it): the clock of a gun's flash and smoke */
  readonly shotMs?: number;
  /** a player's cast that `lingers` (playerAttackFx.ts), in the impact: ms from it to the fall of the enemy, null while nobody falls */
  readonly fell?: number | null;
  /** ms since the caster began the next attack; undefined until then. What still hangs on the hand has to let go of it */
  readonly moved?: number;
  /** the confirm screen: it flies out of the picture and there is nobody to hit. What is taken from the enemy, or happens to him, is not drawn */
  readonly nobody?: true;
}

export interface CastLook {
  readonly name: string;
  readonly impactMs: number;
  /** sideways bulge of the flight unless the game gives one: 0 = dead straight (default −6, see SpellCast.release) */
  readonly arc?: number;
  /** a gun, a crossbow, a cannon: how it fires. Without it the missile takes RELEASE_MS to form and flies like a spell */
  readonly shot?: GunShot;
  /** the figure is not only in the hand: it goes this many cells beyond it (the clones of the ninja). Without it: the circle's radius */
  readonly reach?: number;
  /** it begins with the first drawing of the attack, before cast_start: `unfold` is then asked from t = −site.leadMs on (players) */
  readonly early?: true;
  /** other ramps the figure uses besides site.ramp (a fizzle steps every colour down its own ramp) */
  readonly otherRamps?: readonly Ramp[];
  /** cast_start → hit; t ≥ windowMs is the finished figure waiting for a late hit. charge: draw the charge as well */
  unfold(target: PixelTarget, site: CastSite, t: number, motionMs: number, charge: boolean): void;
  /** hit → the missile leaves (u 0..1): the figure closes into the missile. Its first frames are the figure in white */
  release(target: PixelTarget, site: CastSite, u: number, motionMs: number): void;
  /** the missile and what trails behind it */
  flight(target: PixelTarget, site: CastSite, f: FlightPath, tFlight: number): void;
  /** the missile alone, centred on a pixel (it breaks up in place when its caster dies) */
  missile(target: PixelTarget, site: CastSite, at: Point, tFlight: number): void;
  /** t from the first impact frame, which covers the missile's last positions; velocity in sprite px / ms */
  impact(target: PixelTarget, site: CastSite, at: Point, velocity: Point, t: number): void;
}

/** The figure is complete at this fraction of the write phase, like the shared circle's last rune. */
export const FIGURE_DONE = 0.9;

/** Progress 0..1 of the part of the figure that is drawn on during [f0, f1] of the write phase. */
export function writing(windowMs: number, t: number, f0: number, f1: number): number {
  const [write] = unfoldPhases(windowMs);
  return track(t, write.start, write.end, f0, f1);
}

/** Progress 0..1 of the charge at the end of the window (0 before it, 1 while waiting for a late hit). */
export function charging(windowMs: number, t: number): number {
  const [, charge] = unfoldPhases(windowMs);
  return track(t, charge.start, charge.end, 0, 1);
}
