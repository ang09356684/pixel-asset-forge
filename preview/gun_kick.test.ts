// @vitest-environment node
// The kick of a gun pushes the whole drawing back, and the players stand close to the left edge of the stage: the drawing that fires may
// not be cut off there. Too long? Make the kick (GunShot.kick) shorter; the drawing that fires leans back by itself.
import { describe, expect, it } from 'vitest';
import './previews';
import { playerScene } from './player_scene';
import { PLAYER_ATTACK_FX } from '../src/pixel/playerAttackFx';
import { playerScaleFor } from '../src/pixel/layout';

describe('a gunner is not kicked off the stage', () => {
  const gunners = Object.entries(PLAYER_ATTACK_FX).flatMap(([slug, fx]) => (fx.kind === 'cast' && fx.look.shot ? [slug] : []));
  it('there are some', () => expect(gunners.length).toBeGreaterThan(0));
  // 390 and 360 px wide phones; beside a large enemy the players are drawn at 1.5
  it.each(gunners.flatMap((slug) => [335, 307].flatMap((stageW) => (['werewolf', 'abyssal_dragon'] as const).map((enemy) => [slug, stageW, enemy] as const))))('%s on %i vs %s', (slug, stageW, enemy) => {
    expect(playerScene(slug, enemy, { stageW, scale: playerScaleFor(enemy) }).kickedLeft()).toBeGreaterThanOrEqual(0);
  });
});
