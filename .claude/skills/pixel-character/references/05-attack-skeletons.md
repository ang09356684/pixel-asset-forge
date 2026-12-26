# 05 骨架：可以直接複製的最小程式

管什麼：施法、近戰、槍的最小特效，加上暫時的特效表和兩種量測的指令。
什麼時候讀：`05-attack-effects.md`〈4.1〉開始寫程式的時候。規則和標準在那一份，這裡只有程式。
開始前要有：圖或暫代圖（`05-attack-effects.md`〈3〉）。
做完會有：能編譯、能預覽、過得了合約測試的假特效，再換成自己的造型。

這幾段都編譯過；施法和近戰在玩家（往右）和敵人（往左）兩邊都過了合約測試。

目錄：1 暫時的特效表 · 2 施法 · 3 近戰和槍 · 4 量四個邊 · 5 全部敵人排一張

## 1 暫時的特效表

放在 `preview/zz_<slug>_tables.ts`。只在記憶體裡換掉那一列，不進 git。

```ts
import { ENEMY_ATTACK_FX } from '../src/pixel/enemyAttackFx';
import { PLAYER_ATTACK_FX, type PlayerAttackFx } from '../src/pixel/playerAttackFx';
import { demoKite } from '../src/pixel/fx/effects/player/demoKite';
import { demoBlow, demoCut } from '../src/pixel/fx/effects/player/demoStrike';

// 玩家、敵人各一種寫法；自己的角色只留一列
PLAYER_ATTACK_FX.hacker = { kind: 'cast', look: demoKite, ramp: 'arcane' };
ENEMY_ATTACK_FX.goblin_2 = { kind: 'melee', cut: demoCut, cutRamp: 'steel', blow: demoBlow, blowRamp: 'fire' };

// 第一關要比好幾種造型時：名字自己取，給 shapes 的 who= 用。跑合約測試前拿掉
const table = PLAYER_ATTACK_FX as Record<string, PlayerAttackFx>;
table.kite_a = { kind: 'cast', look: demoKite, ramp: 'frost' };
```

## 2 施法：`fx/effects/player/demoKite.ts`

敵人放 `fx/effects/enemy/`，寫法一樣。

```ts
/**
 * demo：一只菱形風箏。蓄力時框從上面的角往兩邊畫到下面的角 → 收成小菱形飛出去 → 打中時菱形張開、碎片往回彈。
 * 和誰分得開：（寫最像的那一位、差在哪）。
 * (site.x, site.y) 是圖上的哪一點：（手掌上方 2 格／槍口／杖頭……）
 */
import type { PixelTarget } from '../../buffer';
import { at, L, RAMPS } from '../../color';
import { inQuad, outCubic, seg } from '../../ease';
import { diamond } from '../../raster';
import { randRange } from '../../rng';
import type { Point } from '../../types';
import { charging, writing, FIGURE_DONE, type CastLook, type CastSite } from '../castLook';
import { flat, inked, trailPoint, whiteSmear } from '../enemy/brush';
import { HERO_FRACTION } from '../magicCircle';

const IMPACT_MS = 360; // 至少 200
const CHIP = RAMPS.frost; // 用到第二組色階就要寫進 otherRamps

/** 蓄力的圖形：畫到 drawn（0..1）為止 */
function kite(target: PixelTarget, s: CastSite, drawn: number, size = 1, white = false): void {
  const r = Math.round((s.radius - 2) * size);
  const last = Math.round(drawn * 2 * r);
  inked(target, at(s.ramp, L.dark), (b) => {
    for (let i = 0; i <= last; i++) {
      const w = r - Math.abs(i - r);
      for (const side of [-1, 1]) for (const thick of [0, 1]) b.put(s.x + side * Math.max(0, w - thick), s.y - r + i, at(s.ramp, white ? L.white : thick ? L.body : L.hot));
    }
  });
}

/** 飛行物，中心在 p */
function dart(target: PixelTarget, s: CastSite, p: Point, size = 1): void {
  inked(target, at(s.ramp, L.dark), (b) => diamond(b, p.x, p.y, Math.round(5 * size), (d) => at(s.ramp, d < 0.4 ? L.white : d < 0.8 ? L.hot : L.body)));
}

export const demoKite: CastLook = {
  name: 'demo-kite', // 每個角色不同
  impactMs: IMPACT_MS,
  otherRamps: [CHIP],

  // cast_start → hit。writing(…, 0, FIGURE_DONE)：在充能前剛好畫完；charge 為真才畫充能（飛行物在中心長出來）
  unfold(target, s, t, _motionMs, charge) {
    kite(target, s, writing(s.windowMs, t, 0, FIGURE_DONE));
    const c = charge ? charging(s.windowMs, t) : 0;
    if (c > 0) dart(target, s, s, 0.6 * c);
  },

  // hit 之後 96 ms，u 0..1：先整個圖形閃白，再收進中心
  release(target, s, u) {
    if (u < HERO_FRACTION) kite(target, s, 1, 1, true);
    else kite(target, s, 1, 1 - 0.8 * inQuad(seg(u, HERO_FRACTION, 1)));
    dart(target, s, s, 0.6 + 0.4 * u);
  },

  // 飛行：尾巴用 trailPoint 往回查，不要自己記位置
  flight(target, s, f, tf) {
    for (const back of [60, 40, 20]) {
      const q = trailPoint(f, tf, back);
      if (q) diamond(target, q.x, q.y, 4 - back / 20, at(s.ramp, L.body));
    }
    dart(target, s, trailPoint(f, tf, 0)!);
  },

  // 只有飛行物本身：出手的人死了，它在半空散掉時用
  missile(target, s, p) {
    dart(target, s, p);
  },

  // t 從打中那一格起算。前 30 ms 白色、蓋住飛行物最後的位置
  impact(target, s, p, velocity, t) {
    const r = Math.round(4 + 12 * outCubic(seg(t, 0, 160)));
    const gone = seg(t, 180, IMPACT_MS);
    inked(target, at(s.ramp, L.dark), (b) => diamond(b, p.x, p.y, r, (d) => (d > 0.8 + 0.2 * gone ? at(s.ramp, t < 120 ? L.hot : L.body) : 0)));
    for (let i = 0; i < 9; i++) {
      // 亂數只用 s.seed；往玩家那一側（−s.dir）散，最靠右的敵人離舞台右緣只有 24 格
      const u = seg(t, 20, randRange(220, IMPACT_MS, s.seed, 1, i));
      if (u <= 0 || u >= 1) continue;
      const x = p.x + s.dir * randRange(-22, 10, s.seed, 2, i) * outCubic(u);
      const y = p.y + randRange(-16, 6, s.seed, 3, i) * outCubic(u) + 14 * u * u;
      diamond(target, Math.round(x), Math.round(y), u < 0.6 ? 2 : 1, at(CHIP, u < 0.5 ? L.white : L.bright));
    }
    if (t < 30) whiteSmear(target, s.ramp, p, velocity, 5, (b, q) => dart(flat(b, at(s.ramp, L.white)), s, q, 1.2));
  },
};
```

常用的現成工具：
- `fx/raster.ts`：`disc`、`ring`、`annulus`、`line`、`capsule`、`arcBand`、`diamond`、`sparkle`、`stamp`、`dither`、`checker`
- `fx/effects/enemy/brush.ts`：`inked`（外框）、`facing`（翻面）、`crumbling`（碎掉）、`stroke`（粗細會變的筆劃）、`tongue`（火舌）、`crystal`、`burst`（放射的尖刺）、`glyph`（字元圖）、`dustPuff`、`flat`（全部變一色）、`whiteSmear`、`trailPoint`、`thread`
- `fx/ease.ts`：`seg(t, 開始, 結束)` 得到 0..1；`outCubic`、`inQuad`、`outBack`、`smoothstep`、`bump`

## 3 近戰和槍

近戰：`fx/effects/player/demoStrike.ts`。

```ts
/** demo：近戰的刀光 cut 和打擊 blow。刀光 60 ms 掃到（SLASH_CONTACT_MS），那一刻扣血，打擊從那一刻開始。 */
import type { PixelTarget } from '../../buffer';
import { at, fitRamp, L } from '../../color';
import { clamp01, outCubic, seg, smoothstep, wrapAngle } from '../../ease';
import { arcBand, diamond } from '../../raster';
import type { FxEffect } from '../../types';
import { inked } from '../enemy/brush';
import type { CutParams } from '../enemy/meleeCuts';
import type { BlowParams } from '../enemy/meleeHits';
import { SLASH_HOLD_MS, SLASH_SWEEP_MS } from '../slash';

const CUT_MS = 220;
export const demoCut: FxEffect<CutParams> = {
  name: 'demo-cut',
  durationMs: () => CUT_MS,
  draw(target: PixelTarget, t: number, p: CutParams) {
    if (t < 0 || t >= CUT_MS) return;
    const ramp = fitRamp(p.ramp);
    const span = p.dir > 0 ? wrapAngle(p.to - p.from) : -wrapAngle(p.from - p.to);
    const head = outCubic(seg(t, 0, SLASH_SWEEP_MS)); // 刀尖掃到哪裡
    const tail = smoothstep(seg(t, SLASH_SWEEP_MS + SLASH_HOLD_MS, CUT_MS)); // 尾巴停 70 ms 才追上來
    if (head - tail <= 0.02) return;
    inked(target, at(ramp, L.dark), (b) =>
      arcBand(b, {
        cx: p.centre.x + 0.5, cy: p.centre.y + 0.5, sy: p.sy ?? 0.8, rot: p.rot ?? 0,
        radius: p.radius + 1, from: p.from + span * tail, span: span * (head - tail),
        width: (v) => Math.max(1.05, 7 * Math.sin(Math.PI * clamp01(0.05 + 0.9 * v))),
        paint: (q) => at(ramp, q < 0.4 ? L.white : L.bright),
      }),
    );
  },
};

const BLOW_MS = 260;
export const demoBlow: FxEffect<BlowParams> = {
  name: 'demo-blow',
  durationMs: () => BLOW_MS,
  draw(target: PixelTarget, t: number, p: BlowParams) {
    if (t < 0 || t >= BLOW_MS) return;
    const ramp = fitRamp(p.ramp);
    const [x, y] = [Math.floor(p.at.x), Math.floor(p.at.y)];
    if (t < 30) return diamond(target, x, y, 9, at(ramp, L.white)); // 打中第一格：正中間一定是白的
    const r = Math.round(6 + 9 * outCubic(seg(t, 0, 180)));
    const gone = seg(t, 120, BLOW_MS);
    inked(target, at(ramp, L.dark), (b) => diamond(b, x, y, r, (d) => (d > 0.65 + 0.35 * gone ? at(ramp, t < 100 ? L.hot : L.body) : 0)));
  },
};
```

`demoBlow` 畫在刀尖正中間。給敵人用時會蓋住玩家的臉（`face_cover.test.ts` 會紅），自己的造型要往下畫或畫小。

槍：先把現成的 `fx/preview/plainGun.ts`（準星、火光、彈道、煙都有；`bullet`、`bolt`、`shell` 三種）接上去看時間對不對，再複製一份換成自己的樣子。

```ts
import { plainGun } from '../src/pixel/fx/preview/plainGun';
PLAYER_ATTACK_FX.sniper = { kind: 'cast', look: plainGun('bullet'), ramp: 'steel' }; // 只能放在暫時的特效表
```

`plainGun` 的 `bolt`、`shell` 後座是 3、4 格，正式的特效要改成 1 格。

## 4 量四個邊：`preview/edges.ts`

它和正式測試（`stage_edges.test.ts`、`stage_edges_enemy.test.ts`）共用 `stage_edges.ts`，只是取得更密：每 8 ms、30 個種子。

```bash
cd $F
npx vite-node preview/edges.ts -- <slug>                                        # 玩家或敵人，可以用逗號接好幾個
STANDIN=$F/review/<slug>/standin npx vite-node preview/edges.ts -- <slug>      # 還沒匯出的玩家
EDGE_LOG=1 npx vitest run preview/stage_edges                                      # 正式測試，全部角色，約 10 秒
```

一位一行，例如 `LOOK naga  left 12 (rogue, 335 px, 268 ms from the impact, seed 2)  right 0  above 0  bottom 0  hud 0`。有碎屑碰到邊時，後面多一欄 `right chips 11 (…)`。

- `ok`：大塊圖形四個邊都 ≤ 4，碎屑（`chips`，相連不到 13 格）左右 ≤ 12、下面 ≤ 22，`hud`（愛心、血條、TARGET、目標數字）是 0。`LOOK` 就是超過，怎麼處理看 `05-attack-effects.md`〈8〉。
- 括號裡是對手、舞台寬度、打中後幾 ms、種子。`LOOK` 時用同資料夾的 `preview/edge_picture.ts` 畫那一格來看（放大 3 倍，紅線是舞台的邊，線外是看不到的部分）：

  ```bash
  npx vite-node preview/edge_picture.ts -- $F/review/<slug>-fx/over naga:rogue:335:2:268:left    # 誰:對手:寬度:種子:ms:哪一邊
  ```

- 超出舞台、畫面上看不到的像素也算。
- 射箭的 archer、goblin_archer 不能量，箭是圖，不是特效。
- `HUD` 的框（`stage_edges.ts`）是在 390 和 360 寬的手機上量的，單位是縮小前的 px（舞台 468、432）。上方的版面改了要重量。

## 5 「出手前 20 ms」對全部敵人排一張

```bash
cd $F
D=$F/review/<slug>-fx/all
npx vite-node preview/preview_player.ts -- moments $D player=<slug> stage=307 cols=1 at=h-20 enemy=all
$PY -I - $D $F/review/<slug>-fx/all.png <<'E'
import sys
from pathlib import Path
from PIL import Image
ims = [Image.open(p).convert('RGB') for p in sorted(Path(sys.argv[1]).glob('*.png'))]
w, h = ims[0].size
sheet = Image.new('RGB', (w * 6, h * -(-len(ims) // 6)))
for i, im in enumerate(ims):
    sheet.paste(im, (i % 6 * w, i // 6 * h))
sheet.save(sys.argv[2])
E
```

2 秒，得到一排 6 隻的一張圖。每格左上角有敵人的名字。看：有沒有碰到身體、有沒有框住臉。
