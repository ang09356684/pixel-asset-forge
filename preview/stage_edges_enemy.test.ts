// @vitest-environment node
// stage_edges.test.ts the other way round: the attack of every enemy on every player. A file of its own, so that the two run side by side.
import { describe, expect, it } from 'vitest';
import { KNOWN_ENEMIES, edgeFaults, edgeLine, enemyEdges } from './stage_edges';
import { PIXEL_ENEMIES, PIXEL_PLAYERS } from '../src/pixel/registry';

describe('the attacks of the enemies stay on the stage', () => {
  it.each(Object.keys(PIXEL_ENEMIES).filter((slug) => PIXEL_ENEMIES[slug].attackStyle !== 'ranged'))('%s', (enemy) => {
    const edges = enemyEdges(enemy, Object.keys(PIXEL_PLAYERS));
    if (process.env.EDGE_LOG) process.stdout.write(`${edgeLine(enemy, edges)}\n`);
    expect(edgeFaults(edges, KNOWN_ENEMIES[enemy])).toEqual([]);
  }, 30_000);
});
