import type { PixelTarget } from './buffer';

/** A point in effect-layer sprite pixels (integers; the pixel's centre is (x+0.5, y+0.5)). */
export interface Point {
  x: number;
  y: number;
}

/** A position that may move over time (ms on the effect's own clock). */
export type PointSource = Point | ((tMs: number) => Point);

export const pointAt = (p: PointSource, tMs: number): Point => (typeof p === 'function' ? p(tMs) : p);

export const snap = (p: Point): Point => ({ x: Math.round(p.x), y: Math.round(p.y) });

/**
 * A one-shot effect: a pure function of (elapsed ms, params). draw() must paint nothing for
 * t < 0 and for t >= durationMs(params), and the same (t, params) must always paint the same
 * pixels (seeded randomness only).
 */
export interface FxEffect<P> {
  readonly name: string;
  durationMs(params: P): number;
  draw(buf: PixelTarget, tMs: number, params: P): void;
}

/** Whoever is hit, for an effect that goes around him (layer px; struck.ts). A function gives it, asked again for every frame: he may be pushed back. */
export interface Struck {
  /** the middle of his body, without the push of his hurt drawing (HURT_KNOCKBACK_STEPS) */
  x: number;
  /** his height */
  tall: number;
  /** one cell of his drawing */
  cell: number;
  /** the side of the stage behind him */
  edge: number;
  /** the upper edge of the stage: hearts, bars and TARGET are above it */
  top: number;
  /** from the hit on: how far he is now from where he stood when the blow was aimed at him (he walks on, he is pushed back). `x` has it already; for what is drawn at the tip of the blade and has to stay on him */
  moved?: number;
}

/** Something the effect layer can draw on its clock (absolute ms). */
export interface FxDrawable {
  readonly id: string;
  draw(buf: PixelTarget, nowMs: number): void;
  /** true once nothing will ever be drawn again */
  isDone(nowMs: number): boolean;
}

let nextId = 1;
const freshId = (name: string) => `${name}-${nextId++}`;

/** Bind an effect to a start time on the layer's clock. */
export function fxInstance<P>(effect: FxEffect<P>, params: P, startMs: number, id?: string): FxDrawable {
  const duration = effect.durationMs(params);
  return {
    id: id ?? freshId(effect.name),
    draw(buf, nowMs) {
      const t = nowMs - startMs;
      if (t < 0 || t >= duration) return;
      effect.draw(buf, t, params);
    },
    isDone(nowMs) {
      return nowMs - startMs >= duration;
    },
  };
}
