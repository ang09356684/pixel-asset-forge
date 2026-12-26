// One attack of a player on an enemy, without a browser: stage_sim.ts the other way round. Used by player_attacks.ts, preview_player.ts and same_pixels.ts.
import { LEAD_MS, OVERFLOW_TOP, STAGE_H, arrowOf, atlas, background, drawAction, drawArrow, drawBuffer, type Rgba } from './stage_sim';
import { PIXEL_ENEMIES, PIXEL_PLAYERS } from '../src/pixel/registry';
import { frameIndexAt, type PixelAction } from '../src/pixel/manifest';
import type { EnemyType } from '../src/enemyDefs';
import { HURT_KNOCKBACK_STEPS, PIXEL_GROUND_PX, PIXEL_SCALE, actionBox, enemyFootMaxX, enemyScaleOf, pixelBody, playerFootX, playerScaleFor } from '../src/pixel/layout';
import { walkerFootMaxX } from '../src/walk';
import { CAST_CIRCLE_RADIUS, castEmitterAt, castFlightMs, cellToLayer, chestOf, groundRow, gunKickPx, halfWide, meleeDrawn, meleeOffsetAt, meleePlan, sheatheAfterHitMs, slashGeometry, tipsBeforeHit, yankAt } from '../src/pixel/attackStyle';
import { PLAYER_ATTACK_FX } from '../src/pixel/playerAttackFx';
import { startShades } from '../src/pixel/shades';
import { struckAt } from '../src/pixel/struck';
import { readSpriteCell } from '../src/pixel/spriteCell';
import { startDefeat, ENEMY_DEFEAT } from '../src/pixel/defeat';
import type { Scene } from '../src/backgrounds/index';
import { PixelBuffer, RAMPS, SLASH_CONTACT_MS, SLASH_MS, SpellCast, alignedLayerOrigin, castWindowMs, fxInstance, hitSpark, slash, type FxDrawable, type FxLayerFrame } from '../src/pixel/fx/index';

export const cellOf = readSpriteCell;

export interface SceneOptions {
  stageW?: number;
  dpr?: number;
  look?: 'own' | 'shared';
  /** CSS px per sprite px of the player and the effect layer */
  scale?: number;
  seed?: number;
  /** casts that `lingers`: the enemy falls this many ms after the impact (the picture still shows him) */
  fell?: number;
  scene?: Scene;
  /** this blow is the last one: the enemy falls instead of being hurt */
  defeat?: boolean;
}

export function playerScene(playerSlug: string, enemySlug: string, o: SceneOptions = {}) {
  const { stageW = 335, dpr = 2, look = 'own', scale = PIXEL_SCALE, seed = 7, defeat = false, fell = defeat ? 0 : undefined } = o;
  const player = PIXEL_PLAYERS[playerSlug];
  const enemy = PIXEL_ENEMIES[enemySlug];
  const own = look === 'own' ? PLAYER_ATTACK_FX[playerSlug as keyof typeof PLAYER_ATTACK_FX] : undefined;
  const footY = STAGE_H - PIXEL_GROUND_PX;
  const eScale = enemyScaleOf(enemy);
  const pFoot = playerFootX(stageW, 0.14, player.actions.idle, scale, false);
  // where the game has the player against this enemy, whatever size this scene draws them at
  const gScale = playerScaleFor(enemySlug as EnemyType);
  const centre = pixelBody(player, gScale, playerFootX(stageW, 0.14, player.actions.idle, gScale, false), footY, false).centerX;
  const eFoot = Math.min(Math.round(0.86 * stageW), walkerFootMaxX(enemy, eScale, enemyFootMaxX(enemy, eScale, stageW), centre));
  const attack = player.actions.attack;
  const box = actionBox(attack, scale, pFoot, footY, false);
  const frame: FxLayerFrame = { ...alignedLayerOrigin(box.left, box.top, scale, 0, -OVERFLOW_TOP), scale };
  const buf = new PixelBuffer(Math.ceil((stageW + 1 - frame.left) / scale), Math.ceil((STAGE_H + 1 - frame.top) / scale));
  const ev = (n: string) => LEAD_MS + attack.events.find((e) => e.name === n)!.atMs;
  const hitMs = ev('hit');
  const enemyBody = pixelBody(enemy, eScale, eFoot, footY, false);
  let list: FxDrawable[];
  let marks: { castStartMs: number; impactMs: number; endMs: number; from: { x: number; y: number }; target: { x: number; y: number }; releaseMs: number };
  let offsetAt = (_t: number) => 0;
  let arrow: ReturnType<typeof arrowOf> | null = null;
  /** the attack as it is played: its last part may wait for the impact */
  let played = attack;
  if (player.melee) {
    // the steps of a player's attack, in the order a game would take them
    const { tip, reach } = player.melee;
    const plan = meleePlan(attack, reach, pFoot, enemyBody.centerX, scale, 1, 0);
    const tipL = cellToLayer(actionBox(attack, scale, pFoot + plan.dashPx, footY, false), frame, attack.cell[0], tip, false);
    const g = slashGeometry(tipL, reach, 1);
    const swing = { centre: g.centre, radius: g.radius, from: g.from, to: g.to, dir: g.dir, width: 10, seed };
    const start = hitMs - ((own?.kind === 'melee' ? own.cutLeadMs : undefined) ?? SLASH_CONTACT_MS);
    const wide = halfWide(enemy, eScale, scale);
    const openMs = sheatheAfterHitMs(attack);
    let last = 0; // a blow that waits is over long after the attack
    if (own?.kind === 'melee') {
      const body = struckAt(enemy, { footX: eFoot, scale: eScale, flip: false, edge: stageW, frame }, cellOf);
      const before = tipsBeforeHit(player).map((c) => cellToLayer(actionBox(attack, scale, pFoot + plan.dashPx, footY, false), frame, attack.cell[0], c, false));
      const on = own.onBody && { groundY: groundRow(frame, footY), body: () => body };
      const blow = { at: tipL, angle: g.sparkAngle, forward: 1 as const, groundY: groundRow(frame, footY), wide, openMs, ramp: RAMPS[own.blowRamp], seed, ...on };
      if (openMs !== undefined) last = hitMs - LEAD_MS + own.blow.durationMs(blow);
      const left = own.shades && startShades({ attack, plan, home: box, frame, flip: false, startMs: LEAD_MS, ramp: RAMPS[own.shades], seed, read: cellOf });
      list = [...(left ? [left] : []), fxInstance(own.cut, { ...swing, hit: tipL, wide, ramp: RAMPS[own.cutRamp], ...(own.cutLeadMs && { before, drawn: (t: number) => meleeDrawn(plan, attack, start - LEAD_MS + t) }), ...on }, start), fxInstance(own.blow, blow, hitMs)];
    } else list = [fxInstance(slash, { ...swing, ramp: RAMPS.steel }, start), fxInstance(hitSpark, { at: tipL, angle: g.sparkAngle, ramp: RAMPS.fire, seed }, hitMs)];
    offsetAt = (t) => meleeOffsetAt(plan, t);
    marks = { castStartMs: start, impactMs: hitMs, endMs: LEAD_MS + Math.max(attack.totalMs, hitMs - LEAD_MS + SLASH_MS, last), from: tipL, target: tipL, releaseMs: 0 };
  } else if (player.projectile) {
    list = [];
    arrow = arrowOf(player, { scale, footX: pFoot, footY, movingLeft: false, target: enemyBody, hitMs });
    const layerPoint = (left: number, top: number) => ({ x: (left - frame.left) / scale, y: (top - frame.top) / scale });
    marks = { castStartMs: LEAD_MS, impactMs: arrow.impactMs, endMs: Math.max(LEAD_MS + attack.totalMs, arrow.impactMs + 440), from: layerPoint(arrow.from.left, arrow.from.top), target: layerPoint(enemyBody.centerX, arrow.to.top), releaseMs: 0 };
  } else {
    const castStartMs = ev('cast_start');
    const emitters = player.cast!.emitters;
    const target = chestOf(enemyBody, frame);
    const cast = new SpellCast({
      startMs: castStartMs,
      windowMs: castWindowMs(attack.events)!,
      leadMs: own?.kind === 'cast' && own.look.early ? castStartMs - LEAD_MS : undefined,
      emitter: (t) => castEmitterAt(attack, emitters, box, frame, false, t),
      ramp: RAMPS[own?.kind === 'cast' ? own.ramp : (player.cast!.ramp ?? 'arcane')],
      look: own?.kind === 'cast' ? own.look : undefined,
      dir: 1,
      aim: target,
      radius: CAST_CIRCLE_RADIUS,
      seed,
      ...(fell !== undefined && { fell: () => fell }),
    });
    const emitter = cast.releasePoint(hitMs);
    const flightMs = castFlightMs(cast.look, Math.hypot(target.x - emitter.x, target.y - emitter.y) * scale);
    const { impactAtMs } = cast.release(hitMs, { target, flightMs });
    list = [cast];
    played = yankAt(attack, impactAtMs - LEAD_MS);
    if (cast.look?.shot) offsetAt = (t) => gunKickPx(cast.look!, attack, t, scale);
    marks = { castStartMs, impactMs: impactAtMs, endMs: Math.max(LEAD_MS + played.totalMs, impactAtMs + cast.impactMs), from: cast.look?.shot ? emitter : cast.emitterAt(castStartMs), target, releaseMs: cast.releaseMs };
  }
  const shown = (a: PixelAction, t: number) => frameIndexAt(a.startsMs, a.totalMs, a.loop ? t % a.totalMs : t);
  /** the player's drawing at that time and where it stands (CSS px on the stage) */
  const drawing = (now: number) => {
    const t = now - LEAD_MS;
    const act = t >= 0 && t < played.totalMs ? played : player.actions.idle;
    return { act, frame: act === played ? shown(played, t) : t < 0 ? 0 : shown(act, t - played.totalMs), box: actionBox(act, scale, pFoot + (act === played ? offsetAt(t) : 0), footY, false) };
  };
  /** the enemy's drawing at that time and where it stands: idle, and hurt from the impact on */
  const foe = (now: number) => {
    const since = now - marks.impactMs;
    const { idle, hurt } = enemy.actions;
    if (!hurt || since < 0 || since >= hurt.totalMs) return { act: idle, frame: shown(idle, now), box: actionBox(idle, eScale, eFoot, footY, false) };
    const back = [...HURT_KNOCKBACK_STEPS].reverse().find(([at]) => since >= at)?.[1] ?? 0;
    return { act: hurt, frame: shown(hurt, since), box: actionBox(hurt, eScale, eFoot + back * eScale, footY, false) };
  };
  /** the effects alone, in layer pixels */
  const layer = (now: number): PixelBuffer => {
    buf.clear();
    for (const f of list) if (!f.isDone(now)) f.draw(buf, now);
    return buf;
  };
  const idleBox = actionBox(enemy.actions.idle, eScale, eFoot, footY, false);
  const spec = ENEMY_DEFEAT[enemySlug as EnemyType];
  /** the fall of the enemy, on a layer of its own */
  const fall = defeat && spec
    ? startDefeat({ spec, enemyId: seed, pose: { action: enemy.actions.idle, frame: 0, flip: false, scale: eScale, left: idleBox.left, top: idleBox.top }, stageW, stageH: STAGE_H, dir: 1, startMs: marks.impactMs })
    : null;
  const fallBuf = fall && new PixelBuffer(fall.width, fall.height);
  const render = (now: number, sprites = true, effects = true): Rgba => {
    const bg = background(stageW, dpr, o.scene);
    const out: Rgba = { ...bg, data: bg.data.slice() };
    if (sprites) {
      if (fall && fallBuf && now >= marks.impactMs) {
        fallBuf.clear();
        for (const f of fall.instances) if (!f.isDone(now)) f.draw(fallBuf, now);
        drawBuffer(out, fallBuf, fall.frame.left * dpr, (fall.frame.top + OVERFLOW_TOP) * dpr, eScale * dpr);
      } else {
        const e = foe(now);
        drawAction(out, e.act, e.frame, e.box, dpr, false);
      }
      const p = drawing(now);
      drawAction(out, p.act, p.frame, p.box, dpr, false);
    }
    if (effects) drawBuffer(out, layer(now), frame.left * dpr, (frame.top + OVERFLOW_TOP) * dpr, scale * dpr);
    const shot = effects && arrow?.at(now);
    if (shot) drawArrow(out, shot, scale, dpr);
    return out;
  };
  /** the highest row the effects reach at that time, CSS px from the top of the stage (negative = above it) */
  const topRow = (now: number): number | null => {
    const i = layer(now).data.findIndex((c) => c !== 0);
    return i < 0 ? null : frame.top + Math.floor(i / buf.width) * scale;
  };
  /** guns: CSS px from the left edge of the stage to the player's drawing when the kick is at its furthest (negative = cut off); null = no kick */
  const kickedLeft = (): number | null => {
    const from = hitMs + (attack.startsMs[attack.frames - 1] - attack.startsMs[attack.events.find((e) => e.name === 'hit')!.frame]);
    let worst: number | null = null;
    for (let t = hitMs; t < from; t += 4) {
      if (player.melee || !offsetAt(t - LEAD_MS)) continue;
      const { act, frame: f, box: b } = drawing(t);
      const [[w, h], a] = [act.cell, atlas(act.url)];
      const solid = (x: number) => Array.from({ length: h }, (_, y) => a.data[((Math.floor(f / act.columns) * h + y) * a.width + (f % act.columns) * w + x) * 4 + 3]).some(Boolean);
      let x = 0;
      while (x < w && !solid(x)) x++;
      worst = Math.min(worst ?? Infinity, b.left + x * scale);
    }
    return worst;
  };
  /** layer pixel → picture pixel */
  const px = (p: { x: number; y: number }) => ({ x: Math.round((frame.left + (p.x + 0.5) * scale) * dpr), y: Math.round((frame.top + OVERFLOW_TOP + (p.y + 0.5) * scale) * dpr) });
  /** when the last of it is gone: a blow may stay longer than the attack lasts (`endMs`), so whoever measures looks until here */
  let overMs = marks.endMs;
  while (overMs < marks.endMs + 3000 && [...list, ...(fall?.instances ?? [])].some((f) => !f.isDone(overMs))) overMs += 4;
  /** where the feet are (CSS px on the stage) and how large a cell of the enemy is */
  const feet = { player: pFoot, enemy: eFoot, y: footY, enemyScale: eScale };
  return { ...marks, overMs, hitMs, melee: !!player.melee, feet, frame, fx: list, render, drawing, foe, layer, topRow, kickedLeft, px, k: scale * dpr };
}
