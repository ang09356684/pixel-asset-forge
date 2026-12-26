import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PIXEL_PLAYERS } from '../../../registry';
import { CLONES, FEET, HANDS, MADE_FROM, SELF } from './ninjaShapes';

const { attack } = PIXEL_PLAYERS.ninja.actions;
const DRAWING = path.resolve(__dirname, '../../../../../game-ready/player/ninja/attack.png');

describe('the outlines of the clones', () => {
  it('are made from the drawings she has now (else: run preview/ninja_clones.py again)', () => {
    expect(createHash('sha256').update(fs.readFileSync(DRAWING)).digest('hex')).toBe(MADE_FROM);
  });

  it('know where her feet and her hand are', () => {
    const hits = attack.events.find((e) => e.name === 'hit')!.frame;
    const { emitters } = PIXEL_PLAYERS.ninja.cast!;
    expect(HANDS).toEqual([emitters[hits - 1], emitters[hits]]);
    expect(FEET).toEqual(attack.anchor);
    expect(SELF.map((rows) => rows.length)).toEqual([attack.cell[1], attack.cell[1]]);
  });

  it('are small enough to jump under the top of the stage, with the hand on the outline', () => {
    for (const [name, { rows, hand }] of Object.entries(CLONES)) {
      expect(new Set(rows.map((r) => r.length)).size, name).toBe(1);
      expect(rows.length, name).toBeLessThanOrEqual(60);
      expect(hand[0], name).toBeGreaterThan(rows[0].length / 2);
    }
  });
});
