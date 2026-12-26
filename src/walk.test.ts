import { describe, expect, it } from 'vitest';
import { planWalk, walkAt, walkerContactFootX, walkerContactWithin, WALK_LAST_STEP_MIN, WALK_STRIDE_TOLERANCE, WALKER_CONTACT_GAP_PX } from './walk';
import { PIXEL_ENEMIES, PIXEL_PLAYERS } from './pixel/registry';
import { enemyFootMaxX, enemyScaleOf, pixelBody, playerFootX } from './pixel/layout';
import { ADVENTURE_CONFIG } from './config';
import { ENEMY_DEFS } from './enemyDefs';

/** from the first step until it stands in front of the player */
const TRAVEL_MS = 60_000;
import { arcThrough, enemyCastRadius } from './pixel/attackStyle';
import { slashPoint } from './pixel/fx/effects/slash';
import walkSource from './walk.ts?raw';
import layoutSource from './pixel/layout.ts?raw';

const goblin = PIXEL_ENEMIES.goblin;
const move = goblin ? goblin.actions.move! : { durationsMs: [125, 125, 125, 125, 125, 125, 125, 167] };
const stride = (goblin?.walk?.cellsPerCycle ?? 37.5) * 2; // CSS px per walk cycle at 2x
const step = stride / 2;

describe('walk plan (melee enemies)', () => {
  it('walks the goblin from spawn to contact in whole steps of its own stride, in exactly travelMs', () => {
    const def = ENEMY_DEFS.goblin;
    expect(stride).toBe(75);
    for (const stageW of [307, 335, 452]) {
      const D = (def.spawnX - ADVENTURE_CONFIG.MELEE_CONTACT_X) * stageW;
      const plan = planWalk(D, TRAVEL_MS, move, stride, { firstGapMinMs: 500 });
      expect(plan.adjustPx).toBe(0);
      expect(plan.totalMs).toBeCloseTo(TRAVEL_MS, 6);
      const lens = plan.steps.map((s) => s.fromPx - s.toPx);
      expect(lens.reduce((a, b) => a + b, 0)).toBeCloseTo(D, 6);
      for (const l of lens) expect(Math.abs(l / step - 1)).toBeLessThanOrEqual(WALK_STRIDE_TOLERANCE);
      // per cycle (two steps) within 10% of 75 px as well
      for (let i = 0; i + 1 < lens.length; i += 2) expect(Math.abs((lens[i] + lens[i + 1]) / stride - 1)).toBeLessThanOrEqual(0.1);
      // feet alternate: first half, second half, first half ...; each step plays its half of the cycle
      plan.steps.forEach((s, i) => {
        expect(s.half).toBe(i % 2);
        expect(s.durMs).toBe(i % 2 ? 542 : 500);
        expect(s.animOffsetMs).toBe(i % 2 ? 500 : 0);
      });
      // the steps are spread evenly over the time: equal pauses before every step
      const gaps = plan.steps.map((s, i) => s.startMs - (i ? plan.steps[i - 1].startMs + plan.steps[i - 1].durMs : 0));
      for (const g of gaps) expect(g).toBeCloseTo(gaps[0], 6);
      expect(plan.steps[plan.steps.length - 1].toPx).toBe(0);
    }
    expect(planWalk(194.3, 60_000, move, stride).steps.length).toBe(5);
    expect(planWalk(262.2, 60_000, move, stride).steps.length).toBe(7);
  });
  it('stops short of the player by the contact gap: the blade still lands on the body, the walk is re-planned in whole strides', () => {
    expect(WALKER_CONTACT_GAP_PX).toBeGreaterThan(0);
    expect(WALKER_CONTACT_GAP_PX % 2).toBe(0);
    expect(walkerContactFootX(63, 46.5, 2)).toBe(63 + 93 + WALKER_CONTACT_GAP_PX);
    expect(walkerContactFootX(63, 46.5, 2, 0)).toBe(156);
    if (!goblin) return;
    const def = ENEMY_DEFS.goblin;
    const W = 335; // the stage at 390 wide
    for (const slug of ['archer', 'spellblade', 'sorceress', 'necromancer', 'priestess', 'bard', 'alchemist', 'scholar', 'ninja', 'huntress', 'assassin', 'astronomer', 'summoner', 'rogue', 'dancer', 'ballista_engineer', 'steamwright', 'arcanist', 'sniper', 'hacker', 'shadowmancer', 'martial_artist', 'dragoon', 'valkyrie', 'samurai']) {
      const p = PIXEL_PLAYERS[slug];
      expect(p, slug).toBeTruthy();
      const footX = playerFootX(W, ADVENTURE_CONFIG.PLAYER_X, p.actions.idle, 2);
      const centre = pixelBody(p, 2, footX, 0, false).centerX;
      const contact = walkerContactFootX(centre, goblin.melee!.reach, 2);
      // the tip at the hit drawing: in front of the body centre by the gap, still inside the idle drawing (it touches the player)
      const tipX = contact - goblin.melee!.reach * 2;
      expect(tipX - centre).toBe(WALKER_CONTACT_GAP_PX);
      const idle = p.actions.idle;
      expect(tipX).toBeLessThan(footX + (idle.cell[0] - idle.anchor[0]) * 2);
      // spawn (as far right as the stage shows it) → contact: whole steps within 10% of the stride, in exactly travelMs
      const start = Math.min(def.spawnX * W, enemyFootMaxX(goblin, 2, W));
      const plan = planWalk(start - contact, TRAVEL_MS, move, stride, { firstGapMinMs: 500, maxBackPx: 0 });
      expect(plan.steps.length, slug).toBeGreaterThanOrEqual(2);
      expect(plan.adjustPx).toBeLessThanOrEqual(0); // never starts beyond the stage edge
      expect(plan.totalMs).toBeCloseTo(TRAVEL_MS, 6);
      for (const s of plan.steps) expect(Math.abs((s.fromPx - s.toPx) / step - 1), slug).toBeLessThanOrEqual(WALK_STRIDE_TOLERANCE + 1e-9);
      expect(plan.steps[plan.steps.length - 1].toPx).toBe(0);
    }
  });
  it('stands still between steps and moves only while a step plays', () => {
    const plan = planWalk(194.3, 60_000, move, stride);
    const s0 = plan.steps[0];
    expect(walkAt(plan, 0)).toEqual({ remainingPx: 194.3, step: null });
    expect(walkAt(plan, s0.startMs - 1)).toEqual({ remainingPx: 194.3, step: null });
    expect(walkAt(plan, s0.startMs).step).toBe(0);
    expect(walkAt(plan, s0.startMs + s0.durMs / 2).remainingPx).toBeCloseTo(194.3 - (s0.fromPx - s0.toPx) / 2, 6);
    expect(walkAt(plan, s0.startMs + s0.durMs)).toEqual({ remainingPx: s0.toPx, step: null });
    expect(walkAt(plan, plan.totalMs + 10)).toEqual({ remainingPx: 0, step: null });
  });
  it('keeps the pause after a knock-back at least as long as the hurt animation', () => {
    const plan = planWalk(70, 900, move, stride, { firstGapMinMs: 500 });
    expect(plan.steps.length).toBe(2);
    expect(plan.steps[0].startMs).toBeGreaterThanOrEqual(500 - 1e-9);
    // not enough time for pauses: walk straight on (late), never move during the first pause
    const rush = planWalk(150, 0, move, stride, { firstGapMinMs: 500 });
    expect(rush.steps[0].startMs).toBe(500);
    expect(rush.steps.slice(1).every((st, i) => st.startMs === rush.steps[i].startMs + rush.steps[i].durMs)).toBe(true);
    expect(rush.totalMs).toBe(500 + 500 + 542 + 500 + 542);
    expect(planWalk(150, 0, move, stride).steps[0].startMs).toBe(0);
  });
  it('handles short distances: a last step shortened by at most 15 %, otherwise the start moves', () => {
    const short = planWalk(33, 5_000, move, stride); // 0.88 of a step: one shortened step
    expect(short.steps.map((s) => s.fromPx - s.toPx)).toEqual([33]);
    expect(33 / step).toBeGreaterThanOrEqual(WALK_LAST_STEP_MIN);
    const forward = planWalk(56, 5_000, move, stride); // 1.49 steps: move the start 18.5 px closer, one whole step
    expect(forward.adjustPx).toBeCloseTo(-18.5, 6);
    expect(forward.steps.map((s) => s.fromPx - s.toPx)).toEqual([37.5]);
    const back = planWalk(20, 5_000, move, stride); // 0.53 step: start moves back 17.5 px, one whole step
    expect(back.adjustPx).toBeCloseTo(17.5, 6);
    expect(back.steps[0].fromPx).toBeCloseTo(37.5, 6);
    expect(planWalk(70, 5_000, move, stride).steps.map((s) => s.fromPx - s.toPx)).toEqual([35, 35]);
    // already at the right edge of the stage (the start cannot move back): one step fewer, the start moves forward
    const free = planWalk(133.1, 5_000, move, stride); // 3.55 steps: 4 whole steps, the start moves back 16.9 px
    expect(free.adjustPx).toBeCloseTo(16.9, 6);
    expect(free.steps.length).toBe(4);
    const edge = planWalk(133.1, 5_000, move, stride, { maxBackPx: 0 }); // at the edge: 3 steps, the start moves forward
    expect(edge.adjustPx).toBeCloseTo(-20.6, 6);
    expect(edge.steps.length).toBe(3);
    expect(planWalk(0, 5_000, move, stride).steps).toEqual([]);
  });
});

describe('enemy melee slash through the three blade tips', () => {
  it('passes through the tips before, at and after the hit, sweeping from the first to the last', () => {
    // goblin tips (cells of its attack cell): above its head behind → level in front → low in front (facing left)
    const a = { x: 41, y: 2 };
    const b = { x: 0, y: 27 };
    const c = { x: 7, y: 56 };
    const g = arcThrough(a, b, c)!;
    expect(g).not.toBeNull();
    const p = { centre: g.centre, radius: g.radius, from: g.from, to: g.to, dir: g.dir, sy: 1, ramp: [] as never };
    for (const [pt, angle] of [[a, g.from], [c, g.to]] as const) {
      const q = slashPoint(p, angle, g.radius);
      expect(Math.hypot(q.x - (pt.x + 0.5), q.y - (pt.y + 0.5))).toBeLessThan(1);
    }
    expect(g.dir).toBe(-1); // over the top to the left and down = anticlockwise on screen
    expect(Math.cos(g.sparkAngle)).toBeLessThan(0); // sparks fly forward (left) at the hit
    expect(arcThrough({ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 2 })).toBeNull();
  });
  it('sizes the enemy spell circle a step below the player one, with the body', () => {
    expect(enemyCastRadius(86)).toBe(16);
    expect(enemyCastRadius(57)).toBe(11);
    expect(enemyCastRadius(30)).toBe(10);
    expect(enemyCastRadius(200)).toBe(20);
  });
});

describe('walk.ts and layout.ts', () => {
  it('import types only: the stage tools of the art workspace load them with node, which cannot follow an import without its extension', () => {
    for (const [file, text] of Object.entries({ 'walk.ts': walkSource, 'layout.ts': layoutSource })) {
      expect(text.match(/^(import|export) (?!type\b)[^;=(]*\bfrom\b.*/gm) ?? [], file).toEqual([]);
    }
  });
});

describe('melee enemies at the scale they are drawn', () => {
  it('walks whole steps on every phone width, and waits its full time when there is no room to walk', () => {
    for (const e of Object.values(PIXEL_ENEMIES)) {
      if (!e?.walk || !e.melee) continue;
      const s = enemyScaleOf(e);
      const step = (e.walk.cellsPerCycle * s) / 2;
      const def = ENEMY_DEFS.goblin;
      for (const W of [265, 305, 335, 359, 452]) {
        for (const p of Object.values(PIXEL_PLAYERS)) {
          const at = `${e.slug} vs ${p!.slug} on ${W}`;
          const centre = pixelBody(p!, 2, playerFootX(W, ADVENTURE_CONFIG.PLAYER_X, p!.actions.idle, 2), 0, false).centerX;
          const max = Math.min(def.spawnX * W, enemyFootMaxX(e, s, W));
          const contact = walkerContactWithin(centre, e.melee.reach, s, max, step);
          expect(contact, at).toBeLessThanOrEqual(max);
          const plan = planWalk(max - contact, TRAVEL_MS, e.actions.move!, step * 2, { firstGapMinMs: 500, maxBackPx: 0 });
          expect(plan.totalMs, at).toBeCloseTo(TRAVEL_MS, 6); // never 0: that would attack without a pause
          for (const w of plan.steps) expect(Math.abs((w.fromPx - w.toPx) / step - 1), at).toBeLessThanOrEqual(0.15 + 1e-9);
        }
      }
    }
  });
});
