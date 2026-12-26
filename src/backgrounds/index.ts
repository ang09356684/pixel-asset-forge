import { getEnemyDef, type EnemyType } from '../enemyDefs';

/** The scenes in game-ready/scenes/<slug>/: four layers of 320 x 180, everything but the background transparent. dim = how much darker the game shows them. */
export const SCENES = (['forest', 'graveyard', 'snow', 'shore', 'volcano', 'castle'] as const).map((slug) => ({ slug, dim: 0.38 }));
export type Scene = (typeof SCENES)[number];

const FILES = import.meta.glob<string>('../../game-ready/scenes/*/*.png', { eager: true, import: 'default' });
/** from the front to the back */
export const SCENE_LAYERS = ['shadow', 'foreground', 'middleground', 'background'] as const;
export const sceneImages = (scene: Scene): string[] => SCENE_LAYERS.map((layer) => FILES[`../../game-ready/scenes/${scene.slug}/${layer}.png`]);
export const sceneBySlug = (slug: string): Scene => SCENES.find((s) => s.slug === slug)!;
export const sceneForEnemy = (type: EnemyType): Scene => sceneBySlug(getEnemyDef(type).scene);

export const BATTLE_BG_ART: readonly [number, number] = [320, 180];

/** The picture `scale` times as large, its bottom on the bottom of the stage, centred, on whole pixels. */
export function backgroundPlacement(stageW: number, stageH: number, scale: number, art: readonly [number, number] = BATTLE_BG_ART): { left: number; top: number; width: number; height: number } {
  const width = art[0] * scale;
  const height = art[1] * scale;
  return { left: Math.round((stageW - width) / 2), top: Math.round(stageH - height), width, height };
}
