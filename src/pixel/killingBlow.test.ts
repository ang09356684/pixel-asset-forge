import { describe, expect, it } from 'vitest';
import { ADVENTURE_CONFIG } from '../config';
import { CAST_CIRCLE_RADIUS, slashGeometry } from './attackStyle';
import { PixelBuffer, RAMPS, SLASH_CONTACT_MS, SpellCast, fxInstance, type FxDrawable } from './fx/index';
import { WAITING_PLAYER_FX } from './fx/preview/waitingPlayers';
import { GONE_AT_MS, LEAVE_FROM_MS, fallAfter, leaveWithTheFallen } from './killingBlow';
import { PLAYER_ATTACK_FX, type PlayerAttackFx } from './playerAttackFx';

const HAND = { x: 60, y: 90 };
const CHEST = { x: 160, y: 100 };
const NEXT = ADVENTURE_CONFIG.ENEMY_DEATH_FADE_MS;
const players = Object.entries({ ...PLAYER_ATTACK_FX, ...WAITING_PLAYER_FX }) as [string, PlayerAttackFx][];

/** what one attack puts on the layer, when it hits, and when the last of it is over */
function attack(fx: PlayerAttackFx, seed: number, fell?: () => number | null): { list: FxDrawable[]; hit: number; end: number } {
  if (fx.kind === 'cast') {
    const cast = new SpellCast({ startMs: 0, windowMs: 380, emitter: HAND, ramp: RAMPS[fx.ramp], look: fx.look, dir: 1, radius: CAST_CIRCLE_RADIUS, seed, fell });
    const hit = cast.release(380, { target: CHEST, flightMs: 255 }).impactAtMs;
    return { list: [cast], hit, end: hit + cast.impactMs };
  }
  const g = slashGeometry(CHEST, 49.5, 1);
  const cut = { centre: g.centre, radius: g.radius, from: g.from, to: g.to, dir: g.dir, width: 10, seed, hit: CHEST, ramp: RAMPS[fx.cutRamp] };
  const blow = { at: CHEST, angle: 0.55, forward: 1 as const, groundY: 150, seed, ramp: RAMPS[fx.blowRamp] };
  return {
    list: [fxInstance(fx.cut, cut, 0), fxInstance(fx.blow, blow, SLASH_CONTACT_MS)],
    hit: SLASH_CONTACT_MS,
    end: SLASH_CONTACT_MS + fx.blow.durationMs(blow),
  };
}
function picture(list: FxDrawable[], now: number): PixelBuffer {
  const b = new PixelBuffer(280, 200);
  for (const f of list) if (!f.isDone(now)) f.draw(b, now);
  return b;
}
const same = (a: PixelBuffer, b: PixelBuffer) => a.data.every((c, i) => c === b.data[i]);

describe.each(players)('%s', (_slug, fx) => {
  /** the raw effects beside the ones that leave with an enemy that fell at `fell` */
  const both = (fell: number | null, hitKnown = true, seed = 3) => {
    const a = attack(fx, seed);
    const wrapped = attack(fx, seed).list.map((f) => leaveWithTheFallen(f, () => (hitKnown ? a.hit : null), () => fell));
    return { ...a, wrapped };
  };
  const unchanged = (s: ReturnType<typeof both>, to = s.end + 24) => {
    for (let t = 0; t <= to; t += 12) expect(same(picture(s.wrapped, t), picture(s.list, t)), `t=${t - s.hit}`).toBe(true);
  };

  it('the blow that does not fell anybody is the effect itself, pixel for pixel', () => unchanged(both(null)));

  it('so is a blow that lands once the next enemy is there, and a cast that has not let go', () => {
    const { hit } = attack(fx, 3);
    unchanged(both(hit - NEXT));
    unchanged(both(hit, false));
  });

  // `lingers` (playerAttackFx.ts): the scene does not put the sieve in front of it, it has to come to an end by itself
  if (fx.kind === 'melee' && fx.lingers) {
    const at = { at: CHEST, angle: 0.55, forward: 1 as const, groundY: 150, seed: 3, ramp: RAMPS[fx.blowRamp] };
    const seen = (fell?: number) => {
      const f = fxInstance(fx.blow, { ...at, ...(fell !== undefined && { fell: () => fell }) }, 0);
      return Array.from({ length: 60 }, (_, i) => picture([f], i * 12));
    };
    const alone = seen();
    /** does it ask when he fell? */
    const asks = (now: PixelBuffer[]) => !now.every((b, i) => same(b, alone[i]));
    it('the blow that fells stays on to its own end: he falls when the sword is home, and it is gone before the next enemy comes', () => {
      if (asks(seen(0))) return; // then the rule below is its rule
      for (const openMs of [220, 260, 340]) expect(fx.blow.durationMs({ ...at, openMs })).toBeLessThanOrEqual(openMs + GONE_AT_MS);
    });
    it('one that reads when he fell is gone before the next enemy comes, whenever that was', () => {
      for (const fell of [-120, 0, 16, 60, 260]) {
        const now = seen(fell);
        if (!asks(now)) continue; // it does not read it: the rule above is its rule
        now.forEach((b, i) => {
          if (i * 12 < fell) expect(same(b, alone[i]), `${i * 12} ms, fell at ${fell}`).toBe(true);
          if (i * 12 >= fell + GONE_AT_MS) expect(b.countDrawn(), `${i * 12} ms, fell at ${fell}`).toBe(0);
        });
      }
    });
    return;
  }

  if (fx.kind === 'cast' && fx.lingers) {
    it('the shot that fells plays to its own end, faster, and is gone before the next enemy comes, whenever he fell', () => {
      for (const fell of [-250, -120, 0, 16, 60, 260]) {
        const alone = attack(fx, 3);
        const felled = attack(fx, 3, () => fell);
        for (let t = 0; t <= alone.end + 24; t += 12) {
          const after = t - alone.hit - fell;
          const now = picture(felled.list, t);
          if (t < alone.hit || after < 0) expect(same(now, picture(alone.list, t)), `${after} ms after the fall, fell at ${fell}`).toBe(true);
          if (t >= alone.hit && after >= GONE_AT_MS) expect(now.countDrawn(), `${after} ms after the fall, fell at ${fell}`).toBe(0);
        }
        // it is not cut short: the bangs are still to be seen late
        if (fell >= 0 && fell < 100) expect(picture(felled.list, alone.hit + fell + 170).countDrawn(), `fell at ${fell}`).toBeGreaterThan(40);
      }
    });
    return;
  }

  it('the blow that fells: as ever at first, nothing left when the next enemy comes', () => {
    for (let seed = 1; seed <= 3; seed++) {
      // the game notes the fall in the commit after the impact is first drawn
      const late = 16;
      const fell = attack(fx, seed).hit + late;
      const s = both(fell, true, seed);
      unchanged(s, fell + LEAVE_FROM_MS);
      for (let t = fell + GONE_AT_MS; t <= s.end + 24; t += 12) expect(picture(s.wrapped, t).countDrawn(), `seed ${seed}, ${t - fell} ms after the fall`).toBe(0);
    }
    expect(GONE_AT_MS).toBeLessThan(NEXT);
  });
});

describe('when the enemy fell, for a blow that comes to its own end', () => {
  it('counts from its hit, and only the enemy it hit', () => {
    let fell: number | null = null;
    const after = fallAfter(1000, () => fell);
    expect(after()).toBeNull();
    fell = 1016;
    expect(after()).toBe(16);
    fell = 900;
    expect(after()).toBe(-100);
    fell = 1000 - NEXT; // the next one is there when it lands
    expect(after()).toBeNull();
  });
});
