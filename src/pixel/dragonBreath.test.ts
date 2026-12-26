import { describe, expect, it } from 'vitest';
import { enemyCastRadius } from './attackStyle';
import { PIXEL_ENEMIES } from './registry';
import { PixelBuffer, RAMPS, SpellCast, unpack, type Ramp } from './fx/index';
import { FIGURE_DONE, type CastLook } from './fx/effects/castLook';
import { CHARGE_MS } from './fx/effects/magicCircle';
import { MOUTH_OPEN_MS, breathOf, dragonBreath } from './fx/effects/enemy/dragonBreath';

// what holds for every enemy's attack is in enemyAttackFx.test.ts; here is what only a breath from an open mouth has to keep
const W = 190;
const H = 130;
const T0 = 1000;
const WIN = 380;
/** the mouth and the player's chest as on a 390 px and on a 360 px phone (layer pixels, player at 1.5x) */
const MOUTH = { x: 120, y: 50 };
const STAGES = { '390': { chest: { x: 72, y: 63 }, flightMs: 175 }, '360': { chest: { x: 85, y: 63 }, flightMs: 125 } };
const R = enemyCastRadius(88);

function flown(look: CastLook = dragonBreath, o: { ramp?: Ramp; windowMs?: number; stage?: keyof typeof STAGES } = {}) {
  const { ramp = RAMPS.abyss, windowMs = WIN, stage = '390' } = o;
  const { chest, flightMs } = STAGES[stage];
  const cast = new SpellCast({ startMs: T0, windowMs, emitter: MOUTH, ramp, look, dir: -1, radius: R, seed: 9 });
  const hit = T0 + windowMs;
  const { impactAtMs: impact } = cast.release(hit, { target: chest, flightMs });
  return { cast, hit, impact, chest, flightMs, end: impact + cast.impactMs };
}
function frame(cast: SpellCast, now: number): PixelBuffer {
  const b = new PixelBuffer(W, H);
  if (!cast.isDone(now)) cast.draw(b, now);
  return b;
}
const shape = (b: PixelBuffer): Set<number> => new Set([...b.data.keys()].filter((i) => b.data[i] !== 0));
const sameness = (a: Set<number>, b: Set<number>): number => {
  const both = [...a].filter((i) => b.has(i)).length;
  return both / Math.max(1, a.size + b.size - both);
};
const has = (b: PixelBuffer, p: { x: number; y: number }) => b.data[p.y * W + p.x] !== 0;

describe('dragon breath', () => {
  it('the sprite keeps its mouth open as long as the fire hangs from it', () => {
    const attack = PIXEL_ENEMIES.abyssal_dragon.actions.attack;
    const hit = attack.events.find((e) => e.name === 'hit')!;
    expect(attack.durationsMs[hit.frame]).toBe(MOUTH_OPEN_MS);
    expect(hit.atMs).toBe(attack.startsMs[hit.frame]);
  });

  it.each(['390', '360'] as const)('the fire reaches the player on the damage frame, not before (%s)', (stage) => {
    const f = flown(dragonBreath, { stage });
    expect(f.impact).toBe(f.hit + 96 + f.flightMs); // SpellCast's own clock: as with every other caster
    expect(has(frame(f.cast, f.impact), f.chest)).toBe(true);
    for (let t = T0; t < f.impact - 34; t += 4) expect(has(frame(f.cast, t), f.chest), `t=${t - f.impact}`).toBe(false);
  });

  it.each(['390', '360'] as const)('one unbroken cone from the mouth to the player when it lands (%s)', (stage) => {
    const f = flown(dragonBreath, { stage });
    const b = frame(f.cast, f.impact);
    for (let x = f.chest.x; x <= MOUTH.x; x++) expect([...Array(H).keys()].some((y) => has(b, { x, y })), `column ${x}`).toBe(true);
    // once the mouth is closed nothing hangs from it any more
    const closed = frame(f.cast, f.hit + MOUTH_OPEN_MS + 1);
    for (let y = MOUTH.y - 12; y <= MOUTH.y + 12; y++) for (let x = MOUTH.x - 1; x <= MOUTH.x + 12; x++) expect(has(closed, { x, y })).toBe(false);
  });

  it.each(['390', '360'] as const)('leaves the face free (%s)', (stage) => {
    // the lowest face (sorceress) ends 3 layer pixels above the chest; single sparks may cross it
    const f = flown(dragonBreath, { stage });
    for (let t = f.hit; t < f.end; t += 8) {
      const b = frame(f.cast, t);
      let n = 0;
      for (let y = f.chest.y - 11; y <= f.chest.y - 4; y++) for (let x = f.chest.x - 4; x <= f.chest.x + 5; x++) if (has(b, { x, y })) n++;
      expect(n / 80, `t=${t - f.impact}`).toBeLessThan(0.25);
    }
  });

  it('same picture for the same time, solid pixels, own colours, nothing outside its time', () => {
    const [a, b] = [flown(), flown()];
    const own = new Set(RAMPS.abyss);
    const times: number[] = [];
    for (let t = T0 - 20; t <= a.end + 40; t += 13) times.push(t);
    const later = new Map([...times].reverse().map((t) => [t, frame(b.cast, t)]));
    for (const t of times) {
      const p = frame(a.cast, t);
      expect(p.data.every((c, i) => c === later.get(t)!.data[i]), `t=${t}`).toBe(true);
      expect(p.data.every((c) => c === 0 || (own.has(c) && unpack(c)[3] === 255)), `t=${t}`).toBe(true);
      if (t < T0 || t >= a.end) expect(p.countDrawn(), `t=${t}`).toBe(0);
    }
  });

  it('the charge is complete before the flash and stays round the mouth', () => {
    for (const windowMs of [350, 380, 480, 600]) {
      const site = { ...MOUTH, radius: R, dir: -1 as const, ramp: RAMPS.abyss, windowMs, seed: 9 };
      const at = (t: number) => {
        const b = new PixelBuffer(W, H);
        dragonBreath.unfold(b, site, t, 0, false);
        return shape(b);
      };
      expect(at((windowMs - CHARGE_MS) * FIGURE_DONE + 1)).toEqual(at(windowMs));
      expect(at(8).size).toBeGreaterThan(0);
      const f = flown(dragonBreath, { windowMs });
      for (let t = T0; t < f.hit; t += 8) for (const i of shape(frame(f.cast, t))) expect(Math.max(Math.abs((i % W) - MOUTH.x), Math.abs(Math.floor(i / W) - MOUTH.y)), `t=${t}`).toBeLessThanOrEqual(R + 4);
    }
  });

  it('the charge leaves the staff in front of the mouth alone', () => {
    // 360 px phone: the skull on the necromancer's staff reaches to 7 px in front of the emitter and 4 px above it; one px to spare
    for (let seed = 1; seed <= 8; seed++) {
      const cast = new SpellCast({ startMs: T0, windowMs: WIN, emitter: MOUTH, ramp: RAMPS.abyss, look: dragonBreath, dir: -1, radius: R, seed });
      for (let t = T0; t < T0 + WIN; t += 8) {
        const near = [...shape(frame(cast, t))].filter((i) => i % W <= MOUTH.x - 6 && Math.floor(i / W) >= MOUTH.y - 4);
        expect(near, `seed ${seed} t=${t - T0}`).toEqual([]);
      }
    }
  });

  it.each([160, MOUTH_OPEN_MS])('hand-offs share pixels, no blank frame (mouth open %i ms)', (openMs) => {
    const f = flown(breathOf(openMs));
    for (let t = T0 + 8; t < f.impact + 200; t += 4) expect(frame(f.cast, t).countDrawn(), `t=${t - T0}`).toBeGreaterThan(0);
    for (const edge of [f.hit, f.hit + 96, f.impact]) expect(sameness(shape(frame(f.cast, edge - 1)), shape(frame(f.cast, edge))), `edge ${edge - T0}`).toBeGreaterThan(0.6);
  });

  it('late hit holds, cancel and dispel fizzle out, nothing lands', () => {
    const late = new SpellCast({ startMs: T0, windowMs: WIN, emitter: MOUTH, ramp: RAMPS.abyss, look: dragonBreath, dir: -1, radius: R, seed: 9 });
    expect(late.stateAt(T0 + WIN + 60).phase).toBe('hold');
    expect(frame(late, T0 + WIN + 60).countDrawn()).toBeGreaterThan(0);
    late.cancel(T0 + WIN + 70);
    expect(frame(late, T0 + WIN + 80).countDrawn()).toBeGreaterThan(0);
    expect(frame(late, T0 + WIN + 330).countDrawn()).toBe(0);
    const f = flown();
    f.cast.dispel(f.hit + 180);
    expect(frame(f.cast, f.hit + 190).countDrawn()).toBeGreaterThan(0);
    expect(f.cast.impactAtMs).toBeNull();
    expect(frame(f.cast, f.impact + 200).countDrawn()).toBe(0);
  });
});
