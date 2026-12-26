import { describe, expect, it } from 'vitest';
import { PixelBuffer } from './fx/buffer';
import { RAMPS } from './fx/color';
import { bronzeBell } from './fx/effects/player/bronzeBell';
import { skyWings } from './fx/effects/player/skyWings';
import type { Struck } from './fx/types';
import { PIXEL_ENEMIES } from './registry';
import { struckAt } from './struck';

const goblin = PIXEL_ENEMIES.goblin;
const at = { footX: 200, scale: 2.5, flip: false, edge: 307, frame: { left: 20, top: -40, scale: 2 } };
/** a drawing with everything in one column */
const column = (x: number) => ({ cell: [width, height] }: { cell: readonly [number, number] }) => {
  const data = new Uint32Array(width * height);
  for (let y = 0; y < height; y++) data[y * width + x] = 0xff112233;
  return { width, height, data };
};

describe('struckAt', () => {
  it('the middle of what is drawn, from the feet, in cells of the attacker; the middle of the cell until the drawing is there', () => {
    const idle = goblin.actions.idle;
    const early = struckAt(goblin, at, () => null);
    expect(early.x).toBeCloseTo((200 + (idle.cell[0] / 2 - idle.anchor[0]) * 2.5 - 20) / 2);
    const s = struckAt(goblin, at, column(3));
    expect(s.x).toBeCloseTo((200 + (3.5 - idle.anchor[0]) * 2.5 - 20) / 2);
    expect(s).toMatchObject({ cell: 1.25, edge: 143.5, top: 20, tall: (goblin.bodyHeightRows * 2.5) / 2 });
    // read once, mirrored with the drawing
    expect(struckAt(goblin, { ...at, flip: true }, () => null).x).toBeCloseTo((200 - (3.5 - idle.anchor[0]) * 2.5 - 20) / 2);
  });
});

describe('bronzeBell', () => {
  const GROUND = 118;
  const bell = (t: number, body: Struck) => {
    const b = new PixelBuffer(260, 130);
    bronzeBell.draw(b, t, { at: { x: 110, y: 66 }, angle: 0.55, forward: 1, groundY: GROUND, ramp: RAMPS.bronze, seed: 7, body: () => body });
    return b.bounds()!;
  };
  const body = { x: 120, tall: 72, cell: 1.25, edge: 260, top: 20 };
  it('stands around the body and goes with it, on the ground, never above the head and never off the stage', () => {
    for (let t = 0; t < bronzeBell.durationMs({} as never); t += 15) {
      const [a, b] = [bell(t, body), bell(t, { ...body, x: 140 })];
      if (t >= 60) expect([b.x0 - a.x0, b.x1 - a.x1], `t=${t}`).toEqual([20, 20]);
      for (const tall of [69, 72, 90, 116]) expect(bell(t, { ...body, tall }).y0, `t=${t} tall ${tall}`).toBeGreaterThan(GROUND - tall);
      expect(bell(t, { ...body, x: 135, edge: 140 }).x1, `t=${t}`).toBeLessThan(140);
      expect(a.y1).toBeLessThanOrEqual(GROUND + 1);
    }
  });
  it('his own face, 19 cells behind the palm and above it, stays free: the bell as it swings and every piece, however wide the enemy', () => {
    for (const tall of [60, 72, 90, 116]) for (const x of [95, 108, 120]) for (const fell of [null, 0, 60]) for (let t = 0; t < bronzeBell.durationMs({} as never); t += 8) {
      const b = new PixelBuffer(260, 130);
      bronzeBell.draw(b, t, { at: { x: 110, y: 66 }, angle: 0.55, forward: 1, groundY: GROUND, ramp: RAMPS.bronze, seed: 7, body: () => ({ ...body, tall, x }), fell: () => fell });
      const on = [...b.data.keys()].filter((i) => b.data[i] && i % b.width < 110 - 21 && Math.floor(i / b.width) < 61);
      expect(on.length, `t=${t} tall ${tall} x ${x} fell ${fell}`).toBe(0);
    }
  });
  it('the knock-back of the hurt drawing moves it too', () => {
    const middle = (t: number) => (bell(t, body).x0 + bell(t, body).x1) / 2;
    expect(middle(214)).toBeLessThan(middle(100));
  });
});

describe('skyWings', () => {
  const GROUND = 118;
  const body: Struck = { x: 124, tall: 72, cell: 1.25, edge: 260, top: 20 };
  const END = skyWings.durationMs({} as never);
  const wings = (t: number, tip: { x: number; y: number }, on: Partial<Struck> = {}) => {
    const b = new PixelBuffer(280, 130);
    skyWings.draw(b, t, { at: tip, angle: 0.55, forward: 1, groundY: GROUND, ramp: RAMPS.thunder, seed: 7, body: () => ({ ...body, ...on }) });
    return b;
  };
  const cells = (b: PixelBuffer) => [...b.data.keys()].filter((i) => b.data[i]).map((i) => [i % b.width, Math.floor(i / b.width)]);
  it('bolt, cracks and wings come out of the point the drawing gives (`tip`), wherever that is', () => {
    for (let t = 0; t < END; t += 15) {
      const [a, b] = [cells(wings(t, { x: 110, y: GROUND })), cells(wings(t, { x: 127, y: GROUND }))];
      expect(b, `t=${t}`).toEqual(a.map(([x, y]) => [x + 17, y]));
    }
    // a blade that is not all the way down: the wings stand on it, the floor stays where it is
    const [low, high] = [wings(130, { x: 110, y: GROUND }).bounds()!, wings(130, { x: 110, y: GROUND - 6 }).bounds()!];
    expect([high.y0, high.y1]).toEqual([low.y0 - 6, low.y1]);
  });
  it('never above the stage and never past the side behind the enemy, however tall he is and however close to it', () => {
    for (let t = 0; t < END; t += 15) for (const tall of [60, 72, 90, 116]) for (const edge of [128, 140, 165, 260]) {
      const b = wings(t, { x: 110, y: GROUND }, { tall, edge }).bounds();
      if (!b) continue;
      expect(b.y0, `t=${t} tall ${tall}`).toBeGreaterThanOrEqual(body.top);
      expect(b.x1, `t=${t} edge ${edge}`).toBeLessThan(edge);
    }
  });
  it('the wing on her side is lower than the other and stays below her chin beside the tallest too', () => {
    for (let t = 70; t < END; t += 15) for (const tall of [60, 72, 116]) {
      const hers = cells(wings(t, { x: 110, y: GROUND }, { tall })).filter(([x]) => x < 100);
      for (const [, y] of hers) expect(y, `t=${t} tall ${tall}`).toBeGreaterThanOrEqual(GROUND - 43);
    }
  });
});
