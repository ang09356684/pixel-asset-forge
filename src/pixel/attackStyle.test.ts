import { describe, expect, it } from 'vitest';
import { backgroundPlacement, BATTLE_BG_ART } from '../backgrounds';
import { buildAction, buildPixelCharacter, RawPixelManifest } from './manifest';
import {
  actionBox,
  ENEMY_BODY_PX,
  enemyFootMaxX,
  enemyScaleOf,
  placeBox,
  flightDurationMs,
  PIXEL_SCALE,
  pixelGridShift,
  playerFootX,
} from './layout';
import { PLAYER_ATTACK_FX } from './playerAttackFx';
import { PIXEL_ENEMIES, PIXEL_PLAYERS } from './registry';
import {
  CAST_CIRCLE_RADIUS,
  castEmitterAt,
  cellToLayer,
  chestOf,
  meleeCarryPx,
  meleeCutBeforeHit,
  meleeOffsetAt,
  meleeOffsetNow,
  meleePlan,
  MeleeRun,
  slashGeometry,
  trackUntilArrival,
  withFirstImpact,
  tipsBeforeHit,
  yankAt,
  eventAtMs,
} from './attackStyle';
import { alignedLayerOrigin } from './fx/geometry';
import { PixelBuffer, PixelRecorder } from './fx/buffer';
import { RAMPS } from './fx/color';
import { SpellCast } from './fx/effects/spellCast';
import { SLASH_CONTACT_MS } from './fx/effects/slash';
import { YANK_AFTER_MS } from './fx/effects/player/cutpurse';

const S = PIXEL_SCALE;

const raw = (over: Partial<RawPixelManifest> = {}): RawPixelManifest => ({
  schema: 'math-grid.pixel-sprite.v2',
  slug: 'test',
  side: 'player',
  facing: 'right',
  bodyHeightRows: 80,
  actions: {
    idle: { image: 'idle.png', cell: [57, 80], columns: 8, frames: 2, durationsMs: [250, 250], anchor: [20.5, 80], loop: true, events: [] },
    attack: {
      image: 'attack.png', cell: [107, 99], columns: 8, frames: 4, durationsMs: [100, 300, 60, 80],
      anchor: [20.5, 99], loop: false, events: [{ name: 'cast_start', atMs: 100 }, { name: 'hit', atMs: 400 }],
    },
  },
  projectile: {
    image: 'projectile.png', cell: [63, 8], columns: 1, frames: 1, durationsMs: [1000], loop: true,
    spawn: { event: 'hit', fromFrame: 1, releaseFrame: 2, cellPos: [44, 34] }, trailColours: ['#fefcf8'],
  },
  ...over,
});
const url = (f: string) => `/x/${f}`;

describe('battle background', () => {
  it('is 2x, bottom-aligned, centred on whole CSS px and covers every stage width the game has', () => {
    for (let w = 280; w <= 560; w++) {
      for (const h of [150, 185, 200]) {
        const p = backgroundPlacement(w, h, 2);
        expect(Number.isInteger(p.left) && Number.isInteger(p.top)).toBe(true);
        expect([p.width, p.height]).toEqual([BATTLE_BG_ART[0] * 2, BATTLE_BG_ART[1] * 2]);
        expect(p.top + p.height).toBe(h);
        expect(Math.abs(2 * p.left + p.width - w)).toBeLessThanOrEqual(1);
        expect(p.left).toBeLessThanOrEqual(0);
        expect(p.left + p.width).toBeGreaterThanOrEqual(w);
      }
    }
    expect(backgroundPlacement(335, 185, 2)).toEqual({ left: -152, top: -175, width: 640, height: 360 });
  });
});

describe('pixel grid shift', () => {
  it('moves the pixel layers onto whole CSS px', () => {
    for (const v of [27.59375, 26.390625, 414, 0.5, 15.015625]) {
      const s = pixelGridShift(v, v + 0.25);
      expect(s.x).toBeGreaterThanOrEqual(0);
      expect(s.x).toBeLessThan(1);
      expect(Number.isInteger(v - s.x)).toBe(true);
      expect(Number.isInteger(v + 0.25 - s.y)).toBe(true);
    }
    expect(pixelGridShift(27.59375, 228)).toEqual({ x: 0.59375, y: 0 });
  });
});

describe('flight time', () => {
  it('is distance / 0.55 px per ms within 110–420 ms (same rule as the arrows)', () => {
    expect(flightDurationMs(0)).toBe(110);
    expect(flightDurationMs(110)).toBe(200);
    expect(flightDurationMs(10_000)).toBe(420);
  });
});

describe('player foot position', () => {
  it('keeps the archer exactly where it was on every stage width', () => {
    const idle = PIXEL_PLAYERS.archer.actions.idle;
    for (const w of [307, 335, 452]) expect(playerFootX(w, 0.14, idle, S)).toBe(Math.round(0.14 * w));
  });
  it('moves a character whose idle drawing reaches far behind it fully onto the stage', () => {
    const idle = buildAction(raw().actions.idle!, 'i.png');
    const wide = { ...idle, anchor: [43.5, 80] as [number, number] };
    const foot = playerFootX(335, 0.14, wide, S);
    expect(foot).toBe(89);
    expect(actionBox(wide, S, foot, 181, false).left).toBe(2);
  });
});

describe('attack style in the manifest', () => {
  it('defaults to ranged and keeps the projectile', () => {
    const c = buildPixelCharacter(raw(), url);
    expect(c.attackStyle).toBe('ranged');
    expect(c.projectile).not.toBeNull();
    expect(c.cast).toBeNull();
    expect(c.melee).toBeNull();
  });
  it('a cast character needs cast_start then hit and one emitter per drawing, and has no projectile', () => {
    const emitters: [number, number][] = [[60, 30], [61, 31], [62, 32], [63, 33]];
    const c = buildPixelCharacter(raw({ attackStyle: 'cast', cast: { emitters } }), url);
    expect(c.attackStyle).toBe('cast');
    expect(c.projectile).toBeNull();
    expect(c.cast?.emitters).toEqual(emitters);
    expect(() => buildPixelCharacter(raw({ attackStyle: 'cast', cast: { emitters: emitters.slice(1) } }), url)).toThrow(/one emitter per/);
    expect(() => buildPixelCharacter(raw({ attackStyle: 'cast' }), url)).toThrow(/one emitter per/);
    const noCastStart = raw({ attackStyle: 'cast', cast: { emitters } });
    noCastStart.actions.attack!.events = [{ name: 'hit', atMs: 400 }];
    expect(() => buildPixelCharacter(noCastStart, url)).toThrow(/cast_start and then hit/);
  });
  it('a melee character needs a hit event and its blade tip, and has no projectile', () => {
    const c = buildPixelCharacter(raw({ attackStyle: 'melee', melee: { tip: [100, 50], reach: 49.5 } }), url);
    expect(c.projectile).toBeNull();
    expect(c.melee).toEqual({ tip: [100, 50], reach: 49.5, arc: null });
    expect(() => buildPixelCharacter(raw({ attackStyle: 'melee' }), url)).toThrow(/melee.tip/);
    expect(() => buildPixelCharacter(raw({ attackStyle: 'sword' as never }), url)).toThrow(/unknown attackStyle/);
  });
  it('an attack of several strikes: the fists of the drawings before the hit, in order, and not those of the hit and after it', () => {
    const bladeTips: Record<string, [number, number]> = { 3: [9, 9], 1: [70, 20], 0: [60, 25], 2: [100, 50] };
    const c = buildPixelCharacter(raw({ attackStyle: 'melee', melee: { tip: [100, 50], reach: 49.5, bladeTips } }), url);
    const hit = c.actions.attack.events.find((e) => e.name === 'hit')!.frame;
    expect(hit).toBeGreaterThan(0);
    expect(tipsBeforeHit(c)).toEqual([[60, 25], [70, 20], [100, 50]].slice(0, hit));
    expect(tipsBeforeHit(buildPixelCharacter(raw({ attackStyle: 'melee', melee: { tip: [100, 50], reach: 49.5 } }), url))).toEqual([]);
  });
  it('the imported characters carry what their style needs', () => {
    expect(PIXEL_PLAYERS.archer.attackStyle).toBe('ranged');
    expect(PIXEL_PLAYERS.archer.projectile).not.toBeNull();
    expect(PIXEL_ENEMIES.goblin_archer.attackStyle).toBe('ranged');
    for (const c of [...Object.values(PIXEL_PLAYERS), ...Object.values(PIXEL_ENEMIES)]) {
      if (c.attackStyle === 'cast') {
        expect(c.cast?.emitters.length).toBe(c.actions.attack.frames);
        expect(c.projectile).toBeNull();
      }
      if (c.attackStyle === 'melee') {
        expect(c.melee?.reach).toBeGreaterThan(0);
        expect(c.projectile).toBeNull();
      }
    }
    const sb = PIXEL_PLAYERS.spellblade;
    if (sb) {
      expect(sb.attackStyle).toBe('melee');
      const hit = sb.actions.attack.events.find((e) => e.name === 'hit')!;
      expect(hit.frame).toBe(6);
    }
  });
});

describe('cell → effect layer pixel', () => {
  const attack = buildAction(raw().actions.attack!, 'a.png');
  it('lands on the very pixel the sprite draws, facing either way', () => {
    for (const footX of [47, 48, 89]) {
      for (const flip of [false, true]) {
        const box = actionBox(attack, S, footX, 181, flip);
        const o = alignedLayerOrigin(box.left, box.top, S, 0, -40);
        const frame = { left: o.left, top: o.top, scale: S };
        const p = cellToLayer(box, frame, attack.cell[0], [10, 20], flip);
        const cssX = box.left + (flip ? attack.cell[0] - 1 - 10 : 10) * S;
        expect(frame.left + p.x * S).toBe(cssX);
        expect(frame.top + p.y * S).toBe(box.top + 20 * S);
      }
    }
  });
  it('follows the staff tip of the drawing on screen during the cast', () => {
    const box = actionBox(attack, S, 47, 181, false);
    const o = alignedLayerOrigin(box.left, box.top, S, 0, -40);
    const frame = { left: o.left, top: o.top, scale: S };
    const emitters: [number, number][] = [[1, 1], [60, 30], [70, 40], [80, 50]];
    const at = (t: number) => castEmitterAt(attack, emitters, box, frame, false, t);
    // cast_start = 100 ms = drawing 1; hit = 400 ms = drawing 2
    expect(at(0)).toEqual(cellToLayer(box, frame, attack.cell[0], [60, 30], false));
    expect(at(299)).toEqual(cellToLayer(box, frame, attack.cell[0], [60, 30], false));
    expect(at(300)).toEqual(cellToLayer(box, frame, attack.cell[0], [70, 40], false));
  });
  it('aims at the chest', () => {
    expect(chestOf({ centerX: 300, top: 60, bottom: 180 }, { left: -2, top: -40, scale: 2 })).toEqual({ x: 151, y: 74 });
  });
});

describe('melee dash', () => {
  const sbRaw = raw();
  sbRaw.actions.attack = {
    image: 'attack.png', cell: [110, 104], columns: 8, frames: 12, durationsMs: [40, 50, 50, 50, 130, 40, 40, 120, 60, 50, 50, 60],
    anchor: [60.5, 103], loop: false, events: [{ name: 'hit', atMs: 360 }],
  };
  const attack = buildAction(sbRaw.actions.attack, 'a.png');

  it('reaches the target with the blade at the hit, on whole sprite pixels, and is home at the end', () => {
    const home = 89;
    const target = 295;
    const reach = 49.5;
    const plan = meleePlan(attack, reach, home, target, S);
    expect(plan.dashPx % S).toBe(0);
    expect(Math.abs(home + plan.dashPx + reach * S - target)).toBeLessThanOrEqual(S);
    expect(plan.dashInMs + SLASH_CONTACT_MS).toBeLessThanOrEqual(plan.hitMs);
    let prev = 0;
    for (let t = 0; t <= attack.totalMs; t++) {
      const o = meleeOffsetAt(plan, t);
      expect(Math.abs(o % S)).toBe(0);
      expect(o).toBeGreaterThanOrEqual(0);
      expect(o).toBeLessThanOrEqual(plan.dashPx);
      if (t <= plan.dashInMs) expect(o).toBeGreaterThanOrEqual(prev);
      if (t >= plan.returnStartMs) expect(o).toBeLessThanOrEqual(prev);
      prev = o;
    }
    expect(meleeOffsetAt(plan, 0)).toBe(0);
    expect(meleeOffsetAt(plan, plan.dashInMs)).toBe(plan.dashPx);
    expect(meleeOffsetAt(plan, plan.hitMs - SLASH_CONTACT_MS)).toBe(plan.dashPx);
    expect(meleeOffsetAt(plan, plan.hitMs)).toBe(plan.dashPx);
    expect(meleeOffsetAt(plan, plan.hitMs + 139)).toBe(plan.dashPx);
    expect(meleeOffsetAt(plan, attack.totalMs - 1)).toBeLessThanOrEqual(S);
    expect(meleeOffsetAt(plan, attack.totalMs)).toBe(0);
    expect(plan).toMatchObject({ dashPx: 108, dashInMs: 160, hitMs: 360, returnStartMs: 540, totalMs: 740 });
  });
  describe('that waits for the `dash` event', () => {
    const still = 260;
    const hit = 400;
    const late = buildAction({ ...sbRaw.actions.attack!, events: [{ name: 'dash', atMs: still }, { name: 'hit', atMs: hit }] }, 'a.png');
    const early = buildAction({ ...sbRaw.actions.attack!, events: [{ name: 'hit', atMs: hit }] }, 'a.png');

    it('stands still until then, and is there before the blade comes down', () => {
      const plan = meleePlan(late, 49.5, 89, 295, S);
      expect(plan.dashPx).toBe(108);
      for (let t = 0; t <= still; t++) expect(meleeOffsetAt(plan, t)).toBe(0);
      let prev = 0;
      for (let t = still; t <= plan.dashInMs; t++) {
        expect(meleeOffsetAt(plan, t)).toBeGreaterThanOrEqual(prev);
        expect(Math.abs(meleeOffsetAt(plan, t) % S)).toBe(0);
        prev = meleeOffsetAt(plan, t);
      }
      expect(plan.dashInMs).toBeGreaterThan(still);
      expect(plan.dashInMs).toBeLessThan(hit - SLASH_CONTACT_MS);
      for (let t = plan.dashInMs; t <= hit; t++) expect(meleeOffsetAt(plan, t)).toBe(plan.dashPx);
    });
    it('is as everybody else from the moment he is there, and without the event nothing is new', () => {
      const [a, b] = [meleePlan(late, 49.5, 89, 295, S), meleePlan(early, 49.5, 89, 295, S)];
      expect(b).not.toHaveProperty('dashFromMs');
      expect({ ...a, dashFromMs: undefined, dashInMs: 0 }).toEqual({ ...b, dashFromMs: undefined, dashInMs: 0 });
      for (let t = a.dashInMs; t <= late.totalMs; t++) expect(meleeOffsetAt(a, t)).toBe(meleeOffsetAt(b, t));
    });
    it('an enemy who stands close: no step at all, or a short one', () => {
      const none = meleePlan(late, 49.5, 200, 150, S);
      for (let t = 0; t <= late.totalMs; t += 3) expect(meleeOffsetAt(none, t)).toBe(0);
      const short = meleePlan(late, 49.5, 89, 89 + 49.5 * S + 2 * S, S);
      expect(short.dashPx).toBe(2 * S);
      expect(meleeOffsetAt(short, short.dashInMs)).toBe(2 * S);
    });
    it('interrupting the last attack he waits where that one had brought him', () => {
      const plan = meleePlan(late, 49.5, 89, 295, S, 1, 60);
      for (let t = 0; t <= still; t++) expect(meleeOffsetAt(plan, t)).toBe(60);
      expect(meleeOffsetAt(plan, plan.dashInMs)).toBe(plan.dashPx);
    });
    it('an event too late for a dash still brings him there in time', () => {
      const plan = meleePlan(buildAction({ ...sbRaw.actions.attack!, events: [{ name: 'dash', atMs: hit }, { name: 'hit', atMs: hit }] }, 'a.png'), 49.5, 89, 295, S);
      expect(meleeOffsetAt(plan, hit - SLASH_CONTACT_MS)).toBe(plan.dashPx);
    });
  });
  it('while the ground runs under him he goes back to his own place, bit by bit, and dashes from there', () => {
    const plain = meleePlan(attack, 49.5, 89, 295, S, 1, 40 * S);
    const plan = meleePlan(attack, 49.5, 89, 295, S, 1, 40 * S, [-200, 0]); // the wind-up is held before 0
    expect([meleeOffsetAt(plain, -100), meleeOffsetAt(plain, 0)]).toEqual([40 * S, 40 * S]);
    expect([meleeOffsetAt(plan, -260), meleeOffsetAt(plan, -200), meleeOffsetAt(plan, 0)]).toEqual([40 * S, 40 * S, 0]);
    for (let t = -196; t <= 0; t += 4) {
      const step = meleeOffsetAt(plan, t - 4) - meleeOffsetAt(plan, t);
      expect(step).toBeGreaterThanOrEqual(0);
      expect(step).toBeLessThanOrEqual(3 * S);
    }
    for (let t = plan.dashInMs; t <= attack.totalMs; t += 20) expect(meleeOffsetAt(plan, t)).toBe(meleeOffsetAt(plain, t));
  });
  it('never dashes backwards', () => {
    const plan = meleePlan(attack, 49.5, 200, 150, S);
    expect(plan.dashPx).toBe(0);
    expect(plan.fromPx).toBe(0);
    for (let t = 0; t <= attack.totalMs; t += 7) expect(meleeOffsetAt(plan, t)).toBe(0);
  });
  it('a new attack that interrupts the last one dashes on from where it is, never jumping home', () => {
    const home = 89;
    const target = 295;
    const a = meleePlan(attack, 49.5, home, target, S);
    // the biggest move between two 16 ms steps of an ordinary attack: the bar for "no jump"
    let maxStep = 0;
    for (let t = 16; t <= attack.totalMs; t += 16) maxStep = Math.max(maxStep, Math.abs(meleeOffsetAt(a, t) - meleeOffsetAt(a, t - 16)));
    const runA: MeleeRun = { seq: 1, plan: a, startMs: 1000, fxIds: ['slash-1', 'spark-1'] };
    for (const cut of [16, 80, 200, 340, 360, 450, 600, 700, 739]) {
      const now = 1000 + cut;
      const here = meleeOffsetAt(a, cut);
      const fromPx = meleeCarryPx(runA, 2, now);
      expect(fromPx).toBe(here);
      // the new attack's sprite is mounted but its clock has not started: it stays where attack 1 is
      expect(meleeOffsetNow(runA, 2, 0, now)).toBe(here);
      const b = meleePlan(attack, 49.5, home, target, S, 1, fromPx);
      expect(b.fromPx).toBe(here);
      expect(b.dashPx).toBe(a.dashPx);
      const runB: MeleeRun = { seq: 2, plan: b, startMs: now, fxIds: [] };
      expect(meleeOffsetNow(runB, 2, 0, now)).toBe(here);
      let prev = here;
      for (let t = 0; t <= attack.totalMs; t += 16) {
        const o = meleeOffsetAt(b, t);
        expect(Math.abs(o % S)).toBe(0);
        expect(Math.abs(o - prev)).toBeLessThanOrEqual(maxStep);
        if (t <= b.dashInMs) {
          expect(o).toBeGreaterThanOrEqual(prev); // still dashing forward (here ≤ dashPx)
          expect(o).toBeLessThanOrEqual(b.dashPx);
        }
        prev = o;
      }
      expect(meleeOffsetAt(b, b.dashInMs)).toBe(b.dashPx);
      expect(meleeOffsetAt(b, b.hitMs)).toBe(b.dashPx);
      expect(meleeOffsetAt(b, attack.totalMs)).toBe(0);
      // attack 1 had not struck yet → its slash and spark are dropped; after its hit they finish
      expect(meleeCutBeforeHit(runA, 2, now)).toBe(cut < a.hitMs);
    }
    // nothing to carry: no previous attack, the same attack, or the previous one has finished
    expect(meleeCarryPx(null, 2, 1100)).toBe(0);
    expect(meleeCarryPx(runA, 1, 1100)).toBe(0);
    expect(meleeCarryPx(runA, 2, 1000 + attack.totalMs)).toBe(0);
    expect(meleeOffsetNow(null, 2, 0, 1100)).toBe(0);
    expect(meleeCutBeforeHit(null, 2, 1100)).toBe(false);
  });
  it('moves back to the new striking spot when the target came closer than where the last attack is', () => {
    const b = meleePlan(attack, 49.5, 89, 200, S, 1, 108);
    expect(b.dashPx).toBeLessThan(108);
    let prev = 108;
    expect(meleeOffsetAt(b, 0)).toBe(108);
    for (let t = 0; t <= b.dashInMs; t += 4) {
      const o = meleeOffsetAt(b, t);
      expect(o).toBeLessThanOrEqual(prev);
      expect(o).toBeGreaterThanOrEqual(b.dashPx);
      prev = o;
    }
    expect(meleeOffsetAt(b, b.dashInMs)).toBe(b.dashPx);
    const none = meleePlan(attack, 49.5, 200, 150, S, 1, 40);
    expect(none.dashPx).toBe(0);
    expect(meleeOffsetAt(none, 0)).toBe(40);
    expect(meleeOffsetAt(none, none.dashInMs)).toBe(0);
    expect(meleeOffsetAt(none, attack.totalMs)).toBe(0);
  });
  it('mirrors the slash for a left-facing attacker', () => {
    const r = slashGeometry({ x: 100, y: 50 }, 49.5, 1);
    const l = slashGeometry({ x: 100, y: 50 }, 49.5, -1);
    expect(r.radius).toBe(40);
    expect(r.centre).toEqual({ x: 60, y: 50 });
    expect(l.centre).toEqual({ x: 140, y: 50 });
    expect(l.dir).toBe(-r.dir);
    expect(l.from).toBeCloseTo(Math.PI - r.from);
    expect(l.to).toBeCloseTo(Math.PI - r.to);
  });
});

describe('the orb target', () => {
  it('follows a moving target in flight and stays where the orb landed once it arrives', () => {
    let enemy = { x: 120, y: 60 };
    const target = trackUntilArrival(() => enemy, 200);
    expect(target(0)).toEqual({ x: 120, y: 60 });
    enemy = { x: 110, y: 60 }; // a melee enemy walking in
    expect(target(150)).toEqual({ x: 110, y: 60 });
    expect(target(200)).toEqual({ x: 110, y: 60 }); // arrival: latched
    enemy = { x: 125, y: 60 }; // knocked back by the hit
    expect(target(200)).toEqual({ x: 110, y: 60 });
    expect(target(260)).toEqual({ x: 110, y: 60 });
  });
  it('keeps the impact where the orb arrived when the hit knocks the enemy back', () => {
    let enemy = { x: 150, y: 60 };
    const cast = new SpellCast({ startMs: 0, windowMs: 380, emitter: { x: 40, y: 30 }, ramp: RAMPS.arcane });
    const { impactAtMs } = cast.release(380, { target: trackUntilArrival(() => enemy, 250), flightMs: 250 });
    enemy = { x: 140, y: 60 }; // walking in during the flight
    const lastFlight = cast.stateAt(impactAtMs - 1);
    expect(lastFlight.phase).toBe('flight');
    const first = cast.stateAt(impactAtMs);
    expect(first.phase).toBe('impact');
    expect(first.impact).toEqual({ x: 140, y: 60 });
    enemy = { x: 166, y: 60 }; // the hit knocks it back
    expect(cast.stateAt(impactAtMs + 16).impact).toEqual({ x: 140, y: 60 });
    expect(cast.stateAt(impactAtMs + 200).impact).toEqual({ x: 140, y: 60 });
  });
});

describe.each(['sorceress', 'necromancer', 'priestess', 'bard'])('the %s spell circle on the stage', (slug) => {
  it('is whole (never above the 40 px the stage lets things overflow) on every stage width', () => {
    const c = PIXEL_PLAYERS[slug];
    if (!c || !c.cast) return;
    const attack = c.actions.attack;
    for (const w of [307, 335, 452]) {
      const foot = playerFootX(w, 0.14, c.actions.idle, S);
      const box = actionBox(attack, S, foot, 181, false);
      const o = alignedLayerOrigin(box.left, box.top, S, 0, -40);
      const frame = { left: o.left, top: o.top, scale: S };
      const cast = new SpellCast({
        startMs: 0,
        windowMs: 380,
        emitter: (t) => castEmitterAt(attack, c.cast!.emitters, box, frame, false, t),
        ramp: RAMPS.arcane,
        radius: CAST_CIRCLE_RADIUS,
      });
      cast.release(380, { target: { x: 150, y: 70 }, flightMs: 250 });
      let minY = Infinity;
      for (let t = 0; t <= 380 + 96; t += 8) {
        const rec = new PixelRecorder();
        cast.draw(rec, t);
        for (const k of rec.pixels.keys()) minY = Math.min(minY, Number(k.split(',')[1]));
      }
      // CSS px from the stage top: the ring and its sparks stay inside the visible overflow band,
      // with room left under the TARGET row (it sits 21.5 px and more above the stage)
      const topCss = frame.top + minY * S;
      expect(topCss).toBeGreaterThanOrEqual(-40);
      expect(topCss).toBeGreaterThan(-21);
    }
  });
});

describe('a cast cut off by the next attack', () => {
  it('fizzles from the next attack’s first frame where it was, and never shoots', () => {
    const emitter = { x: 40, y: 30 };
    const cast = new SpellCast({ startMs: 1000, windowMs: 380, emitter, ramp: RAMPS.arcane });
    expect(cast.stateAt(1200).phase).toBe('unfold');
    // the next attack's clock starts at 1200 → cancelPendingCast() → cancel(1200)
    cast.cancel(1200);
    expect(cast.stateAt(1199).phase).toBe('unfold');
    expect(cast.stateAt(1200)).toMatchObject({ phase: 'fizzle', circle: emitter });
    expect(cast.stateAt(1200 + 239).phase).toBe('fizzle');
    expect(cast.stateAt(1200 + 240).phase).toBe('done');
    // a late hit from the cut-off attack would not shoot an orb (and so would not deal damage)
    cast.release(1380, { target: { x: 150, y: 60 }, flightMs: 250 });
    expect(cast.impactAtMs).toBeNull();
    expect(cast.stateAt(1420).phase).toBe('fizzle');
    expect(cast.stateAt(1450).phase).toBe('done');
  });
});

describe('an attack that pulls back once its throw has struck (`yank`)', () => {
  const eventAt = (a: { events: readonly { name: string; atMs: number }[] }, name: string) => a.events.find((e) => e.name === name)!.atMs;

  it('begins the pull the same time after the strike however long the flight, and leaves everything up to the throw alone', () => {
    const attack = PIXEL_PLAYERS.rogue!.actions.attack;
    const hit = attack.events.find((e) => e.name === 'hit')!;
    for (const flight of [110, 156, 237, 410]) { // let go 9 ms after `hit`: the first picture after it
      const timed = yankAt(attack, hit.atMs + 9 + 96 + flight);
      expect(eventAt(timed, 'yank'), `flight ${flight}`).toBe(hit.atMs + 9 + 96 + flight + YANK_AFTER_MS);
      expect(eventAt(timed, 'hit')).toBe(hit.atMs);
      expect(eventAt(timed, 'cast_start')).toBe(eventAt(attack, 'cast_start'));
      expect(timed.startsMs.slice(0, hit.frame + 1)).toEqual(attack.startsMs.slice(0, hit.frame + 1));
      expect(timed.durationsMs.every((ms) => ms > 0)).toBe(true);
      expect(timed.totalMs).toBe(timed.durationsMs.reduce((a, b) => a + b, 0));
      expect(timed.startsMs).toEqual(timed.durationsMs.map((_, i) => timed.durationsMs.slice(0, i).reduce((a, b) => a + b, 0)));
      // the pull itself is as long as it was drawn
      expect(timed.totalMs - eventAt(timed, 'yank')).toBe(attack.totalMs - eventAt(attack, 'yank'));
    }
  });

  it('counts its events by the clock of the body; everybody else from the picture that showed them', () => {
    const at = (slug: string, name: string) => eventAtMs(PIXEL_PLAYERS[slug]!.actions.attack, name, 1000, 1609);
    expect(at('rogue', 'hit')).toBe(1600);
    expect(at('rogue', 'no such event')).toBe(1609);
    expect(at('necromancer', 'hit')).toBe(1609);
  });

  it('hands every other attack back as it is', () => {
    for (const [slug, p] of Object.entries(PIXEL_PLAYERS)) if (slug !== 'rogue') expect(yankAt(p!.actions.attack, 900), slug).toBe(p!.actions.attack);
  });
});

describe('a cast whose caster begins the next attack', () => {
  const shot = (moveAt?: number) => {
    const fx = PLAYER_ATTACK_FX.rogue!;
    if (fx.kind !== 'cast') throw new Error('rogue casts');
    const cast = new SpellCast({ startMs: 0, windowMs: 380, emitter: { x: 40, y: 60 }, ramp: RAMPS[fx.ramp], look: fx.look, dir: 1, radius: CAST_CIRCLE_RADIUS, seed: 3 });
    if (moveAt === 100) cast.moveOn(100); // nothing has been let go yet: this one is cut off, not moved on from
    const { impactAtMs } = cast.release(380, { target: { x: 150, y: 50 }, flightMs: 200 });
    if (moveAt !== undefined && moveAt > 380) cast.moveOn(moveAt);
    const at = (t: number) => {
      const buf = new PixelBuffer(260, 180);
      cast.draw(buf, t);
      return buf;
    };
    return { cast, impactAtMs, at };
  };

  it('is the same up to then, strikes at the same time, and keeps nothing in the hand that is winding up again', () => {
    const [alone, moved] = [shot(), shot(676 + 140)];
    expect(moved.impactAtMs).toBe(alone.impactAtMs);
    for (let t = 0; t < alone.impactAtMs + 140; t += 12) expect([...moved.at(t).data], `t=${t}`).toEqual([...alone.at(t).data]);
    // 80 ms later knives, cords and purse are gone: only the coins at the enemy are still falling
    for (let t = alone.impactAtMs + 140 + 80; t < alone.impactAtMs + 460; t += 12) {
      const buf = moved.at(t);
      for (let i = 0; i < buf.data.length; i++) if (buf.data[i]) expect(i % buf.width, `t=${t}`).toBeGreaterThan(40);
    }
    expect(shot(100).at(700).countDrawn()).toBe(alone.at(700).countDrawn());
  });

  it('begun while it still flies (quick answers, 140 ms after the throw): the cords leave her hand, it strikes as ever, and nothing comes back to her', () => {
    const [alone, moved] = [shot(), shot(380 + 140)];
    expect(moved.impactAtMs).toBe(alone.impactAtMs);
    for (let t = 0; t < 380 + 140; t += 12) expect([...moved.at(t).data], `t=${t}`).toEqual([...alone.at(t).data]);
    for (let t = 380 + 140 + 60; t < moved.impactAtMs + 460; t += 12) {
      const buf = moved.at(t);
      for (let i = 0; i < buf.data.length; i++) if (buf.data[i]) expect(i % buf.width, `t=${t}`).toBeGreaterThanOrEqual(40);
      if (t < moved.impactAtMs + 300) expect(buf.countDrawn(), `t=${t}`).toBeGreaterThan(12);
    }
  });
});

describe('cast damage lands on the first drawn impact frame', () => {
  it('calls back once, on the first paint at or after the impact time', () => {
    const cast = new SpellCast({ startMs: 1000, windowMs: 380, emitter: { x: 40, y: 30 }, ramp: RAMPS.arcane });
    const calls: number[] = [];
    let paintAt = 0;
    const d = withFirstImpact(cast, () => calls.push(paintAt));
    const buf = new PixelBuffer(200, 120);
    const { impactAtMs } = cast.release(1380, { target: { x: 150, y: 60 }, flightMs: 250 });
    expect(impactAtMs).toBe(1380 + 96 + 250);
    expect(d.id).toBe(cast.id);
    for (paintAt = 1000; paintAt < impactAtMs; paintAt += 16) {
      buf.clear();
      d.draw(buf, paintAt);
    }
    expect(calls).toEqual([]);
    for (; paintAt < impactAtMs + 200; paintAt += 16) {
      buf.clear();
      d.draw(buf, paintAt);
    }
    expect(calls.length).toBe(1);
    expect(calls[0]).toBeGreaterThanOrEqual(impactAtMs);
    expect(calls[0]).toBeLessThan(impactAtMs + 16);
    expect(cast.stateAt(calls[0]).phase).toBe('impact');
  });
});

describe('enemy display scale', () => {
  it('draws short masters bigger, so every enemy is about as tall as the player', () => {
    const rows = (n: number) => enemyScaleOf({ bodyHeightRows: n });
    expect([56, 57, 58].map(rows)).toEqual([2.5, 2.5, 2.5]);
    expect(rows(69)).toBe(2);
    expect(rows(100)).toBe(2); // a boss master is taller already: never shrunk below the pixel size of the player
    // a rider and its horse are taller than a man on foot, and so are an ogre, a chimera, a werewolf, a naga and a rock troll, but never taller than the tallest player
    const tall = new Set(['undead_knight', 'death_knight', 'ogre', 'chimera', 'werewolf', 'naga', 'rock_troll']);
    // the dragon is meant to be the largest of all; even so it has to fit on the stage (185 px)
    const huge = new Set(['abyssal_dragon']);
    const tallestPlayer = Math.max(...Object.values(PIXEL_PLAYERS).map((c) => c!.bodyHeightRows * PIXEL_SCALE));
    for (const c of Object.values(PIXEL_ENEMIES)) {
      const h = c!.bodyHeightRows * enemyScaleOf(c!);
      expect(h / ENEMY_BODY_PX, c!.slug).toBeGreaterThan(0.9);
      if (huge.has(c!.slug)) expect(h / ENEMY_BODY_PX, c!.slug).toBeLessThanOrEqual(1.25);
      else if (tall.has(c!.slug)) expect(h, c!.slug).toBeLessThanOrEqual(tallestPlayer);
      else expect(h / ENEMY_BODY_PX, c!.slug).toBeLessThan(1.1);
    }
  });
  it('keeps the feet of every action on one line and the enemy inside the stage', () => {
    const FOOT_Y = 181;
    for (const c of Object.values(PIXEL_ENEMIES)) {
      const s = enemyScaleOf(c!);
      const flip = c!.facing !== 'left';
      const feet = Object.values(c!.actions).filter((a) => !!a).map((a) => {
        const box = actionBox(a!, s, 250, FOOT_Y, flip);
        expect((box.left * 2) % 1, c!.slug).toBe(0); // whole device px at DPR 2
        return box.top + a!.anchor[1] * s;
      });
      for (const y of feet) expect(Math.abs(y - FOOT_Y), c!.slug).toBeLessThan(0.5);
      expect(new Set(feet).size, c!.slug).toBe(1);
      for (const w of [307, 335, 452]) expect(enemyFootMaxX(c!, s, w), c!.slug).toBeGreaterThan(w / 2);
    }
  });
  it('lets the tip of the dragon\'s tail out on a narrow stage, and nobody else (the ogre and the chimera stand right at the edge)', () => {
    const outside: Record<string, number> = { abyssal_dragon: 6, ogre: 0, chimera: 0 };
    for (const c of Object.values(PIXEL_ENEMIES)) {
      const s = enemyScaleOf(c!);
      const right = Math.max(...Object.values(c!.actions).filter((a) => !!a).map((a) => (c!.facing === 'left' ? a!.cell[0] - a!.anchor[0] : a!.anchor[0]) * s));
      for (const w of [305, 307, 335, 452]) {
        const out = enemyFootMaxX(c!, s, w) + right - w;
        expect(out, `${c!.slug} on ${w}`).toBeLessThanOrEqual(w < 320 ? (outside[c!.slug] ?? -2) : -2);
      }
    }
    const dragon = PIXEL_ENEMIES.abyssal_dragon!;
    expect([307, 335].map((w) => enemyFootMaxX(dragon, 2, w) - dragon.actions.idle.anchor[0] * 2)).toEqual([119, 139]);
  });
  it('never gives the browser half a CSS px to round: whole sizes, the half goes into the transform', () => {
    expect(placeBox(10, 20, 100, 50)).toEqual({ left: '10px', top: '20px', width: '100px', height: '50px' });
    expect(placeBox(159.5, 91, 92.5, 15)).toMatchObject({ left: '0px', width: '185px', height: '30px', transform: 'translate(159.5px, 91px) scale(0.5)' });
  });
});
