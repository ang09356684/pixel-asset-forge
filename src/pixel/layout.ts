import type { EnemyType } from '../enemyDefs';
import type { PixelAction, PixelCharacter } from './manifest';

/** 角色在遊戲裡的整數放大倍率（CSS px / sprite px） */
export const PIXEL_SCALE = 2;
/**
 * 敵人的顯示倍率：母圖比玩家矮很多（56–69 列，玩家 80–86 列），照同一個 2 倍畫時只有玩家的七成高、
 * 看起來很突兀。從候選倍率挑「身高最接近 ENEMY_BODY_PX」的那個（56–58 列 → 2.5 倍、69 列 → 2 倍），
 * 之後的敵人不用個別設定。只用 2 與 2.5：DPR 2 時都是整數個裝置像素（4、5），像素大小一致。
 * 敵人的特效層與飛行物用同一個倍率，所以手上的箭、刀尖、魔法陣和敵人的格子完全重合。
 */
export const ENEMY_SCALES = [PIXEL_SCALE, 2.5] as const;
/** 敵人的目標身高（CSS px）：玩家（80 列 × 2 ＝ 160）的九成 */
export const ENEMY_BODY_PX = 144;
export function enemyScaleOf(c: Pick<PixelCharacter, 'bodyHeightRows'>): number {
  const off = (s: number) => Math.abs(c.bodyHeightRows * s - ENEMY_BODY_PX);
  return ENEMY_SCALES.reduce((best, s) => (off(s) < off(best) ? s : best), ENEMY_SCALES[0] as number);
}
/**
 * 特別大的敵人（三個騎馬的、龍、食人魔、奇美拉和岩石巨魔）：對上牠們時玩家縮成四分之三，敵人才顯得大。敵人自己的倍率不變。
 */
export const LARGE_ENEMIES: ReadonlySet<EnemyType> = new Set<EnemyType>(['undead_knight', 'death_knight', 'abyssal_dragon', 'ogre', 'chimera', 'skeleton_knight', 'rock_troll']);
/** 對上特別大的敵人時玩家的倍率：DPR 2 時一格是 3 個裝置像素，像素大小一致 */
export const PLAYER_SCALE_VS_LARGE = 1.5;
/** 對上這隻敵人時玩家（和他的箭、光球、刀光、衝刺）用的倍率 */
export function playerScaleFor(enemy: EnemyType): number {
  return LARGE_ENEMIES.has(enemy) ? PLAYER_SCALE_VS_LARGE : PIXEL_SCALE;
}
/** 角色腳底離舞台底部的距離（CSS px） */
export const PIXEL_GROUND_PX = 4;

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** 一個動作的格子在父元素中的位置：腳底錨點放在 (footX, footY)。整數倍率取整數 CSS px；2.5 倍取半個 CSS px
 *  （DPR 2 的一個裝置像素），換動作時腳底才不會上下差半格 */
export function actionBox(action: PixelAction, scale: number, footX: number, footY: number, flip: boolean): Box {
  const [cw, ch] = action.cell;
  const [ax, ay] = action.anchor;
  const snap = Number.isInteger(scale) ? 1 : 2;
  return {
    left: Math.round((footX - (flip ? cw - ax : ax) * scale) * snap) / snap,
    top: Math.round((footY - ay * scale) * snap) / snap,
    width: cw * scale,
    height: ch * scale,
  };
}

/**
 * 飛行物生成的位置：攻擊動作格子裡、最後一張滿弓圖上那支箭的位置。
 * 與 PixelSprite 用同一個 actionBox 計算 → 像素完全重合。
 */
export function projectileSpawnBox(
  c: PixelCharacter,
  scale: number,
  footX: number,
  footY: number,
  flip: boolean,
): Box | null {
  const p = c.projectile;
  if (!p) return null;
  const attack = c.actions.attack;
  const atk = actionBox(attack, scale, footX, footY, flip);
  const [pw, ph] = p.image.cell;
  const [px, py] = p.cellPos;
  return {
    left: flip ? atk.left + (attack.cell[0] - px - pw) * scale : atk.left + px * scale,
    top: atk.top + py * scale,
    width: pw * scale,
    height: ph * scale,
  };
}

/**
 * 畫布的位置與大小樣式。都是整數 CSS px 時就是 left/top/width/height；2.5 倍會出現半個 CSS px，瀏覽器畫的時候會把
 * 半個 px 的邊取整（圖被壓一點、差一個裝置像素），所以改成兩倍的整數尺寸＋ scale(0.5)，位置的小數放在 translate。
 * 角色、特效層、飛行物共用，手上的箭與離手的箭才會落在同一批像素。
 */
export function placeBox(left: number, top: number, width: number, height: number) {
  if ([left, top, width, height].every(Number.isInteger)) {
    return { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` };
  }
  return {
    left: '0px',
    top: '0px',
    width: `${width * 2}px`,
    height: `${height * 2}px`,
    transformOrigin: '0 0',
    transform: `translate(${left}px, ${top}px) scale(0.5)`,
  };
}

/**
 * 玩家的待機圖左緣離舞台左緣至少這麼多 CSS px。手機的舞台佔滿螢幕寬，只留 2 px 看起來就貼著螢幕邊，敵人那邊卻有空
 * （小型敵人待機時右邊約 21）。比 ROOMY_STAGE_PX 窄的舞台沒有多的寬度，留給敵人走路。
 */
const PLAYER_LEFT_MARGIN_PX = 14;
const PLAYER_LEFT_MARGIN_NARROW_PX = 2;
/** 手機最窄（320 寬）的舞台是 384 */
const ROOMY_STAGE_PX = 380;

/**
 * 玩家腳底 x（面向右）：照舞台寬度比例的位置；待機圖往後伸得比較遠的角色（例如披風、劍在身後）
 * 往右推到整張待機圖都在舞台內，左邊還留一點空。archer（待機圖只往後 41px）在 307–575px 寬的舞台都不受影響。
 * 玩家縮小時（playerScaleFor）待機圖的左緣留在原地，腳跟著往左移。
 */
export function playerFootX(stageW: number, ratio: number, idle: PixelAction, scale: number, flip = false): number {
  const base = Math.round(ratio * stageW);
  const behind = flip ? idle.cell[0] - idle.anchor[0] : idle.anchor[0];
  const margin = stageW < ROOMY_STAGE_PX ? PLAYER_LEFT_MARGIN_NARROW_PX : PLAYER_LEFT_MARGIN_PX;
  const full = Math.max(base, Math.ceil(behind * PIXEL_SCALE) + margin);
  return full - Math.round(behind * (PIXEL_SCALE - scale));
}

/** 窄舞台（360 寬的手機是 307）：比這窄時，下表的敵人往右站一點，換前面的空間 */
const NARROW_STAGE_PX = 320;
/**
 * abyssal_dragon：多 8 px ＝ 尾巴尖切掉 6 px；不讓的話噴火時嘴會碰到 necromancer 的杖。
 * ogre：多 2 px ＝ 走路時最右的拳頭剛好貼齊舞台邊，身體不切；離 necromancer 還是不到一步，見 walk.ts 的 REACH_EXTRA_PX。
 * chimera：多 2 px ＝ 走路時最右的後腳跟剛好貼齊舞台邊，身體不切；走向 necromancer 的那一步才不會比步幅短超過 10%（腳不滑）。
 */
const NARROW_STAGE_EXTRA_PX: Readonly<Record<string, number>> = { abyssal_dragon: 8, ogre: 2, chimera: 2 };

/**
 * 敵人腳底 x 的上限（CSS px）：最寬的那一格右緣離舞台右緣至少 2 px（被擊退到邊緣也不會被切一半）；
 * 例外是窄舞台上的 NARROW_STAGE_EXTRA_PX。會走路的敵人走不到玩家時還可以再往右站一點：walk.ts 的 walkerFootMaxX。
 * 畫的位置和排走路都用它（走路要從畫面上看得到的位置量）。
 */
export function enemyFootMaxX(c: PixelCharacter, scale: number, stageW: number): number {
  const flip = c.facing !== 'left';
  const reach = Math.max(
    ...Object.values(c.actions)
      .filter((a): a is PixelAction => !!a)
      .map((a) => (flip ? a.anchor[0] : a.cell[0] - a.anchor[0]) * scale),
  );
  const extra = stageW < NARROW_STAGE_PX ? (NARROW_STAGE_EXTRA_PX[c.slug] ?? 0) : 0;
  return Math.floor(stageW - reach - 2 + extra);
}

/** 被瞄準的身體（舞台座標，從上往下量的 CSS px） */
export interface BodyBox {
  centerX: number;
  top: number;
  bottom: number;
}

/** 角色身體：待機格子的水平中心、身高 = 母圖列數 */
export function pixelBody(c: PixelCharacter, scale: number, footX: number, footY: number, flip: boolean): BodyBox {
  const idle = c.actions.idle;
  const half = idle.cell[0] / 2 - idle.anchor[0];
  return {
    centerX: Math.round(footX + (flip ? -half : half) * scale),
    top: footY - c.bodyHeightRows * scale,
    bottom: footY,
  };
}

/** 箭飛行的最短距離（CSS px）：敵人貼很近、箭頭已經越過敵人中心時仍往前飛一點 */
const MIN_TRAVEL_PX = 16;
/** 飛行速度（CSS px / ms）與時間上下限 */
const FLIGHT_SPEED = 0.55;
const FLIGHT_MIN_MS = 110;
const FLIGHT_MAX_MS = 420;

/** 飛行物（箭、法術光球、刀氣）飛過 distance CSS px 要幾 ms */
export function flightDurationMs(distance: number, minMs = FLIGHT_MIN_MS, maxMs = FLIGHT_MAX_MS): number {
  return Math.round(Math.min(maxMs, Math.max(minMs, distance / FLIGHT_SPEED)));
}

/**
 * 舞台在頁面上的左上角落在小數 CSS px 時（例如外層用 4vw 邊距：390 寬時舞台左緣在 27.59375），
 * 像素層（角色、特效、背景）要往左、往上移多少，才會落在整數 CSS px（任何整數 DPR 下都是整數裝置像素）。
 * 參數用文件座標（getBoundingClientRect + scroll）。
 */
export function pixelGridShift(pageLeft: number, pageTop: number): { x: number; y: number } {
  const frac = (v: number) => v - Math.floor(v);
  return { x: frac(pageLeft), y: frac(pageTop) };
}

export interface Flight {
  to: { left: number; top: number };
  distance: number;
  durationMs: number;
}

/**
 * 從生成位置飛向目標身體：箭頭到達目標的水平中心；高度若在目標上半身範圍內就水平飛，
 * 否則飛向上半身最近的一點。位移是 scale 的整數倍（整格），起點就是生成位置本身。
 * timedLead（sprite px）：箭圖比計時用的長度短多少；時間照箭尖多伸出這一段來算（見 PixelProjectileSpec.timedLead）。
 */
export function aimFlight(spawn: Box, movingLeft: boolean, target: BodyBox, scale: number, timedLead = 0): Flight {
  const tipX = movingLeft ? spawn.left : spawn.left + spawn.width;
  const midY = spawn.top + spawn.height / 2;
  const h = target.bottom - target.top;
  const aimY = Math.min(Math.max(midY, target.top + 0.2 * h), target.top + 0.6 * h);
  let dx = movingLeft ? tipX - target.centerX : target.centerX - tipX;
  const snap = (v: number) => Math.round(v / scale) * scale;
  const sx = snap(Math.max(dx, MIN_TRAVEL_PX));
  const sy = snap(aimY - midY);
  const distance = Math.hypot(sx, sy);
  return {
    to: { left: spawn.left + (movingLeft ? -sx : sx), top: spawn.top + sy },
    distance,
    durationMs: flightDurationMs(Math.hypot(snap(Math.max(dx - timedLead * scale, MIN_TRAVEL_PX)), sy)),
  };
}

/** 受傷擊退：[開始 ms, sprite px]，整格位移，最後回到 0 */
export const HURT_KNOCKBACK_STEPS: ReadonlyArray<readonly [number, number]> = [
  [0, 3],
  [90, 2],
  [170, 1],
  [250, 0],
];
/** 沒有受傷動畫時，受傷反應（待機第一格＋擊退）的長度 */
export const HURT_FALLBACK_MS = 300;

/** 預覽（選角卡片 / 確認畫面）：幾個動作疊起來的外框，腳底在 (footX, footY) */
export function unionBox(actions: PixelAction[], scale: number): { width: number; height: number; footX: number; footY: number } {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const a of actions) {
    minX = Math.min(minX, -a.anchor[0]);
    maxX = Math.max(maxX, a.cell[0] - a.anchor[0]);
    minY = Math.min(minY, -a.anchor[1]);
    maxY = Math.max(maxY, a.cell[1] - a.anchor[1]);
  }
  return {
    width: Math.ceil((maxX - minX) * scale),
    height: Math.ceil((maxY - minY) * scale),
    footX: Math.round(-minX * scale),
    footY: Math.round(-minY * scale),
  };
}

/**
 * 確認畫面的預覽框：高度和 unionBox 一樣，但角色站在框的正中間，不會因為攻擊往前伸得遠就被推到旁邊（伸出去的部分由
 * 外框切在畫面邊）。「正中間」＝待機格子的中心和腳底的平均：只看格子，武器拿得長的人（hacker、dragoon、
 * spellblade）身體會偏一邊；只看腳底，弓箭手又偏另一邊。全部角色同一個公式。寬度取偶數，中心才落在整數 px。
 */
export function showcaseBox(idle: PixelAction, attack: PixelAction, scale: number, flip: boolean) {
  const box = unionBox([idle, attack], scale);
  const width = 2 * Math.ceil(box.width / 2);
  const middle = ((idle.cell[0] / 2 - idle.anchor[0]) / 2) * scale;
  return { ...box, width, footX: Math.round(width / 2 + (flip ? middle : -middle)) };
}
