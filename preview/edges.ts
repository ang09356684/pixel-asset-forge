// How far an attack stays from the edges of the stage and from what is written above it. stage_edges.test.ts guards the same; this one is for
// working on an effect: every 8 ms and 30 seeds, and it says at which moment and on whom.
//   [STANDIN=<dir>] npx vite-node preview/edges.ts -- <player or enemy>[,<another>]     some 3 s each
import { readStandins } from './previews';
import { edgeFaults, edgeLine, enemyEdges, playerEdges } from './stage_edges';
import { PIXEL_ENEMIES, PIXEL_PLAYERS } from '../src/pixel/registry';

readStandins(process.env.STANDIN);
const SEEDS = Array.from({ length: 30 }, (_, i) => i + 1);
for (const slug of process.argv.at(-1)!.split(',')) {
  const edges = PIXEL_PLAYERS[slug] ? playerEdges(slug, Object.keys(PIXEL_ENEMIES), 8, SEEDS) : enemyEdges(slug, Object.keys(PIXEL_PLAYERS), 8, SEEDS);
  console.log(edgeFaults(edges).length ? 'LOOK' : 'ok  ', edgeLine(slug, edges));
}
