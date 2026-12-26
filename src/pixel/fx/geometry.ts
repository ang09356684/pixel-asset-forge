/**
 * Coordinates between the battle stage (CSS px), the sprites (sprite px, feet anchor) and the
 * effect layer (layer sprite px).
 */
import type { Point } from './types';

export interface FxLayerFrame {
  /** layer top-left in stage CSS px */
  left: number;
  top: number;
  /** CSS px per sprite px */
  scale: number;
}

/** Stage CSS px → layer pixel (whole pixels). */
export function stageToFx(frame: FxLayerFrame, cssX: number, cssY: number): Point {
  return { x: Math.floor((cssX - frame.left) / frame.scale), y: Math.floor((cssY - frame.top) / frame.scale) };
}

/**
 * The emitter (staff tip, hand) of a sprite: its feet anchor on the stage plus a per-drawing
 * offset in sprite px measured from the feet anchor for the sprite as drawn (facing its manifest
 * facing). `flip` mirrors the offset the same way PixelSprite mirrors the drawing.
 */
export function emitterFromFeet(frame: FxLayerFrame, footCssX: number, footCssY: number, offset: readonly [number, number], flip: boolean): Point {
  const foot = stageToFx(frame, footCssX, footCssY);
  return { x: foot.x + Math.round(flip ? -offset[0] : offset[0]), y: foot.y + Math.round(offset[1]) };
}

/**
 * Where to put the layer so its pixel grid matches a sprite's grid: the largest position at or
 * before (wantLeft, wantTop) that is congruent to the sprite canvas's left/top modulo the scale.
 */
export function alignedLayerOrigin(spriteLeftCss: number, spriteTopCss: number, scale: number, wantLeft: number, wantTop: number): { left: number; top: number } {
  const mod = (v: number) => ((v % scale) + scale) % scale;
  return { left: wantLeft - mod(wantLeft - spriteLeftCss), top: wantTop - mod(wantTop - spriteTopCss) };
}

/**
 * How far something may fly out of the back of whoever is hit (cells, from the target point): one cell more touches the edge of the stage. For
 * the enemy that stands furthest back (lich) and the player who does (rogue, against an enemy so big that the players are drawn smaller),
 * on phones 390 and 360 px wide. It is the outer end of a shape that counts, with its rim. stage_edges.test.ts holds these numbers and the attacks to it.
 */
export const FREE_BEHIND = { enemy: 22, player: 17 } as const;
