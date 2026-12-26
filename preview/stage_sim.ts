// The battle stage without a browser: real sprites, background, layout and effect code, composited into RGBA frames.
// One enemy attacks one player once. Positions, phases and the moment of the hit come from the game's own functions
// (layout.ts, attackStyle.ts, walk.ts, SpellCast), so a frame here is what the battle scene would show at that time.
import { pixelsOf } from '../src/pixel/spriteCell';
import type { ArrowPose } from '../src/pixel/arrow';
import { arrowFlight } from '../src/pixel/arrow';
import { aimFlight, projectileSpawnBox } from '../src/pixel/layout';
import { PIXEL_ENEMIES, PIXEL_PLAYERS } from '../src/pixel/registry';
import { frameIndexAt, type PixelAction, type PixelCharacter } from '../src/pixel/manifest';
import { HURT_KNOCKBACK_STEPS, LARGE_ENEMIES, PIXEL_GROUND_PX, PIXEL_SCALE, actionBox, enemyFootMaxX, enemyScaleOf, flightDurationMs, pixelBody, placeBox, playerFootX, playerScaleFor, type Box } from '../src/pixel/layout';
import { SPARK_ANGLE, arcThrough, castEmitterAt, cellToLayer, chestOf, enemyCastRadius, groundRow, slashGeometry, strikePoint, waveFlightMs, waveHalfHeight, waveStart, waveTarget } from '../src/pixel/attackStyle';
import { ENEMY_ATTACK_FX, WAVE_STRIKE_AT } from '../src/pixel/enemyAttackFx';
import { BladeWave } from '../src/pixel/fx/effects/bladeWave';
import type { EnemyType } from '../src/enemyDefs';
import { ADVENTURE_CONFIG } from '../src/config';
import { SCENES, backgroundPlacement, sceneImages, type Scene } from '../src/backgrounds/index';
import { walkerContactWithin, walkerFootMaxX, walkStridePx } from '../src/walk';
import { PixelBuffer, RAMPS, SLASH_CONTACT_MS, SpellCast, alignedLayerOrigin, castWindowMs, fxInstance, hitSpark, slash, unpack, type FxDrawable, type FxLayerFrame } from '../src/pixel/fx/index';

export const STAGE_H = 185;
export const OVERFLOW_TOP = 40;
const PLAYER_X = 0.14;
const ENEMY_X = 0.86;
/** the enemy stands idle this long before it attacks */
export const LEAD_MS = 260;

export interface Rgba {
  width: number;
  height: number;
  data: Uint8Array;
}

/** the pixels of a sheet; the source is set by disk.ts (tools) or viewer.ts (browser) */
export function atlas(url: string): Rgba {
  const a = pixelsOf(url);
  if (!a) throw new Error(`picture not loaded: ${url}`);
  return a;
}

export const blank = (width: number, height: number, rgb: readonly [number, number, number]): Rgba => {
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < data.length; i += 4) data.set([...rgb, 255], i);
  return { width, height, data };
};

/** Copy a cell of an atlas (or a whole picture) enlarged k times, nearest neighbour; transparent pixels are skipped. */
export function paste(dst: Rgba, src: Rgba, sx: number, sy: number, sw: number, sh: number, dx: number, dy: number, k: number, flip = false): void {
  for (let y = 0; y < Math.round(sh * k); y++) {
    const ty = dy + y;
    if (ty < 0 || ty >= dst.height) continue;
    for (let x = 0; x < Math.round(sw * k); x++) {
      const tx = dx + x;
      if (tx < 0 || tx >= dst.width) continue;
      const cx = Math.floor(x / k);
      const o = ((sy + Math.floor(y / k)) * src.width + sx + (flip ? sw - 1 - cx : cx)) * 4;
      const a = src.data[o + 3];
      if (!a) continue;
      const d = (ty * dst.width + tx) * 4;
      for (let c = 0; c < 3; c++) dst.data[d + c] = Math.round((src.data[o + c] * a + dst.data[d + c] * (255 - a)) / 255);
    }
  }
}

export function drawAction(dst: Rgba, a: PixelAction, frame: number, box: Box, dpr: number, flip: boolean): void {
  const [w, h] = a.cell;
  paste(dst, atlas(a.url), (frame % a.columns) * w, Math.floor(frame / a.columns) * h, w, h, Math.round(box.left * dpr), Math.round((box.top + OVERFLOW_TOP) * dpr), (box.width / w) * dpr, flip);
}

/** What the player goes through while they flash; as a CSS filter: brightness(1.4) saturate(0.5) drop-shadow(0 0 10px rgba(255, 100, 100, 0.9)) */
const FLASH = { brightness: 1.4, saturate: 0.5, glow: { x: 0, y: 0, blur: 10, rgb: [255, 100, 100], alpha: 0.9 } };
const clamp = (v: number) => Math.min(255, Math.max(0, v));
function flashed(c: number[]): number[] {
  const lit = c.map((v) => clamp(v * FLASH.brightness));
  const grey = 0.213 * lit[0] + 0.715 * lit[1] + 0.072 * lit[2];
  return lit.map((v) => clamp(grey + (v - grey) * FLASH.saturate));
}

/** Flashing drawings that are ready: a drawing is shown for many frames, and its glow takes longer than all the rest of the picture. */
const flashing = new Map<string, { cut: Rgba; soft: Float32Array }>();

/** The player as he looks while he flashes: the glow behind him (blur in CSS px, so it grows with dpr; where placeBox draws
 *  at twice the size and shrinks it, the glow shrinks too), then the sprite in the changed colours. */
export function drawFlashing(dst: Rgba, a: PixelAction, frame: number, box: Box, dpr: number, flip: boolean): void {
  const { glow } = FLASH;
  const [w, h] = a.cell;
  const shrunk = Number(/scale\(([\d.]+)\)/.exec(placeBox(box.left, box.top, box.width, box.height).transform ?? '')?.[1] ?? 1);
  const glowPx = dpr * shrunk;
  const reach = Math.ceil(glow.blur * glowPx * 3);
  const [left, top] = [Math.round(box.left * dpr) - reach, Math.round((box.top + OVERFLOW_TOP) * dpr) - reach];
  const [W, H] = [Math.round(box.width * dpr) + 2 * reach, Math.round(((box.width * h) / w) * dpr) + 2 * reach];
  const key = [a.url, frame, box.width, dpr, shrunk, flip].join();
  let ready = flashing.get(key);
  if (!ready) flashing.set(key, (ready = flashingCell(a, frame, (box.width / w) * dpr, flip, W, H, reach, glowPx)));
  const { cut, soft } = ready;
  {
    const [gx, gy] = [Math.round(glow.x * glowPx), Math.round(glow.y * glowPx)];
    for (let i = 0; i < soft.length; i++) {
      const [x, y] = [left + (i % W) + gx, top + Math.floor(i / W) + gy];
      if (x < 0 || y < 0 || x >= dst.width || y >= dst.height) continue;
      const alpha = soft[i] * glow.alpha;
      for (let c = 0; c < 3; c++) dst.data[(y * dst.width + x) * 4 + c] = Math.round(glow.rgb[c] * alpha + dst.data[(y * dst.width + x) * 4 + c] * (1 - alpha));
    }
  }
  paste(dst, cut, 0, 0, W, H, left, top, 1);
}

/** The sprite in the changed colours with room for the glow around it, and how strong the glow is at each of its pixels. */
function flashingCell(a: PixelAction, frame: number, k: number, flip: boolean, W: number, H: number, reach: number, glowPx: number): { cut: Rgba; soft: Float32Array } {
  const { glow } = FLASH;
  const [w, h] = a.cell;
  const cut: Rgba = { width: W, height: H, data: new Uint8Array(W * H * 4) };
  const src = atlas(a.url);
  const [sx, sy] = [(frame % a.columns) * w, Math.floor(frame / a.columns) * h];
  for (let y = reach; y < H - reach; y++) {
    for (let x = reach; x < W - reach; x++) {
      const [cx, cy] = [Math.min(w - 1, Math.floor((x - reach) / k)), Math.min(h - 1, Math.floor((y - reach) / k))];
      const o = ((sy + cy) * src.width + sx + (flip ? w - 1 - cx : cx)) * 4;
      if (!src.data[o + 3]) continue;
      const c = flashed([src.data[o], src.data[o + 1], src.data[o + 2]]);
      cut.data.set([...c.map(Math.round), src.data[o + 3]], (y * W + x) * 4);
    }
  }
  const sigma = glow.blur * glowPx;
  const kernel = Array.from({ length: 2 * reach + 1 }, (_, i) => Math.exp(-((i - reach) ** 2) / (2 * sigma * sigma)));
  const sum = kernel.reduce((n, v) => n + v, 0);
  const blur = (from: Float32Array, step: number, along: number) => {
    const to = new Float32Array(W * H);
    for (let i = 0; i < to.length; i++) {
      const at = step === 1 ? i % W : Math.floor(i / W);
      for (let j = Math.max(-reach, -at); j <= Math.min(reach, along - 1 - at); j++) to[i] += (from[i + j * step] * kernel[j + reach]) / sum;
    }
    return to;
  };
  return { cut, soft: blur(blur(Float32Array.from({ length: W * H }, (_, i) => cut.data[i * 4 + 3] / 255), 1, W), W, H) };
}

export function drawBuffer(dst: Rgba, buf: PixelBuffer, left: number, top: number, k: number, clip?: { x0: number; y0: number; x1: number; y1: number }): void {
  for (let y = 0; y < buf.height; y++) {
    for (let x = 0; x < buf.width; x++) {
      const c = buf.data[y * buf.width + x];
      if (!c) continue;
      const [r, g, b, a] = unpack(c);
      if (a !== 255) throw new Error('effect pixel with partial alpha');
      for (let j = Math.round(top + y * k); j < Math.round(top + (y + 1) * k); j++) {
        if (j < (clip?.y0 ?? 0) || j >= (clip?.y1 ?? dst.height)) continue;
        for (let i = Math.round(left + x * k); i < Math.round(left + (x + 1) * k); i++) {
          if (i < (clip?.x0 ?? 0) || i >= (clip?.x1 ?? dst.width)) continue;
          dst.data.set([r, g, b, 255], (j * dst.width + i) * 4);
        }
      }
    }
  }
}

/** An arrow that is a picture, with the squares it leaves behind. */
export function drawArrow(dst: Rgba, p: ArrowPose, scale: number, dpr: number): void {
  const k = Math.round(scale * dpr);
  for (const s of p.trail) {
    const rgb = [1, 3, 5].map((i) => parseInt(s.colour.slice(i, i + 2), 16));
    const [x0, y0] = [Math.round(s.left * dpr), Math.round((s.top + OVERFLOW_TOP) * dpr)];
    for (let y = Math.max(0, y0); y < Math.min(dst.height, y0 + k); y++) for (let x = Math.max(0, x0); x < Math.min(dst.width, x0 + k); x++) {
      const d = (y * dst.width + x) * 4;
      for (let c = 0; c < 3; c++) dst.data[d + c] = Math.round(rgb[c] * s.opacity + dst.data[d + c] * (1 - s.opacity));
    }
  }
  const [w, h] = p.image.cell;
  paste(dst, atlas(p.image.url), (p.frame % p.image.columns) * w, Math.floor(p.frame / p.image.columns) * h, w, h, Math.round(p.left * dpr), Math.round((p.top + OVERFLOW_TOP) * dpr), scale * dpr, p.flip);
}

/** The arrow of whoever shoots one: when it arrives, and where it is at a time. */
export function arrowOf(c: PixelCharacter, o: { scale: number; footX: number; footY: number; movingLeft: boolean; target: ReturnType<typeof pixelBody>; hitMs: number }) {
  const from = projectileSpawnBox(c, o.scale, o.footX, o.footY, false)!;
  const spec = c.projectile!;
  const f = aimFlight(from, o.movingLeft, o.target, o.scale, spec.timedLead);
  const at = arrowFlight({ spec, scale: o.scale, from, to: f.to, durationMs: f.durationMs, movingLeft: o.movingLeft });
  return { from, to: f.to, impactMs: o.hitMs + f.durationMs, at: (now: number) => (now < o.hitMs || now >= o.hitMs + f.durationMs ? null : at(now - o.hitMs)) };
}

const backgrounds = new Map<string, Rgba>();
export function background(stageW: number, dpr: number, scene: Scene = SCENES[0]): Rgba {
  const key = `${stageW}@${dpr}@${scene.slug}`;
  let bg = backgrounds.get(key);
  if (!bg) {
    bg = blank(stageW * dpr, (STAGE_H + OVERFLOW_TOP) * dpr, [11, 14, 26]);
    const p = backgroundPlacement(stageW, STAGE_H, PIXEL_SCALE);
    const layer = blank(bg.width, STAGE_H * dpr, [14, 19, 40]);
    for (const url of sceneImages(scene).reverse()) {
      const art = atlas(url);
      paste(layer, art, 0, 0, art.width, art.height, p.left * dpr, p.top * dpr, PIXEL_SCALE * dpr);
    }
    // BATTLE_BG_DIM: rgba(6, 9, 20, 0.38)
    for (let i = 0; i < layer.data.length; i += 4) [6, 9, 20].forEach((c, k) => (layer.data[i + k] = Math.round(layer.data[i + k] * 0.62 + c * 0.38)));
    bg.data.set(layer.data, bg.width * OVERFLOW_TOP * dpr * 4);
    backgrounds.set(key, bg);
  }
  return bg;
}

export interface Attack {
  enemy: PixelCharacter;
  /** ms on the scene's clock */
  castStartMs: number | null;
  hitMs: number;
  /** first frame of the impact: the heart is lost */
  impactMs: number;
  endMs: number;
  frame: FxLayerFrame;
  layerW: number;
  layerH: number;
  /** the enemy's attack drawing on the stage */
  enemyBox: ReturnType<typeof actionBox>;
  fx: FxDrawable[];
  /** layer pixels */
  emitter: { x: number; y: number };
  target: { x: number; y: number };
  render(nowMs: number): Rgba;
}

/** One attack of `enemySlug` on `playerSlug`. look 'shared' = the effects the game has today. */
export function attackScene(enemySlug: string, playerSlug: string, o: { stageW?: number; dpr?: number; look?: 'own' | 'shared'; seed?: number; scene?: Scene } = {}): Attack {
  const { stageW = 335, dpr = 2, look = 'own', seed = 7 } = o;
  const enemy = PIXEL_ENEMIES[enemySlug];
  const player = PIXEL_PLAYERS[playerSlug];
  const own = look === 'own' ? ENEMY_ATTACK_FX[enemySlug as keyof typeof ENEMY_ATTACK_FX] : undefined;
  const footY = STAGE_H - PIXEL_GROUND_PX;
  const scale = enemyScaleOf(enemy);
  const pScale = playerScaleFor(enemySlug as EnemyType);
  const pFoot = playerFootX(stageW, PLAYER_X, player.actions.idle, pScale, false);
  const body = pixelBody(player, pScale, pFoot, footY, false);
  const footMax = Math.min(Math.round(ENEMY_X * stageW), walkerFootMaxX(enemy, scale, enemyFootMaxX(enemy, scale, stageW), body.centerX));
  const eFoot = enemy.melee
    ? Math.round(walkerContactWithin(body.centerX, enemy.melee.reach, scale, footMax, walkStridePx(enemy, scale) / 2))
    : footMax;
  const attack = enemy.actions.attack;
  const box = actionBox(attack, scale, eFoot, footY, false);
  const origin = alignedLayerOrigin(box.left, box.top, scale, 0, -OVERFLOW_TOP);
  const frame: FxLayerFrame = { ...origin, scale };
  const layerW = Math.ceil((stageW + 1 - origin.left) / scale);
  const layerH = Math.ceil((STAGE_H + 1 - origin.top) / scale);
  const hitMs = LEAD_MS + attack.events.find((e) => e.name === 'hit')!.atMs;
  const toLayer = (c: readonly [number, number]) => cellToLayer(box, frame, attack.cell[0], c, false);
  let fx: FxDrawable[] = [];
  let impactMs = hitMs;
  let castStartMs: number | null = null;
  let emitter = { x: 0, y: 0 };
  const target = chestOf(body, frame, own?.kind === 'cast' ? own.strikeAt : undefined);
  if (enemy.cast) {
    castStartMs = LEAD_MS + attack.events.find((e) => e.name === 'cast_start')!.atMs;
    const emitters = enemy.cast.emitters;
    const cast = new SpellCast({
      startMs: castStartMs,
      windowMs: castWindowMs(attack.events)!,
      emitter: (t) => castEmitterAt(attack, emitters, box, frame, false, t),
      ramp: RAMPS[own?.kind === 'cast' ? own.ramp : enemy.cast.ramp],
      look: own?.kind === 'cast' ? own.look : undefined,
      dir: -1,
      radius: enemyCastRadius(enemy.bodyHeightRows),
      seed,
    });
    emitter = cast.releasePoint(hitMs);
    const flightMs = flightDurationMs(Math.hypot(target.x - emitter.x, target.y - emitter.y) * scale);
    impactMs = cast.release(hitMs, { target, flightMs }).impactAtMs;
    fx = [cast];
  } else if (enemy.melee) {
    const m = enemy.melee;
    const tip = toLayer(m.tip);
    const arc = m.arc ? arcThrough(toLayer(m.arc.from), toLayer(m.arc.hit), toLayer(m.arc.to)) : null;
    const geo = arc ?? { ...slashGeometry(tip, m.reach, -1), sy: 0.8, hitPoint: tip };
    const hitPoint = LARGE_ENEMIES.has(enemySlug as EnemyType) ? strikePoint(geo.hitPoint, body, frame, own?.kind === 'melee' ? own.strikeAt : undefined) : geo.hitPoint;
    emitter = hitPoint;
    const swing = { centre: geo.centre, radius: geo.radius, from: geo.from, to: geo.to, dir: geo.dir, sy: geo.sy, width: 10, seed };
    const angle = arc ? arc.sparkAngle : Math.PI - SPARK_ANGLE;
    fx =
      own?.kind === 'melee'
        ? [
            fxInstance(own.cut, { ...swing, ramp: RAMPS[own.cutRamp], hit: hitPoint }, hitMs - SLASH_CONTACT_MS),
            fxInstance(own.blow, { at: hitPoint, angle, forward: -1 as const, groundY: groundRow(frame, footY), ramp: RAMPS[own.blowRamp], seed }, hitMs),
          ]
        : [
            fxInstance(slash, { ...swing, ramp: RAMPS.steel }, hitMs - SLASH_CONTACT_MS),
            fxInstance(hitSpark, { at: hitPoint, angle, ramp: RAMPS.fire, seed }, hitMs),
          ];
  }
  let arrow: ReturnType<typeof arrowOf> | null = null;
  if (enemy.wave && !fx.length) {
    const w = waveOf(enemySlug, playerSlug, { enemyBox: box, frame, hitMs }, stageW, seed);
    [fx, impactMs] = [w.fx, w.impactMs];
  } else if (enemy.projectile) {
    arrow = arrowOf(enemy, { scale, footX: eFoot, footY, movingLeft: true, target: body, hitMs });
    impactMs = arrow.impactMs;
  }
  const endMs = Math.max(LEAD_MS + attack.totalMs, impactMs + 440);
  const buf = new PixelBuffer(layerW, layerH);
  const shown = (a: PixelAction, t: number) => frameIndexAt(a.startsMs, a.totalMs, a.loop ? t % a.totalMs : t);
  const render = (now: number): Rgba => {
    const bg = background(stageW, dpr, o.scene);
    const out: Rgba = { ...bg, data: bg.data.slice() };
    const hurt = player.actions.hurt;
    const since = now - impactMs;
    if (since >= 0 && hurt && since < hurt.totalMs) {
      const back = [...HURT_KNOCKBACK_STEPS].reverse().find(([at]) => since >= at)?.[1] ?? 0;
      const draw = since < ADVENTURE_CONFIG.PLAYER_HIT_FLASH_MS ? drawFlashing : drawAction;
      draw(out, hurt, shown(hurt, since), actionBox(hurt, pScale, pFoot - back * pScale, footY, false), dpr, false);
    } else drawAction(out, player.actions.idle, shown(player.actions.idle, now), actionBox(player.actions.idle, pScale, pFoot, footY, false), dpr, false);
    const t = now - LEAD_MS;
    const act = t >= 0 && t < attack.totalMs ? attack : enemy.actions.idle;
    drawAction(out, act, act === attack ? shown(attack, t) : t < 0 ? 0 : shown(act, t - attack.totalMs), actionBox(act, scale, eFoot, footY, false), dpr, false);
    buf.clear();
    for (const f of fx) if (!f.isDone(now)) f.draw(buf, now);
    drawBuffer(out, buf, frame.left * dpr, (frame.top + OVERFLOW_TOP) * dpr, scale * dpr);
    const shot = arrow?.at(now);
    if (shot) drawArrow(out, shot, scale, dpr);
    return out;
  };
  return { enemy, castStartMs, hitMs, impactMs, endMs, frame, layerW, layerH, enemyBox: box, fx, emitter, target, render };
}

/** the blade wave of a `wave` enemy */
export function waveOf(enemy: string, player: string, a: Pick<ReturnType<typeof attackScene>, 'enemyBox' | 'frame' | 'hitMs'>, stageW: number, seed: number) {
  const { wave, actions, bodyHeightRows } = PIXEL_ENEMIES[enemy];
  const p = PIXEL_PLAYERS[player];
  const k = playerScaleFor(enemy as EnemyType);
  const footY = STAGE_H - PIXEL_GROUND_PX;
  const body = pixelBody(p, k, playerFootX(stageW, 0.14, p.actions.idle, k, false), footY, false);
  const half = waveHalfHeight(bodyHeightRows);
  const from = waveStart(cellToLayer(a.enemyBox, a.frame, actions.attack.cell[0], wave!.tip, false), a.frame, footY, half);
  const target = waveTarget(from, body, a.frame, footY, half, WAVE_STRIKE_AT[enemy as EnemyType]);
  const flightMs = waveFlightMs(Math.hypot(target.x - from.x, target.y - from.y) * a.frame.scale);
  const shot = new BladeWave({ startMs: a.hitMs, from, target, flightMs, dir: -1, halfHeight: half, ramp: RAMPS[wave!.ramp], seed });
  return { fx: [shot], impactMs: shot.impactAtMs!, target };
}

/** where on the stage an enemy's blow lands (CSS px from its top left corner), and the frame of its effect layer */
export function blowPoint(enemy: string, player: string, stageW: number) {
  const a = attackScene(enemy, player, { stageW, dpr: 1 });
  const at = a.enemy.melee ? a.emitter : a.enemy.wave ? waveOf(enemy, player, a, stageW, 7).target : a.target;
  return { x: a.frame.left + at.x * a.frame.scale, y: a.frame.top + at.y * a.frame.scale, frame: a.frame };
}

export function crop(src: Rgba, x: number, y: number, w: number, h: number, k = 1): Rgba {
  const out = blank(Math.round(w * k), Math.round(h * k), [11, 14, 26]);
  paste(out, src, 0, 0, src.width, src.height, -Math.round(x * k), -Math.round(y * k), k);
  return out;
}
