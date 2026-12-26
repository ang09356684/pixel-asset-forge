/**
 * Players whose attack is drawn and passed but whose sprites are not in game-ready/ yet. Only for tests and preview scripts.
 *
 * When a player's sprites come in: move the row from here to PLAYER_ATTACK_FX (../../playerAttackFx.ts), with its import. Nothing else is
 * needed: the drawings, the ramps (color.ts) and what they need of the scene are in place. playerAttackFx.test.ts turns red until it is moved.
 *
 * Until then `npm test` runs the contract of the attacks on these rows too, all but what needs the drawings (is it cut by the layer, does it
 * cover his face); with stand-ins that runs as well:
 *   STANDIN=<dir>[,<dir>] npm test
 */
import type { PlayerAttackFx } from '../../playerAttackFx';

/** by slug: a new player is no PlayerType yet, his row in playerDefs.ts comes with his sprites */
export const WAITING_PLAYER_FX: Record<string, PlayerAttackFx> = {};
