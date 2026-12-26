/** The stage every picture and measurement in this repository uses. */
export const ADVENTURE_CONFIG = {
  /** where the player stands (share of the stage's width) */
  PLAYER_X: 0.14,
  /** where the enemy stands when it comes in */
  ENEMY_X: 0.86,
  /** no melee enemy comes nearer than this */
  MELEE_CONTACT_X: 0.28,
  /** how long the player flashes when hit */
  PLAYER_HIT_FLASH_MS: 120,
  /** from the last hit until the next enemy comes */
  ENEMY_DEATH_FADE_MS: 300,
} as const;
