import { describe, expect, it } from 'vitest';
import { PLAYER_ATTACK_FX, type PlayerAttackFx } from './playerAttackFx';
import { ENEMY_ATTACK_FX } from './enemyAttackFx';
import { CAST_CIRCLE_RADIUS, castEmitterAt, slashGeometry } from './attackStyle';
import { PIXEL_GROUND_PX, PIXEL_SCALE, actionBox, flightDurationMs, playerFootX } from './layout';
import { PIXEL_ENEMIES, PIXEL_PLAYERS } from './registry';
import { PixelBuffer, RAMPS, RELEASE_MS, SLASH_CONTACT_MS, SpellCast, alignedLayerOrigin, castWindowMs, fxInstance, hitSpark, slash, unpack, type FxDrawable, type PixelTarget, type PointSource, type Ramp } from './fx/index';
import { FIGURE_DONE, type CastLook } from './fx/effects/castLook';
import { CHARGE_MS } from './fx/effects/magicCircle';
import { CLONES, FEET, HANDS, SELF, TIPS, type Shape } from './fx/effects/player/ninjaShapes';
import { spotsIn } from './fx/effects/player/shadowClones';
import { FIZZLE_MS } from './fx/effects/spellCast';
import { WAITING_PLAYER_FX } from './fx/preview/waitingPlayers';

const W = 190;
const H = 130;
const HAND = { x: 50, y: 50 };
const CHEST = { x: 138, y: 66 };
const T0 = 1000;
const R = CAST_CIRCLE_RADIUS;
const WINDOWS = [350, 380, 480, 600];

type CastFx = Extract<PlayerAttackFx, { kind: 'cast' }>;
type MeleeFx = Extract<PlayerAttackFx, { kind: 'melee' }>;
const inGame = Object.entries(PLAYER_ATTACK_FX) as [string, PlayerAttackFx][];
/** drawn and passed, the sprites are still to come: everything here that does not need those is tested on them as well */
const waiting = Object.entries(WAITING_PLAYER_FX) as [string, PlayerAttackFx][];
const players = [...inGame, ...waiting];
const everyone = [...players, ...(Object.entries(ENEMY_ATTACK_FX) as [string, PlayerAttackFx][])];
const castersOf = (list: [string, PlayerAttackFx][]) => list.filter((e): e is [string, CastFx] => e[1].kind === 'cast');
const meleeOf = (list: [string, PlayerAttackFx][]) => list.filter((e): e is [string, MeleeFx] => e[1].kind === 'melee');
const all = castersOf(players);

const makeCast = (look: CastLook | undefined, windowMs: number, ramp: Ramp, emitter: PointSource = HAND) => new SpellCast({ startMs: T0, windowMs, emitter, ramp, look, dir: 1, radius: R, seed: 9 });
function flown(look: CastLook | undefined, windowMs: number, ramp: Ramp, emitter?: PointSource) {
  const cast = makeCast(look, windowMs, ramp, emitter);
  const hit = T0 + windowMs;
  const impact = cast.release(hit, { target: CHEST, flightMs: 255 }).impactAtMs;
  return { cast, hit, impact, end: impact + cast.impactMs };
}
function frame(fx: FxDrawable, now: number): PixelBuffer {
  const b = new PixelBuffer(W, H);
  if (!fx.isDone(now)) fx.draw(b, now);
  return b;
}
const shape = (b: PixelBuffer): Set<number> => new Set([...b.data.keys()].filter((i) => b.data[i] !== 0));
const sameness = (a: Set<number>, b: Set<number>): number => {
  const both = [...a].filter((i) => b.has(i)).length;
  return both / Math.max(1, a.size + b.size - both);
};

/** The swing of the player's sword, from behind the head down to the target (slashGeometry), against a target at CHEST. */
const SWING = (() => {
  const g = slashGeometry(CHEST, 49.5, 1);
  return { centre: g.centre, radius: g.radius, from: g.from, to: g.to, dir: g.dir, width: 10, seed: 7 };
})();
/** how long a gunner's drawing that fires is shown, until the sprites say so themselves */
const GUN_FIRES_MS = 240;
const BLOW = { at: CHEST, angle: 0.55, forward: 1 as const, groundY: 118, seed: 7 };
const cutOf = (fx: MeleeFx | undefined, ramp?: Ramp) =>
  fx ? fxInstance(fx.cut, { ...SWING, hit: CHEST, ramp: ramp ?? RAMPS[fx.cutRamp] }, T0) : fxInstance(slash, { ...SWING, ramp: ramp ?? RAMPS.steel }, T0);
/** when the weapon is on the target, on the clock of cutOf */
const contactOf = (fx: MeleeFx | undefined) => T0 + (fx?.cutLeadMs ?? SLASH_CONTACT_MS);
const blowOf = (fx: MeleeFx | undefined, ramp?: Ramp) =>
  fx ? fxInstance(fx.blow, { ...BLOW, ramp: ramp ?? RAMPS[fx.blowRamp] }, contactOf(fx)) : fxInstance(hitSpark, { ...BLOW, ramp: ramp ?? RAMPS.fire }, contactOf(fx));

describe('player attack table', () => {
  it('a row is in the game with the sprites, and waits (waitingPlayers.ts) without them', () => {
    expect(inGame.map(([slug]) => slug).filter((slug) => !PIXEL_PLAYERS[slug])).toEqual([]);
    expect(waiting.map(([slug]) => slug).filter((slug) => PIXEL_PLAYERS[slug])).toEqual([]);
  });

  it('every pixel player that casts or strikes has an entry of that kind (a new one must not fall back to the shared look)', () => {
    for (const [slug, player] of Object.entries(PIXEL_PLAYERS)) {
      const own = player.attackStyle === 'cast' || player.attackStyle === 'melee' ? player.attackStyle : undefined; // arrows are nobody else's
      expect(PLAYER_ATTACK_FX[slug as keyof typeof PLAYER_ATTACK_FX]?.kind, slug).toBe(own);
      if (own === 'cast') expect(castWindowMs(player.actions.attack.events), slug).toBeGreaterThan(CHARGE_MS);
    }
  });

  it('a gun is back in place before the drawing that fires is put away', () => {
    for (const [slug, fx] of all) {
      if (!fx.look.shot) continue;
      const attack = PIXEL_PLAYERS[slug]?.actions.attack;
      const fires = attack ? attack.durationsMs[attack.events.find((e) => e.name === 'hit')!.frame] : GUN_FIRES_MS;
      expect(fx.look.shot.kick.at(-1)![0], slug).toBeLessThanOrEqual(fires);
    }
  });

  it('no two characters, players or enemies, share a drawing', () => {
    expect(new Set(everyone.map(([slug]) => slug)).size).toBe(everyone.length);
    expect(Object.keys(PIXEL_ENEMIES).filter((slug) => players.some(([p]) => p === slug))).toEqual([]);
    const looks: { name: string }[] = castersOf(everyone).map(([, f]) => f.look);
    const cuts: { name: string }[] = meleeOf(everyone).map(([, f]) => f.cut);
    const blows: { name: string }[] = meleeOf(everyone).map(([, f]) => f.blow);
    for (const set of [looks, cuts, blows]) {
      expect(new Set(set).size).toBe(set.length);
      expect(new Set(set.map((x) => x.name)).size).toBe(set.length);
    }
  });

  it('they differ in shape, not only in colour, from the shared effects and from everybody else: same ramp, same place', () => {
    const mine = new Set(players.map(([slug]) => slug));
    const differ = (what: string, list: { slug: string; px: Set<number> }[]) => {
      for (const [i, a] of list.entries()) {
        if (!mine.has(a.slug)) continue;
        for (const [j, b] of list.entries()) if (i !== j) expect(sameness(a.px, b.px), `${what}: ${a.slug} / ${b.slug}`).toBeLessThan(0.62);
      }
    };
    const casts = [['shared', undefined] as const, ...castersOf(everyone).map(([slug, fx]) => [slug, fx.look] as const)];
    const moments: Record<string, (f: ReturnType<typeof flown>) => number> = {
      figure: () => T0 + 380 - CHARGE_MS - 4,
      missile: (f) => f.hit + f.cast.releaseMs + 90,
      impact: (f) => f.impact + 90,
    };
    for (const [name, when] of Object.entries(moments)) {
      differ(name, casts.map(([slug, look]) => {
        const f = flown(look, 380, RAMPS.arcane);
        return { slug, px: shape(frame(f.cast, when(f))) };
      }));
    }
    const strikes = [['shared', undefined] as const, ...meleeOf(everyone)];
    differ('blow', strikes.map(([slug, fx]) => ({ slug, px: shape(frame(blowOf(fx, RAMPS.arcane), contactOf(fx) + 45)) })));
    // a cut that begins long before the hit (cutLeadMs: several strikes) is over by then: each of its moments against the swing of the others
    const swings = strikes.map(([slug, fx]) => ({ slug, px: shape(frame(cutOf(fx, RAMPS.arcane), contactOf(fx) + 45)) }));
    const early = strikes.filter(([, fx]) => fx?.cutLeadMs);
    differ('cut', swings.filter(({ slug }) => !early.some(([s]) => s === slug)));
    for (const [slug, fx] of early) {
      for (let t = 15; t < fx!.cutLeadMs!; t += 25) {
        const px = shape(frame(cutOf(fx, RAMPS.arcane), T0 + t));
        for (const other of swings) if (other.slug !== slug) expect(sameness(px, other.px), `cut at ${t}: ${slug} / ${other.slug}`).toBeLessThan(0.62);
      }
    }
  });
});

describe.each(all)('%s', (slug, fx) => {
  const ramp = RAMPS[fx.ramp];

  it('is deterministic, binary-alpha and time-bounded, with colours of the ramps only', () => {
    const known = new Set(Object.values(RAMPS).flat());
    const a = flown(fx.look, 380, ramp);
    const b = flown(fx.look, 380, ramp);
    const times: number[] = [];
    for (let t = T0 - 20; t <= a.end + 40; t += 9) times.push(t);
    const frames = times.map((t) => frame(a.cast, t));
    const back = [...times].reverse().map((t) => frame(b.cast, t)).reverse();
    frames.forEach((f, i) => {
      expect(f.data.every((c, k) => c === back[i].data[k]), `t=${times[i]}`).toBe(true);
      expect(f.data.every((c) => c === 0 || (unpack(c)[3] === 255 && known.has(c)))).toBe(true);
      if (times[i] < T0 || times[i] >= a.end) expect(f.countDrawn(), `t=${times[i]}`).toBe(0);
    });
  });

  it('the figure is complete for the charge and not before, in every window', () => {
    for (const win of WINDOWS) {
      const at = (t: number) => {
        const b = new PixelBuffer(W, H);
        fx.look.unfold(b, { ...HAND, radius: R, dir: 1, ramp, windowMs: win, seed: 9 }, t, 0, false);
        return shape(b);
      };
      const whole = at(win);
      const done = (win - CHARGE_MS) * FIGURE_DONE;
      expect(at(done + 1), `window ${win}`).toEqual(whole);
      expect(sameness(at(done * 0.45), whole), `window ${win}`).toBeLessThan(0.8);
      expect(at(8).size, `window ${win}: something from the first frame on`).toBeGreaterThan(0);
    }
  });

  it('stays near the cast radius around the hand', () => {
    const cast = makeCast(fx.look, 380, ramp);
    for (let t = T0; t < T0 + 380; t += 8) {
      for (const i of shape(frame(cast, t))) expect(Math.max(Math.abs((i % W) - HAND.x), Math.abs(Math.floor(i / W) - HAND.y)), `t=${t}`).toBeLessThanOrEqual(fx.look.reach ?? R + 4);
    }
  });

  it('hand-offs share pixels, no blank frame, launch at the hand, first impact frame on the target', () => {
    // the hand is not in the same place in the drawing before `hit` and in the one after it: as on her or his own drawings
    const [cells, at] = [PIXEL_PLAYERS[slug]?.cast?.emitters, PIXEL_PLAYERS[slug]?.actions.attack.events.find((e) => e.name === 'hit')?.frame];
    const windUp = cells && at ? { x: HAND.x + cells[at - 1][0] - cells[at][0], y: HAND.y + cells[at - 1][1] - cells[at][1] } : HAND;
    for (const win of WINDOWS) {
      const f = flown(fx.look, win, ramp, (t) => (t < win ? windUp : HAND));
      for (let t = T0; t < f.impact + 200; t += 4) expect(frame(f.cast, t).countDrawn(), `window ${win}, t=${t - T0}`).toBeGreaterThan(0);
      const leaves = f.hit + f.cast.releaseMs;
      for (const edge of [f.hit, leaves, f.impact]) {
        const before = shape(frame(f.cast, edge - 1));
        const after = shape(frame(f.cast, edge));
        expect([...before].some((i) => after.has(i)), `window ${win}, edge ${edge - T0}`).toBe(true);
      }
      expect([...shape(frame(f.cast, leaves))].some((i) => Math.hypot((i % W) - HAND.x, Math.floor(i / W) - HAND.y) < 6)).toBe(true);
      expect(shape(frame(f.cast, f.impact)).has(CHEST.y * W + CHEST.x)).toBe(true);
    }
  });

  it('late hit holds, cancel and dispel fizzle out, nothing lands', () => {
    const late = makeCast(fx.look, 380, ramp);
    expect(late.stateAt(T0 + 440).phase).toBe('hold');
    expect(frame(late, T0 + 440).countDrawn()).toBeGreaterThan(0);

    const cancelled = makeCast(fx.look, 380, ramp);
    cancelled.cancel(T0 + 300);
    const full = frame(cancelled, T0 + 301).countDrawn();
    expect(full).toBeGreaterThan(0);
    expect(frame(cancelled, T0 + 480).countDrawn()).toBeLessThan(full);
    expect(cancelled.isDone(T0 + 1000)).toBe(true);

    const f = flown(fx.look, 380, ramp);
    f.cast.dispel(f.hit + 180);
    expect(frame(f.cast, f.hit + 190).countDrawn()).toBeGreaterThan(0);
    expect(f.cast.stateAt(f.impact + 5).phase).not.toBe('impact');
    expect(frame(f.cast, f.impact + 200).countDrawn()).toBe(0);
  });

  // needs the drawings: skipped for the players that wait for theirs, unless STANDIN= gives them some (preview_test.config.ts)
  it.skipIf(!PIXEL_PLAYERS[slug]).each([PIXEL_SCALE, 1.5])('at %s px per pixel the charge is not cut by the layer and leaves the face free, on any stage width', (scale) => {
    const player = PIXEL_PLAYERS[slug];
    const attack = player.actions.attack;
    const at = (n: string) => attack.events.find((e) => e.name === n)!.atMs;
    for (let stageW = 280; stageW <= 480; stageW += 8) {
      const box = actionBox(attack, scale, playerFootX(stageW, 0.14, player.actions.idle, scale, false), 185 - PIXEL_GROUND_PX, false);
      const layer = { ...alignedLayerOrigin(box.left, box.top, scale, 0, -40), scale };
      const cast = new SpellCast({ startMs: at('cast_start'), windowMs: castWindowMs(attack.events)!, emitter: (t) => castEmitterAt(attack, player.cast!.emitters, box, layer, false, t), ramp, look: fx.look, dir: 1, radius: R, seed: 9 });
      const cell = { x: (box.left - layer.left) / scale, y: (box.top - layer.top) / scale };
      let cut = 0;
      let onFace = 0;
      const probe: PixelTarget = {
        put: (x, y, c) => {
          if (!c) return;
          if (x < 0 || y < 0 || x >= Math.ceil((stageW + 1 - layer.left) / scale)) cut++;
          if (x - cell.x < 33 && y - cell.y < 26) onFace++;
        },
      };
      for (let t = at('cast_start'); t < at('hit'); t += 12) cast.draw(probe, t);
      expect({ cut, onFace }, `stage ${stageW}`).toEqual({ cut: 0, onFace: 0 });
    }
  });
});

describe('bard: the song is writing', () => {
  it('the clef and the notes are never mirrored', () => {
    const draw = (dir: 1 | -1) => {
      const b = new PixelBuffer(W, H);
      (PLAYER_ATTACK_FX.bard as CastFx).look.missile(b, { ...HAND, radius: R, dir, ramp: RAMPS.nature, windowMs: 380, seed: 9 }, { x: 95, y: 60 }, 100);
      return b.data;
    };
    expect(draw(1)).toEqual(draw(-1));
  });
});

describe('alchemist: there is one flask', () => {
  const { attack } = PIXEL_PLAYERS.alchemist.actions;
  const hitMs = attack.events.find((e) => e.name === 'hit')!.atMs;

  it('the hand stays empty from the throw until the flask has landed, however far it flies', () => {
    const latestImpact = hitMs + RELEASE_MS + flightDurationMs(Infinity);
    // drawings 3 (thrown) and 4 (hand at the belt) hold nothing; drawing 5 brings the next flask
    expect(attack.startsMs[3]).toBe(hitMs);
    expect(attack.startsMs[5]).toBeGreaterThanOrEqual(latestImpact);
  });

  it('nothing flies out of the stage behind the enemy that stands closest to its edge', () => {
    const { look } = PLAYER_ATTACK_FX.alchemist as CastFx;
    for (let seed = 0; seed < 12; seed++) {
      const cast = new SpellCast({ startMs: T0, windowMs: 380, emitter: HAND, ramp: RAMPS.potion, look, dir: 1, radius: R, seed });
      const impact = cast.release(T0 + 380, { target: CHEST, flightMs: 255 }).impactAtMs;
      let [ahead, below] = [0, 0];
      for (let t = impact; t < impact + cast.impactMs; t += 8) for (const i of shape(frame(cast, t))) [ahead, below] = [Math.max(ahead, (i % W) - CHEST.x), Math.max(below, Math.floor(i / W) - CHEST.y)];
      expect(ahead, `seed ${seed}`).toBeLessThanOrEqual(23);
      expect(below, `seed ${seed}`).toBeLessThanOrEqual(43);
    }
  });

  it('the flask leaves with the hit, not before: until then the effect is all vapour and light', () => {
    const { look } = PLAYER_ATTACK_FX.alchemist as CastFx;
    const cast = makeCast(look, 380, RAMPS.potion);
    const glass = new Set<number>(RAMPS.glass);
    const glassPixels = (t: number) => frame(cast, t).data.filter((c) => glass.has(c)).length;
    for (let t = T0; t < T0 + 380; t += 8) expect(glassPixels(t), `t=${t - T0}`).toBe(0);
    cast.release(T0 + 380, { target: CHEST, flightMs: 255 });
    expect(glassPixels(T0 + 380)).toBeGreaterThan(60);
  });
});

describe('astronomer: the Plough stands in the sky', () => {
  it('in front of the telescope and above it, not on its mouth, and stays where it is when he lets go', () => {
    const { cast, actions } = PIXEL_PLAYERS.astronomer;
    const { cell, events } = actions.attack;
    const [raised, letGo] = ['cast_start', 'hit'].map((n) => cast!.emitters[events.find((e) => e.name === n)!.frame]);
    // the mouth is the front-most thing in the drawing
    expect(raised[0]).toBeGreaterThan(cell[0]);
    expect(letGo).toEqual(raised);
  });
});

describe('ninja: her clones find room on every stage', () => {
  const { look } = PLAYER_ATTACK_FX.ninja as CastFx;
  const player = PIXEL_PLAYERS.ninja;
  const attack = player.actions.attack;
  const at = (n: string) => attack.events.find((e) => e.name === n)!.atMs;

  /** her face in the cell of the attack, the same in all of its drawings (faceOf, preview/face_box.ts) */
  const onFace = (x: number, y: number) => x >= 30 && x <= 39 && y >= 18 && y <= 25;

  // `front`: cells from her feet to the chest of the enemy, from one that has walked up to her to the far side of a wide stage; without one: the preview of the select page
  it.each([PIXEL_SCALE, 1.5])('at %s px per pixel: nothing on her face, nothing cut off at the edge behind her, nothing above the stage or under the ground', (scale) => {
    for (const stageW of [300, 335, 360, 390, 432, 468]) {
      for (const front of [undefined, 45, 55, 75, 90, 110, 160, 230]) {
        const box = actionBox(attack, scale, playerFootX(stageW, 0.14, player.actions.idle, scale, false), 185 - PIXEL_GROUND_PX, false);
        const layer = { ...alignedLayerOrigin(box.left, box.top, scale, 0, -40), scale };
        const cell = { x: (box.left - layer.left) / scale, y: (box.top - layer.top) / scale };
        const chest = { x: cell.x + 33 + (front ?? 110), y: cell.y + 45 };
        const cast = new SpellCast({ startMs: at('cast_start'), windowMs: castWindowMs(attack.events)!, leadMs: at('cast_start'), emitter: (t) => castEmitterAt(attack, player.cast!.emitters, box, layer, false, t), ...(front && { aim: chest }), ramp: RAMPS.steel, look, dir: 1, radius: R, seed: 9 });
        const seen = { cut: 0, onFace: 0, above: 0, under: 0 };
        const probe: PixelTarget = {
          put: (x, y, c) => {
            if (!c) return;
            if (x < 0) seen.cut++;
            if (Math.floor(y) * scale + layer.top < 0) seen.above++;
            if (y - cell.y >= 83 + 2 && x < chest.x - 20) seen.under++; // in front of him scraps of paper may fall lower
            if (onFace(Math.floor(x - cell.x), Math.floor(y - cell.y))) seen.onFace++;
          },
        };
        for (let t = 0; t < at('hit'); t += 12) cast.draw(probe, t);
        const end = cast.release(at('hit'), { target: chest, flightMs: 255 }).impactAtMs;
        for (let t = at('hit'); t < end + cast.impactMs; t += 12) cast.draw(probe, t);
        expect(seen, `stage ${stageW}, chest ${front}`).toEqual({ cut: 0, onFace: 0, above: 0, under: 0 });
      }
    }
  });

  it('an enemy that is still coming in finds them where he leaves them room, not where he was when she began', () => {
    const seen = (aim: { x: number; y: number }, stands?: { x: number; y: number }) =>
      frame(new SpellCast({ startMs: T0, windowMs: 380, emitter: HAND, aim, stands, ramp: RAMPS.steel, look, dir: 1, radius: R, seed: 9 }), T0 + 330).data;
    const [near, far] = [{ x: 110, y: 66 }, { x: 180, y: 66 }];
    expect(seen(far, near)).toEqual(seen(near));
    expect(seen(far)).not.toEqual(seen(near));
  });

  // the phone stages leave 100 cells and more before every enemy (432 and 468 wide)
  it.each([100, 104, 110, 125, 190])('%s cells before the enemy: they touch neither each other nor her, ready or throwing', (free) => {
    const { leap, low } = spotsIn(free);
    const cells = ({ rows, middle }: Shape, at: { x: number; y: number }) =>
      rows.flatMap((row, y) => [...row].flatMap((c, x) => (c === '.' ? [] : [`${at.x + x - middle[0]},${at.y - y + middle[1]}`])));
    const herself = SELF.map((rows) => new Set(rows.flatMap((row, y) => Array.from({ length: 64 }, (_, x) => x).filter((x) => (parseInt(row[x >> 2], 16) >> (3 - (x & 3))) & 1).map((x) => `${x - FEET[0]},${FEET[1] - y}`))));
    const thrown = (at: { x: number; y: number }) => ({ ...at, x: at.x + 2 });
    // the leaping one throws first, so the low one is never the only one that has
    const lows = [cells(CLONES.lowReady, low), cells(CLONES.lowThrow, thrown(low))];
    const leaps = [cells(CLONES.leapReady, leap), cells(CLONES.leapThrow, thrown(leap))];
    for (const [i, k] of [[0, 0], [0, 1], [1, 1]]) expect(leaps[k].filter((c) => lows[i].includes(c)), `${i} ${k}`).toEqual([]);
    expect([...lows[0], ...leaps[0]].filter((c) => herself[0].has(c))).toEqual([]);
    expect([...lows, ...leaps].flat().filter((c) => herself[1].has(c))).toEqual([]);
  });

  it('something happens from her very first drawing on: a light on her fingertips, smoke at her feet', () => {
    const [castMs, box] = [at('cast_start'), { x: HAND.x - HANDS[0][0], y: HAND.y - HANDS[0][1] }];
    const make = (leadMs?: number) => new SpellCast({ startMs: T0, windowMs: 380, leadMs, emitter: HAND, ramp: RAMPS.steel, look, dir: 1, radius: R, seed: 9 });
    TIPS.slice(0, 2).forEach(([from, x, y], i) => {
      for (let t = from; t < TIPS[i + 1][0]; t += 10) {
        const px = [...shape(frame(make(castMs), T0 - castMs + t))].map((p) => ({ x: (p % W) - box.x, y: Math.floor(p / W) - box.y }));
        expect(px.some((p) => p.x === x && p.y === y), `the light at ${t} ms`).toBe(true);
        if (t >= 30) expect(px.some((p) => p.y > 74), `the smoke at ${t} ms`).toBe(true);
        expect(px.filter((p) => onFace(p.x, p.y)), `on her face at ${t} ms`).toEqual([]);
      }
    });
    expect(TIPS[2][0]).toBe(castMs);
    expect(shape(frame(make(castMs), T0 - castMs - 1)).size).toBe(0);
    expect(shape(frame(make(), T0 - 20)).size).toBe(0);
    // broken off before cast_start: it goes out like any other
    const off = make(castMs);
    off.cancel(T0 - 100);
    expect(shape(frame(off, T0 - 60)).size).toBeGreaterThan(0);
    expect(off.isDone(T0 - 100 + FIZZLE_MS)).toBe(true);
  });

  it('they have turned to smoke, and that is gone, before the signs of the next attack, however soon it follows', () => {
    const { cast, hit, impact } = flown(look, 380, RAMPS.steel);
    // the earliest next blow: her drawings start again 140 ms after the hit has landed
    const next = impact + 140 + at('cast_start');
    for (let t = next; t < impact + cast.impactMs; t += 6) expect(Math.min(W, ...[...shape(frame(cast, t))].map((i) => i % W)), `${t - hit} ms`).toBeGreaterThan(CHEST.x - 45);
  });
});

describe.each(['ninja', 'huntress'] as const)('%s: there is one star, one arrow in her hand', (slug) => {
  it('the next one grows in her hands after this one has landed, however far it flies', () => {
    const { attack } = PIXEL_PLAYERS[slug].actions;
    const [castMs, hitMs] = ['cast_start', 'hit'].map((n) => attack.events.find((e) => e.name === n)!.atMs);
    // the drawings never hold a star or an arrow, so the earliest one is that of an attack that follows at once
    expect(attack.totalMs + castMs).toBeGreaterThan(hitMs + RELEASE_MS + flightDurationMs(Infinity));
  });
});

describe('scholar: the light comes out of the slide rule', () => {
  it('and has left it when he lowers the rule, however far away the enemy stands', () => {
    const { attack } = PIXEL_PLAYERS.scholar.actions;
    const lowered = attack.startsMs[4] - attack.events.find((e) => e.name === 'hit')!.atMs;
    const { look } = PLAYER_ATTACK_FX.scholar as CastFx;
    for (let far = 40; far <= 110; far += 5) {
      const target = { x: HAND.x + far, y: HAND.y + 14 };
      const cast = makeCast(look, 380, RAMPS.gauge);
      const { impactAtMs } = cast.release(T0 + 380, { target, flightMs: flightDurationMs(Math.hypot(far, 14) * PIXEL_SCALE) });
      const at = T0 + 380 + lowered;
      expect(at, `${far} cells`).toBeLessThan(impactAtMs);
      // the rule ends 4 cells in front of the point the light comes from
      expect(Math.min(...[...shape(frame(cast, at))].map((i) => i % W)), `${far} cells`).toBeGreaterThan(HAND.x + 4);
    }
  });
});

describe('summoner: the wolf climbs out of the ring of her staff', () => {
  const { look } = PLAYER_ATTACK_FX.summoner as CastFx;
  const charge = () => {
    const cast = makeCast(look, 380, RAMPS.arcane);
    return Array.from({ length: 95 }, (_, i) => T0 + i * 4).map((t) => ({ t: t - T0, px: shape(frame(cast, t)) }));
  };

  it('and waits short of the nearest enemies: three cells further, and it touches goblin_archer and abyssal_dragon on a 360 phone', () => {
    for (const { t, px } of charge()) expect(Math.max(...[...px].map((i) => i % W)) - HAND.x, `t=${t}`).toBeLessThanOrEqual(20);
  });

  it('in one piece: no paw hangs in the air below the ring', () => {
    for (const { t, px } of charge()) {
      const left = new Set(px);
      const todo = [...left].slice(0, 1);
      left.delete(todo[0]);
      while (todo.length) {
        const i = todo.pop()!;
        for (const d of [-W - 1, -W, -W + 1, -1, 1, W - 1, W, W + 1]) if (left.delete(i + d)) todo.push(i + d);
      }
      expect(left.size, `t=${t}`).toBe(0);
    }
  });
});

describe.each(meleeOf(players))('%s strikes', (_slug, fx) => {
  const contact = contactOf(fx);
  it('is deterministic, binary-alpha and time-bounded, with colours of the ramps only', () => {
    const known = new Set(Object.values(RAMPS).flat());
    for (const [make, from, ms] of [[cutOf, T0, fx.cut.durationMs({ ...SWING, hit: CHEST, ramp: RAMPS[fx.cutRamp] })], [blowOf, contact, fx.blow.durationMs({ ...BLOW, ramp: RAMPS[fx.blowRamp] })]] as const) {
      const [a, b] = [make(fx), make(fx)];
      const times: number[] = [];
      for (let t = from - 20; t <= from + ms + 40; t += 9) times.push(t);
      const frames = times.map((t) => frame(a, t));
      const back = [...times].reverse().map((t) => frame(b, t)).reverse();
      frames.forEach((f, i) => {
        expect(f.data.every((c, k) => c === back[i].data[k]), `t=${times[i]}`).toBe(true);
        expect(f.data.every((c) => c === 0 || (unpack(c)[3] === 255 && known.has(c)))).toBe(true);
        if (times[i] < from || times[i] >= from + ms) expect(f.countDrawn(), `t=${times[i]}`).toBe(0);
      });
    }
  });

  it('the blade is through and the hit starts white at contact', () => {
    const near = (b: PixelBuffer) => [...shape(b)].some((i) => Math.hypot((i % W) - CHEST.x, Math.floor(i / W) - CHEST.y) < 6);
    // the last frame before the hit when it hands over to the blow (cutLeadMs)
    expect(near(frame(cutOf(fx), fx.cutLeadMs ? contact - 8 : contact))).toBe(true);
    expect(near(frame(cutOf(fx), T0 + 4))).toBe(false);
    expect(frame(blowOf(fx), contact - 1).countDrawn()).toBe(0);
    expect(frame(blowOf(fx), contact).data[CHEST.y * W + CHEST.x]).toBe(RAMPS[fx.blowRamp][6]);
  });
});
