// How much of the face of each player an enemy's attack hides on the real stage (stage_sim.ts): used by the face_cover tests.
import { faceOf } from './face_box';
import { headMoves, type FaceBox } from './previews';
import { STAGE_H, attackScene, waveOf } from './stage_sim';
import type { EnemyType } from '../src/enemyDefs';
import { HURT_KNOCKBACK_STEPS, PIXEL_GROUND_PX, playerFootX, playerScaleFor } from '../src/pixel/layout';
import { PixelBuffer } from '../src/pixel/fx/index';
import { PIXEL_ENEMIES, PIXEL_PLAYERS } from '../src/pixel/registry';

/** A box given by hand for a player whose face the colour rule cannot find. */
const OWN_BOX: Record<string, FaceBox> = { ballista_engineer: [18, 15, 28, 22], steamwright: [18, 11, 31, 21], shadowmancer: [27, 19, 36, 27], martial_artist: [21, 15, 32, 23] };

const WIDTHS = [335, 307];

export const players = Object.entries(PIXEL_PLAYERS).map(([slug, p]) => {
  const box = OWN_BOX[slug] ?? faceOf(p);
  const { idle, hurt } = p.actions;
  return { slug, box, idle, hurt, heads: hurt ? headMoves(idle, hurt, box) : [] };
});

/** the share of the face that the effect covers, and when and on whom it is the most; `times` = ms from the hit */
export function worstOn(enemy: string, seeds: readonly number[], times: (impactAfterHit: number) => readonly number[]): { share: number; at: string } {
  let worst = { share: 0, at: '' };
  for (const W of WIDTHS) {
    for (const { slug, box, idle, hurt, heads } of players) {
      for (const seed of seeds) {
        const scene = attackScene(enemy, slug, { stageW: W, seed });
        const a = PIXEL_ENEMIES[enemy].wave ? { ...scene, ...waveOf(enemy, slug, scene, W, seed) } : scene;
        const k = playerScaleFor(enemy as EnemyType);
        const s = a.frame.scale;
        const layer = new PixelBuffer(a.layerW, a.layerH);
        for (const t of times(a.impactMs - a.hitMs)) {
          const now = a.hitMs + t;
          layer.clear();
          for (const f of a.fx) if (!f.isDone(now)) f.draw(layer, now);
          let left = playerFootX(W, 0.14, idle, k, false) - idle.anchor[0] * k;
          let up = STAGE_H - PIXEL_GROUND_PX - idle.anchor[1] * k;
          const since = now - a.impactMs;
          if (hurt && since >= 0 && since < hurt.totalMs) {
            const { dx, dy } = heads[hurt.startsMs.findLastIndex((ms) => since >= ms)];
            left += (dx - ([...HURT_KNOCKBACK_STEPS].reverse().find(([ms]) => since >= ms)?.[1] ?? 0)) * k;
            up += dy * k;
          }
          let [hidden, all] = [0, 0];
          for (let y = up + box[1] * k; y < up + box[3] * k; y++) {
            for (let x = left + box[0] * k; x < left + box[2] * k; x++) {
              const [bx, by] = [Math.floor((x - a.frame.left) / s), Math.floor((y - a.frame.top) / s)];
              all++;
              if (bx >= 0 && bx < layer.width && layer.data[by * layer.width + bx]) hidden++;
            }
          }
          if (hidden / all > worst.share) worst = { share: hidden / all, at: `${slug}, ${W} px, ${t} ms from the hit, seed ${seed}` };
        }
      }
    }
  }
  return worst;
}
