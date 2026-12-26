import { describe, expect, it } from 'vitest';
import { castFlightMs, gunKickPx } from '../attackStyle';
import { PLAYER_ATTACK_FX } from '../playerAttackFx';
import { ENEMY_ATTACK_FX } from '../enemyAttackFx';
import { PIXEL_PLAYERS } from '../registry';
import type { CastSite } from './effects/castLook';
import { aimedAt, landedAt, onAim } from './effects/gun';
import { heavyBolt } from './effects/player/heavyBolt';
import { ringSight } from './effects/player/ringSight';
import { steamGear } from './effects/player/steamGear';
import { PixelBuffer, RAMPS, RELEASE_MS, SpellCast, flightPoint, kickCells, muzzleAt, shotFlightMs, shotPath, type FlightPath, type GunShot } from './index';
import { PLAIN_SHOTS, plainGun, type PlainShot } from './preview/plainGun';

const KINDS = Object.keys(PLAIN_SHOTS) as PlainShot[];
const own = [...Object.entries(PLAYER_ATTACK_FX), ...Object.entries(ENEMY_ATTACK_FX)].flatMap(([slug, fx]) => (fx.kind === 'cast' && fx.look.shot ? [[slug, fx.look.shot] as const] : []));
const GUNNERS = { ringSight, heavyBolt, steamGear };
const shots: (readonly [string, GunShot])[] = [...KINDS.map((k) => [k, PLAIN_SHOTS[k]] as const), ...Object.entries(GUNNERS).map(([name, look]) => [name, look.shot!] as const), ...own];
const MUZZLE = { x: 50, y: 50 };
const CHEST = { x: 138, y: 66 };
const T0 = 1000;
const WINDOW = 380;
const path = (shot: GunShot, durationMs = 200): FlightPath => ({ from: MUZZLE, to: () => CHEST, durationMs, arc: -6, path: shotPath(shot) });
const cast = (kind: PlainShot, extra = {}) => new SpellCast({ startMs: T0, windowMs: WINDOW, emitter: MUZZLE, ramp: RAMPS.steel, look: plainGun(kind), radius: 20, ...extra });
const drawn = (c: SpellCast, now: number) => {
  const b = new PixelBuffer(190, 130);
  if (!c.isDone(now)) c.draw(b, now);
  return b.countDrawn();
};

describe.each(shots)('the shot of %s', (_name, shot) => {
  it('kicks on the frame it fires, only backwards, and ends where it began', () => {
    const times = shot.kick.map(([ms]) => ms);
    expect(times[0]).toBe(0);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    for (const [, cells] of shot.kick) expect(Number.isInteger(cells) && cells >= 0).toBe(true);
    expect(kickCells(shot, -1)).toBe(0);
    expect(kickCells(shot, 0)).toBeGreaterThan(0);
    expect(kickCells(shot, 1e6)).toBe(0);
  });

  it('flies from the muzzle to the target at a steady speed, straight apart from its lob', () => {
    const f = path(shot);
    expect(flightPoint(f, 0)).toEqual(MUZZLE);
    expect(flightPoint(f, 200)).toEqual(CHEST);
    for (let t = 0; t <= 200; t += 20) {
      const u = t / 200;
      const p = flightPoint(f, t);
      expect(p.x).toBeCloseTo(MUZZLE.x + (CHEST.x - MUZZLE.x) * u, 6);
      expect(p.y).toBeCloseTo(MUZZLE.y + (CHEST.y - MUZZLE.y) * u - 4 * shot.lob * u * (1 - u), 6);
    }
  });

  it('takes as long as its own speed says, within its limits', () => {
    const [min, max] = shot.flightMs;
    expect(shotFlightMs(shot, 0)).toBe(min);
    expect(shotFlightMs(shot, 1e6)).toBe(max);
    const between = ((min + max) / 2) * shot.speed;
    expect(shotFlightMs(shot, between)).toBe(Math.round((min + max) / 2));
  });
});

describe('a cast whose look has a shot', () => {
  it.each(KINDS)('%s lands releaseMs + flight after the hit, with something on screen all the way', (kind) => {
    const c = cast(kind);
    const { shot } = plainGun(kind);
    const hit = T0 + WINDOW;
    const flightMs = castFlightMs(c.look, 200);
    expect(c.release(hit, { target: CHEST, flightMs }).impactInMs).toBe(shot!.releaseMs + flightMs);
    for (let t = T0; t < c.impactAtMs! + 200; t += 4) expect(drawn(c, t), `t=${t - hit}`).toBeGreaterThan(0);
    expect(c.isDone(c.impactAtMs! + c.impactMs)).toBe(true);
  });

  it('a late hit holds the aim; without a hit nothing is fired; a shot whose shooter is gone never lands', () => {
    const late = cast('bullet');
    expect(late.stateAt(T0 + WINDOW + 60).phase).toBe('hold');
    late.release(T0 + WINDOW + 80, { target: CHEST, flightMs: 60 });
    expect(late.impactAtMs).toBe(T0 + WINDOW + 140);
    const cancelled = cast('bullet');
    cancelled.cancel(T0 + 200);
    cancelled.release(T0 + WINDOW, { target: CHEST, flightMs: 60 });
    expect(cancelled.impactAtMs).toBeNull();
    expect(cancelled.isDone(T0 + 600)).toBe(true);
    const lost = cast('bolt');
    lost.release(T0 + WINDOW, { target: CHEST, flightMs: 200 });
    lost.dispel(T0 + WINDOW + 50);
    expect(lost.impactAtMs).toBeNull();
    expect(drawn(lost, T0 + WINDOW + 60)).toBeGreaterThan(0);
    expect(drawn(lost, T0 + WINDOW + 400)).toBe(0);
  });

  it('tells the look where the target is, before and after the hit, and how long ago it fired', () => {
    const seen: CastSite[] = [];
    const plain = plainGun('shell');
    const note = (_b: unknown, s: CastSite) => void seen.push(s);
    const look = { ...plain, unfold: note, release: note, flight: note, impact: note };
    const c = cast('shell', { look, aim: (t: number) => ({ x: 130 + t / 100, y: 60.4 }) });
    const b = new PixelBuffer(1, 1);
    c.draw(b, T0 + 100);
    c.release(T0 + WINDOW, { target: CHEST, flightMs: 200 });
    for (const after of [10, 100, 300]) c.draw(b, T0 + WINDOW + after);
    expect(seen.map((s) => s.shotMs)).toEqual([undefined, 10, 100, 300]);
    expect(seen.map((s) => s.aim)).toEqual([{ x: 131, y: 60 }, { x: 134, y: 60 }, { x: 135, y: 60 }, { x: 137, y: 60 }]);
    expect(seen.slice(1).every((s) => s.x === MUZZLE.x && s.y === MUZZLE.y)).toBe(true);
  });

  it('a look without a shot keeps the time of a spell', () => {
    const { shot: _shot, ...spell } = plainGun('bolt');
    const c = cast('bolt', { look: spell });
    expect(c.releaseMs).toBe(RELEASE_MS);
    expect(castFlightMs(spell, 200)).toBe(castFlightMs(null, 200));
    expect(gunKickPx(spell, PIXEL_PLAYERS.bard.actions.attack, 600, 2)).toBe(0);
  });
});

describe('where the gunners aim', () => {
  const site = (aim?: { x: number; y: number }): CastSite => ({ ...MUZZLE, radius: 20, dir: 1, ramp: RAMPS.steel, windowMs: WINDOW, seed: 9, aim });

  it('below the chest: the way starts at the muzzle and ends where the shot lands; without a target nothing is moved', () => {
    const s = site(CHEST);
    expect(onAim(s, MUZZLE)).toEqual(MUZZLE);
    expect(onAim(s, CHEST)).toEqual(aimedAt(s));
    expect(landedAt(s, CHEST)).toEqual(aimedAt(s));
    expect(aimedAt(s).y).toBeGreaterThan(CHEST.y);
    // thrown back after the hit: the shot stays where it landed
    expect(landedAt(site({ x: CHEST.x + 9, y: CHEST.y }), CHEST)).toEqual(aimedAt(s));
    expect([aimedAt(site()), onAim(site(), CHEST), landedAt(site(), CHEST)]).toEqual([MUZZLE, CHEST, CHEST]);
  });

  it.each(Object.entries(GUNNERS))('%s lands on that point, on the frame the damage counts', (_name, look) => {
    const c = cast('bullet', { look, aim: CHEST });
    c.release(T0 + WINDOW, { target: CHEST, flightMs: 100 });
    const b = new PixelBuffer(190, 130);
    c.draw(b, c.impactAtMs!);
    const { x, y } = aimedAt(site(CHEST));
    expect(b.data[y * b.width + x]).not.toBe(0);
  });

  it('the locked sight of the sniper leaves everything above the chest free (the faces of the goblins)', () => {
    const c = cast('bullet', { look: ringSight, aim: CHEST });
    const b = new PixelBuffer(190, 130);
    c.draw(b, T0 + WINDOW - 20);
    const rows = [...b.data.keys()].filter((i) => b.data[i] && i % b.width > MUZZLE.x + 20).map((i) => Math.floor(i / b.width));
    expect(rows.length).toBeGreaterThan(100);
    expect(Math.min(...rows)).toBeGreaterThanOrEqual(CHEST.y - 6);
  });

  it('when the heavy bolt hits, only the hole flashes: the bolt keeps its own colours (all white it is a bone)', () => {
    const c = cast('bolt', { look: heavyBolt, ramp: RAMPS.tension, aim: CHEST });
    c.release(T0 + WINDOW, { target: CHEST, flightMs: 100 });
    const b = new PixelBuffer(190, 130);
    c.draw(b, c.impactAtMs! + 4);
    const wood = new Set<number>(RAMPS.bristle);
    expect(b.data.filter((p) => wood.has(p)).length).toBeGreaterThan(20);
  });
});

describe('the kick on the stage', () => {
  const look = plainGun('shell');
  const { attack } = PIXEL_PLAYERS.bard.actions;
  const hit = attack.events.find((e) => e.name === 'hit')!.atMs;

  it('whole cells away from the target, none before the hit', () => {
    expect(gunKickPx(look, attack, hit - 1, 2)).toBe(0);
    expect(gunKickPx(look, attack, hit + 40, 2)).toBe(-8);
    expect(gunKickPx(look, attack, hit + 40, 1.5)).toBe(-6);
    expect(gunKickPx(look, attack, hit + 40, 2, -1)).toBe(8);
    expect(gunKickPx(look, attack, hit + 400, 2)).toBe(0);
  });

  it('the flash stays on the barrel, whichever way it points', () => {
    expect(muzzleAt({ x: 50, y: 40, dir: 1, shotMs: 40 }, look.shot!)).toEqual({ x: 46, y: 40 });
    expect(muzzleAt({ x: 50, y: 40, dir: -1, shotMs: 40 }, look.shot!)).toEqual({ x: 54, y: 40 });
    expect(muzzleAt({ x: 50, y: 40, dir: 1 }, look.shot!)).toEqual({ x: 50, y: 40 });
  });
});
