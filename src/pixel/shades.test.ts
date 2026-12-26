import { describe, expect, it } from 'vitest';
import { meleeOffsetAt, meleePlan } from './attackStyle';
import { PixelBuffer, RAMPS, unpack } from './fx/index';
import type { CellImage } from './fx/body';
import { actionBox } from './layout';
import type { PixelAction } from './manifest';
import { PIXEL_PLAYERS } from './registry';
import { startShades } from './shades';

const attack = PIXEL_PLAYERS.spellblade!.actions.attack;
const [W, H] = [260, 110];
const S = 2;
const START = 1000;
/** a man of 20 x 60 cells round the anchor, one cell wider in each later drawing, who holds a blade out in front until he strikes */
const man = (a: PixelAction, frame: number): CellImage => {
  const [width, height] = a.cell;
  const data = new Uint32Array(width * height);
  const [ax, ay] = a.anchor.map(Math.floor);
  for (let y = ay - 60; y < ay; y++) for (let x = ax - 10; x < ax + 10 + frame; x++) data[y * width + x] = 0xff112233;
  const strikes = a.events.find((e) => e.name === 'hit')!.frame;
  if (frame < strikes) for (let x = ax + 10; x < Math.min(width, ax + 40); x++) data[(ay - 45) * width + x] = 0xff112233;
  return { width, height, data };
};
const footX = 120;
const footY = 200;
const frame = { left: 0, top: 0, scale: S };
const home = actionBox(attack, S, footX, footY, false);
const make = (targetX: number, read: typeof man | (() => null) = man) => {
  const plan = meleePlan(attack, 20, footX, targetX, S);
  return { plan, left: startShades({ attack, plan, home, frame, flip: false, startMs: START, ramp: RAMPS.arcane, seed: 3, read }) };
};
const draw = (left: NonNullable<ReturnType<typeof startShades>>, t: number) => {
  const b = new PixelBuffer(W, H);
  left.draw(b, START + t);
  return b;
};

describe('after-images of a dash', () => {
  it('two outlines stand behind him, never on him, and are gone before he walks back', () => {
    const { plan, left } = make(footX + 160);
    expect(plan.dashPx).toBe(120);
    const known = new Set(RAMPS.arcane);
    let most = 0;
    for (let t = 0; t < plan.totalMs; t += 8) {
      const b = draw(left!, t);
      const n = b.countDrawn();
      most = Math.max(most, n);
      if (t >= plan.returnStartMs - 20) expect(n, `t=${t}`).toBe(0);
      const k = [...attack.startsMs].filter((s) => s <= t).length - 1;
      const me = man(attack, k);
      const [ox, oy] = [Math.round((home.left + meleeOffsetAt(plan, t)) / S), Math.round(home.top / S)];
      b.data.forEach((c, i) => {
        if (!c) return;
        expect(unpack(c)[3]).toBe(255);
        expect(known.has(c)).toBe(true);
        const [x, y] = [(i % W) - ox, Math.floor(i / W) - oy];
        const onHim = x >= 0 && y >= 0 && x < me.width && y < me.height && me.data[y * me.width + x] !== 0;
        expect(onHim, `t=${t} ${x},${y}`).toBe(false);
      });
    }
    expect(most).toBeGreaterThan(600);
  });

  it('nothing of them is ahead of him: a blade the outline holds out in front would look like a third one of his', () => {
    const { plan, left } = make(footX + 110);
    let seen = 0;
    for (let t = 0; t < plan.returnStartMs; t += 8) {
      const middle = Math.round((home.left + meleeOffsetAt(plan, t)) / S) + Math.round(attack.anchor[0]);
      draw(left!, t).data.forEach((c, i) => {
        if (c && i % W > middle) expect.fail(`t=${t}: ${(i % W) - middle} cells ahead of his middle`);
        if (c) seen++;
      });
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('none is cut off by the left edge of the stage, however close to it he starts', () => {
    const near = { ...home, left: -22 };
    const plan = meleePlan(attack, 20, footX, footX + 160, S);
    const reaching = (a: PixelAction, f: number): CellImage => {
      const him = man(a, f);
      him.data.fill(0xff112233, (Math.floor(a.anchor[1]) - 40) * him.width, (Math.floor(a.anchor[1]) - 40) * him.width + 20); // a blade held out behind
      return him;
    };
    const left = startShades({ attack, plan, home: near, frame: { left: -S, top: 0, scale: S }, flip: false, startMs: START, ramp: RAMPS.arcane, seed: 3, read: reaching })!;
    // column 0 of this layer is outside the stage, column 1 is its first one
    let first = W;
    for (let t = 0; t < plan.returnStartMs; t += 8) draw(left, t).data.forEach((c, i) => { if (c) first = Math.min(first, i % W); });
    expect(first).toBe(2);
  });

  it('back in his place before he dashes again: they stand along the whole way, as if he had never left it', () => {
    const waits = { ...attack, events: [...attack.events, { name: 'dash', atMs: 160, frame: 0 }] };
    const from = (fromPx: number, homeMs?: readonly [number, number]) => {
      const plan = meleePlan(waits, 20, footX, footX + 160, S, 1, fromPx, homeMs);
      return startShades({ attack: waits, plan, home, frame, flip: false, startMs: START, ramp: RAMPS.arcane, seed: 3, read: man })!;
    };
    const [never, back, stayed] = [from(0), from(60, [-40, 160]), from(60)];
    for (const t of [240, 300, 340]) expect(draw(back, t).data, `t=${t}`).toEqual(draw(never, t).data);
    expect([240, 300, 340].some((t) => draw(stayed, t).data.some((c, i) => c !== draw(never, t).data[i]))).toBe(true);
  });

  it('the same moment always looks the same', () => {
    const [a, b] = [make(footX + 160).left!, make(footX + 160).left!];
    for (const t of [120, 260, 400]) expect(draw(a, t).data).toEqual(draw(b, t).data);
  });

  it('there is none without a dash worth the name, and none when the drawing cannot be read', () => {
    expect(make(footX + 44).left).toBeNull();
    expect(make(footX + 160, () => null).left).toBeNull();
  });
});
