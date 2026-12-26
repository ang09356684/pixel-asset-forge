/**
 * GunShot: how a rifle, a heavy crossbow or a cannon fires. A gun is a cast (SpellCast: the same clock, events, late hit,
 * cancel and landing) whose look carries one of these; what differs is what happens after `hit`:
 *
 *   cast_start ──aim──▶ hit ──releaseMs──▶ the shot leaves the barrel ──flight──▶ impact
 *                        └── kick: the whole drawing is pushed back and comes forward again
 *
 *  - The muzzle is the emitter of the drawing. The shot starts at the muzzle of the `hit` drawing and flies at a steady
 *    speed (a spell starts slowly), straight or in a lob.
 *  - The kick moves the drawing in whole cells, so the muzzle moves with it: what stays on the barrel
 *    (flash) is drawn at `muzzleAt`, what is left in the air (smoke, tracer) at the site.
 *  - Only the mechanics are shared. Every gunner has their own look: aim, flash, shot and impact.
 */
import type { Point } from '../types';
import { clamp01 } from '../ease';
import type { CastSite } from './castLook';

export interface GunShot {
  /** ms from `hit` until the shot leaves; 0 = on the very frame the gun fires */
  readonly releaseMs: number;
  /** speed in CSS px per ms, and the shortest and longest flight in ms */
  readonly speed: number;
  readonly flightMs: readonly [min: number, max: number];
  /** how far the middle of the flight rises above the straight line, sprite px (0 = straight) */
  readonly lob: number;
  /** [ms after the hit, whole cells pushed back]: from that moment on; starts at 0 ms and ends with 0 cells */
  readonly kick: readonly (readonly [ms: number, cells: number])[];
}

/** How many cells the gun is pushed back, ms after the hit (0 before it). */
export function kickCells(shot: GunShot, sinceHitMs: number): number {
  let cells = 0;
  for (const [ms, n] of shot.kick) if (sinceHitMs >= ms) cells = n;
  return cells;
}

/** The muzzle on screen: `site` is where it was when it fired, the kick takes it back. dir: 1 = the gun points right. */
export function muzzleAt(site: Point & { dir: 1 | -1; shotMs?: number }, shot: GunShot): Point {
  return { x: site.x - site.dir * kickCells(shot, site.shotMs ?? -1), y: site.y };
}

/**
 * Guns hit this many px below the chest the game gives (what a spell flies at): there the goblins and the boar have their
 * faces, and a sight would frame them, a bolt stick in them.
 */
const BELOW_CHEST = 8;
/** Where a gun is aimed; without a target (tests) at its own muzzle. */
export const aimedAt = (s: CastSite): Point => (s.aim ? { x: s.aim.x, y: s.aim.y + BELOW_CHEST } : { x: s.x, y: s.y });
/** Point p of the way to the chest → of the way to where the gun is aimed: let down the further it has come. */
export const onAim = (s: CastSite, p: Point): Point =>
  s.aim ? { x: p.x, y: p.y + Math.round(BELOW_CHEST * clamp01((p.x - s.x) / (s.aim.x - s.x || 1))) } : p;
/** Where the shot has landed: the target may be thrown back, this point stays. */
export const landedAt = (s: CastSite, p: Point): Point => ({ x: p.x, y: p.y + (s.aim ? BELOW_CHEST : 0) });

/** ms in the air over a distance in CSS px */
export function shotFlightMs(shot: GunShot, distance: number): number {
  return Math.round(Math.min(shot.flightMs[1], Math.max(shot.flightMs[0], distance / shot.speed)));
}

/** FlightPath.path of the shot. Its ends are pinned to the muzzle and the target, so (0, 0) all the way is a straight line at a steady speed. */
export const shotPath =
  (shot: GunShot) =>
  (u: number): Point => ({ x: 0, y: -4 * shot.lob * u * (1 - u) });
