// @vitest-environment node
// face_cover.test.ts for the enemies that do not strike by hand: the casters, and the one that looses a blade wave. What flies at
// the player and what it does on arriving may not hide the face. From the release to the end of the impact, every 8 ms.
// goblin_archer is not here: its arrow is a picture of the game, not an effect, and leaves nothing on the player.
import { describe, expect, it } from 'vitest';
import { worstOn } from './face_measure';
import { PIXEL_ENEMIES } from '../src/pixel/registry';

/** as in face_cover.test.ts */
const MOST = 0.12;
const SEEDS = [1, 2, 3];
/** an impact is over by then */
const AFTER_IMPACT_MS = 440;
const times = (impact: number) => Array.from({ length: Math.ceil((impact + AFTER_IMPACT_MS) / 8) }, (_, i) => i * 8);

describe('casts and waves leave the face of the player free on the real stage', () => {
  const far = Object.keys(PIXEL_ENEMIES).filter((slug) => ['cast', 'wave'].includes(PIXEL_ENEMIES[slug].attackStyle));
  it.each(far)('%s', (enemy) => {
    const { share, at } = worstOn(enemy, SEEDS, times);
    if (process.env.FACE_LOG) process.stdout.write(`${enemy} ${share.toFixed(4)} ${at}\n`);
    expect(share, at).toBeLessThanOrEqual(MOST);
  }, 30_000);
});
