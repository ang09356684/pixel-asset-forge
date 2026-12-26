// @vitest-environment node
// Every melee enemy hits every player on the real stage (stage_sim.ts, the game's own positions, clock and effects): the blow
// may not hide the face (the enemies that cast or loose a wave: face_cover_cast.test.ts). Enemies and players come from the registry, so a new one is tested as soon as it is imported.
// Sampled to stay under a minute: every 4 ms around the hit, every 16 ms after it, three seeds (see TIMES and SEEDS).
import { describe, expect, it } from 'vitest';
import { FACES } from './previews';
import { players, worstOn } from './face_measure';
import { PIXEL_ENEMIES } from '../src/pixel/registry';

/** The most of a face a blow may hide at any moment; under it, a face is never more than a quarter covered either. */
const MOST = 0.12;
/** Enemies over the line, with their share: they may not get worse, and leave the list once they are fixed. None now. */
const KNOWN: Record<string, number> = {};
const SEEDS = [1, 2, 3];
/** ms from the hit */
const TIMES = [...Array.from({ length: 41 }, (_, i) => -64 + 4 * i), ...Array.from({ length: 19 }, (_, i) => 104 + 16 * i)];

describe('melee blows leave the face of the player free on the real stage', () => {
  it('finds the faces the preview tools have by hand (within 3 cells on every side)', () => {
    for (const { slug, box } of players) FACES[slug]?.forEach((v, i) => expect(Math.abs(box[i] - v), `${slug} side ${i}: ${box}`).toBeLessThanOrEqual(3));
  });

  const melee = Object.keys(PIXEL_ENEMIES).filter((slug) => PIXEL_ENEMIES[slug].attackStyle === 'melee');
  it.each(melee)('%s', (enemy) => {
    const { share, at } = worstOn(enemy, SEEDS, () => TIMES);
    const known = KNOWN[enemy];
    if (process.env.FACE_LOG) process.stdout.write(`${enemy} ${share.toFixed(4)} ${at}\n`);
    expect(share, at).toBeLessThanOrEqual(known ?? MOST);
    if (known !== undefined) expect(share, `${enemy} is fine now: take it out of KNOWN`).toBeGreaterThan(MOST);
  }, 30_000);
});
