/**
 * 施法（cast）、近戰（melee）、刀氣（wave）角色在戰鬥畫面上的幾何與時間：純函式。
 * 座標：舞台（像素層外框）CSS px；特效層是 sprite px（1 格 = scale CSS px），用 FxLayerFrame 換算。
 */
import { frameIndexAt, type PixelAction, type PixelCharacter } from './manifest';
import { actionBox, flightDurationMs, PIXEL_SCALE, type Box } from './layout';
import { alignedLayerOrigin, type FxLayerFrame } from './fx/geometry';
import type { FxDrawable, Point } from './fx/types';
import type { PixelTarget } from './fx/buffer';
import { SLASH_CONTACT_MS } from './fx/effects/slash';
import type { CastLook } from './fx/effects/castLook';
import { kickCells, shotFlightMs } from './fx/effects/gun';
import type { Drawn } from './fx/effects/enemy/meleeCuts';
import { YANK_AFTER_MS } from './fx/effects/player/cutpurse';

/**
 * 某個動作格子裡的一格（照 manifest facing 畫的方向，[x, y]）在特效層上的像素。
 * box 是那個動作在舞台上的位置（actionBox），特效層的格線要和它對齊（alignedLayerOrigin），
 * 所以結果是整數、和角色那一格完全重合。
 */
export function cellToLayer(box: Box, frame: FxLayerFrame, cellW: number, cell: readonly [number, number], flip: boolean): Point {
  const x = flip ? cellW - 1 - cell[0] : cell[0];
  return {
    x: Math.round((box.left - frame.left) / frame.scale) + x,
    y: Math.round((box.top - frame.top) / frame.scale) + cell[1],
  };
}

/**
 * 玩家特效層的位置：格線對齊玩家的攻擊格子，從舞台左緣、上緣往上 overflowTop 開始。
 * 玩家縮小時，攻擊格子仍落在特效層的同一批像素上（層跟著腳底縮），換大小時正在播的魔法陣、斬擊才會留在杖尖、劍尖上。
 */
export function playerFxFrame(
  attack: PixelAction,
  footXAt: (scale: number) => number,
  footY: number,
  flip: boolean,
  scale: number,
  overflowTop: number,
): FxLayerFrame {
  const full = actionBox(attack, PIXEL_SCALE, footXAt(PIXEL_SCALE), footY, flip);
  const origin = alignedLayerOrigin(full.left, full.top, PIXEL_SCALE, 0, -overflowTop);
  if (scale === PIXEL_SCALE) return { ...origin, scale };
  const box = actionBox(attack, scale, footXAt(scale), footY, flip);
  return {
    left: box.left - ((full.left - origin.left) / PIXEL_SCALE) * scale,
    top: box.top - ((full.top - origin.top) / PIXEL_SCALE) * scale,
    scale,
  };
}

/** 施法：cast_start 之後 tMs 時畫面上那一格的杖尖（特效層像素）。施法者不移動。 */
export function castEmitterAt(
  attack: PixelAction,
  emitters: readonly (readonly [number, number])[],
  box: Box,
  frame: FxLayerFrame,
  flip: boolean,
  tMs: number,
): Point {
  const castAt = attack.events.find((e) => e.name === 'cast_start')?.atMs ?? 0;
  const i = frameIndexAt(attack.startsMs, attack.totalMs, castAt + tMs);
  return cellToLayer(box, frame, attack.cell[0], emitters[i], flip);
}

/** 放出的東西飛 distance CSS px 要幾 ms：槍、砲、重弩（look.shot）照自己的彈速，其餘照共用的飛行速度 */
export function castFlightMs(look: CastLook | null | undefined, distance: number): number {
  return look?.shot ? shotFlightMs(look.shot, distance) : flightDurationMs(distance);
}

/**
 * 攻擊的事件（cast_start、hit）算在哪一刻。平常是「看到它的這一格」（nowMs）；有 `yank` 的照身體的時鐘（startMs＝動作從哪一刻開始走）：
 * 手在 100 ms 內換三個位置，打中後身體還要接著動，差一格就看得到手和手上的東西分開。
 */
export function eventAtMs(attack: PixelAction, name: string, startMs: number, nowMs: number): number {
  const event = attack.events.find((e) => e.name === name);
  return event && attack.events.some((e) => e.name === 'yank') ? startMs + event.atMs : nowMs;
}

/**
 * 出手之後要等東西打中才接下一個動作的攻擊（圖裡有 `yank` 事件：rogue 的刀插中了才往後扯）：飛多久看敵人多遠，
 * 所以放出去的那一刻把 `yank` 前面那一格拉長或縮短，讓它在打中後 YANK_AFTER_MS 開始。hit 和之前的時刻不變。
 * 沒有這個事件的角色拿回同一個 action。struckMs＝攻擊的時鐘走到第幾 ms 時打中
 */
export function yankAt(attack: PixelAction, struckMs: number): PixelAction {
  const [hit, yank] = ['hit', 'yank'].map((n) => attack.events.find((e) => e.name === n));
  if (!hit || !yank || yank.frame <= hit.frame) return attack;
  const wait = yank.frame - 1;
  const longer = Math.max(struckMs + YANK_AFTER_MS, attack.startsMs[wait] + 1) - yank.atMs;
  const later = (ms: number) => (ms >= yank.atMs ? ms + longer : ms);
  return {
    ...attack,
    durationsMs: attack.durationsMs.map((ms, i) => (i === wait ? ms + longer : ms)),
    startsMs: attack.startsMs.map(later),
    totalMs: attack.totalMs + longer,
    events: attack.events.map((e) => ({ ...e, atMs: later(e.atMs) })),
  };
}

/**
 * 槍、砲、重弩開火的後座：攻擊開始後 tMs 時整張圖往後退多少（CSS px，往面向的反方向，scale 的整數倍；hit 之前與退完之後是 0）。
 * facingSign：1 = 往右攻擊，−1 = 往左。
 */
export function gunKickPx(look: CastLook, attack: PixelAction, tMs: number, scale: number, facingSign: 1 | -1 = 1): number {
  const hitMs = attack.events.find((e) => e.name === 'hit')?.atMs ?? 0;
  const cells = look.shot ? kickCells(look.shot, tMs - hitMs) : 0;
  return cells ? -facingSign * cells * scale : 0;
}

/** 會飛到目標身上的特效（施法的光球、刀氣）：impactAtMs＝命中的時間，null＝還沒放出或已取消（不會命中） */
export interface FxShot extends FxDrawable {
  readonly impactAtMs: number | null;
  /** 放出它的人死了：還沒到就在原地散掉，永遠不會命中（impactAtMs 變 null）；已經命中就不理會 */
  dispel(nowMs: number): void;
}

/**
 * 特效層上的施法／刀氣：和 shot 本身畫的一樣，另外在「第一次畫出命中」的那一格呼叫 onImpact 一次。
 * 扣血掛在這裡（不是只靠計時器），才不會在光球還沒畫到目標前就先扣血。
 */
export function withFirstImpact(shot: FxShot, onImpact: () => void): FxDrawable {
  let fired = false;
  return {
    id: shot.id,
    draw(buf: PixelTarget, nowMs: number) {
      shot.draw(buf, nowMs);
      const at = shot.impactAtMs;
      if (!fired && at !== null && nowMs >= at && !shot.isDone(nowMs)) {
        fired = true;
        onImpact();
      }
    },
    isDone: (nowMs: number) => shot.isDone(nowMs),
  };
}

/**
 * 光球／刀氣的目標（SpellCast.release、BladeWave 的 target）：飛行中每一格都跟著目標最新的位置（被擊退、近戰敵人走路）；
 * 到達那一刻（第一次被問 tf ≥ flightMs，＝第一格命中畫面）起固定在那一點。命中會擊退敵人（瞬間跳開），
 * 不固定的話命中閃光第二格會跟著敵人跳走一大段（390 寬實測 12 格＝24 CSS px）。
 */
export function trackUntilArrival<T extends object>(aim: () => T, flightMs: number): (tf: number) => T {
  let landed: T | null = null;
  return (tf: number) => {
    if (landed) return landed;
    const p = aim();
    if (tf >= flightMs) landed = { ...p };
    return p;
  };
}

/**
 * 施法魔法陣外圈半徑（sprite px，fx 預設 24；由呼叫端傳入，不改 fx 內部演算法）。
 * 20＝直徑 41 格（2 倍 82 CSS px），約 sorceress（86 列）的頭到腰：24 時陣外的火花會碰到舞台上方
 * TARGET 字樣與數字的字框（360／1280 寬各 2–3 格），20 時三種寬度都 0 格、最近 4.5 px；陣不會被切。
 */
export const CAST_CIRCLE_RADIUS = 20;

/** 光球瞄準點：目標身體水平中心、從頭頂往下 40% 的高度（特效層像素） */
export function chestOf(body: { centerX: number; top: number; bottom: number }, frame: FxLayerFrame, fromTop = 0.4): Point {
  return {
    x: Math.floor((body.centerX - frame.left) / frame.scale),
    y: Math.floor((body.top + fromTop * (body.bottom - body.top) - frame.top) / frame.scale),
  };
}

/** 目標半身多寬（特效層像素）：要比他長的刀痕用 */
export function halfWide(target: PixelCharacter, targetScale: number, layerScale: number): number {
  return (target.actions.idle.cell[0] / 2) * (targetScale / layerScale);
}

/** 近戰：命中後幾 ms 刀回到鞘裡（攻擊動作的 `sheathe` 事件）；沒有這個事件就是 undefined */
export function sheatheAfterHitMs(attack: PixelAction): number | undefined {
  const at = (name: string) => attack.events.find((e) => e.name === name)?.atMs;
  const [hit, home] = [at('hit'), at('sheathe')];
  return hit !== undefined && home !== undefined ? home - hit : undefined;
}

/** 地面上最後一列（特效層像素；groundY 是腳底的 CSS px）：打裂地面的特效從這裡往上畫 */
export function groundRow(frame: FxLayerFrame, groundY: number): number {
  return Math.floor((groundY - frame.top) / frame.scale) - 1;
}

// ─── 近戰：衝刺 → hit 那一格命中 → 回原位 ──────────────────
/** 衝到敵人面前的時間（ms，從攻擊第 0 格算）：要在斬擊弧開始揮（hit − SLASH_CONTACT_MS）之前到位 */
export const MELEE_DASH_IN_MS = 160;
/** 衝到位後離斬擊開始至少留這麼久（站穩） */
export const MELEE_SETTLE_BEFORE_SLASH_MS = 20;
/** 回原位的時間：攻擊動作最後這麼多 ms */
export const MELEE_RETURN_MS = 200;
/** 命中後至少停這麼久才開始回去（斬擊頓幀 70 ms＋看得到命中） */
export const MELEE_STAY_AFTER_HIT_MS = 140;

export interface MeleePlan {
  /** 往面向的方向衝多遠（CSS px，scale 的整數倍，≥ 0） */
  dashPx: number;
  /**
   * 攻擊第 0 格時離原位多遠（CSS px，scale 的整數倍，≥ 0）：通常 0；上一擊還沒播完就再出手時
   * ＝上一擊那一刻的位置（從那裡接著衝，不會瞬間回到原位）
   */
  fromPx: number;
  /** 蓄勢時從 fromPx 退回原位的那一段（攻擊時間的 ms，從–到）：換敵人的過場趕著走時，不然下一隻會滑到他身上。沒有＝停在 fromPx 等 */
  homeMs?: readonly [number, number];
  dashInMs: number;
  /** 先站著不動，到這一刻才衝（攻擊動作有 `dash` 事件才有；沒有＝一開始就衝） */
  dashFromMs?: number;
  hitMs: number;
  returnStartMs: number;
  totalMs: number;
  scale: number;
}

/**
 * 劍尖（hit 那一格）落在目標身體的水平中心：衝刺距離 = 目標中心 − 原位腳底 − 劍尖在腳底前方的距離。
 * 只往前衝、不往後退；取 scale 的整數倍（整格位移）。facingSign：1 = 往右攻擊，−1 = 往左。
 * fromPx：攻擊開始時已經離原位多遠（上一擊被這一擊打斷時，用 meleeCarryPx 算），從那裡衝到位。
 */
export function meleePlan(
  attack: PixelAction,
  reach: number,
  homeFootX: number,
  targetCenterX: number,
  scale: number,
  facingSign: 1 | -1 = 1,
  fromPx = 0,
  homeMs?: readonly [number, number],
): MeleePlan {
  const hitMs = attack.events.find((e) => e.name === 'hit')?.atMs ?? 0;
  const want = facingSign * (targetCenterX - homeFootX) - reach * scale;
  const dashPx = Math.max(0, Math.round(want / scale) * scale);
  const thereMs = Math.max(0, hitMs - SLASH_CONTACT_MS - MELEE_SETTLE_BEFORE_SLASH_MS);
  const waits = attack.events.find((e) => e.name === 'dash');
  const dashFromMs = waits && Math.min(waits.atMs, thereMs);
  const dashInMs = Math.min((dashFromMs ?? 0) + MELEE_DASH_IN_MS, thereMs);
  const totalMs = attack.totalMs;
  const returnStartMs = Math.min(totalMs, Math.max(hitMs + MELEE_STAY_AFTER_HIT_MS, totalMs - MELEE_RETURN_MS));
  const from = Math.max(0, Math.round(fromPx / scale) * scale);
  return { dashPx, fromPx: from, ...(homeMs && { homeMs }), dashInMs, ...(dashFromMs !== undefined && { dashFromMs }), hitMs, returnStartMs, totalMs, scale };
}

const outCubic = (u: number) => 1 - (1 - u) ** 3;
const inOutQuad = (u: number) => (u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2);

/**
 * 攻擊開始後 tMs 時離原位多遠（CSS px，往面向的方向為正）。一律 scale 的整數倍；第 0 格在 fromPx
 * （通常 0），衝刺時從 fromPx 走到 dashPx，最後一格回到 0。
 */
export function meleeOffsetAt(plan: MeleePlan, tMs: number): number {
  const { dashPx, dashInMs, dashFromMs = 0, homeMs, returnStartMs, totalMs, scale } = plan;
  const snap = (v: number) => Math.round(v / scale) * scale;
  if (tMs >= totalMs) return 0;
  const waited = Math.min(tMs, dashFromMs);
  const back = homeMs ? Math.min(1, Math.max(0, (waited - homeMs[0]) / Math.max(1, homeMs[1] - homeMs[0]))) : 0;
  const fromPx = snap(plan.fromPx * (1 - inOutQuad(back)));
  if (tMs <= dashFromMs) return fromPx;
  if (dashPx === 0 && fromPx === 0) return 0;
  if (tMs < dashInMs) return snap(fromPx + (dashPx - fromPx) * outCubic((tMs - dashFromMs) / (dashInMs - dashFromMs)));
  if (tMs < returnStartMs) return dashPx;
  const span = totalMs - returnStartMs;
  return snap(dashPx * (1 - inOutQuad((tMs - returnStartMs) / span)));
}

/** 攻擊開始後 tMs 時該是第幾張圖、離出手的位置還差幾格（往面向的反方向為正；整數）：畫在武器上的特效靠它跟著人走 */
export const meleeDrawn = (plan: MeleePlan, { startsMs, totalMs }: PixelAction, tMs: number): Drawn => ({
  frame: frameIndexAt(startsMs, totalMs, tMs),
  behind: Math.round((plan.dashPx - meleeOffsetAt(plan, tMs)) / plan.scale),
});

/** 正在播的近戰一擊：第幾擊、計畫、時鐘從哪一刻開始（performance.now()）、它排在特效層上的斬擊與火花 */
export interface MeleeRun {
  seq: number;
  plan: MeleePlan;
  startMs: number;
  fxIds: readonly string[];
  /** 已經播到 hit：從這裡起，留在敵人身上的特效跟著他走（Struck.moved） */
  struck?: true;
  /** 這一擊的線在舞台上的哪裡（playerAttackFx.ts 的 seam）：CSS px → 離線幾格 */
  seam?: () => (cssX: number, cssY: number) => number;
}

/**
 * 第 seq 擊開始（nowMs）時從哪裡起衝：上一擊（prev，seq 不同）還沒播完＝被這一擊打斷，從它此刻的位置
 * 接續；沒有上一擊或已播完 → 0（原位）。scale：玩家現在的倍率（那一擊之後換過大小時，照格數換算）。
 */
export function meleeCarryPx(prev: MeleeRun | null, seq: number, nowMs: number, scale = prev?.plan.scale ?? 1): number {
  if (!prev || prev.seq === seq) return 0;
  return offsetIn(prev.plan, nowMs - prev.startMs, scale);
}

/** 離原位幾格是計畫定的；玩家換了大小，一格的 CSS px 跟著變 */
const offsetIn = (plan: MeleePlan, tMs: number, scale: number) => (meleeOffsetAt(plan, tMs) / plan.scale) * scale;

/** 被打斷的上一擊還沒播到 hit（沒扣血）：它排好的斬擊弧與火花要拿掉，不然會在沒有劍的地方揮一刀 */
export function meleeCutBeforeHit(prev: MeleeRun | null, seq: number, nowMs: number): boolean {
  return !!prev && prev.seq !== seq && nowMs - prev.startMs < prev.plan.hitMs;
}

/**
 * 攻擊圖每一個 tick 的位移。新的一擊的 sprite 已經掛上、但時鐘還沒開始（還沒定這一擊的計畫）時，
 * 停在上一擊此刻的位置（不是原位），避免中間閃一格回原位。
 */
export function meleeOffsetNow(run: MeleeRun | null, seq: number, tMs: number, nowMs: number, scale = run?.plan.scale ?? 1): number {
  if (!run) return 0;
  if (run.seq === seq) return offsetIn(run.plan, tMs, scale);
  return meleeCarryPx(run, seq, nowMs, scale);
}

/** 斬擊弧：以肩膀為軸（劍尖往回 radius），從頭頂後方揮到劍尖略下方；面向左時角度鏡像 */
export const SLASH_FROM = -1.95;
export const SLASH_TO = 0.35;
/** 打擊火花往哪個方向噴（往前、略往下） */
export const SPARK_ANGLE = 0.55;

/** The fist or blade in each drawing before `hit` that has one (manifest `bladeTips`), in order: cells of the attack drawing. For attacks of several strikes (`cutLeadMs`). */
export function tipsBeforeHit(sprite: PixelCharacter): [number, number][] {
  const hit = sprite.actions.attack.events.find((e) => e.name === 'hit')?.frame ?? 0;
  return Object.entries(sprite.melee?.tips ?? {})
    .map(([drawing, tip]) => [Number(drawing), tip] as const)
    .filter(([drawing]) => drawing < hit)
    .sort(([a], [b]) => a - b)
    .map(([, tip]) => tip);
}

export function slashGeometry(tip: Point, reach: number, facingSign: 1 | -1) {
  const radius = Math.max(20, Math.min(44, Math.round(reach * 0.8)));
  const centre = { x: tip.x - facingSign * radius, y: tip.y };
  return facingSign === 1
    ? { centre, radius, from: SLASH_FROM, to: SLASH_TO, dir: 1 as const, sparkAngle: SPARK_ANGLE }
    : { centre, radius, from: Math.PI - SLASH_FROM, to: Math.PI - SLASH_TO, dir: -1 as const, sparkAngle: Math.PI - SPARK_ANGLE };
}

/**
 * 斬擊弧經過三個刀尖（hit 前一張 → hit → hit 後一張，特效層像素）：外接圓的圓心與半徑、起訖角度與方向
 * （螢幕角度，0＝右、π/2＝下；dir 1＝順時針），平面不壓扁（sy 1）。三點共線時回 null（呼叫端改用 slashGeometry）。
 * 火花往刀揮的方向噴：hit 那一點的切線方向。
 */
export function arcThrough(a: Point, b: Point, c: Point) {
  const [ax, ay, bx, by, cx, cy] = [a.x + 0.5, a.y + 0.5, b.x + 0.5, b.y + 0.5, c.x + 0.5, c.y + 0.5];
  const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  if (Math.abs(d) < 1e-6) return null;
  const a2 = ax * ax + ay * ay;
  const b2 = bx * bx + by * by;
  const c2 = cx * cx + cy * cy;
  const ux = (a2 * (by - cy) + b2 * (cy - ay) + c2 * (ay - by)) / d;
  const uy = (a2 * (cx - bx) + b2 * (ax - cx) + c2 * (bx - ax)) / d;
  const radius = Math.hypot(ax - ux, ay - uy);
  const ang = (x: number, y: number) => Math.atan2(y - uy, x - ux);
  const from = ang(ax, ay);
  const mid = ang(bx, by);
  const to = ang(cx, cy);
  const cw = (x: number) => (((x - from) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI); // clockwise distance from `from`
  const dir: 1 | -1 = cw(mid) < cw(to) ? 1 : -1;
  const sparkAngle = mid + (dir * Math.PI) / 2;
  // slash.ts adds 0.5 to the centre itself
  return { centre: { x: ux - 0.5, y: uy - 0.5 }, radius: Math.round(radius), from, to, dir, sy: 1, hitPoint: b, sparkAngle };
}

/** 刀最高可以打在身體的哪裡：從頭頂往下 25%（臉） */
export const FACE_FROM_TOP = 0.25;
/**
 * 騎在馬上的敵人 hit 那一張的刀尖比縮小後的玩家還高（下一張才揮下來）：接觸點往下移到臉的高度，水平位置不變，
 * 刀光和打擊才落在身上而不是頭頂上方。刀尖本來就在臉以下時原樣回傳。
 * fromTop：打擊很大、會蓋住整張臉的敵人往下打（enemyAttackFx.ts 的 strikeAt）。
 */
export function strikePoint(tip: Point, body: { top: number; bottom: number }, frame: FxLayerFrame, fromTop = FACE_FROM_TOP): Point {
  const highest = Math.round((body.top + fromTop * (body.bottom - body.top) - frame.top) / frame.scale);
  return { x: tip.x, y: Math.max(tip.y, highest) };
}

/** 敵方施法的魔法陣半徑：比玩家小一級（玩家 sorceress 86 列＝20；敵人同身高＝16），隨身高等比、夾在 10–20 */
export const ENEMY_CAST_RADIUS_AT_86 = 16;
export function enemyCastRadius(bodyHeightRows: number): number {
  return Math.max(10, Math.min(20, Math.round((ENEMY_CAST_RADIUS_AT_86 * bodyHeightRows) / 86)));
}

// ─── 刀氣（wave）：站在原地揮刀，hit 那一格從刀尖放出，水平飛到目標身體中心 ──────────────────
/** 刀氣飛行時間的範圍（ms）：速度和箭、光球一樣，但刀尖離玩家很近，太快會看不清楚 */
export const WAVE_FLIGHT_MIN_MS = 300;
export const WAVE_FLIGHT_MAX_MS = 450;
export function waveFlightMs(distance: number): number {
  return flightDurationMs(distance, WAVE_FLIGHT_MIN_MS, WAVE_FLIGHT_MAX_MS);
}

/** 刀氣一半的高度（sprite px）：整道約敵人身高的 45%，隨身高等比 */
export function waveHalfHeight(bodyHeightRows: number): number {
  return Math.round(bodyHeightRows * 0.225);
}

/** 刀氣中心可以在的列（特效層像素）：整道新月都在舞台上緣以下、地面以上 */
function waveRows(frame: FxLayerFrame, groundY: number, halfHeight: number): { min: number; max: number } {
  const min = Math.ceil(-frame.top / frame.scale) + halfHeight + 1;
  return { min, max: Math.max(min, Math.floor((groundY - frame.top) / frame.scale) - halfHeight - 1) };
}
const clampRow = (y: number, r: { min: number; max: number }) => Math.min(r.max, Math.max(r.min, y));

/**
 * 刀氣的起點（最前緣的中點）：就是刀尖那一格。刀尖太低或太高、新月會超出地面或舞台上緣時只上下移，
 * 移動量不超過半道新月，所以刀尖永遠在新月的高度範圍內。
 */
export function waveStart(tip: Point, frame: FxLayerFrame, groundY: number, halfHeight: number): Point {
  return { x: tip.x, y: clampRow(tip.y, waveRows(frame, groundY, halfHeight)) };
}

/** 刀氣的終點：目標身體的水平中心；起點高度在身體的 20%–60% 內就水平飛，否則飛向最近的一點（和箭同一條規則） */
export function waveTarget(
  from: Point,
  body: { centerX: number; top: number; bottom: number },
  frame: FxLayerFrame,
  groundY: number,
  halfHeight: number,
  fromTop = 0.2,
): Point {
  const h = body.bottom - body.top;
  const row = (css: number) => Math.round((css - frame.top) / frame.scale);
  const y = Math.min(Math.max(from.y, row(body.top + fromTop * h)), row(body.top + Math.max(0.6, fromTop) * h));
  return { x: Math.floor((body.centerX - frame.left) / frame.scale), y: clampRow(y, waveRows(frame, groundY, halfHeight)) };
}
