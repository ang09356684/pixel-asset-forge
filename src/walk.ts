/**
 * 近戰敵人的走路計畫（純函式；useAdventure 用、測試也用）。
 *
 * 舊做法照 travelMs 等速平移，2 倍顯示時腳在地上滑。這裡改成：只有播走路動畫時才移動，而且每一步移動的
 * 距離就是素材量到的步伐（manifest walk.cellsPerCycle × 2 倍 ÷ 2；誤差 10% 以內）；其餘時間站著播待機。
 * 從現在的位置走到接觸點的總時間不變（＝這段距離照原本的平均速度要花的時間，出生時就是 travelMs），
 * 需要的步數平均排進這段時間：每一步前面等一段，最後一步剛好在時間到時踩到接觸點。
 *
 * 一步＝走路動畫半個循環（8 張的前 4 張或後 4 張），步與步之間左右腳交替（接著上一步的那一半播）。
 *
 * forge 的舞台工具用 node 直接載入這個檔和 pixel/layout.ts：兩個檔都只能 import type（walk.test.ts 會檢查）。
 */
import type { PixelCharacter } from './pixel/manifest';

export interface WalkStep {
  /** 從計畫開始算的毫秒 */
  startMs: number;
  durMs: number;
  /** 離接觸點還有多遠（CSS px）：這一步開始時／結束時 */
  fromPx: number;
  toPx: number;
  /** 這一步從走路動畫的哪個時間點開始播（前半 0、後半＝前 4 張的總長） */
  animOffsetMs: number;
  /** 0＝前半循環、1＝後半 */
  half: 0 | 1;
}

export interface WalkPlan {
  steps: WalkStep[];
  /** 最後一步結束（＝走到接觸點）的時間；沒有步時是 0 */
  totalMs: number;
  /** 起點要挪多少（CSS px；正＝往後退、負＝往前）才讓距離剛好是整數步：只在距離很短、平均分攤會超過 10% 時才用；
   * 呼叫端在擊退／出生這種瞬間換位置的時候套用，看不出來 */
  adjustPx: number;
  /** 一步的標準長度（CSS px）與實際每一步的長度 */
  stepPx: number;
}

/**
 * ★ 近戰敵人停下來出手的位置，比「hit 那一張刀尖剛好落在玩家身體水平中心」再遠多少（CSS px；2 的倍數＝整格）。
 * 0＝刀尖落在身體中心（敵人整隻疊在玩家身上）；加大＝站遠一點，刀尖落在玩家身體靠敵人的那一側（太大就打不到）。
 * 改這個數字，走路的距離、步數、每步位移會跟著重算（planWalk；每步仍在步伐的 10% 內、總時間仍是 travelMs；
 * 距離湊不成整數步時出生點會往前挪）。
 */
export const WALKER_CONTACT_GAP_PX = 16;

/**
 * 走路動畫播完一輪，敵人在畫面上走多遠（CSS px）：素材量到的步幅 × 畫出來的倍率；一步是一半。沒有走路動畫的是 0。
 * 停下的位置、走過來的每一步都用這一個。
 */
export function walkStridePx(c: Pick<PixelCharacter, 'walk'>, scale: number): number {
  return (c.walk?.cellsPerCycle ?? 0) * scale;
}

/** 近戰敵人接觸時腳底的 x（CSS px）：玩家身體中心＋hit 那一張刀尖伸出去的距離（1x 格 × scale）＋上面的間隔 */
export function walkerContactFootX(
  playerCenterX: number,
  reachCells: number,
  scale: number,
  gapPx: number = WALKER_CONTACT_GAP_PX,
): number {
  return playerCenterX + reachCells * scale + gapPx;
}

/**
 * 同上，但看得到舞台有多寬：離舞台右緣（footMaxX，敵人能站的最右邊）不到一步時，先縮小間隔（最多縮到 0）讓它走滿一步，
 * 腳才不會滑；縮了還是不到一步（320 寬的手機）就不走，站在右緣直接打。
 */
export function walkerContactWithin(playerCenterX: number, reachCells: number, scale: number, footMaxX: number, stepPx: number): number {
  const far = walkerContactFootX(playerCenterX, reachCells, scale);
  const near = walkerContactFootX(playerCenterX, reachCells, scale, 0);
  const x = Math.max(near, Math.min(far, footMaxX - stepPx));
  return footMaxX - x >= WALK_LAST_STEP_MIN * stepPx ? x : footMaxX;
}

/**
 * ★ 走不到玩家的組合，敵人最多再往右站幾 px（CSS px）。只有「貼著玩家打也不滿一步」的組合會用到，其他玩家、其他寬度的
 * 站位不變；用多少由 walkerFootMaxX 算，剛好讓牠走得滿九成的一步。上限之內還是不夠（320 寬的手機）就不挪，站在原地打。
 * ogre：7 px ＝ 360 寬對 necromancer 剛好要的量；待機時右臂切掉 3 px，走路時拳頭最多切掉 7 px（3 格半），看不出來。
 *
 * 新的大型敵人：匯出後跑 tools/stage_hit.py <slug>，印 DOES NOT WALK 時才在這裡加一行；
 * 數字先寫大一點，看 walkerFootMaxX 實際用了多少，再看實際大小的截圖決定上限。切得太明顯就不要加。
 */
const REACH_EXTRA_PX: Readonly<Record<string, number>> = { ogre: 7 };

/**
 * 對上這個玩家時，敵人腳底 x 的上限（CSS px）。footMaxX＝enemyFootMaxX（layout.ts，不看玩家的上限）；playerCenterX＝玩家身體中心。
 * 畫的位置和排走路都用它，兩邊要給同一個玩家位置。
 */
export function walkerFootMaxX(
  c: Pick<PixelCharacter, 'slug' | 'melee' | 'walk'>,
  scale: number,
  footMaxX: number,
  playerCenterX: number,
): number {
  const room = REACH_EXTRA_PX[c.slug] ?? 0;
  if (!room || !c.melee || !c.walk) return footMaxX;
  const stepPx = walkStridePx(c, scale) / 2;
  const near = walkerContactFootX(playerCenterX, c.melee.reach, scale, 0);
  if (footMaxX - near >= WALK_LAST_STEP_MIN * stepPx) return footMaxX;
  const need = Math.ceil(near + (1 - WALK_STRIDE_TOLERANCE) * stepPx);
  return need <= footMaxX + room ? need : footMaxX;
}

/** 一步最多比標準短／長多少（平均分攤時） */
export const WALK_STRIDE_TOLERANCE = 0.1;
/** 最後一步不夠整步時最多可以縮短多少 */
export const WALK_LAST_STEP_MIN = 0.85;

export function planWalk(
  distancePx: number,
  budgetMs: number,
  move: { durationsMs: readonly number[] },
  stridePxPerCycle: number,
  opts: { firstGapMinMs?: number; startHalf?: 0 | 1; maxBackPx?: number } = {},
): WalkPlan {
  const step0 = stridePxPerCycle / 2;
  // 沒有距離可走：站著等同樣的時間（不是 0，否則會一直攻擊）
  const empty: WalkPlan = { steps: [], totalMs: Math.max(0, budgetMs), adjustPx: 0, stepPx: step0 };
  if (!(distancePx > 0) || !(step0 > 0)) return empty;

  // 步數與每一步的長度
  let lengths: number[];
  let adjustPx = 0;
  const nRound = Math.max(1, Math.round(distancePx / step0));
  const even = distancePx / nRound;
  if (Math.abs(even / step0 - 1) <= WALK_STRIDE_TOLERANCE) {
    lengths = Array(nRound).fill(even);
  } else {
    const whole = Math.floor(distancePx / step0);
    const rest = distancePx - whole * step0;
    if (rest >= WALK_LAST_STEP_MIN * step0) {
      lengths = [...Array(whole).fill(step0), rest];
    } else {
      lengths = Array(nRound).fill(step0);
      adjustPx = nRound * step0 - distancePx;
      // 起點不能往後退（例如已經貼著舞台右緣）：改成少一步、往前挪
      if (adjustPx > (opts.maxBackPx ?? Infinity)) {
        if (whole >= 1) {
          lengths = Array(whole).fill(step0);
          adjustPx = whole * step0 - distancePx;
        } else {
          lengths = [distancePx];
          adjustPx = 0;
        }
      }
    }
  }

  // 每一步播走路動畫的哪一半、多久
  const half = Math.floor(move.durationsMs.length / 2);
  const halfMs = [move.durationsMs.slice(0, half), move.durationsMs.slice(half)].map((d) => d.reduce((a, b) => a + b, 0));
  let h: 0 | 1 = opts.startHalf ?? 0;
  const durs: { durMs: number; half: 0 | 1 }[] = lengths.map(() => {
    const out = { durMs: halfMs[h], half: h };
    h = h === 0 ? 1 : 0;
    return out;
  });
  const walkMs = durs.reduce((a, d) => a + d.durMs, 0);
  const idleMs = Math.max(0, budgetMs - walkMs);
  const n = lengths.length;
  // 第一步前至少停 firstGapMinMs（剛被擊退時受傷動畫在播，這時移動腳會滑）；時間不夠就晚一點到
  const firstMin = opts.firstGapMinMs ?? 0;
  let firstGap = idleMs / n;
  let otherGap = firstGap;
  if (firstGap < firstMin) {
    firstGap = firstMin;
    otherGap = n > 1 ? Math.max(0, idleMs - firstMin) / (n - 1) : 0;
  }

  const steps: WalkStep[] = [];
  let t = 0;
  let remaining = distancePx + adjustPx;
  lengths.forEach((len, i) => {
    t += i === 0 ? firstGap : otherGap;
    const { durMs, half: hh } = durs[i];
    const to = i === n - 1 ? 0 : Math.max(0, remaining - len);
    steps.push({ startMs: t, durMs, fromPx: remaining, toPx: to, animOffsetMs: hh ? halfMs[0] : 0, half: hh });
    remaining = to;
    t += durMs;
  });
  return { steps, totalMs: t, adjustPx, stepPx: step0 };
}

/** 計畫開始後 tMs：離接觸點多遠（CSS px）、是不是在走（第幾步） */
export function walkAt(plan: WalkPlan, tMs: number): { remainingPx: number; step: number | null } {
  if (plan.steps.length === 0) return { remainingPx: 0, step: null };
  for (let i = 0; i < plan.steps.length; i++) {
    const s = plan.steps[i];
    if (tMs < s.startMs) return { remainingPx: s.fromPx, step: null };
    if (tMs < s.startMs + s.durMs) {
      const u = (tMs - s.startMs) / s.durMs;
      return { remainingPx: s.fromPx + (s.toPx - s.fromPx) * u, step: i };
    }
  }
  return { remainingPx: plan.steps[plan.steps.length - 1].toPx, step: null };
}
