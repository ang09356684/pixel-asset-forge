// @vitest-environment node
// No player's attack is cut off by the stage or runs into the hearts, the health bar, TARGET or the number above it: every player on every
// enemy, on 390 and 360 px wide phones (the enemies' attacks: stage_edges_enemy.test.ts). A shape that is cut, or a crowd of chips (SHAPE and
// MOST in stage_edges.ts)? Let the pieces fly less far on that side, or towards the other one: FREE_BEHIND in geometry.ts says how much room
// there is.
//   EDGE_LOG=1 npx vitest run preview/stage_edges.test.ts preview/stage_edges_enemy.test.ts     prints the numbers
// Sampled to stay under ten seconds, see STEP_MS and MORE_SEEDS in stage_edges.ts.
import { describe, expect, it } from 'vitest';
import { SHAPE, TIGHT, edgeFaults, edgeLine, every, measureEdges, noEdges, playerEdges, type Edges } from './stage_edges';
import { playerScene } from './player_scene';
import { attackScene } from './stage_sim';
import type { EnemyType } from '../src/enemyDefs';
import { FREE_BEHIND, type FxDrawable } from '../src/pixel/fx/index';
import { playerScaleFor } from '../src/pixel/layout';
import { PLAYER_ATTACK_FX } from '../src/pixel/playerAttackFx';
import { PIXEL_ENEMIES, PIXEL_PLAYERS } from '../src/pixel/registry';

describe('the attacks of the players stay on the stage', () => {
  it.each(Object.keys(PLAYER_ATTACK_FX).filter((slug) => PIXEL_PLAYERS[slug]))('%s', (player) => {
    const edges = playerEdges(player, Object.keys(PIXEL_ENEMIES));
    if (process.env.EDGE_LOG) process.stdout.write(`${edgeLine(player, edges)}\n`);
    expect(edgeFaults(edges)).toEqual([]);
  }, 30_000);
});

describe('FREE_BEHIND says how many cells are free behind whoever is hit', () => {
  const [players, enemies] = [Object.keys(PIXEL_PLAYERS), Object.keys(PIXEL_ENEMIES)];
  // the next cell further out would touch the edge as measureEdges sees it
  it('behind the enemy', () => {
    const free = TIGHT.flatMap((stageW) => enemies.flatMap((enemy) => players.filter((p) => p !== 'archer').map((player) => {
      const { frame, target } = playerScene(player, enemy, { stageW, dpr: 1, scale: playerScaleFor(enemy as EnemyType) });
      return Math.floor((stageW - frame.left) / frame.scale - 2 - target.x);
    })));
    expect(FREE_BEHIND.enemy).toBe(Math.min(...free));
  });
  it('behind the player', () => {
    const free = TIGHT.flatMap((stageW) => enemies.filter((e) => PIXEL_ENEMIES[e].attackStyle !== 'ranged').flatMap((enemy) => players.map((player) => {
      const { frame, target } = attackScene(enemy, player, { stageW, dpr: 1 });
      return Math.floor(frame.left / frame.scale + target.x - 1);
    })));
    expect(FREE_BEHIND.player).toBe(Math.min(...free));
  });
});

describe('a shape may not be cut, loose chips may fly on', () => {
  /** these cells for one moment on a stage whose last column is 334 */
  const faults = (cells: readonly (readonly [number, number])[]) => {
    const edges = noEdges();
    measureEdges(edges, [{ id: 'cells', isDone: () => false, draw: (b) => cells.forEach(([x, y]) => b.put(x, y, 1)) }], { left: 0, top: 0, scale: 1 }, 335, [0], () => '');
    return edgeFaults(edges).map((s) => s.split(':')[0]);
  };
  const row = (n: number, at: (i: number) => [number, number]) => Array.from({ length: n }, (_, i) => at(i));
  it('a shape: four cells of it at the edge, not five', () => {
    const block = (high: number) => row(high * 5, (i) => [330 + (i % 5), 50 + Math.floor(i / 5)]);
    expect([faults(block(4)), faults(block(5))]).toEqual([[], ['right']]);
  });
  it('the same number of cells is a shape from SHAPE on', () => {
    expect([SHAPE - 1, SHAPE].map((n) => faults(row(n, (i) => [334, 50 + i])))).toEqual([[], ['right']]);
  });
  it('chips: not a crowd of them, and none on what is to be read', () => {
    expect([12, 13].map((n) => faults(row(n, (i) => [334, 50 + 2 * i])))).toEqual([[], ['right chips']]);
    expect([22, 23].map((n) => faults(row(n, (i) => [50 + 2 * i, 184])))).toEqual([[], ['bottom chips']]);
    expect(faults([[200, -20]])).toEqual(['hud']);
  });
});

describe('an attack that is pushed off the stage is found', () => {
  const a = playerScene('spellblade', 'goblin', { stageW: 335, dpr: 1 });
  /** the same attack, moved by so many cells */
  const moved = (dx: number, dy: number): Edges => {
    const fx: FxDrawable[] = a.fx.map((f) => ({ ...f, isDone: (t) => f.isDone(t), draw: (b, t) => f.draw({ put: (x, y, c) => b.put(x + dx, y + dy, c) }, t) }));
    const edges = noEdges();
    measureEdges(edges, fx, a.frame, 335, every(a.castStartMs, a.endMs, 16), () => 'moved');
    return edges;
  };
  it('where it is, it is fine', () => expect(edgeFaults(moved(0, 0))).toEqual([]));
  it.each([['left', -80, 0], ['right', 30, 0], ['bottom', 0, 40], ['above', -30, -90], ['hud', 0, -20]] as const)('%s', (side, dx, dy) => {
    expect(edgeFaults(moved(dx, dy)).map((s) => s.split(':')[0])).toContain(side);
  });
  it('one that is over the line may stay as it is, but not get worse, and is taken off the list once it is fixed', () => {
    const edges: Edges = { ...noEdges(), right: { n: 6, at: '' } };
    expect([5, 6, 7].map((n) => edgeFaults(edges, { right: n }).length)).toEqual([1, 0, 0]);
    expect(edgeFaults(noEdges(), { right: 6 })).toHaveLength(1);
  });
});
