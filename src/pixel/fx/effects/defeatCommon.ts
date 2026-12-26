/** What the two defeat effects (disintegrate, burn) share: their parameters and their clock. */
import type { SpriteBody } from '../body';
import type { Ramp } from '../color';

/** Length of a defeat effect. */
export const DEFEAT_MS = 800;
/** The effect opens with the sprite exactly as it was on screen, for one frame at 60 fps. */
export const DEFEAT_HOLD_MS = 17;

/** Layer px; x1 / y1 are exclusive. */
export interface Bounds {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface DefeatParams {
  body: SpriteBody;
  /** where the pieces are blown: 1 = right, −1 = left */
  dir: 1 | -1;
  /** nothing of the body is standing any more at this time (ms); only loose pieces are left */
  bodyMs: number;
  /** loose pieces are only drawn in here (the stage) */
  bounds: Bounds;
  ramp: Ramp;
  /** disintegrate: done well before bodyMs and with fewer motes, so that a big body leaves no outline when the next enemy steps in */
  sparse?: boolean;
  /** burn: scorched body and falling ash (dark → pale) */
  ash?: Ramp;
  seed?: number;
}

export const insideBounds = (b: Bounds) => (x: number, y: number) => x >= b.x0 && x < b.x1 && y >= b.y0 && y < b.y1;
