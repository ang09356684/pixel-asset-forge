import { describe, expect, it } from 'vitest';
import { PixelBuffer } from './buffer';
import { RAMPS } from './color';
import type { BlowParams } from './effects/enemy/meleeHits';
import { PETALS_MS, petalBlow, petalDraw, petalSeam, petalTurn } from './effects/player/petalCut';

const [W, H, TIP] = [240, 200, { x: 120, y: 100 }];
const blow = (t: number, more: Partial<Pick<BlowParams, 'openMs' | 'wide' | 'seed' | 'groundY' | 'body'>> = {}) => {
  const b = new PixelBuffer(W, H);
  petalBlow.draw(b, t, { at: TIP, angle: 0, forward: 1, ramp: RAMPS.sakura, seed: 3, openMs: 260, ...more });
  return b;
};
const same = (a: PixelBuffer, b: PixelBuffer) => a.data.every((c, i) => c === b.data[i]);
const DARK = RAMPS.sakura.slice(0, 3);
const cells = (b: PixelBuffer) => [...b.data].flatMap((c, i) => (c ? [{ x: i % W, y: Math.floor(i / W), c }] : []));

describe('samurai: the draw, the quiet, the petals', () => {
  it('while he puts the sword away nothing moves, however long that takes', () => {
    for (const openMs of [220, 260, 340]) for (let t = 64; t < openMs; t += 12) expect(same(blow(t, { openMs }), blow(60, { openMs })), `${openMs}: ${t}`).toBe(true);
  });

  it('the line opens when the sword is home, not before, and 280 ms later all is gone', () => {
    for (const openMs of [220, 260, 340]) {
      const quiet = blow(openMs - 1, { openMs }).countDrawn();
      expect(blow(openMs + 40, { openMs }).countDrawn()).toBeGreaterThan(quiet * 2);
      expect(blow(openMs + PETALS_MS, { openMs }).countDrawn()).toBe(0);
      expect(petalBlow.durationMs({ at: TIP, angle: 0, forward: 1, ramp: RAMPS.sakura, openMs })).toBe(openMs + 280);
    }
  });

  it('is no minus: a thin line that rises and reaches past whoever is hit', () => {
    for (const wide of [20, 31, 39]) {
      const lit = cells(blow(120, { wide })).filter(({ c }) => !DARK.includes(c));
      const [x0, x1] = [Math.min(...lit.map((p) => p.x)), Math.max(...lit.map((p) => p.x))];
      const height = (x: number) => { const ys = lit.filter((p) => p.x === x).map((p) => p.y); return ys.reduce((a, b) => a + b, 0) / ys.length; };
      expect(height(x0) - height(x1), `${wide}`).toBeGreaterThan((x1 - x0) * 0.3);
      expect(TIP.x - x0, `${wide}`).toBeGreaterThan(10);
      expect(x1 - TIP.x, `${wide}`).toBeGreaterThan(Math.min(wide - 4, 44));
      for (let x = x0; x <= x1; x++) expect(lit.filter((p) => p.x === x).length).toBeLessThanOrEqual(3);
    }
  });

  it('is no sword in his hand: while he puts his own away, the line begins clear of the hilt, which comes up to 18 cells from the tip', () => {
    for (const wide of [20, 31, 65]) for (const moved of [undefined, 0, 12]) for (const t of [100, 180, 250]) {
      expect(TIP.x - blow(t, { wide, body: body(moved) }).bounds()!.x0, `${wide}, moved ${moved}, ${t} ms`).toBeLessThan(15);
    }
  });

  it('the petals leave the face of the target free once they are out, and never reach his own', () => {
    for (let seed = 1; seed <= 20; seed++) {
      for (let t = 175; t < PETALS_MS; t += 10) {
        const drawn = cells(blow(260 + t, { seed }));
        expect(drawn.filter((p) => Math.abs(p.x - TIP.x) < 8 && p.y > TIP.y - 22 && p.y < TIP.y).length, `seed ${seed}, ${t} ms`).toBe(0);
        expect(Math.min(TIP.x, ...drawn.map((p) => p.x)), `seed ${seed}, ${t} ms`).toBeGreaterThan(TIP.x - 29);
      }
    }
  });

  const body = (moved?: number) => () => ({ x: 0, tall: 60, cell: 1, edge: W, top: 0, moved });
  it('no petal is a heart: its nick is never within 40 degrees of straight up, wherever it is blown to', () => {
    for (let to = 0; to < 360; to += 5) {
      for (let u = 0; u <= 1; u += 0.02) {
        const turn = petalTurn(Math.cos((to * Math.PI) / 180) * 30, Math.sin((to * Math.PI) / 180) * 30, u);
        expect(Math.sin(turn), `${to}: ${u}`).toBeGreaterThan(-Math.cos((40 * Math.PI) / 180));
      }
    }
  });

  it('goes with whoever was hit when he is pushed back, line and petals', () => {
    for (const t of [10, 120, 320, 440]) {
      expect(same(blow(t, { body: body() }), blow(t)), `${t}`).toBe(true);
      const moved = new Set(cells(blow(t, { body: body(11.6) })).map((p) => `${p.x} ${p.y} ${p.c}`));
      const there = cells(blow(t)).map((p) => `${p.x + 12} ${p.y} ${p.c}`);
      expect(there.length, `${t}`).toBe(moved.size);
      expect(there.filter((k) => !moved.has(k)), `${t}`).toEqual([]);
    }
  });

  it('goes with one who has walked on towards him as well, but not over his own face', () => {
    for (const moved of [-6, -14]) {
      const middle = (t: number, b = blow(t, { body: body(moved) }).bounds()!) => (b.x0 + b.x1) / 2;
      const still = blow(120).bounds()!;
      expect(middle(120), `${moved}`).toBeLessThan((still.x0 + still.x1) / 2 + moved / 2 + 1);
      for (let seed = 1; seed <= 6; seed++) {
        for (let t = 0; t < PETALS_MS; t += 20) {
          const drawn = cells(blow(260 + t, { seed, body: body(moved) })).filter((p) => p.y < TIP.y - 3);
          expect(Math.min(TIP.x, ...drawn.map((p) => p.x)), `${moved} seed ${seed}, ${t} ms`).toBeGreaterThan(TIP.x - 32);
        }
      }
    }
  });

  it('the petals stay on the stage, however near he has come: hearts and TARGET are right above it', () => {
    const top = TIP.y - 41; // the stage of a phone
    for (const wide of [17, 26, 39]) for (const moved of [12, 0, -8, -14, -20, -26]) for (let seed = 1; seed <= 10; seed++) {
      for (let t = 0; t < PETALS_MS; t += 20) {
        const b = blow(260 + t, { seed, wide, body: () => ({ ...body(moved)(), top }) }).bounds();
        expect(b?.y0 ?? top, `wide ${wide}, moved ${moved}, seed ${seed}, ${t} ms`).toBeGreaterThanOrEqual(top - 1);
      }
    }
  });

  it('whoever it fells comes open where the line is, wherever it has gone, and not beyond its ends', () => {
    for (const forward of [1, -1] as const) for (const moved of [0, 11, -6]) {
      const p = { at: TIP, angle: 0, forward, ramp: RAMPS.sakura, wide: 31, openMs: 260, body: body(moved) };
      const b = new PixelBuffer(W, H);
      petalBlow.draw(b, 120, p);
      const near = petalSeam(p);
      const line = cells(b).filter(({ c }) => !DARK.includes(c));
      const [x0, x1] = [Math.min(...line.map((q) => q.x)), Math.max(...line.map((q) => q.x))];
      for (const q of line.filter(({ x }) => x > x0 + 4 && x < x1 - 4)) expect(near(q.x + 0.5, q.y + 0.5), `${forward} ${moved}: ${q.x},${q.y}`).toBeLessThan(2.5);
      const { x, y } = line[Math.floor(line.length / 2)];
      expect(near(x, y - 20)).toBeGreaterThan(12);
      expect(Math.min(near(x0 - 6, y), near(x1 + 6, y))).toBeGreaterThan(12);
    }
  });

  it('the light is behind the tip of the sword until the hit, turned round as well: the blow is not to be seen before it counts', () => {
    const draw = (forward: 1 | -1, t: number) => {
      const b = new PixelBuffer(W, H);
      petalDraw.draw(b, t, { centre: TIP, radius: 40, from: 0, to: 1, dir: forward, width: 10, seed: 3, hit: TIP, ramp: RAMPS.sakura });
      return b.bounds()!;
    };
    for (const t of [20, 40, 58]) {
      expect(TIP.x - draw(1, t).x0, `${t}`).toBeGreaterThan(10);
      expect(draw(1, t).x1 - TIP.x, `${t}`).toBeLessThan(3);
      expect(draw(-1, t).x1 - TIP.x, `${t}`).toBeGreaterThan(10);
      expect(TIP.x - draw(-1, t).x0, `${t}`).toBeLessThan(3);
    }
    expect(TIP.x - draw(1, 58).x1).toBeLessThan(6);
  });
});
