// strike.mjs says in which step a blow starts. Here it has to say so for the attack of every player and
// every enemy, and to notice when the same attack is drawn too early or too late. Without a browser; everybody comes from the registry.
//   STRIKE_ALL=1 npx vitest run preview/strike.test.ts     everybody on everybody, 390 and 360 px, one step off as well, the point
//                                                                       aimed at a cell off (four minutes; after a change of strike.mjs)
import { describe, expect, it } from 'vitest';
import { PIXEL_ENEMIES, PIXEL_PLAYERS } from '../src/pixel/registry';
import { PIXEL_GROUND_PX, actionBox, playerFootX, playerScaleFor, type Box } from '../src/pixel/layout';
import { PLAYER_ATTACK_FX } from '../src/pixel/playerAttackFx';
import { PixelBuffer, unpack, type FxLayerFrame } from '../src/pixel/fx/index';
import type { PixelAction } from '../src/pixel/manifest';
import type { EnemyType } from '../src/enemyDefs';
import { ADVENTURE_CONFIG } from '../src/config';
import { playerScene } from './player_scene';
import { STAGE_H, attackScene, blowPoint, waveOf } from './stage_sim';
import { OWN_START, enemyBlow, strikeAt } from './strike.mjs';

const ALL = !!process.env.STRIKE_ALL;
const STEP = 16;
type Drawn = (t: number, impact: number) => number;
/** the time at which an attack is drawn, so that its blow starts `n` steps late (it waits on the target, is still on its way, or all of it is late) or early */
const waits = (n: number): Drawn => (t, at) => (t < at ? t : t < at + n * STEP ? at - 1 : t - n * STEP);
const slow = (n: number): Drawn => (t, at) => (t < at - 160 ? t : t < at + n * STEP ? at - 160 + ((t - at + 160) * 159) / (160 + n * STEP) : t - n * STEP);
const early = (n: number): Drawn => (t, at) => (t < at - n * STEP ? t : t + n * STEP);
const off = (n: number): Drawn => (t) => t - n * STEP;
const WRONG: Record<string, Drawn> = { 'waits 2': waits(2), 'slow 2': slow(2), 'early 2': early(2), 'late 2': off(2), 'soon 2': off(-2) };
/** one step off is noticed too, but not for the two of OWN_START */
const ONE: Record<string, Drawn> = { 'waits 1': waits(1), 'early 1': early(1), 'late 1': off(1), 'soon 1': off(-1) };

interface Picture { w: number; h: number; cells: Uint8Array }
interface Scene {
  impactMs: number;
  /** nothing is drawn before it */
  from: number;
  layer(t: number): { width: number; height: number; data: ArrayLike<number> };
  aim: { x: number; y: number };
  box: number[];
}
const kinds = new Map([[0, 0]]);
/** as the tools read a pixel: 0 nothing, 1 a colour, 2 white */
function kindOf(c: number): number {
  let kind = kinds.get(c);
  if (kind === undefined) kinds.set(c, (kind = unpack(c).slice(0, 3).reduce((a, b) => a + b, 0) > 640 ? 2 : 1));
  return kind;
}
const boxOn = ({ left, top }: Pick<Box, 'left' | 'top'>, { cell }: PixelAction, k: number, frame: FxLayerFrame) =>
  [left - frame.left, top - frame.top, left + cell[0] * k - frame.left, top + cell[1] * k - frame.top].map((v) => v / frame.scale);

function playersScene(player: string, enemy: string, stageW: number): Scene {
  const s = playerScene(player, enemy, { stageW, dpr: 1, scale: playerScaleFor(enemy as EnemyType) });
  const { idle } = PIXEL_ENEMIES[enemy].actions;
  const { enemy: x, y, enemyScale: k } = s.feet;
  return { impactMs: s.impactMs, from: s.castStartMs, layer: s.layer, aim: s.target, box: boxOn({ left: x - idle.anchor[0] * k, top: y - idle.anchor[1] * k }, idle, k, s.frame) };
}

function enemysScene(enemy: string, player: string, stageW: number): Scene {
  const a = attackScene(enemy, player, { stageW, dpr: 1 });
  const { fx, impactMs } = a.enemy.wave ? waveOf(enemy, player, a, stageW, 7) : a;
  const { idle } = PIXEL_PLAYERS[player].actions;
  const k = playerScaleFor(enemy as EnemyType);
  const point = blowPoint(enemy, player, stageW);
  const buf = new PixelBuffer(a.layerW, a.layerH);
  return {
    impactMs, from: 0,
    layer(t) {
      buf.clear();
      for (const f of fx) if (!f.isDone(t)) f.draw(buf, t);
      return buf;
    },
    aim: { x: Math.round((point.x - a.frame.left) / a.frame.scale), y: Math.round((point.y - a.frame.top) / a.frame.scale) },
    box: boxOn(actionBox(idle, k, playerFootX(stageW, ADVENTURE_CONFIG.PLAYER_X, idle, k, false), STAGE_H - PIXEL_GROUND_PX, false), idle, k, a.frame),
  };
}

type Judge = (pictures: Picture[], damage: number, aim: Scene['aim'], box: number[]) => boolean;
/** what is wrong with the verdicts on this attack: the right one refused, a wrong one passed */
function mistakes(s: Scene, right: Judge, ways: Record<string, Drawn>, aims: readonly number[]): string[] {
  const out: string[] = [];
  // ms into a step of the browser
  for (const into of ALL ? [1, 9] : [5]) {
    // the steps strikeAt looks at: twelve before the damage and four after it
    const times = Array.from({ length: 17 }, (_, i) => s.impactMs + into + (i - 12) * STEP).filter((t) => t >= s.from);
    const damage = times.findIndex((t) => t >= s.impactMs);
    const seen = new Map<number, Picture>();
    const picture = (t: number): Picture => {
      if (!seen.has(t)) {
        const { width, height, data } = s.layer(t);
        seen.set(t, { w: width, h: height, cells: Uint8Array.from(data, kindOf) });
      }
      return seen.get(t)!;
    };
    for (const dx of aims) {
      const passes = (drawn: Drawn) => right(times.map((t) => picture(drawn(t, s.impactMs))), damage, { x: s.aim.x + dx, y: s.aim.y }, s.box);
      if (!passes((t) => t)) out.push(`the right one refused (${into} ms into the step, aim ${dx})`);
      for (const name in ways) if (passes(ways[name])) out.push(`${name} passed (${into} ms into the step, aim ${dx})`);
    }
  }
  return out;
}
const STAGES = ALL ? [335, 307] : [335];
const WAYS = ALL ? { ...WRONG, ...ONE } : WRONG;
const LONG = 240_000;

describe('a blow is seen to start in the step of the damage, and one that is two steps off is noticed', () => {
  const players = Object.keys(PLAYER_ATTACK_FX).filter((p) => PIXEL_PLAYERS[p]);
  it.each(players)('the player %s', (player) => {
    for (const enemy of ALL ? Object.keys(PIXEL_ENEMIES) : ['goblin_archer', 'abyssal_dragon']) {
      for (const stageW of STAGES) expect(mistakes(playersScene(player, enemy, stageW), (p, i, aim, box) => strikeAt(p, i, aim, box) === 0, WAYS, [0]), `${enemy} ${stageW}`).toEqual([]);
    }
  }, LONG);
  // the arrow of goblin_archer is a picture, not an effect
  const enemies = Object.keys(PIXEL_ENEMIES).filter((e) => PIXEL_ENEMIES[e].attackStyle !== 'ranged');
  it.each(enemies)('the enemy %s', (enemy) => {
    for (const player of ALL ? Object.keys(PIXEL_PLAYERS) : ['archer', 'spellblade', 'hacker']) {
      for (const stageW of STAGES) {
        const ways = enemy in OWN_START ? WRONG : WAYS;
        expect(mistakes(enemysScene(enemy, player, stageW), (p, i, aim, box) => enemyBlow(enemy, p, i, aim, box).ok, ways, ALL ? [-1, 0, 1] : [0]), `${player} ${stageW}`).toEqual([]);
      }
    }
  }, LONG);
  it('a row of OWN_START is needed: without it the rule for everybody does not do', () => {
    for (const enemy of Object.keys(OWN_START)) {
      const verdicts = ['archer', 'spellblade', 'hacker'].flatMap((player) => [335, 307].flatMap((w) => mistakes(enemysScene(enemy, player, w), (p, i, aim, box) => strikeAt(p, i, aim, box, -1) === 0, WRONG, [0])));
      expect(verdicts.length, enemy).toBeGreaterThan(0);
    }
  });
});
