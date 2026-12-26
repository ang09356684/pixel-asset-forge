// Before every test: the pictures come from disk, the rows of any *_tables.ts next to this file and the stand-in drawings of STANDIN=<folder>[,<folder>] are in the tables.
import { REPO } from './disk';
import { readStandins } from './previews';
import { PIXEL_PLAYERS } from '../src/pixel/registry';
import { PLAYER_DEFS, type PlayerType } from '../src/playerDefs';

if (!REPO) throw new Error('no repository folder');
readStandins(process.env.STANDIN, true);
// a new player has no row in playerDefs.ts before the sprites are exported: the tests that put every player on the stage get one in memory
for (const type of Object.keys(PIXEL_PLAYERS) as PlayerType[]) PLAYER_DEFS[type] ??= { type, sprite: PIXEL_PLAYERS[type] };
