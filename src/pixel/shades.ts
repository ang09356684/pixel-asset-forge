/**
 * 衝刺時留下的殘影（playerAttackFx.ts 有寫 `shades` 的近戰角色才有）：從角色自己的攻擊圖取外形，排在這一擊的時鐘上。
 * 圖還沒載入、讀不到像素、或這一擊幾乎沒有衝（被打斷後接著打）→ null，少了殘影，其他照舊。
 */
import { meleeOffsetAt, type MeleePlan } from './attackStyle';
import { fxInstance, type FxDrawable, type FxLayerFrame, type Ramp } from './fx/index';
import type { CellImage } from './fx/body';
import { shades, type Shade } from './fx/effects/player/shades';
import type { Box } from './layout';
import { frameIndexAt, type PixelAction } from './manifest';
import { readSpriteCell } from './spriteCell';

/** 殘影在衝刺路上的位置（0＝起點、1＝終點），舊的在前 */
const PLACES = [0.08, 0.52] as const;
/** 離終點不到這麼多格的不畫：會和他自己疊在一起，只剩一圈毛邊 */
const MIN_CELLS = 10;
/** 舊的從 hit 前這麼久開始散，兩個都在往回走之前散完 */
const FADE_BEFORE_HIT_MS = 120;
const GONE_BEFORE_RETURN_MS = 20;

export function startShades(o: {
  attack: PixelAction;
  plan: MeleePlan;
  /** 攻擊格子在原位時的框（舞台座標，CSS px） */
  home: Box;
  frame: FxLayerFrame;
  flip: boolean;
  startMs: number;
  ramp: Ramp;
  seed: number;
  /** 驗證工具沒有瀏覽器，自己讀圖 */
  read?: (action: PixelAction, frame: number, flip: boolean) => CellImage | null;
}): FxDrawable | null {
  const { attack, plan, home, frame, flip, startMs, ramp, seed, read = readSpriteCell } = o;
  const { scale, dashPx, dashInMs, hitMs, returnStartMs } = plan;
  const fromPx = meleeOffsetAt(plan, plan.dashFromMs ?? 0);
  const spotAt = (px: number) => ({ x: Math.round((home.left + px - frame.left) / scale), y: Math.round((home.top - frame.top) / scale) });
  const shownAt = (t: number) => frameIndexAt(attack.startsMs, attack.totalMs, Math.min(t, attack.totalMs - 1));
  const gone = returnStartMs - GONE_BEFORE_RETURN_MS;
  const cells = Array.from({ length: shownAt(gone) + 1 }, (_, i) => read(attack, i, flip));
  const pose = cells[shownAt(dashInMs)];
  if (!pose) return null;
  // 往後伸的刀在起點會被舞台左緣切掉：殘影最左邊的一格至少離舞台左緣一格
  const firstColumn = Array.from({ length: pose.width }, (_, x) => x).find((x) => pose.data.some((c, i) => c && i % pose.width === x)) ?? 0;
  const inside = Math.ceil((scale - home.left) / scale - firstColumn) * scale;
  const left: Shade[] = [];
  PLACES.forEach((k, i) => {
    const px = Math.max(inside, Math.round((fromPx + (dashPx - fromPx) * k) / scale) * scale);
    if (dashPx - px < MIN_CELLS * scale) return;
    // 他換到衝刺的姿勢、而且已經過了那裡才出現（還疊著的部分反正不畫）
    let from = attack.startsMs[shownAt(dashInMs)];
    while (from < dashInMs && meleeOffsetAt(plan, from) <= px) from += 4;
    const fade = i === 0 ? hitMs - FADE_BEFORE_HIT_MS : hitMs + 40;
    left.push({ cell: pose, at: spotAt(px), from, fade, gone: i === 0 ? hitMs + 60 : gone, young: i > 0 });
  });
  if (!left.length) return null;
  const self = (t: number) => {
    const cell = cells[shownAt(t)];
    const at = spotAt(meleeOffsetAt(plan, t));
    return cell && { cell, at, middle: at.x + Math.round(flip ? attack.cell[0] - attack.anchor[0] : attack.anchor[0]) };
  };
  return fxInstance(shades, { shades: left, self, dir: flip ? -1 : 1, ramp, seed }, startMs);
}
