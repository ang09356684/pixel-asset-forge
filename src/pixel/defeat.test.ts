import { beforeEach, describe, expect, it } from 'vitest';
import { ADVENTURE_CONFIG } from '../config';
import { DEFEAT_BODY_MS, startDefeat, type DefeatSpec, type SpritePose } from './defeat';
import { cellFromRgba } from './fx/body';
import { PixelBuffer } from './fx/buffer';
import { L, packRgb, RAMPS, unpack, type Packed } from './fx/color';
import { DEFEAT_HOLD_MS, DEFEAT_MS } from './fx/effects/defeatCommon';
import { renderFx } from './fx/render';
import { setPixelSource, type Pixels } from './spriteCell';
import { actionBox } from './layout';
import { buildAction } from './manifest';

// ─── a 2-column atlas of three 21×40 drawings: lopsided figures with a hole, every pixel its own colour ───
const CW = 21;
const CH = 40;
const action = buildAction(
  { image: 'a.png', cell: [CW, CH], columns: 2, frames: 3, durationsMs: [100, 100, 100], anchor: [9, 39], loop: true, events: [] },
  '/x/a.png',
);
/** colour of cell (x, y) of drawing f as stored in the atlas; 0 = empty */
const atlasAt = (f: number, x: number, y: number): Packed => {
  const inside = x >= 2 + f && x < 17 && y >= 3 && !(x > 7 && x < 10 && y > 10 && y < 15) && !(x > 12 && y < 12);
  return inside ? packRgb(40 + x * 7, 30 + y * 5, 60 + f * 50) : 0;
};
const atlas = (() => {
  const w = CW * 2;
  const bytes = new Uint8ClampedArray(w * CH * 2 * 4);
  for (let f = 0; f < 3; f++)
    for (let y = 0; y < CH; y++)
      for (let x = 0; x < CW; x++) {
        const c = atlasAt(f, x, y);
        if (c) bytes.set(unpack(c), ((Math.floor(f / 2) * CH + y) * w + (f % 2) * CW + x) * 4);
      }
  return { w, bytes };
})();

/** what the pictures are read from; null = not loaded */
let pixels: Pixels | null;
beforeEach(() => {
  pixels = { width: atlas.w, height: atlas.bytes.length / 4 / atlas.w, data: new Uint8Array(atlas.bytes) };
  setPixelSource(() => pixels);
});

const STAGE = { stageW: 335, stageH: 185 };
const START = 5000;
const poseAt = (scale: number, footX: number, flip: boolean, frame: number): SpritePose => {
  const { left, top } = actionBox(action, scale, footX, STAGE.stageH - 4, flip);
  return { action, frame, flip, scale, left, top };
};
const SUNDER: DefeatSpec = { kind: 'sunder', ramp: 'mane' };
const MELT: DefeatSpec = { kind: 'melt', ramp: 'rot' };
const SPECS: DefeatSpec[] = [
  { kind: 'disintegrate', ramp: 'steel' },
  { kind: 'burn', ramp: 'fire' },
  { kind: 'collapse', ramp: 'earth' },
  SUNDER,
  MELT,
  { kind: 'tumble', ramp: 'boulder' },
  { kind: 'unhorse', ramp: 'thorn' },
  { kind: 'slump', ramp: 'bristle' },
  { kind: 'quench', ramp: 'fire' },
  { kind: 'moult', ramp: 'naga' },
];
/** colours an effect brings along besides its ramp */
const EXTRA: Partial<Record<DefeatSpec['kind'], readonly Packed[]>> = { burn: RAMPS.ash, sunder: [...RAMPS.horn, ...RAMPS.nature], tumble: [...RAMPS.moss], unhorse: [...RAMPS.ash, ...RAMPS.blood, ...RAMPS.bone, ...RAMPS.earth, ...RAMPS.iron], slump: [...RAMPS.bone, ...RAMPS.earth, ...RAMPS.iron, ...RAMPS.rust], moult: [...RAMPS.scales] };
/** kinds that paint the body in other colours as they go */
const REPAINTED = new Set<DefeatSpec['kind']>(['sunder', 'moult']);
/** kinds that leave nothing at all once the body is gone */
const SPENT = new Set<DefeatSpec['kind']>(['quench']);
const begin = (spec: DefeatSpec, pose: SpritePose, enemyId = 7) => startDefeat({ spec, enemyId, pose, ...STAGE, dir: 1, startMs: START });
function frameAt(show: NonNullable<ReturnType<typeof begin>>, t: number): PixelBuffer {
  const buf = new PixelBuffer(show.width, show.height);
  renderFx(buf, show.instances, START + t);
  return buf;
}

const CASES = SPECS.flatMap((spec) =>
  ([[2, 288], [2.5, 287], [2.5, 60]] as const).flatMap(([scale, footX]) =>
    [false, true].map((flip) => ({ name: `${spec.kind} ${scale}x foot ${footX} ${flip ? 'mirrored' : 'as drawn'}`, spec, scale, footX, flip })),
  ),
);

describe.each(CASES)('defeat effect: $name', ({ spec, scale, footX, flip }) => {
  const pose = poseAt(scale, footX, flip, 2);

  it('opens with the drawing on screen, pixel for pixel in the same place', () => {
    const show = begin(spec, pose)!;
    expect(show.frame.scale).toBe(scale);
    for (const t of [0, DEFEAT_HOLD_MS - 1]) {
      const buf = frameAt(show, t);
      const want = new PixelBuffer(show.width, show.height);
      for (let y = 0; y < CH; y++)
        for (let x = 0; x < CW; x++) {
          // where PixelSprite puts this cell on the stage → layer pixel
          const col = (pose.left + x * scale - show.frame.left) / scale;
          const row = (pose.top + y * scale - show.frame.top) / scale;
          expect(Math.abs(col - Math.round(col)) + Math.abs(row - Math.round(row))).toBeLessThan(1e-9);
          want.put(Math.round(col), Math.round(row), atlasAt(2, flip ? CW - 1 - x : x, y));
        }
      expect(want.countDrawn()).toBeGreaterThan(300);
      expect(buf.data).toEqual(want.data);
    }
  });

  it('draws opaque pixels only, in the sprite’s or the ramps’ colours, and loose pieces only on the stage', () => {
    const show = begin(spec, pose)!;
    const own = new Set<Packed>();
    for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) own.add(atlasAt(2, x, y));
    const allowed = new Set<Packed>([...own, ...RAMPS[spec.ramp], ...(EXTRA[spec.kind] ?? [])]);
    let most = 0;
    for (let t = 0; t < DEFEAT_MS; t += 16) {
      const buf = frameAt(show, t);
      const wrong = { alpha: 0, colour: 0, place: 0 };
      buf.data.forEach((c, i) => {
        if (!c) return;
        const left = show.frame.left + (i % show.width) * scale;
        const top = show.frame.top + Math.floor(i / show.width) * scale;
        if (unpack(c)[3] !== 255) wrong.alpha++;
        if (!allowed.has(c)) wrong.colour++;
        if (left < 0 || top < 0 || left + scale > STAGE.stageW || top + scale > STAGE.stageH) wrong.place++;
      });
      expect(wrong).toEqual({ alpha: 0, colour: 0, place: 0 });
      if (t > DEFEAT_BODY_MS) most = Math.max(most, buf.countDrawn());
    }
    if (!SPENT.has(spec.kind)) expect(most).toBeGreaterThan(20); // pieces are still flying after the body is gone
  });

  it('is the same picture for the same input, and another one for another enemy', () => {
    for (const t of [30, 120, 220, 400]) {
      expect(frameAt(begin(spec, pose)!, t).data).toEqual(frameAt(begin(spec, pose)!, t).data);
    }
    expect(frameAt(begin(spec, pose, 8)!, 220).data).not.toEqual(frameAt(begin(spec, pose, 7)!, 220).data);
  });

  it('is over within a second', () => {
    const show = begin(spec, pose)!;
    expect(DEFEAT_MS).toBeLessThanOrEqual(1000);
    expect(frameAt(show, DEFEAT_MS - 100).countDrawn()).toBeLessThan(40); // it thins out, it is not cut off
    expect(frameAt(show, DEFEAT_MS).countDrawn()).toBe(0);
    const end = Array.from({ length: DEFEAT_MS + 1 }, (_, t) => t).find((t) => show.instances.every((i) => i.isDone(START + t)))!; // some are over sooner
    expect(end).toBeGreaterThan(DEFEAT_BODY_MS);
    expect(frameAt(show, end - 1).countDrawn()).toBeLessThan(40);
  });
});

describe('the body is gone before the next enemy steps in', () => {
  it('leaves no pixel of the sprite standing at DEFEAT_BODY_MS, which is before ENEMY_DEATH_FADE_MS', () => {
    expect(DEFEAT_BODY_MS).toBeLessThan(ADVENTURE_CONFIG.ENEMY_DEATH_FADE_MS);
    for (const spec of SPECS.filter((s) => !REPAINTED.has(s.kind))) {
      const show = begin(spec, poseAt(2, 288, false, 0))!;
      // a standing pixel has its own colour, or (burn) one of the two scorched blacks no loose piece uses
      const own = new Set<Packed>([...frameAt(show, 0).data, RAMPS.ash[L.shadow], RAMPS.ash[L.dark]]);
      const standing = (t: number) => frameAt(show, t).data.filter((c) => c && own.has(c)).length;
      expect(standing(DEFEAT_BODY_MS / 2)).toBeGreaterThan(50);
      expect(standing(DEFEAT_BODY_MS)).toBe(0);
    }
  });
  it('sparse: the same peeling, but much less is in the air when the next enemy steps in', () => {
    const drawn = (sparse: boolean, t: number) => frameAt(begin({ kind: 'disintegrate', ramp: 'moon', sparse }, poseAt(2, 288, false, 0))!, t).countDrawn();
    expect(drawn(true, 0)).toBe(drawn(false, 0));
    expect(drawn(true, 300)).toBeLessThan(drawn(false, 300) * 0.7);
  });
  it('disintegrate without sparse is, pixel for pixel, what it was before sparse was added', () => {
    // checksum of 100 frames, taken from the version without the option; it only changes when the look of every such enemy is meant to change
    const sum = (enemyId: number) => {
      const show = begin({ kind: 'disintegrate', ramp: 'steel' }, poseAt(2, 288, false, 0), enemyId)!;
      let h = 0x811c9dc5;
      for (let t = 0; t < DEFEAT_MS; t += 8) for (const c of frameAt(show, t).data) h = Math.imul(h ^ c, 0x01000193) >>> 0;
      return h;
    };
    expect([sum(1), sum(7)]).toEqual([1882087118, 3953132433]);
  });
  it.each(SPECS)('$kind: nothing has the shape of the figure any more when the next enemy comes', (spec) => {
    const show = begin(spec, poseAt(2, 288, false, 0))!;
    const first = frameAt(show, 0);
    const middle = (first.bounds()!.y0 + first.bounds()!.y1) / 2;
    const now = frameAt(show, ADVENTURE_CONFIG.ENEMY_DEATH_FADE_MS);
    /** how much of the figure's own place is still drawn on, down to row `end` */
    const covered = (end: number) => {
      const own = [...first.data.keys()].filter((i) => first.data[i] && i / show.width < end);
      return own.filter((i) => now.data[i]).length / own.length;
    };
    expect(covered(middle)).toBeLessThan(0.35);
    expect(covered(show.height)).toBeLessThan(0.4);
  });
  it('peels from the head down, burns from the feet up', () => {
    const rowsAt = (spec: DefeatSpec) => {
      const show = begin(spec, poseAt(2, 288, false, 0))!;
      const first = frameAt(show, 0);
      const now = frameAt(show, DEFEAT_BODY_MS * 0.62);
      const b = first.bounds()!;
      const mid = Math.floor((b.y0 + b.y1) / 2);
      const kept = { upper: 0, lower: 0 };
      first.data.forEach((c, i) => {
        // what still has a pixel in place that is not a ramp's bright end: standing body (own colour or scorched)
        const lit = (RAMPS[spec.ramp] as readonly Packed[]).includes(now.data[i]);
        if (c && now.data[i] && !lit) kept[Math.floor(i / show.width) <= mid ? 'upper' : 'lower']++;
      });
      return kept;
    };
    const peel = rowsAt(SPECS[0]);
    expect(peel.lower).toBeGreaterThan(peel.upper * 3);
    const flame = rowsAt(SPECS[1]);
    expect(flame.upper).toBeGreaterThan(flame.lower);
  });
  it('collapses: whole pieces of the sprite come down onto the ground row, none goes up or below it', () => {
    const show = begin(SPECS[2], poseAt(2, 288, false, 0))!;
    const own = new Set<Packed>();
    for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) own.add(atlasAt(0, x, y));
    for (const c of [...RAMPS.earth, 0]) own.delete(c);
    const bodyAt = (t: number) => {
      const rows: number[] = [];
      const buf = frameAt(show, t);
      buf.data.forEach((c, i) => void (own.has(c) && rows.push(Math.floor(i / show.width))));
      return { n: rows.length, top: Math.min(...rows), low: buf.bounds()!.y1 };
    };
    const first = bodyAt(0);
    let last = first.top;
    for (let t = 60; ; t += 10) {
      const now = bodyAt(t);
      if (now.n === 0) break;
      expect(now.top, `${t} ms`).toBeGreaterThanOrEqual(last - 3); // a turning piece may lift a corner
      last = Math.max(last, now.top);
    }
    expect(last).toBeGreaterThan(first.top + 10);
    for (let t = 0; t < DEFEAT_MS - 100; t += 20) expect(bodyAt(t).low, `${t} ms`).toBeLessThanOrEqual(first.low);
  });
  it('melt: the whole figure sinks, no hole opens in it, and a low puddle is all that is left for the next enemy', () => {
    const show = begin(MELT, poseAt(2, 288, false, 0))!;
    const first = frameAt(show, 0);
    const whole = first.bounds()!;
    // the highest row that is more than a bubble (up to 6 px wide)
    const heights = [60, 120, 180, 240, DEFEAT_BODY_MS].map((t) => {
      const b = frameAt(show, t);
      const wide = (y: number) => b.data.subarray(y * show.width, (y + 1) * show.width).filter(Boolean).length > 6;
      return whole.y1 - Array.from({ length: show.height }, (_, y) => y).find(wide)!;
    });
    expect([...heights].sort((a, b) => b - a)).toEqual(heights);
    expect(heights[4]).toBeLessThan((whole.y1 - whole.y0) * 0.35);
    // down every column: nothing is cut off and hangs in the air (the puddle under it is one more run)
    const runs = (b: PixelBuffer, x: number) =>
      Array.from({ length: show.height }, (_, y) => y).filter((y) => b.data[y * show.width + x]).filter((y, i, ys) => i > 0 && y - ys[i - 1] > 3).length;
    for (const t of [80, 140, 200]) {
      const now = frameAt(show, t);
      for (let x = whole.x0; x <= whole.x1; x++) expect(runs(now, x) - runs(first, x), `${t} ms, column ${x}`).toBeLessThanOrEqual(1);
    }
  });
  it('sunder: the figure turns into light and stays in one piece at first, and what is left at DEFEAT_BODY_MS is loose motes', () => {
    const show = begin(SUNDER, poseAt(2, 288, false, 0))!;
    expect(frameAt(show, 100).data.some((c) => (RAMPS.mane as readonly Packed[]).includes(c))).toBe(true);
    // solid = a pixel with all four neighbours drawn: a shape has many of them, a cloud of motes has few
    const solid = (t: number) => {
      const b = frameAt(show, t);
      return b.data.reduce((n, c, i) => n + (c && [1, -1, show.width, -show.width].every((d) => b.data[i + d]) ? 1 : 0), 0);
    };
    expect(solid(100)).toBeGreaterThan(solid(0) * 0.8);
    expect(solid(DEFEAT_BODY_MS)).toBeLessThan(solid(0) * 0.12);
  });
});

describe('no pixels to work with → no effect, no error', () => {
  const pose = poseAt(2, 288, false, 0);
  it('image not loaded', () => {
    pixels = null;
    expect(begin(SPECS[0], pose)).toBeNull();
  });
  it('an empty drawing', () => {
    pixels = { ...pixels!, data: new Uint8Array(pixels!.data.length) };
    expect(begin(SPECS[0], pose)).toBeNull();
  });
});

describe('cellFromRgba', () => {
  it('drops see-through pixels, makes the rest opaque, mirrors', () => {
    const c = cellFromRgba([10, 20, 30, 255, 1, 2, 3, 0, 9, 9, 9, 200], 3, 1, true);
    expect([...c.data]).toEqual([packRgb(9, 9, 9), 0, packRgb(10, 20, 30)]);
  });
});

describe('beaten by a cut that has left a line on him', () => {
  it.each(SPECS.map((spec) => [spec.kind, spec] as const))('%s: the body comes open along that line first, everything else is as ever', (_kind, spec) => {
    const pose = poseAt(2, 288, false, 2);
    const middle = pose.top + 20 * 2; // a level line through the middle of the body
    const plain = begin(spec, pose)!;
    const cut = startDefeat({ spec, enemyId: 7, pose, ...STAGE, dir: 1, startMs: START, seam: (_x, y) => Math.abs(y - middle) / 2 })!;
    expect(cut.instances[0].isDone(START + DEFEAT_MS)).toBe(plain.instances[0].isDone(START + DEFEAT_MS));
    let widest = 0;
    for (let t = 0; t < DEFEAT_MS; t += 10) {
      const [a, b] = [frameAt(plain, t), frameAt(cut, t)];
      const off = (y: number) => Math.abs(cut.frame.top + (y + 0.5) * 2 - middle) / 2;
      a.data.forEach((c, i) => {
        if (b.data[i] === c) return;
        const from = off(Math.floor(i / a.width));
        expect([b.data[i], t >= DEFEAT_HOLD_MS], `${t} ms, ${from} cells from the line`).toEqual([0, true]);
        widest = Math.max(widest, from);
      });
    }
    expect(widest).toBeGreaterThan(4);
    expect(widest).toBeLessThan(8);
  });
});
