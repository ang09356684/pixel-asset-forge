// The next enemy steps out ENEMY_DEATH_FADE_MS after the one before fell: what the player's blows still show then would
// seem to have hit the newcomer. So, for the blow that fells an enemy (and only then), they break up before that.
// The effects themselves know nothing of it: whatever they draw passes through here on its way to the layer. Only one that `lingers`
// (playerAttackFx.ts) does not: it is told when he fell and comes to its own end (`fallAfter`).
import { ADVENTURE_CONFIG } from '../config';
import { masked } from './fx/buffer';
import { seg } from './fx/ease';
import { noise2 } from './fx/rng';
import type { FxDrawable } from './fx/types';

/** ms from the fall: untouched until the first, nothing left from the second on (before the next one is there) */
export const LEAVE_FROM_MS = 170;
export const GONE_AT_MS = 280;

/** An enemy that fell at `fell` is the one this blow hits: the next is not there yet when it lands. */
const hisBlow = (hitAt: number, fell: number): boolean => hitAt < fell + ADVENTURE_CONFIG.ENEMY_DEATH_FADE_MS;

/**
 * For the blow of an attack that `lingers`: ms from its hit to the moment the enemy is seen to fall (below 0: he lay there already), null as long as
 * nobody does. Ask it again for every frame. Whoever reads it has nothing left GONE_AT_MS after the fall (killingBlow.test.ts).
 */
export function fallAfter(hitAt: number, fellAt: () => number | null): () => number | null {
  return () => {
    const fell = fellAt();
    return fell !== null && hisBlow(hitAt, fell) ? fell - hitAt : null;
  };
}

/**
 * Puts the sieve in front of `fx.draw` and hands the same object back: the scene goes on holding the cast it made.
 * `hitAt`: when this blow lands (on the layer's clock); null while it is not known (a cast that has not let go).
 * `fellAt`: when an enemy was last seen to fall; null before any has.
 * A blow that lands once the next enemy is there is that one's, and stays whole.
 */
export function leaveWithTheFallen<T extends FxDrawable>(fx: T, hitAt: () => number | null, fellAt: () => number | null): T {
  const draw = fx.draw.bind(fx);
  fx.draw = (buf, now) => {
    const fell = fellAt();
    const hit = hitAt();
    const u = fell === null || hit === null || !hisBlow(hit, fell) ? 0 : seg(now - fell, LEAVE_FROM_MS, GONE_AT_MS);
    // it is drawn even when nothing gets through: whoever waits for its drawing to reach the impact still hears of it
    draw(u === 0 ? buf : masked(buf, (x, y) => noise2(x * 0.45, y * 0.45, 7) >= u * 1.1 - 0.05), now);
  };
  return fx;
}
