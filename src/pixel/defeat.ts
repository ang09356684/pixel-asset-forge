/**
 * 敵人被擊倒的特效：哪一隻用哪一種、怎麼從畫面上那一格接手。
 *
 * - 身體是敵人死掉那一刻畫在畫面上的那一格（同一張圖、同一格、同樣的鏡像與倍率、同一個位置），從 sprite 圖讀像素。
 * - 特效有自己的一層（格線、倍率、位置在開始時定下來），之後和場上的敵人無關：下一隻照原本的時間
 *   （ENEMY_DEATH_FADE_MS）出場，格線與倍率不同也不影響這一層；這一層排在新敵人後面。
 * - 身體在下一隻出場前就剝完／燒完／垮完（DEFEAT_BODY_MS），之後只剩飄走的碎片，不會有兩隻站在一起。
 * - 讀不到像素（圖還沒載入、沒有 canvas）→ startDefeat 回傳 null，照原本的淡出。
 */
import { ADVENTURE_CONFIG } from '../config';
import type { EnemyType } from '../enemyDefs';
import { spriteBody } from './fx/body';
import { RAMPS, type RampName } from './fx/color';
import { burn } from './fx/effects/burn';
import { collapse } from './fx/effects/collapse';
import { DEFEAT_HOLD_MS, type DefeatParams } from './fx/effects/defeatCommon';
import { disintegrate } from './fx/effects/disintegrate';
import { melt } from './fx/effects/melt';
import { sunder } from './fx/effects/sunder';
import { tumble } from './fx/effects/tumble';
import { unhorse } from './fx/effects/unhorse';
import { slump } from './fx/effects/slump';
import { quench } from './fx/effects/quench';
import { moult } from './fx/effects/moult';
import { alignedLayerOrigin, type FxLayerFrame } from './fx/geometry';
import { masked } from './fx/buffer';
import { outCubic, seg } from './fx/ease';
import { fxInstance, type FxDrawable, type FxEffect } from './fx/types';
import type { PixelAction } from './manifest';
import { readSpriteCell } from './spriteCell';

const DEFEAT_EFFECTS = { disintegrate, burn, collapse, melt, sunder, tumble, unhorse, slump, quench, moult } satisfies Record<string, FxEffect<DefeatParams>>;

export interface DefeatSpec {
  /** disintegrate：閃白，從頭往下剝離、往玩家的反方向飄走；burn：燒紅的邊從腳往上爬，剩灰與火星；
   *  collapse：裂成大塊往下垮，落地碎成石頭、揚起塵土（笨重的身體）；
   *  melt：從頭往下融掉、整個人塌成一灘（不切開）；
   *  sunder：三隻獸變成三色光影、先分開再各自飄散（chimera，羊和蛇的顏色固定，ramp 是獅子的）；
   *  tumble：關節發亮，圓石從頭往下一顆顆鬆脫、落地滾開（石頭做的身體）；
   *  unhorse：騎士散成骨頭和盾往下掉，馬從蹄往上化成黑煙，馬的紅眼最後熄；
   *  slump：整隻跪倒、趴下壓扁，硬毛炸開飛散，最後剩插在地上的刀和獠牙（笨重、有毛的身體）；
   *  quench：岩殼一片片剝落、半空就碎掉，留下整隻發光的縫，亮一下再熄（火在裡面的石頭身體）；
   *  moult：顏色從頭往下褪掉，剩一張空的蛇皮，收窄、癱下去，鱗片飄走（蛇） */
  kind: keyof typeof DEFEAT_EFFECTS;
  /** 碎片、火焰、塵土的色階（fx/color.ts 的 RAMPS） */
  ramp: RampName;
  /** disintegrate：早一點剝完、碎粒少一點。大隻的用，下一隻出場時才看不出原本的輪廓 */
  sparse?: boolean;
}

/** ★ 每隻敵人用哪一種，碎片顏色跟著角色。沒列的維持原本的淡出 */
export const ENEMY_DEFEAT: Partial<Record<EnemyType, DefeatSpec>> = {
  goblin: { kind: 'disintegrate', ramp: 'nature' },
  banshee: { kind: 'disintegrate', ramp: 'wail' },
  goblin_archer: { kind: 'disintegrate', ramp: 'nature' },
  skeleton_soldier_2: { kind: 'disintegrate', ramp: 'steel' },
  fire_mage: { kind: 'burn', ramp: 'fire' },
  undead_knight: { kind: 'disintegrate', ramp: 'steel' },
  dark_lord: { kind: 'disintegrate', ramp: 'blood' },
  death_knight: { kind: 'disintegrate', ramp: 'arcane' },
  dark_nun: { kind: 'disintegrate', ramp: 'arcane' },
  shaman: { kind: 'disintegrate', ramp: 'spirit' },
  frost_witch: { kind: 'disintegrate', ramp: 'frost' },
  lich: { kind: 'disintegrate', ramp: 'blood' },
  abyssal_dragon: { kind: 'burn', ramp: 'abyss' },
  ogre: { kind: 'collapse', ramp: 'earth' },
  goblin_2: { kind: 'disintegrate', ramp: 'rust' },
  skeleton_soldier_1: { kind: 'disintegrate', ramp: 'bone' },
  chimera: { kind: 'sunder', ramp: 'mane' },
  zombie: { kind: 'melt', ramp: 'rot' },
  werewolf: { kind: 'disintegrate', ramp: 'moon', sparse: true },
  naga: { kind: 'moult', ramp: 'naga' },
  hellhound: { kind: 'quench', ramp: 'fire' },
  skeleton_knight: { kind: 'unhorse', ramp: 'thorn' },
  boar: { kind: 'slump', ramp: 'bristle' },
  rock_troll: { kind: 'tumble', ramp: 'boulder' },
  tide_captain: { kind: 'disintegrate', ramp: 'tide' },
};

/** 身體最晚在這時候剝完／燒完／垮完：比下一隻出場早一點（計時器與畫面差一格也不會重疊） */
export const DEFEAT_BODY_MS = ADVENTURE_CONFIG.ENEMY_DEATH_FADE_MS - 20;

/** 被一刀劃開的身體（seam）：線兩側各空出幾格。第一格還是 sprite 原樣，身體散完之後縫就不用留 */
const GAP = 7;
const gapAt = (t: number): number => GAP * outCubic(seg(t, DEFEAT_HOLD_MS, 170)) * (1 - seg(t, DEFEAT_BODY_MS, DEFEAT_BODY_MS + 120));
function openedAlong(fx: FxDrawable, startMs: number, near: (x: number, y: number) => number): FxDrawable {
  return {
    ...fx,
    draw(buf, nowMs) {
      const gap = gapAt(nowMs - startMs);
      fx.draw(gap > 0 ? masked(buf, (x, y) => near(x, y) >= gap) : buf, nowMs);
    },
  };
}

/** A sprite as it is drawn right now: which cell, how large, where its top left corner is on the stage (CSS px). */
export interface SpritePose {
  action: PixelAction;
  frame: number;
  flip: boolean;
  scale: number;
  left: number;
  top: number;
}

export interface DefeatShow {
  id: string;
  enemyId: number;
  /** 特效層的位置與倍率（舞台座標，CSS px）；開始後不再改 */
  frame: FxLayerFrame;
  /** 特效層大小（sprite px） */
  width: number;
  height: number;
  instances: readonly FxDrawable[];
}

export function startDefeat(o: {
  spec: DefeatSpec;
  enemyId: number;
  /** 敵人此刻畫在畫面上的那一格 */
  pose: SpritePose;
  stageW: number;
  stageH: number;
  /** 碎片往哪邊飄（玩家的反方向）：1＝右、−1＝左 */
  dir: 1 | -1;
  /** performance.now()，和特效層同一個時鐘 */
  startMs: number;
  /** 打倒他的那一刀留下的線（舞台座標 CSS px → 離線幾格）：身體先從這裡裂開，再照自己的方式散 */
  seam?: (cssX: number, cssY: number) => number;
}): DefeatShow | null {
  const { pose, stageW, stageH } = o;
  const { scale } = pose;
  const cell = readSpriteCell(pose.action, pose.frame, pose.flip);
  if (!cell) return null;
  // 這一層蓋住整個舞台，格線對齊那一格；那一格有伸出舞台的部分也要畫得到（第一格要和 sprite 一樣）
  const origin = alignedLayerOrigin(pose.left, pose.top, scale, Math.min(0, pose.left), Math.min(0, pose.top));
  const toLayer = (css: number, from: number) => (css - from) / scale;
  const at = { x: Math.round(toLayer(pose.left, origin.left)), y: Math.round(toLayer(pose.top, origin.top)) };
  const body = spriteBody(cell, at);
  if (!body) return null;
  // 碎片只畫在舞台裡面（整格都在裡面才畫）：不碰舞台上緣外的愛心、血條、目標數字
  const bounds = {
    x0: Math.ceil(toLayer(0, origin.left)),
    y0: Math.ceil(toLayer(0, origin.top)),
    x1: Math.floor(toLayer(stageW, origin.left)),
    y1: Math.floor(toLayer(stageH, origin.top)),
  };
  const effect: FxEffect<DefeatParams> = DEFEAT_EFFECTS[o.spec.kind];
  const params: DefeatParams = { body, dir: o.dir, bodyMs: DEFEAT_BODY_MS, bounds, ramp: RAMPS[o.spec.ramp], sparse: o.spec.sparse, seed: o.enemyId };
  const id = `defeat-${o.enemyId}`;
  const { seam } = o;
  const fall = fxInstance(effect, params, o.startMs, id);
  return {
    id,
    enemyId: o.enemyId,
    frame: { ...origin, scale },
    width: Math.max(bounds.x1, at.x + cell.width),
    height: Math.max(bounds.y1, at.y + cell.height),
    instances: [seam ? openedAlong(fall, o.startMs, (x, y) => seam(origin.left + (x + 0.5) * scale, origin.top + (y + 0.5) * scale)) : fall],
  };
}
