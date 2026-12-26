import { describe, expect, it } from 'vitest';
import { PixelBuffer, PixelRecorder } from './buffer';
import { RAMPS, fitRamp, makeRamp, unpack } from './color';
import { ellipsePixels } from './raster';
import { fitPhases, phaseAt, sequence } from './timeline';
import { fxInstance, type FxDrawable } from './types';
import { renderFx } from './render';
import { POP_MS, circleSpec, drawCircleUnfold, spinAt, structureCompleteAt, unfoldPhases, type CircleVariant } from './effects/magicCircle';
import { ORB_FIZZLE_MS, SpellCast, castWindowMs } from './effects/spellCast';
import { flightPixel } from './effects/orb';
import { slash, SLASH_MS } from './effects/slash';
import { hitSpark, HIT_SPARK_MS } from './effects/hitSpark';
import { dust, DUST_MS } from './effects/dust';
import { arrowTrail } from './effects/arrowTrail';
import type { ImpactVariant } from './effects/impact';

const W = 168;
const H = 113;
const EMITTER = { x: 58, y: 48 };
const AIM = { x: 134, y: 64 };

function frame(list: FxDrawable[], now: number): PixelBuffer {
  const buf = new PixelBuffer(W, H);
  renderFx(buf, list, now);
  return buf;
}

/** FNV-1a over the frame's pixels. */
function digest(b: PixelBuffer): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < b.data.length; i++) {
    h ^= b.data[i];
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `${h.toString(16)}:${b.countDrawn()}`;
}

function makeCast(windowMs: number, circle: CircleVariant = 'rune', impact: ImpactVariant = 'star', flightMs = 260) {
  const cast = new SpellCast({ startMs: 1000, windowMs, emitter: EMITTER, ramp: RAMPS.arcane, circle, impact, seed: 9 });
  cast.release(1000 + windowMs, { target: AIM, flightMs });
  return cast;
}

function allEffects(): { name: string; list: FxDrawable[]; from: number; to: number }[] {
  const out: { name: string; list: FxDrawable[]; from: number; to: number }[] = [];
  for (const c of ['rune', 'gate'] as const) {
    for (const i of ['star', 'shock'] as const) {
      const cast = makeCast(420, c, i);
      out.push({ name: `cast-${c}-${i}`, list: [cast], from: 990, to: 1000 + 420 + 96 + 260 + 430 });
    }
  }
  out.push({
    name: 'slash',
    list: [fxInstance(slash, { centre: { x: 110, y: 66 }, radius: 40, from: -2.3, to: 1.2, dir: 1, width: 10, ramp: RAMPS.steel, seed: 3 }, 1000)],
    from: 990,
    to: 1000 + SLASH_MS + 10,
  });
  out.push({ name: 'hit-spark', list: [fxInstance(hitSpark, { at: { x: 130, y: 66 }, angle: 0.3, ramp: RAMPS.fire, seed: 5 }, 1000)], from: 990, to: 1000 + HIT_SPARK_MS + 10 });
  out.push({ name: 'dust', list: [fxInstance(dust, { at: { x: 130, y: 110 }, dir: 1, seed: 2 }, 1000)], from: 990, to: 1000 + DUST_MS + 10 });
  out.push({
    name: 'arrow-trail',
    list: [fxInstance(arrowTrail, { from: { x: 60, y: 60 }, to: { x: 150, y: 62 }, flightMs: 250, ramp: RAMPS.steel, seed: 4 }, 1000)],
    from: 990,
    to: 1000 + 250 + 160,
  });
  return out;
}

describe('fx colour ramps', () => {
  it('presets are 7 opaque steps and fitRamp keeps both ends', () => {
    for (const r of Object.values(RAMPS)) {
      expect(r.length).toBe(7);
      for (const c of r) expect(unpack(c)[3]).toBe(255);
    }
    const five = makeRamp(['#000000', '#330000', '#660000', '#990000', '#ffffff']);
    const seven = fitRamp(five, 7);
    expect(seven.length).toBe(7);
    expect(seven[0]).toBe(five[0]);
    expect(seven[6]).toBe(five[4]);
  });
});

describe('fx timeline', () => {
  it('lays phases back to back with no gap', () => {
    const ph = sequence([{ name: 'a', ms: 96 }, { name: 'b', ms: 250 }, { name: 'c', ms: 380 }], 1000);
    expect(ph.map((p) => [p.start, p.end])).toEqual([[1000, 1096], [1096, 1346], [1346, 1726]]);
    expect(phaseAt(ph, 1095.9)?.phase.name).toBe('a');
    expect(phaseAt(ph, 1096)?.phase.name).toBe('b');
    expect(phaseAt(ph, 1726)).toBeNull();
  });

  it('stretches the stretchable phases to fill a window exactly', () => {
    for (const win of [350, 437, 600, 900]) {
      const ph = fitPhases([{ name: 'write', ms: 380, stretch: true }, { name: 'charge', ms: 96 }], win, 50);
      expect(ph[0].start).toBe(50);
      expect(ph[0].end).toBe(ph[1].start);
      expect(ph[1].end).toBe(50 + win);
      expect(ph[1].end - ph[1].start).toBeCloseTo(96, 9);
    }
    // too short for the fixed part: everything scales, still exact
    const tight = fitPhases([{ name: 'a', ms: 100 }, { name: 'b', ms: 100 }], 50);
    expect(tight[1].end).toBe(50);
    expect(tight[0].end).toBeCloseTo(25, 9);
  });

  it('reads the unfold window from sprite events', () => {
    expect(castWindowMs([{ name: 'cast_start', atMs: 180 }, { name: 'hit', atMs: 640 }])).toBe(460);
    expect(castWindowMs([{ name: 'hit', atMs: 640 }])).toBeNull();
  });
});

describe('fx rasterisers', () => {
  it('rings are closed, 8-connected, 1-pixel lines at every radius and squash', () => {
    for (const [sx, sy] of [[1, 1], [0.42, 1], [1, 0.3]]) {
      for (let r = 2; r <= 32; r += 0.5) {
        const px = ellipsePixels(r, sx, sy);
        const set = new Set(px.map((p) => `${p.x},${p.y}`));
        expect(set.size).toBe(px.length);
        const nb = (x: number, y: number) => {
          let n = 0;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && set.has(`${x + dx},${y + dy}`)) n++;
          return n;
        };
        // every pixel continues the line on both sides (no gaps, no loose ends)
        for (const p of px) expect(nb(p.x, p.y)).toBeGreaterThanOrEqual(2);
        // one component
        const seen = new Set<string>([`${px[0].x},${px[0].y}`]);
        const stack = [px[0]];
        while (stack.length) {
          const p = stack.pop()!;
          for (let dy = -1; dy <= 1; dy++)
            for (let dx = -1; dx <= 1; dx++) {
              const k = `${p.x + dx},${p.y + dy}`;
              if (set.has(k) && !seen.has(k)) {
                seen.add(k);
                stack.push({ x: p.x + dx, y: p.y + dy, g: 0 });
              }
            }
        }
        expect(seen.size).toBe(set.size);
      }
    }
  });
});

describe('fx effects are deterministic, binary-alpha and time-bounded', () => {
  it('same inputs give identical pixel buffers (and scrubbing backwards changes nothing)', () => {
    for (const e of allEffects()) {
      const again = allEffects().find((x) => x.name === e.name)!;
      const times: number[] = [];
      for (let t = e.from; t <= e.to; t += 7) times.push(t);
      const forward = times.map((t) => digest(frame(e.list, t)));
      const backward = [...times].reverse().map((t) => digest(frame(again.list, t))).reverse();
      expect(forward, e.name).toEqual(backward);
      expect(new Set(forward).size, `${e.name} animates`).toBeGreaterThan(5);
    }
  });

  it('every drawn pixel has alpha 255', () => {
    for (const e of allEffects()) {
      let drawn = 0;
      const bad: string[] = [];
      for (let t = e.from; t <= e.to; t += 5) {
        const b = frame(e.list, t);
        for (let i = 3; i < b.bytes.length; i += 4) {
          const a = b.bytes[i];
          if (a) drawn++;
          if (a !== 0 && a !== 255) bad.push(`${t}:${i >> 2}=${a}`);
        }
      }
      expect(bad, e.name).toEqual([]);
      expect(drawn, e.name).toBeGreaterThan(0);
    }
  });

  it('nothing is drawn before the start or after the duration', () => {
    for (const e of allEffects()) {
      expect(frame(e.list, 999).countDrawn(), e.name).toBe(0);
      expect(frame(e.list, e.to + 1).countDrawn(), e.name).toBe(0);
      for (const inst of e.list) expect(inst.isDone(e.to + 1), e.name).toBe(true);
    }
  });
});

describe('magic circle unfold fills the cast window exactly', () => {
  const same = (a: Map<string, number>, b: Map<string, number>) => a.size === b.size && [...a].every(([k, v]) => b.get(k) === v);
  const structure = (variant: CircleVariant, t: number, windowMs: number, spin: number) => {
    const rec = new PixelRecorder();
    drawCircleUnfold(rec, 60, 50, circleSpec(variant), fitRamp(RAMPS.arcane), t, windowMs, 3, { spin, motes: false, seed: false, halo: false });
    return rec.pixels;
  };

  for (const variant of ['rune', 'gate'] as const) {
    for (const win of [350, 400, 450, 500, 550, 600]) {
      it(`${variant}, window ${win} ms: complete at the end, not before the write phase ends`, () => {
        const [write, charge] = unfoldPhases(win);
        expect(charge.end).toBe(win);
        const spin = 0.7;
        const ref = structure(variant, win + 5000, win, spin);
        const done = structureCompleteAt(win);
        expect(done).toBeLessThanOrEqual(write.end);
        // the last rune's pop has settled at least a frame before the release
        expect(done + POP_MS).toBeLessThanOrEqual(win - 16);
        // every element is there from `done` on, and settled (pixel for pixel the finished
        // circle) through the charge pulse up to the very end of the window
        expect(structure(variant, done, win, spin).size).toBe(ref.size);
        // (positions from the end of the last pop; colours too once the fresh-ink white has cooled)
        const settled = done + POP_MS + 0.01;
        for (const t of [settled, (settled + win) / 2, win - 1, win - 0.01]) {
          const got = structure(variant, t, win, spin);
          expect([...got.keys()].sort(), `${variant} ${win} @${t}`).toEqual([...ref.keys()].sort());
        }
        for (const t of [win - 16, win - 1, win - 0.01]) {
          expect(same(structure(variant, t, win, spin), ref), `${variant} ${win} colours @${t}`).toBe(true);
        }
        // and the write-on really uses the window: the last element is still missing just before
        expect(structure(variant, done - 0.5, win, spin).size).toBeLessThan(ref.size);
        expect(structure(variant, win * 0.5, win, spin).size).toBeLessThan(ref.size);
        expect(structure(variant, win * 0.25, win, spin).size).toBeLessThan(ref.size * 0.8);
      });
    }
  }

  it('the controller is in unfold until the window ends and releases exactly at hit', () => {
    for (const win of [350, 600]) {
      const cast = makeCast(win);
      expect(cast.stateAt(1000 + win - 0.01).phase).toBe('unfold');
      expect(cast.stateAt(1000 + win).phase).toBe('release');
    }
  });

  it('a late hit holds the finished circle; no hit fizzles; cancel fizzles', () => {
    const late = new SpellCast({ startMs: 0, windowMs: 400, emitter: EMITTER, ramp: RAMPS.frost });
    expect(late.stateAt(450).phase).toBe('hold');
    expect(frame([late], 450).countDrawn()).toBeGreaterThan(0);
    late.release(470, { target: AIM, flightMs: 200 });
    expect(late.stateAt(470).phase).toBe('release');
    const never = new SpellCast({ startMs: 0, windowMs: 400, emitter: EMITTER, ramp: RAMPS.frost, holdMaxMs: 300 });
    expect(never.stateAt(705).phase).toBe('fizzle');
    expect(never.isDone(2000)).toBe(true);
    const cut = new SpellCast({ startMs: 0, windowMs: 400, emitter: EMITTER, ramp: RAMPS.frost });
    cut.cancel(200);
    expect(cut.stateAt(210).phase).toBe('fizzle');
    expect(cut.release(300, { target: AIM, flightMs: 200 }).impactInMs).toBe(0);
    expect(cut.isDone(2000)).toBe(true);
  });

  it('follows the drawn frame when the real clock jitters around hit', () => {
    // the cast frame holds the hand at x=40; the hit frame (from windowMs on) at x=32
    const hand = (t: number) => ({ x: t < 380 ? 40 : 32, y: 30 });
    const make = () => new SpellCast({ startMs: 1000, windowMs: 380, emitter: hand, ramp: RAMPS.blood });
    // hit fires a few ms early: the sprite is already on the hit frame, so the orb starts there
    const early = make();
    expect(early.releasePoint(1374)).toEqual({ x: 32, y: 30 });
    early.release(1374, { target: AIM, flightMs: 200 });
    expect(early.stateAt(1374)).toMatchObject({ circle: { x: 32, y: 30 }, orb: { x: 32, y: 30 } });
    // hit fires a few ms late: until then the sprite still shows the cast frame, so the circle stays
    const late = make();
    expect(late.stateAt(1385)).toMatchObject({ phase: 'hold', circle: { x: 40, y: 30 } });
    late.release(1388, { target: AIM, flightMs: 200 });
    expect(late.stateAt(1388).circle).toEqual({ x: 32, y: 30 });
  });

  it('dispel ends a released orb in place and it never lands; cancel leaves it alone', () => {
    const shot = () => {
      const c = new SpellCast({ startMs: 0, windowMs: 400, emitter: EMITTER, ramp: RAMPS.holy });
      return { c, at: c.release(400, { target: AIM, flightMs: 200 }).impactAtMs };
    };
    const kept = shot();
    kept.c.cancel(560);
    expect(kept.c.impactAtMs).toBe(kept.at);
    const flying = shot();
    const where = flying.c.stateAt(560).orb;
    expect(flying.c.stateAt(560).phase).toBe('flight');
    flying.c.dispel(560);
    expect(flying.c.impactAtMs).toBeNull();
    expect(flying.c.stateAt(600)).toMatchObject({ phase: 'fizzle', orb: where, circle: null, impact: null });
    expect(frame([flying.c], 570).countDrawn()).toBeGreaterThan(frame([flying.c], 680).countDrawn());
    expect(flying.c.isDone(560 + ORB_FIZZLE_MS)).toBe(true);
    const leaving = shot();
    leaving.c.dispel(430); // still collapsing into the orb: the circle fizzles
    expect(leaving.c.impactAtMs).toBeNull();
    expect(leaving.c.stateAt(440)).toMatchObject({ phase: 'fizzle', orb: null });
    const landed = shot();
    landed.c.dispel(landed.at + 1);
    expect(landed.c.impactAtMs).toBe(landed.at);
    expect(landed.c.stateAt(landed.at + 20).phase).toBe('impact');
  });
});

describe('spell hand-offs are continuous', () => {
  for (const win of [350, 600]) {
    for (const impact of ['star', 'shock'] as const) {
      it(`window ${win}, impact ${impact}: circle centre → orb → impact share pixels, no blank frame`, () => {
        const cast = makeCast(win, 'rune', impact);
        const rel = 1000 + win;
        // 1. release: the orb is born on the circle's centre (= emitter at release)
        const s0 = cast.stateAt(rel);
        expect(s0.phase).toBe('release');
        expect(s0.circle).toEqual(EMITTER);
        expect({ x: s0.orb!.x, y: s0.orb!.y }).toEqual(EMITTER);
        const lastUnfold = cast.stateAt(rel - 0.01);
        expect(lastUnfold.circle).toEqual(EMITTER);
        const releaseFrame = new PixelRecorder();
        cast.draw(releaseFrame, rel);
        expect(releaseFrame.pixels.has(`${EMITTER.x},${EMITTER.y}`)).toBe(true);
        // 2. release → flight: the flight starts on the same pixel and moves off it gently
        const fStart = rel + cast.releaseMs;
        expect(cast.stateAt(fStart - 0.01).orb).toMatchObject(EMITTER);
        const f0 = cast.stateAt(fStart);
        expect(f0.phase).toBe('flight');
        expect({ x: f0.orb!.x, y: f0.orb!.y }).toEqual(EMITTER);
        const f16 = cast.stateAt(fStart + 16).orb!;
        expect(Math.hypot(f16.x - EMITTER.x, f16.y - EMITTER.y)).toBeLessThanOrEqual(f16.r);
        // 3. flight → impact: the impact is centred on the orb's final pixel
        const iStart = cast.impactAtMs!;
        expect(iStart).toBe(fStart + 260);
        const imp = cast.stateAt(iStart);
        expect(imp.phase).toBe('impact');
        expect(imp.impact).toEqual(AIM);
        // the orb's last frames (up to 24 ms before arrival) are covered by the impact's first frame
        const impFrame = new PixelRecorder();
        cast.draw(impFrame, iStart);
        for (const back of [1, 8, 16, 24]) {
          const o = cast.stateAt(iStart - back).orb!;
          expect(impFrame.pixels.has(`${o.x},${o.y}`), `orb ${back} ms before arrival`).toBe(true);
        }
        // 4. exactly one orb from release until arrival, none before or after
        for (let t = rel - 50; t < iStart + 50; t += 1) {
          const s = cast.stateAt(t);
          const shouldHaveOrb = t >= rel && t < iStart;
          expect(!!s.orb, `orb at ${t}`).toBe(shouldHaveOrb);
        }
        // 5. never a blank frame from the first unfold millisecond to well into the impact
        for (let t = 1000; t < iStart + 150; t += 1) {
          expect(frame([cast], t).countDrawn(), `blank at ${t}`).toBeGreaterThan(0);
        }
      });
    }
  }

  it('follows a moving target and pins custom paths to both ends', () => {
    const cast = new SpellCast({ startMs: 0, windowMs: 400, emitter: EMITTER, ramp: RAMPS.fire });
    const moving = (tf: number) => ({ x: 130 + tf * 0.02, y: 64 });
    cast.release(400, { target: moving, flightMs: 200, path: (u) => ({ x: 999 * u, y: -50 * Math.sin(Math.PI * u) }) });
    const end = cast.stateAt(cast.impactAtMs!).impact!;
    expect(end).toEqual({ x: Math.round(130 + 200 * 0.02), y: 64 });
    expect(cast.stateAt(400 + 96).orb).toMatchObject(EMITTER);
  });

  it('flight pixels follow the release emitter even when the emitter moves during the unfold', () => {
    const cast = new SpellCast({ startMs: 0, windowMs: 400, emitter: (t) => ({ x: 50 + Math.floor(t / 100), y: 40 }), ramp: RAMPS.holy });
    expect(cast.stateAt(50).circle).toEqual({ x: 50, y: 40 });
    expect(cast.stateAt(399).circle).toEqual({ x: 53, y: 40 });
    cast.release(400, { target: AIM, flightMs: 150 });
    expect(cast.stateAt(400).circle).toEqual({ x: 54, y: 40 });
    const fp = flightPixel({ from: { x: 54, y: 40 }, to: () => AIM, durationMs: 150, arc: -6 }, 0);
    expect(fp).toEqual({ x: 54, y: 40 });
  });
});

describe('renderFx', () => {
  it('clears the buffer, draws live instances and reports finished ones', () => {
    const live = fxInstance(hitSpark, { at: { x: 40, y: 40 }, angle: 0, ramp: RAMPS.fire }, 0, 'live');
    const old = fxInstance(hitSpark, { at: { x: 80, y: 40 }, angle: 0, ramp: RAMPS.fire }, -10_000, 'old');
    const buf = new PixelBuffer(W, H);
    buf.put(1, 1, RAMPS.fire[3]);
    const done = renderFx(buf, [live, old], 10);
    expect(done.map((d) => d.id)).toEqual(['old']);
    expect(buf.get(1, 1)).toBe(0);
    expect(buf.countDrawn()).toBeGreaterThan(0);
    expect(buf.bounds()!.x1).toBeLessThan(70);
  });

  it('spin is a function of time only', () => {
    const s = circleSpec('rune');
    expect(spinAt(s, 500)).toBeCloseTo(spinAt(s, 500), 12);
    expect(spinAt(s, 1000)).toBeCloseTo(s.spin * Math.PI * 2, 9);
  });
});
