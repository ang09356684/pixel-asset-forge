// What only spellblade's attack has to keep (spellSwords.ts). What every player's attack has to: ../playerAttackFx.test.ts, ../killingBlow.test.ts;
// that the sword is where the drawings have it, and that the three go into whoever is hit: preview/spell_swords.test.ts.
import { describe, expect, it } from 'vitest';
import { meleeDrawn, meleePlan, slashGeometry } from '../attackStyle';
import { PIXEL_PLAYERS } from '../registry';
import { PixelBuffer, RAMPS } from './index';
import { CHARGE_LEAD_MS, SWORD_AT, SWORDS_MS, spellCharge, spellSwords } from './effects/player/spellSwords';
import type { Struck } from './types';

const { attack } = PIXEL_PLAYERS.spellblade.actions;
const TIP = { x: 138, y: 60 };
const g = slashGeometry(TIP, 49.5, 1);
const HIM: Struck = { x: 145, tall: 72, cell: 1, edge: 180, top: 16 };
const at = { groundY: 110, body: () => HIM };
const cut = (t: number, more = {}) => {
  const b = new PixelBuffer(200, 130);
  spellCharge.draw(b, t, { centre: g.centre, radius: g.radius, from: g.from, to: g.to, dir: g.dir, width: 10, seed: 7, hit: TIP, ramp: RAMPS.mana, ...more });
  return b;
};
const blow = (t: number, more = {}, seed = 7) => {
  const b = new PixelBuffer(200, 130);
  spellSwords.draw(b, t, { at: TIP, angle: 0.55, forward: 1, seed, ramp: RAMPS.mana, ...at, ...more });
  return b;
};
const count = (b: PixelBuffer, colours: readonly number[]) => b.data.reduce((n, c) => n + (c && colours.includes(c) ? 1 : 0), 0);

describe('the light on her sword', () => {
  it('changes with her drawings, and the hit is where the manifest has it', () => {
    const hit = attack.events.find((e) => e.name === 'hit')!;
    expect(CHARGE_LEAD_MS).toBe(hit.atMs);
    expect(SWORD_AT.map((s) => s.ms)).toEqual(attack.startsMs.slice(0, SWORD_AT.length));
    expect(SWORD_AT[hit.frame].tip).toEqual([PIXEL_PLAYERS.spellblade.melee!.tip[0], PIXEL_PLAYERS.spellblade.melee!.tip[1] + 0.5]);
  });

  it('runs with her: so many cells behind, so many cells to the left', () => {
    for (const t of [0, 60, 130, 200]) {
      const [stands, runs] = [cut(t), cut(t, { drawn: () => ({ frame: SWORD_AT.filter((s) => t >= s.ms).length - 1, behind: 20 }) })];
      let n = 0;
      for (let y = 0; y < 130; y++) for (let x = 25; x < 175; x++) {
        const c = stands.data[y * 200 + x];
        if (c) n++;
        expect(runs.data[y * 200 + x - 20] === c, `${t} ms, ${x},${y}`).toBe(true);
      }
      expect(n, `${t} ms`).toBeGreaterThan(40);
    }
  });

  it('is on the drawing that is on the screen, not on the one the clock says: the browser shows a new drawing one picture later', () => {
    for (let i = 1; i < 6; i++) {
      const t = SWORD_AT[i].ms;
      expect(cut(t + 1, { drawn: () => ({ frame: i, behind: 0 }) }).data, `drawing ${i}`).toEqual(cut(t + 1).data);
      expect(cut(t + 1, { drawn: () => ({ frame: i - 1, behind: 0 }) }).data, `drawing ${i}`).not.toEqual(cut(t + 1).data);
    }
  });

  it('she is behind only while she dashes', () => {
    const plan = meleePlan(attack, 49.5, 50, 300, 2);
    const behind = (t: number) => meleeDrawn(plan, attack, t).behind;
    expect(behind(0) * 2).toBe(plan.dashPx);
    for (const t of [plan.dashInMs, CHARGE_LEAD_MS, plan.returnStartMs - 1]) expect(behind(t)).toBe(0);
    expect(behind(plan.totalMs) * 2).toBe(plan.dashPx);
    expect(Number.isInteger(behind(70))).toBe(true);
    expect(SWORD_AT.map((s) => meleeDrawn(plan, attack, s.ms).frame)).toEqual(SWORD_AT.map((_, i) => i));
  });

  it('is there with nobody in front of her (the preview of the player)', () => {
    for (let t = 0; t < CHARGE_LEAD_MS; t += 20) expect(cut(t).countDrawn(), `${t} ms`).toBeGreaterThan(40);
  });

  it('nothing in it is white shortly before the hit: white is the hit', () => {
    const white = [RAMPS.mana[5], RAMPS.mana[6], RAMPS.holy[5], RAMPS.holy[6]];
    for (let t = CHARGE_LEAD_MS - 100; t < CHARGE_LEAD_MS; t += 4) expect(count(cut(t, at), white), `${t} ms`).toBe(0);
    expect(count(blow(0), white)).toBeGreaterThan(100);
  });

  it('is out before the next attack can begin, 140 ms after the hit: she holds the sword elsewhere by then', () => {
    // what is left is the stroke, and that hangs where it was
    const later = (t: number) => cut(CHARGE_LEAD_MS + t, at);
    const moved = (t: number) => cut(CHARGE_LEAD_MS + t, { ...at, drawn: () => ({ frame: 0, behind: 30 }) });
    expect(later(20).data).not.toEqual(moved(20).data);
    for (const t of [140, 180, 240]) expect(later(t).data, `${t} ms`).toEqual(moved(t).data);
  });
});

describe('the three swords', () => {
  const gold = RAMPS.holy.slice(3, 6);
  /** the gold of one: the second begins 5 ms after the hit */
  const one = count(blow(4), gold);
  it('the first is there before the hit; all three are in him 300 ms after it', () => {
    expect(count(cut(CHARGE_LEAD_MS - 60, at), gold)).toBeGreaterThan(30);
    expect(one).toBeGreaterThan(30);
    expect(count(blow(300), gold)).toBeGreaterThan(one * 2);
  });

  it('on the blow that fells him all three come as well, only faster', () => {
    for (const fell of [0, 16, 60]) {
      const most = Math.max(...Array.from({ length: 70 }, (_, i) => count(blow(i * 4, { fell: () => fell }), gold)));
      expect(most, `fell at ${fell}`).toBeGreaterThan(one * 2);
    }
  });

  it('they are whole where the effect layer begins below the top of the stage: she is smaller against a large enemy', () => {
    for (const tall of [90, 100, 110]) for (let t = 0; t < 300; t += 20) {
      // row 0 is the last one there is: a sword that reaches it is cut
      expect(blow(t, { body: () => ({ ...HIM, tall, cell: 4 / 3, top: -9 }) }).bounds()!.y0, `${tall} ${t}`).toBeGreaterThan(0);
    }
  });

  it('nothing of them is drawn above the stage, or past its side, whatever the size of him', () => {
    // the least room there is behind a small one and behind a large one, and plenty
    for (const [tall, edge] of [[66, 168], [78, 168], [78, 200], [112, 178], [112, 200]]) for (let seed = 1; seed < 6; seed++) for (let t = 0; t < SWORDS_MS; t += 12) {
      const b = blow(t, { body: () => ({ ...HIM, tall, edge }) }, seed).bounds();
      if (!b) continue;
      expect(b.y0, `${tall} ${edge} ${t}`).toBeGreaterThanOrEqual(HIM.top);
      if (t < 375) expect(b.x1, `${tall} ${edge} ${t}`).toBeLessThan(edge); // specks may fly on
    }
  });
});
