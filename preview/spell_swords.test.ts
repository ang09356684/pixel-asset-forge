// @vitest-environment node
// spellblade: the light on her sword is drawn from a table (SWORD_AT in spellSwords.ts), and her three swords go in at places worked out from the size of
// whoever is hit. Here both are held against the drawings, without a browser. New drawings of her attack: measure the table again.
import { describe, expect, it } from 'vitest';
import { cellOf, playerScene } from './player_scene';
import type { EnemyType } from '../src/enemyDefs';
import { groundRow } from '../src/pixel/attackStyle';
import { SWORD_AT, goIn } from '../src/pixel/fx/effects/player/spellSwords';
import { enemyScaleOf, playerScaleFor } from '../src/pixel/layout';
import { PIXEL_ENEMIES, PIXEL_PLAYERS } from '../src/pixel/registry';
import { struckAt } from '../src/pixel/struck';

describe('the table says where her sword is', () => {
  it.each(SWORD_AT.map((s, i) => [i, s] as const))('drawing %i', (i, { guard, tip }) => {
    const c = cellOf(PIXEL_PLAYERS.spellblade.actions.attack, i, false)!;
    const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < c.width && y < c.height && !!c.data[Math.floor(y) * c.width + Math.floor(x)];
    const long = Math.hypot(tip[0] - guard[0], tip[1] - guard[1]);
    const d = [(tip[0] - guard[0]) / long, (tip[1] - guard[1]) / long];
    const on = (s: number) => solid(guard[0] + d[0] * s, guard[1] + d[1] * s);
    // steel all the way, and an end to it within two cells of the point
    for (let s = 0; s < long - 1; s += 0.5) expect(on(s), `${s.toFixed(1)} of ${long.toFixed(1)}`).toBe(true);
    expect(on(long + 2.5)).toBe(false);
  });
});

describe('the three swords go into him', () => {
  it.each(Object.keys(PIXEL_ENEMIES))('%s', (slug) => {
    const enemy = PIXEL_ENEMIES[slug];
    const k = enemyScaleOf(enemy);
    for (const stageW of [335, 307]) {
      const { frame, feet, target } = playerScene('spellblade', slug, { stageW, dpr: 1, scale: playerScaleFor(slug as EnemyType) });
      const him = struckAt(enemy, { footX: feet.enemy, scale: k, flip: false, edge: stageW, frame }, cellOf);
      const { idle } = enemy.actions;
      const c = cellOf(idle, 0, false)!;
      goIn({ at: target, groundY: groundRow(frame, feet.y), body: () => him }).forEach((p, i) => {
        const x = (p.x * frame.scale + frame.left - feet.enemy) / k + idle.anchor[0];
        const y = (p.y * frame.scale + frame.top - feet.y) / k + idle.anchor[1];
        let n = 0;
        for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) if (c.data[Math.floor(y + dy) * c.width + Math.floor(x + dx)]) n++;
        expect(n / 49, `sword ${i + 1}, ${stageW} px`).toBeGreaterThan(0.7);
      });
    }
  });
});
