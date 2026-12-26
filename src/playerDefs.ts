import type { PixelCharacter } from './pixel/manifest';
import { PIXEL_PLAYERS, spriteOf } from './pixel/registry';

/**
 * Every finished player. A new one: export the sprites first (tools/export_sprite.py --side player), then add the slug here, the name in
 * game-ready/names.json and the attack in pixel/playerAttackFx.ts. A slug without sprites is an error when this file is loaded.
 */
export const PLAYER_TYPES = [
  'archer',
  'steamwright',
  'ballista_engineer',
  'assassin',
  'astronomer',
  'priestess',
  'bard',
  'ninja',
  'rogue',
  'huntress',
  'dancer',
  'spellblade',
  'sorceress',
  'scholar',
  'hacker',
  'summoner',
  'sniper',
  'necromancer',
  'alchemist',
  'arcanist',
  'shadowmancer',
  'martial_artist',
  'dragoon',
  'valkyrie',
  'samurai',
] as const;

export type PlayerType = (typeof PLAYER_TYPES)[number];

export interface PlayerDef {
  type: PlayerType;
  sprite: PixelCharacter;
}

export const PLAYER_DEFS = Object.fromEntries(PLAYER_TYPES.map((type) => [type, { type, sprite: spriteOf(PIXEL_PLAYERS, 'player', type) }])) as Record<PlayerType, PlayerDef>;
