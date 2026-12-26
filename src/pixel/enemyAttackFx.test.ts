import { describe, expect, it } from 'vitest';
import { ENEMY_ATTACK_FX, type EnemyAttackFx } from './enemyAttackFx';
import { arcThrough, enemyCastRadius } from './attackStyle';
import { PIXEL_ENEMIES } from './registry';
import { PixelBuffer, RAMPS, SLASH_CONTACT_MS, SLASH_MS, SpellCast, castWindowMs, dust, fxInstance, hitSpark, slash, slashPoint, unpack, type FxDrawable, type PixelTarget, type Ramp } from './fx/index';
import { FIGURE_DONE } from './fx/effects/castLook';
import { SLAM_MS } from './fx/effects/enemy/meleeCuts';
import { CHARGE_MS } from './fx/effects/magicCircle';

const W = 190;
const H = 130;
const HAND = { x: 140, y: 56 };
const CHEST = { x: 46, y: 72 };
const T0 = 1000;
const WINDOWS = [350, 400, 480, 600];

type CastFx = Extract<EnemyAttackFx, { kind: 'cast' }>;
type MeleeFx = Extract<EnemyAttackFx, { kind: 'melee' }>;
const all = Object.entries(ENEMY_ATTACK_FX) as [string, EnemyAttackFx][];
const casters = all.filter((e): e is [string, CastFx] => e[1].kind === 'cast');
const melee = all.filter((e): e is [string, MeleeFx] => e[1].kind === 'melee');

const makeCast = (fx: CastFx, windowMs: number, ramp: Ramp = RAMPS[fx.ramp]) =>
  new SpellCast({ startMs: T0, windowMs, emitter: HAND, ramp, look: fx.look, dir: -1, radius: 14, seed: 9 });

function flown(fx: CastFx, windowMs = 480, ramp?: Ramp): { cast: SpellCast; hit: number; impact: number; end: number } {
  const cast = makeCast(fx, windowMs, ramp);
  const hit = T0 + windowMs;
  const impact = cast.release(hit, { target: CHEST, flightMs: 255 }).impactAtMs;
  return { cast, hit, impact, end: impact + cast.impactMs };
}

/** The swing of a melee enemy: from above and behind the head down to the target. */
const SWING = { centre: { x: 96, y: 74 }, radius: 40, from: -1.2, to: -3.6, dir: -1 as const, sy: 1, width: 10, seed: 7 };
const TIP = slashPoint({ ...SWING, ramp: RAMPS.steel }, -3.1, SWING.radius);
const GROUND = 118;
function blows(fx: MeleeFx, cutRamp: Ramp = RAMPS[fx.cutRamp], blowRamp: Ramp = RAMPS[fx.blowRamp]): { cut: FxDrawable; blow: FxDrawable; contact: number; end: number } {
  const contact = T0 + SLASH_CONTACT_MS;
  const blow = { at: TIP, angle: 1.6, forward: -1 as const, groundY: GROUND, ramp: blowRamp, seed: 7 };
  return {
    cut: fxInstance(fx.cut, { ...SWING, hit: TIP, ramp: cutRamp }, T0),
    blow: fxInstance(fx.blow, blow, contact),
    contact,
    end: contact + fx.blow.durationMs(blow),
  };
}

function frame(list: FxDrawable[], now: number): PixelBuffer {
  const b = new PixelBuffer(W, H);
  for (const f of list) if (!f.isDone(now)) f.draw(b, now);
  return b;
}

/** FNV-1a over the frame's pixels, as in fx.test.ts. */
function digest(b: PixelBuffer): string {
  let h = 0x811c9dc5;
  for (const c of b.data) h = Math.imul(h ^ c, 0x01000193) >>> 0;
  return `${h.toString(16)}:${b.countDrawn()}`;
}

/** Which pixels are drawn, whatever their colour. */
const shape = (b: PixelBuffer): Set<number> => new Set([...b.data.keys()].filter((i) => b.data[i] !== 0));
const sameness = (a: Set<number>, b: Set<number>): number => {
  const both = [...a].filter((i) => b.has(i)).length;
  return both / Math.max(1, a.size + b.size - both);
};

function scene(fx: EnemyAttackFx): { list: FxDrawable[]; from: number; to: number } {
  if (fx.kind === 'cast') {
    const f = flown(fx);
    return { list: [f.cast], from: T0, to: f.end };
  }
  const m = blows(fx);
  return { list: [m.cut, m.blow], from: T0, to: Math.max(T0 + SLASH_MS, m.end) };
}

describe('enemy attack table', () => {
  it('every pixel enemy that casts or strikes has an entry of that kind (a new one must not fall back to the shared look)', () => {
    for (const [slug, enemy] of Object.entries(PIXEL_ENEMIES)) {
      const own = enemy.attackStyle === 'cast' || enemy.attackStyle === 'melee' ? enemy.attackStyle : undefined; // arrows and blade waves are nobody else's
      expect(ENEMY_ATTACK_FX[slug as keyof typeof ENEMY_ATTACK_FX]?.kind, slug).toBe(own);
    }
  });

  it('no two enemies share a drawing', () => {
    const looks: { name: string }[] = casters.map(([, f]) => f.look);
    const cuts: { name: string }[] = melee.map(([, f]) => f.cut);
    const hits: { name: string }[] = melee.map(([, f]) => f.blow);
    for (const set of [looks, cuts, hits]) {
      expect(new Set(set).size).toBe(set.length);
      expect(new Set(set.map((x) => x.name)).size).toBe(set.length);
    }
  });

  it('they differ in shape, not only in colour: same ramp, same place, different pixels', () => {
    const pairs = <T>(list: T[]) => list.flatMap((a, i) => list.slice(i + 1).map((b) => [a, b] as const));
    const moments = {
      figure: (fx: CastFx) => ({ f: flown(fx, 480, RAMPS.arcane), at: (f: ReturnType<typeof flown>) => f.hit - CHARGE_MS - 4 }),
      missile: (fx: CastFx) => ({ f: flown(fx, 480, RAMPS.arcane), at: (f: ReturnType<typeof flown>) => f.hit + 96 + 90 }),
      impact: (fx: CastFx) => ({ f: flown(fx, 480, RAMPS.arcane), at: (f: ReturnType<typeof flown>) => f.impact + 90 }),
    };
    for (const [name, pick] of Object.entries(moments)) {
      const shapes = casters.map(([slug, fx]) => {
        const { f, at } = pick(fx);
        return { slug, px: shape(frame([f.cast], at(f))) };
      });
      for (const [a, b] of pairs(shapes)) expect(sameness(a.px, b.px), `${name}: ${a.slug} / ${b.slug}`).toBeLessThan(0.62);
    }
    for (const part of ['cut', 'blow'] as const) {
      const shapes = melee.map(([slug, fx]) => {
        const m = blows(fx, RAMPS.arcane, RAMPS.arcane);
        return { slug, px: shape(frame([m[part]], m.contact + 45)) };
      });
      for (const [a, b] of pairs(shapes)) expect(sameness(a.px, b.px), `${part}: ${a.slug} / ${b.slug}`).toBeLessThan(0.62);
    }
  });
});

describe('enemy attacks are deterministic, binary-alpha and time-bounded', () => {
  it.each(all)('%s', (_slug, fx) => {
    const a = scene(fx);
    const b = scene(fx);
    const times: number[] = [];
    for (let t = a.from - 20; t <= a.to + 40; t += 9) times.push(t);
    const frames = times.map((t) => frame(a.list, t));
    const back = [...times].reverse().map((t) => digest(frame(b.list, t))).reverse();
    expect(frames.map(digest)).toEqual(back);
    expect(frames.every((f) => f.data.every((c) => c === 0 || unpack(c)[3] === 255))).toBe(true);
    times.forEach((t, i) => {
      if (t < a.from || t >= a.to) expect(frames[i].countDrawn(), `t=${t}`).toBe(0);
    });
  });

  it.each(all)('%s uses colours of the ramps only', (_slug, fx) => {
    const known = new Set(Object.values(RAMPS).flat());
    const strange = new Set<number>();
    const { list, from, to } = scene(fx);
    const strict: PixelTarget = { put: (_x, _y, c) => c && !known.has(c) && strange.add(c) };
    for (let t = from; t < to; t += 25) for (const f of list) if (!f.isDone(t)) f.draw(strict, t);
    expect(strange.size).toBe(0);
  });
});

describe('cast looks keep the timing contract', () => {
  it.each(casters)('%s: the figure is complete for the charge and not before, in every window', (_slug, fx) => {
    for (const win of WINDOWS) {
      const site = { ...HAND, radius: 14, dir: -1 as const, ramp: RAMPS[fx.ramp], windowMs: win, seed: 9 };
      // motion frozen, charge off: what is left is the structure
      const at = (t: number) => {
        const b = new PixelBuffer(W, H);
        fx.look.unfold(b, site, t, 0, false);
        return shape(b);
      };
      const whole = at(win);
      const done = (win - CHARGE_MS) * FIGURE_DONE;
      expect(at(done + 1), `window ${win}`).toEqual(whole);
      expect(sameness(at(done * 0.45), whole), `window ${win}`).toBeLessThan(0.8);
      expect(at(8).size, `window ${win}: something from the first frame on`).toBeGreaterThan(0);
    }
  });

  it.each(casters)('%s: stays near the cast radius around the hand', (slug, fx) => {
    const enemy = PIXEL_ENEMIES[slug];
    const r = enemyCastRadius(enemy.bodyHeightRows);
    const cast = new SpellCast({ startMs: T0, windowMs: 480, emitter: HAND, ramp: RAMPS[fx.ramp], look: fx.look, dir: -1, radius: r, seed: 9 });
    for (let t = T0; t < T0 + 480; t += 8) {
      const b = frame([cast], t);
      // rim, thorn tips and drops may pass the radius by a few pixels, never more than the 16 of the largest shared circle + rim
      for (const i of shape(b)) expect(Math.max(Math.abs((i % W) - HAND.x), Math.abs(Math.floor(i / W) - HAND.y)), `t=${t}`).toBeLessThanOrEqual(r + 4);
    }
  });

  it.each(casters)('%s: hand-offs share pixels, no blank frame up to the impact', (_slug, fx) => {
    for (const win of WINDOWS) {
      const f = flown(fx, win);
      for (let t = T0 + 8; t < f.impact + 200; t += 4) expect(frame([f.cast], t).countDrawn(), `window ${win}, t=${t - T0}`).toBeGreaterThan(0);
      for (const edge of [f.hit, f.hit + 96, f.impact]) {
        const before = shape(frame([f.cast], edge - 1));
        const after = shape(frame([f.cast], edge));
        expect([...before].some((i) => after.has(i)), `window ${win}, edge ${edge - T0}`).toBe(true);
      }
      // the missile appears at the emitter and the first impact frame lies on the target
      const launch = shape(frame([f.cast], f.hit + 96));
      expect([...launch].some((i) => Math.hypot((i % W) - HAND.x, Math.floor(i / W) - HAND.y) < 6)).toBe(true);
      expect(shape(frame([f.cast], f.impact)).has(CHEST.y * W + CHEST.x)).toBe(true);
    }
  });

  it.each(casters)('%s: late hit holds, cancel and dispel fizzle out, nothing lands', (_slug, fx) => {
    const late = makeCast(fx, 400);
    expect(late.stateAt(T0 + 460).phase).toBe('hold');
    expect(frame([late], T0 + 460).countDrawn()).toBeGreaterThan(0);
    late.release(T0 + 470, { target: CHEST, flightMs: 255 });
    expect(late.stateAt(T0 + 471).phase).toBe('release');

    const cancelled = makeCast(fx, 400);
    cancelled.cancel(T0 + 300);
    const full = frame([cancelled], T0 + 301).countDrawn();
    expect(full).toBeGreaterThan(0);
    expect(frame([cancelled], T0 + 480).countDrawn()).toBeLessThan(full);
    expect(cancelled.isDone(T0 + 1000)).toBe(true);

    const f = flown(fx, 400);
    f.cast.dispel(f.hit + 180);
    expect(frame([f.cast], f.hit + 190).countDrawn()).toBeGreaterThan(0);
    expect(f.cast.stateAt(f.impact + 5).phase).not.toBe('impact');
    expect(frame([f.cast], f.impact + 200).countDrawn()).toBe(0);
  });

  it('an enemy going right gets the mirror image of the missile', () => {
    for (const [slug, fx] of casters) {
      const draw = (dir: 1 | -1) => {
        const b = new PixelBuffer(W, H);
        // the caster is mirrored too: a breath hangs from the mouth it comes out of
        const x = dir === -1 ? HAND.x : 2 * 95 - HAND.x;
        fx.look.missile(b, { ...HAND, x, radius: 14, dir, ramp: RAMPS[fx.ramp], windowMs: 480, seed: 9 }, { x: 95, y: 60 }, 100);
        return shape(b);
      };
      const mirrored = new Set([...draw(-1)].map((i) => Math.floor(i / W) * W + 2 * 95 - (i % W)));
      expect(sameness(mirrored, draw(1)), slug).toBeGreaterThan(0.75);
    }
  });
});

describe('melee trails and hits keep the moment of contact', () => {
  // how far from the blade tip a trail may pass: these go by in front of the face of the hero (besideFace)
  const PASSES: Record<string, number> = { goblin: 17, goblin_2: 9, ogre: 13 };
  it.each(melee)('%s: the blade is through and the hit starts white at contact', (slug, fx) => {
    const m = blows(fx);
    // the trail reaches the blade tip by the contact frame, not in the first half of the sweep
    const near = (b: PixelBuffer) => [...shape(b)].some((i) => Math.hypot((i % W) - TIP.x, Math.floor(i / W) - TIP.y) < (PASSES[slug] ?? 6));
    expect(near(frame([m.cut], m.contact))).toBe(true);
    expect(near(frame([m.cut], T0 + 4))).toBe(false);
    expect(frame([m.blow], m.contact - 1).countDrawn()).toBe(0);
    const first = frame([m.blow], m.contact);
    expect(first.data[Math.floor(TIP.y) * W + Math.floor(TIP.x)]).toBe(RAMPS[fx.blowRamp][6]);
  });

  // the face that leans forward the most (spellblade), idle and hurt together, seen from the hit: px in front of it (negative: behind) and px above it
  it.each([
    ['death_knight', [-16, 4], [10, 16]],
    ['undead_knight', [-8, 5], [12, 17]],
    ['skeleton_soldier_1', [-6, 10], [12, 19]],
    ['skeleton_soldier_2', [-7, 6], [4, 10]],
  ] as const)('%s: the face above the blow stays free from the first frame to the last', (who, [x0, x1], [y0, y1]) => {
    const m = blows(melee.find(([slug]) => slug === who)![1]);
    for (let t = T0; t < Math.max(m.end, T0 + SLASH_MS); t += 4) {
      const on = [...shape(frame([m.cut, m.blow], t))].filter((i) => {
        const [dx, dy] = [(i % W) - Math.floor(TIP.x), Math.floor(TIP.y) - Math.floor(i / W)];
        return dx >= x0 && dx < x1 && dy >= y0 && dy <= y1;
      });
      expect(on.length, `t=${t - m.contact}`).toBeLessThanOrEqual(0.12 * (x1 - x0) * (y1 - y0 + 1));
    }
  });

  /** The face of the hero that leans forward the most (spellblade) and of the lowest one (sorceress), [x0, y0, x1, y1] from
   *  the hit in layer px, by the time of the contact from which they hold (measured on the 307 px stage, preview_fx face).
   *  They stay where they are: a blow aimed higher (a lower strikeAt) goes into them. */
  const FACE_AT: Record<string, { lift: number; faces: [number, number, number, number, number, string?][] }> = {
    // the rider strikes this far under the blade tip of its drawing: 20 px down to face height (strikePoint), 13 more to the chest
    undead_knight: { lift: 33, faces: [[-99, -1, -18, 5, -12, 'spellblade'], [0, -3, -18, 3, -12, 'spellblade'], [40, -8, -20, -2, -14, 'spellblade'], [120, -3, -19, 3, -13, 'spellblade'], [-99, -10, -14, -3, -8, 'sorceress'], [40, -14, -15, -8, -9, 'sorceress']] },
    skeleton_soldier_1: { lift: 0, faces: [[-99, 3, -19, 11, -11, 'spellblade'], [0, 0, -19, 8, -11, 'spellblade'], [40, -6, -22, 2, -14, 'spellblade'], [120, 0, -21, 8, -13, 'spellblade']] },
    skeleton_soldier_2: { lift: 0, faces: [[-99, 0, -10, 7, -4, 'spellblade'], [0, -2, -10, 4, -4, 'spellblade'], [40, -7, -12, -1, -6, 'spellblade'], [120, -2, -12, 4, -5, 'spellblade'], [-99, -9, -8, -2, -2, 'sorceress']] },
  };

  it.each(Object.keys(FACE_AT))('%s: trail and blow leave the face of the hero free from the first frame to the last', (slug) => {
    const fx = melee.find(([s]) => s === slug)![1];
    const arc = PIXEL_ENEMIES[slug].melee!.arc!;
    const { lift, faces } = FACE_AT[slug];
    const onStage = (c: readonly [number, number]) => ({ x: 60 + c[0] - arc.hit[0], y: 50 + c[1] - arc.hit[1] });
    const geo = arcThrough(onStage(arc.from), onStage(arc.hit), onStage(arc.to))!;
    // 54 layer px: the height of the smaller hero a rider strikes
    const hit = { x: geo.hitPoint.x, y: geo.hitPoint.y + (lift ? 20 + Math.round(((fx.strikeAt ?? 0.25) - 0.25) * 54) : 0) };
    const anchor = { x: geo.hitPoint.x, y: geo.hitPoint.y + lift };
    const contact = T0 + SLASH_CONTACT_MS;
    for (let seed = 1; seed <= 8; seed++) {
      const swing = { centre: geo.centre, radius: geo.radius, from: geo.from, to: geo.to, dir: geo.dir, sy: geo.sy, width: 10, seed };
      const blow = { at: hit, angle: geo.sparkAngle, forward: -1 as const, groundY: hit.y + 40, ramp: RAMPS[fx.blowRamp], seed };
      const list = [fxInstance(fx.cut, { ...swing, hit, ramp: RAMPS[fx.cutRamp] }, T0), fxInstance(fx.blow, blow, contact)];
      for (let t = T0; t < contact + 400; t += 4) {
        const b = frame(list, t);
        faces.forEach(([since, x0, y0, x1, y1, hero], i) => {
          // a lasting pose of the same hero takes over from the one before
          const next = faces.slice(i + 1).find(([n]) => n > since && n !== -99);
          if (t - contact < since || (next && since !== -99 && t - contact >= next[0]) || (since === -99 && t >= contact)) return;
          let on = 0;
          for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (b.data[(Math.floor(anchor.y) + y) * W + Math.floor(anchor.x) + x]) on++;
          expect(on / ((x1 - x0) * (y1 - y0)), `seed=${seed} t=${t - contact} ${hero}`).toBeLessThanOrEqual(0.12);
        });
      }
    }
  });

  it.each(['death_knight', 'undead_knight'])('%s: lands on the chest, out of a high swing', (who) => {
    const fx = melee.find(([slug]) => slug === who)![1];
    expect(fx.strikeAt).toBeGreaterThanOrEqual(0.45);
    expect(Math.min(...[...shape(frame([blows(fx).cut], T0 + SLASH_CONTACT_MS))].map((i) => Math.floor(i / W)))).toBeLessThan(TIP.y - (who === 'death_knight' ? 45 : 30));
  });

  it('ogre: 50 ms after the contact the trail has drawn in from the side of the target (a face that leans forward is free), still thick', () => {
    const m = blows(melee.find(([slug]) => slug === 'ogre')![1]);
    const row = Math.floor(TIP.y) - 14;
    const band = (t: number) => [...shape(frame([m.cut], t))].filter((i) => Math.floor(i / W) === row).map((i) => i % W);
    const [then, now] = [band(m.contact), band(m.contact + 50)];
    expect(Math.min(...now)).toBeGreaterThanOrEqual(Math.min(...then) + 4);
    expect(Math.max(...now) - Math.min(...now)).toBeGreaterThanOrEqual(9);
  });

  it('ogre: the ball breaks the ground in the moment the drawing with the ball on the ground appears', () => {
    const { startsMs, events } = PIXEL_ENEMIES.ogre.actions.attack;
    const hit = events.find((e) => e.name === 'hit')!;
    // hit, on down past the shins, on the ground
    expect(startsMs[hit.frame + 2] - hit.atMs).toBe(SLAM_MS);
  });

  it.each(['death_knight', 'ogre'])('%s: nothing is drawn below the ground line', (who) => {
    const m = blows(melee.find(([slug]) => slug === who)![1]);
    for (let t = m.contact; t < m.end; t += 12) for (const i of shape(frame([m.blow], t))) expect(Math.floor(i / W)).toBeLessThanOrEqual(GROUND + 1);
  });
});

describe('the shared effects (players) are untouched', () => {
  it('same pixels as before the enemies got their own', () => {
    const run = (f: FxDrawable, to: number): string => {
      let h = 0x811c9dc5;
      const b = new PixelBuffer(168, 113);
      for (let t = 990; t <= to; t += 8) {
        b.clear();
        if (!f.isDone(t)) f.draw(b, t);
        for (const c of b.data) h = Math.imul(h ^ c, 0x01000193) >>> 0;
      }
      return h.toString(16);
    };
    const cast = (circle: 'rune' | 'gate', impact: 'star' | 'shock', radius: number) => {
      const c = new SpellCast({ startMs: 1000, windowMs: 380, emitter: { x: 58, y: 48 }, ramp: RAMPS.arcane, circle, impact, radius, seed: 9 });
      c.release(1380, { target: { x: 134, y: 64 }, flightMs: 260 });
      return run(c, 2200);
    };
    const cancelled = new SpellCast({ startMs: 1000, windowMs: 380, emitter: { x: 58, y: 48 }, ramp: RAMPS.holy, radius: 20, seed: 4 });
    cancelled.cancel(1300);
    expect({
      rune: cast('rune', 'star', 24),
      gate: cast('gate', 'shock', 24),
      cancelled: run(cancelled, 1700),
      slash: run(fxInstance(slash, { centre: { x: 110, y: 66 }, radius: 40, from: -1.95, to: 0.35, dir: 1, width: 10, ramp: RAMPS.steel, seed: 3 }, 1000), 1010 + SLASH_MS),
      spark: run(fxInstance(hitSpark, { at: { x: 130, y: 66 }, angle: 0.55, ramp: RAMPS.fire, seed: 5 }, 1000), 1290),
      dust: run(fxInstance(dust, { at: { x: 130, y: 110 }, dir: 1, seed: 2 }, 1000), 1410),
    }).toMatchInlineSnapshot(`
      {
        "cancelled": "fb04b26c",
        "dust": "17a199b3",
        "gate": "bd3a3b81",
        "rune": "11da657e",
        "slash": "e99a7a82",
        "spark": "c1ef73a4",
      }
    `);
  });

  it('the casters still use the windows of their sprites', () => {
    for (const [slug] of casters) expect(castWindowMs(PIXEL_ENEMIES[slug].actions.attack.events), slug).toBeGreaterThan(CHARGE_MS);
  });
});
