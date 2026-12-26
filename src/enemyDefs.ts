import type { PixelCharacter } from './pixel/manifest';
import { ADVENTURE_CONFIG } from './config';
import { PIXEL_ENEMIES, spriteOf } from './pixel/registry';

/**
 * Every finished enemy. melee = walks up to the player and strikes (needs a walk action), ranged = stands and shoots, casts or breathes.
 * scene = the background it is shown on (game-ready/scenes/).
 * A new enemy: export its sprites first (tools/export_sprite.py --side enemy), then add a row here, its name in game-ready/names.json,
 * its attack in pixel/enemyAttackFx.ts and its defeat in pixel/defeat.ts. A row without sprites is an error when this file is loaded.
 */
export const ENEMY_STATS = {
  goblin:              { kind: 'melee', scene: 'forest' },
  goblin_2:            { kind: 'melee', scene: 'forest' },
  skeleton_soldier_1:  { kind: 'melee', scene: 'graveyard' },
  boar:                { kind: 'melee', scene: 'forest' },
  zombie:              { kind: 'melee', scene: 'graveyard' },
  ogre:                { kind: 'melee', scene: 'snow' },
  skeleton_soldier_2:  { kind: 'melee', scene: 'castle' },
  werewolf:            { kind: 'melee', scene: 'graveyard' },
  naga:                { kind: 'melee', scene: 'shore' },
  hellhound:           { kind: 'melee', scene: 'volcano' },
  rock_troll:          { kind: 'melee', scene: 'snow' },
  skeleton_knight:     { kind: 'melee', scene: 'castle' },
  undead_knight:       { kind: 'melee', scene: 'castle' },
  tide_captain:        { kind: 'melee', scene: 'shore' },
  chimera:             { kind: 'melee', scene: 'volcano' },
  death_knight:        { kind: 'melee', scene: 'castle' },
  banshee:             { kind: 'ranged', scene: 'graveyard' },
  goblin_archer:       { kind: 'ranged', scene: 'forest' },
  frost_witch:         { kind: 'ranged', scene: 'snow' },
  fire_mage:           { kind: 'ranged', scene: 'volcano' },
  shaman:              { kind: 'ranged', scene: 'shore' },
  lich:                { kind: 'ranged', scene: 'castle' },
  dark_lord:           { kind: 'ranged', scene: 'castle' },
  dark_nun:            { kind: 'ranged', scene: 'castle' },
  abyssal_dragon:      { kind: 'ranged', scene: 'castle' },
} as const satisfies Record<string, { kind: 'melee' | 'ranged'; scene: string }>;

export type EnemyType = keyof typeof ENEMY_STATS;
export const ENEMY_TYPES = Object.keys(ENEMY_STATS) as EnemyType[];

export interface EnemyDef {
  type: EnemyType;
  attackKind: 'melee' | 'ranged';
  scene: string;
  /** where it stands before it walks (share of the stage's width) */
  spawnX: number;
  sprite: PixelCharacter;
}

export const ENEMY_DEFS = Object.fromEntries(
  ENEMY_TYPES.map((type) => [type, { type, attackKind: ENEMY_STATS[type].kind, scene: ENEMY_STATS[type].scene, spawnX: ADVENTURE_CONFIG.ENEMY_X, sprite: spriteOf(PIXEL_ENEMIES, 'enemy', type) }]),
) as Record<EnemyType, EnemyDef>;

export const getEnemyDef = (type: EnemyType): EnemyDef => ENEMY_DEFS[type];
