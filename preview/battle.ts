// One blow on the stage, as a picture for every moment: what film.ts records and what viewer.ts plays. No browser and no files in here.
import { playerScene } from './player_scene';
import { LEAD_MS, OVERFLOW_TOP, STAGE_H, attackScene, type Rgba } from './stage_sim';
import { sceneBySlug, sceneForEnemy } from '../src/backgrounds/index';
import type { EnemyType } from '../src/enemyDefs';
import { playerScaleFor } from '../src/pixel/layout';

/** attack = the player strikes, defeat = the same blow is the last one, enemy = the enemy strikes */
export type ShowKind = 'attack' | 'defeat' | 'enemy';
export interface Show {
  width: number;
  height: number;
  totalMs: number;
  hitMs: number;
  impactMs: number;
  render(ms: number): Rgba;
}

export function show(kind: ShowKind, player: string, enemy: string, o: { stageW?: number; dpr?: number; seed?: number; scene?: string } = {}): Show {
  const { stageW = 335, dpr = 2, seed = 7 } = o;
  const scene = o.scene ? sceneBySlug(o.scene) : sceneForEnemy(enemy as EnemyType);
  const size = { width: stageW * dpr, height: (STAGE_H + OVERFLOW_TOP) * dpr };
  if (kind === 'enemy') {
    const a = attackScene(enemy, player, { stageW, dpr, seed, scene });
    return { ...size, totalMs: a.endMs + LEAD_MS, hitMs: a.hitMs, impactMs: a.impactMs, render: a.render };
  }
  const a = playerScene(player, enemy, { stageW, dpr, seed, scene, scale: playerScaleFor(enemy as EnemyType), defeat: kind === 'defeat' });
  return { ...size, totalMs: Math.max(a.endMs, a.overMs) + LEAD_MS, hitMs: a.hitMs, impactMs: a.impactMs, render: (ms) => a.render(ms) };
}
