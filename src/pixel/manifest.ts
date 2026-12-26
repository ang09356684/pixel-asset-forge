/**
 * v2 像素角色（agent-sprite-forge → tools/export_sprite.py）的 manifest 型別與時間軸工具。
 *
 * 每個角色一個資料夾 game-ready/<side>/<slug>/：
 *   <action>.png   每個動作一張 atlas（格子大小固定、左到右、上到下）
 *   projectile.png 飛行物（弓箭手＝畫進滿弓那幾格的同一支箭）
 *   manifest.json  格子大小、欄數、每格毫秒、腳底錨點、loop、事件（hit = 放箭那一格）
 *
 * 所有座標單位都是「sprite 像素」（1x 圖的一格）；遊戲以整數倍 scale 放大。
 */

import { RAMPS, type RampName } from './fx/color';

export type PixelActionName = 'idle' | 'move' | 'attack' | 'hurt';
export type Facing = 'left' | 'right';

export interface PixelEvent {
  name: string;
  atMs: number;
  /** 含有 atMs 的那一格（0-based）：事件在這格第一次顯示時觸發 */
  frame: number;
}

export interface PixelAction {
  url: string;
  /** [w, h] sprite px */
  cell: [number, number];
  columns: number;
  frames: number;
  durationsMs: number[];
  /** 每格的開始時間（ms），starts[0] = 0 */
  startsMs: number[];
  totalMs: number;
  /** 腳底中點（地面線上），相對於格子左上角，sprite px */
  anchor: [number, number];
  loop: boolean;
  events: PixelEvent[];
}

export interface PixelProjectileSpec {
  image: PixelAction;
  /** 飛行物左上角在「攻擊動作格子」中的位置（sprite px），= 最後一張滿弓圖裡那支箭的位置 */
  cellPos: [number, number];
  /** 生成飛行物的事件名稱（hit） */
  event: string;
  /** 畫著箭的最後一格（放箭前一格）與放箭那一格 */
  fromFrame: number;
  releaseFrame: number;
  /** 拖尾顏色（從角色自己的調色盤取） */
  trailColours: string[];
  /** 飛行時間多算的長度（sprite px）：圖比原本那支箭短時，時間照原本的長度算，命中時刻不變 */
  timedLead: number;
  /** 同一支箭預先轉好的角度（RotSprite），飛行時沿弧線換角度；0 度就是 image 本身 */
  rotations: PixelRotations | null;
}

export interface PixelRotations {
  /** atlas（每格一個角度，左上對齊） */
  image: PixelAction;
  /** 正值 = 箭頭朝下（以朝右的箭為準） */
  degrees: number[];
  /** 每個角度箭頭尖端 / 箭尾末端在格子裡的位置（sprite px，連續座標） */
  tips: [number, number][];
  tails: [number, number][];
}

/**
 * 攻擊方式（匯入時用 --style 決定，寫進 manifest；程式不看角色名字）：
 *   ranged  hit 事件放出飛行物（箭），飛到才命中
 *   cast    cast_start 事件展開魔法陣（跟著逐格杖尖），hit 事件放出光球，光球到達才命中；沒有飛行物圖
 *   melee   衝到敵人面前，hit 事件那一格命中（斬擊弧＋打擊火花），打完回原位；沒有飛行物
 *   wave    站在原地揮刀，hit 事件從刀尖放出一道刀氣（新月），刀氣到達才命中；沒有飛行物圖。目前只有敵人能用
 */
export type AttackStyle = 'ranged' | 'cast' | 'melee' | 'wave';
export const ATTACK_STYLES: readonly AttackStyle[] = ['ranged', 'cast', 'melee', 'wave'];

export interface PixelCastSpec {
  /** 攻擊動作每一格的發射點（杖尖）：攻擊格子（裁切後）裡的格子座標 [x, y]，照 manifest 的 facing 畫的方向 */
  emitters: [number, number][];
  /** 魔法陣、光球、命中的色階（fx/color.ts 的 RAMPS；匯入時 --ramp，省略＝arcane） */
  ramp: RampName;
}

export interface PixelMeleeSpec {
  /** hit 那一格最前端的格子（劍尖）：攻擊格子裡的格子座標，照 facing 的方向 */
  tip: [number, number];
  /** 劍尖在腳底錨點前方幾 sprite px（往面向的方向量） */
  reach: number;
  /**
   * 斬擊弧經過的三個刀尖（hit 前一張、hit、hit 後一張；攻擊格子裡的格子座標，照 facing 的方向）。
   * 匯入時 --blade 給了才有；沒有時斬擊弧以肩膀為軸、從劍尖往回 reach 畫（attackStyle.ts 的 slashGeometry）
   */
  arc: { from: [number, number]; hit: [number, number]; to: [number, number] } | null;
  /** 匯入時每一張 --blade 給的點（鍵＝第幾張，從 0 數）；連打的前幾下落在哪裡由它決定（attackStyle.ts 的 tipsBeforeHit） */
  tips?: Record<string, [number, number]>;
}

export interface PixelWaveSpec {
  /** hit 那一格的刀尖（刀氣從這裡出發）：攻擊格子裡的格子座標，照 facing 的方向；匯入時 --blade */
  tip: [number, number];
  /** 刀氣與命中火花的色階（匯入時 --ramp） */
  ramp: RampName;
}

export interface PixelWalkSpec {
  /** 走路動作一個循環腳在地上移動幾個 1x 格（遊戲照這個量移動，腳不滑） */
  cellsPerCycle: number;
}

export interface PixelCharacter {
  slug: string;
  side: 'player' | 'enemy';
  /** 圖本身朝哪邊 */
  facing: Facing;
  /** 身高（1x 母圖的列數） */
  bodyHeightRows: number;
  actions: {
    idle: PixelAction;
    attack: PixelAction;
    move?: PixelAction;
    hurt?: PixelAction;
  };
  projectile: PixelProjectileSpec | null;
  attackStyle: AttackStyle;
  /** attackStyle 'cast' 才有 */
  cast: PixelCastSpec | null;
  /** attackStyle 'melee' 才有 */
  melee: PixelMeleeSpec | null;
  /** attackStyle 'wave' 才有 */
  wave: PixelWaveSpec | null;
  /** 有走路動作（move）才有 */
  walk: PixelWalkSpec | null;
}

// ─── raw manifest（JSON 檔的形狀） ─────────────────────────
export interface RawPixelAction {
  image: string;
  cell: [number, number];
  columns: number;
  frames: number;
  durationsMs: number[];
  anchor: [number, number];
  loop: boolean;
  events: { name: string; atMs: number; frame?: number }[];
}

export interface RawPixelManifest {
  schema: string;
  slug: string;
  side: 'player' | 'enemy';
  facing: Facing;
  bodyHeightRows: number;
  actions: Partial<Record<PixelActionName, RawPixelAction>>;
  projectile: null | {
    image: string;
    cell: [number, number];
    columns: number;
    frames: number;
    durationsMs: number[];
    loop: boolean;
    spawn: { event: string; fromFrame: number; releaseFrame: number; cellPos: [number, number] };
    trailColours: string[];
    timedLength?: number;
    rotations?: {
      image: string;
      cell: [number, number];
      columns: number;
      frames: number;
      degrees: number[];
      tips: [number, number][];
      tails: [number, number][];
    };
  };
  /** 省略 = 'ranged'（第三輪之前匯入的 manifest） */
  attackStyle?: AttackStyle;
  cast?: { emitters: [number, number][]; ramp?: string };
  melee?: { tip: [number, number]; reach: number; hitFrame?: number; bladeTips?: Record<string, [number, number]> };
  wave?: { tip: [number, number]; ramp: string; hitFrame?: number };
  walk?: { cellsPerCycle: number };
}

export const PIXEL_SCHEMA = 'math-grid.pixel-sprite.v2';

function startsOf(durations: number[]): number[] {
  const out: number[] = [];
  let t = 0;
  for (const d of durations) {
    out.push(t);
    t += d;
  }
  return out;
}

/** 含有 tMs 的格子（0-based）；超過總長時停在最後一格 */
export function frameIndexAt(startsMs: number[], totalMs: number, tMs: number): number {
  if (tMs >= totalMs) return startsMs.length - 1;
  let i = 0;
  while (i + 1 < startsMs.length && startsMs[i + 1] <= tMs) i++;
  return i;
}

export function buildAction(raw: RawPixelAction, url: string): PixelAction {
  if (raw.durationsMs.length !== raw.frames) {
    throw new Error(`pixel action ${raw.image}: ${raw.frames} frames but ${raw.durationsMs.length} durations`);
  }
  const startsMs = startsOf(raw.durationsMs);
  const totalMs = raw.durationsMs.reduce((a, b) => a + b, 0);
  return {
    url,
    cell: raw.cell,
    columns: raw.columns,
    frames: raw.frames,
    durationsMs: raw.durationsMs,
    startsMs,
    totalMs,
    anchor: raw.anchor,
    loop: raw.loop,
    events: raw.events.map((e) => ({
      name: e.name,
      atMs: e.atMs,
      frame: e.frame ?? frameIndexAt(startsMs, totalMs, e.atMs),
    })),
  };
}

/** raw manifest + 圖檔 URL 對照 → runtime 角色資料 */
export function buildPixelCharacter(
  raw: RawPixelManifest,
  urlOf: (file: string) => string | undefined,
): PixelCharacter {
  if (raw.schema !== PIXEL_SCHEMA) {
    throw new Error(`pixel manifest ${raw.slug}: schema ${raw.schema} is not ${PIXEL_SCHEMA}`);
  }
  const action = (name: PixelActionName): PixelAction | undefined => {
    const a = raw.actions[name];
    if (!a) return undefined;
    const url = urlOf(a.image);
    if (!url) throw new Error(`pixel manifest ${raw.slug}: missing image ${a.image}`);
    return buildAction(a, url);
  };
  const idle = action('idle');
  const attack = action('attack');
  if (!idle || !attack) throw new Error(`pixel manifest ${raw.slug}: needs idle and attack`);
  let projectile: PixelProjectileSpec | null = null;
  if (raw.projectile) {
    const p = raw.projectile;
    const url = urlOf(p.image);
    if (!url) throw new Error(`pixel manifest ${raw.slug}: missing image ${p.image}`);
    let rotations: PixelRotations | null = null;
    if (p.rotations) {
      const r = p.rotations;
      const rurl = urlOf(r.image);
      if (!rurl) throw new Error(`pixel manifest ${raw.slug}: missing image ${r.image}`);
      if (r.degrees.length !== r.frames || r.tips.length !== r.frames || r.tails.length !== r.frames) {
        throw new Error(`pixel manifest ${raw.slug}: rotations need one degree / tip / tail per frame`);
      }
      rotations = {
        image: buildAction(
          { image: r.image, cell: r.cell, columns: r.columns, frames: r.frames,
            durationsMs: r.degrees.map(() => 1), anchor: [0, 0], loop: false, events: [] },
          rurl,
        ),
        degrees: r.degrees,
        tips: r.tips,
        tails: r.tails,
      };
    }
    projectile = {
      rotations,
      image: buildAction(
        { image: p.image, cell: p.cell, columns: p.columns, frames: p.frames, durationsMs: p.durationsMs,
          anchor: [0, 0], loop: p.loop, events: [] },
        url,
      ),
      cellPos: p.spawn.cellPos,
      event: p.spawn.event,
      fromFrame: p.spawn.fromFrame,
      releaseFrame: p.spawn.releaseFrame,
      trailColours: p.trailColours,
      timedLead: p.timedLength ? p.timedLength - p.cell[0] : 0,
    };
  }
  const attackStyle = raw.attackStyle ?? 'ranged';
  if (!ATTACK_STYLES.includes(attackStyle)) {
    throw new Error(`pixel manifest ${raw.slug}: unknown attackStyle ${attackStyle}`);
  }
  const hasEvent = (name: string) => attack.events.some((e) => e.name === name);
  let cast: PixelCastSpec | null = null;
  let melee: PixelMeleeSpec | null = null;
  let wave: PixelWaveSpec | null = null;
  if (attackStyle === 'cast') {
    const castAt = attack.events.find((e) => e.name === 'cast_start');
    const hitAt = attack.events.find((e) => e.name === 'hit');
    if (!castAt || !hitAt || hitAt.atMs < castAt.atMs) {
      throw new Error(`pixel manifest ${raw.slug}: a cast attack needs cast_start and then hit`);
    }
    if (!raw.cast || raw.cast.emitters.length !== attack.frames) {
      throw new Error(`pixel manifest ${raw.slug}: a cast attack needs one emitter per attack frame`);
    }
    const ramp = raw.cast.ramp ?? 'arcane';
    if (!(ramp in RAMPS)) throw new Error(`pixel manifest ${raw.slug}: unknown cast ramp ${ramp}`);
    cast = { emitters: raw.cast.emitters, ramp: ramp as RampName };
  } else if (attackStyle === 'melee') {
    if (!hasEvent('hit')) throw new Error(`pixel manifest ${raw.slug}: a melee attack needs a hit event`);
    if (!raw.melee) throw new Error(`pixel manifest ${raw.slug}: a melee attack needs melee.tip and melee.reach`);
    const hitFrame = attack.events.find((e) => e.name === 'hit')!.frame;
    const tips = raw.melee.bladeTips ?? {};
    const [a, b, c] = [tips[hitFrame - 1], tips[hitFrame], tips[hitFrame + 1]];
    melee = { tip: raw.melee.tip, reach: raw.melee.reach, arc: a && b && c ? { from: a, hit: b, to: c } : null, ...(raw.melee.bladeTips && { tips }) };
  } else if (attackStyle === 'wave') {
    // 玩家那一側沒有接刀氣，先擋下來
    if (raw.side !== 'enemy') throw new Error(`pixel manifest ${raw.slug}: attackStyle wave is only wired for enemies`);
    if (!hasEvent('hit')) throw new Error(`pixel manifest ${raw.slug}: a wave attack needs a hit event`);
    if (!raw.wave) throw new Error(`pixel manifest ${raw.slug}: a wave attack needs wave.tip and wave.ramp`);
    const { tip, ramp, hitFrame } = raw.wave;
    const [w, h] = attack.cell;
    if (!(tip[0] >= 0 && tip[0] < w && tip[1] >= 0 && tip[1] < h)) {
      throw new Error(`pixel manifest ${raw.slug}: wave.tip ${tip} is outside the ${w}x${h} attack cell`);
    }
    const shown = attack.events.find((e) => e.name === 'hit')!.frame;
    if (hitFrame !== undefined && hitFrame !== shown) {
      throw new Error(`pixel manifest ${raw.slug}: wave.tip was read from drawing ${hitFrame} but hit is drawing ${shown}`);
    }
    if (!(ramp in RAMPS)) throw new Error(`pixel manifest ${raw.slug}: unknown wave ramp ${ramp}`);
    wave = { tip, ramp: ramp as RampName };
  }
  const move = action('move');
  if (move && !(raw.walk && raw.walk.cellsPerCycle > 0)) {
    throw new Error(`pixel manifest ${raw.slug}: a move (walk) action needs walk.cellsPerCycle (import --walk-stride)`);
  }
  return {
    slug: raw.slug,
    side: raw.side,
    facing: raw.facing,
    bodyHeightRows: raw.bodyHeightRows,
    actions: { idle, attack, move, hurt: action('hurt') },
    projectile: attackStyle === 'ranged' ? projectile : null,
    attackStyle,
    cast,
    melee,
    wave,
    walk: move && raw.walk ? { cellsPerCycle: raw.walk.cellsPerCycle } : null,
  };
}

/** 受傷反應要停在哪一格：有受傷動畫時取最久的那格（後仰最大的姿勢），沒有時用待機第一格 */
export function hurtPeakFrame(action: PixelAction): number {
  let best = 0;
  action.durationsMs.forEach((d, i) => {
    if (d > action.durationsMs[best]) best = i;
  });
  return best;
}

export function allPixelImageUrls(c: PixelCharacter): string[] {
  const urls = Object.values(c.actions)
    .filter((a): a is PixelAction => !!a)
    .map((a) => a.url);
  if (c.projectile) urls.push(c.projectile.image.url);
  if (c.projectile?.rotations) urls.push(c.projectile.rotations.image.url);
  return urls;
}
