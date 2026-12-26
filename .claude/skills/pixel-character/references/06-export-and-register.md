# 06 匯出成品、登記角色、站位

管什麼：把 `sets/<slug>-px/` 打包成 `game-ready/<side>/<slug>/`，把新角色接進預覽和測試，站位和步幅。
什麼時候讀：`character.py report` 是 `checks: all passed` 之後。
做完會有：`game-ready/<side>/<slug>/`（每個動作一張圖＋`manifest.json`）、`npm run view` 選得到他、動圖、總覽更新。

## 1 匯出

```bash
cd $F
$PY tools/export.py <slug> --to $(mktemp -d)     # 先匯到別處看，game-ready/ 不動
$PY tools/export.py <slug>                       # 寫進 game-ready/<side>/<slug>/；最後一行列出還有哪個檔沒有他
$PY tools/reimport_check.py <slug>               # 設定檔重匯和 game-ready/ 一樣才印 SAME
```

它照設定檔組出參數，再呼叫 `tools/export_sprite.py`。要改參數就改 `specs/<slug>.json` 的 `game`（`style`、`ramp`、`slug`、`extraArgs`），不要手動下指令：下次重匯會跑掉。

## 2 參數（`game.extraArgs` 可以寫的）

完整列表：`$PY tools/export_sprite.py --help`。座標一律是 set 的 clean 畫布格（左上 0,0，照畫面方向），`FRAME` 從 0 起算。

| 參數 | 意義 |
|---|---|
| `--style ranged\|cast\|melee\|wave` | 攻擊方式。`wave`（刀氣）只能給敵人 |
| `--event NAME:MS` | 攻擊事件（`cast_start`、`hit`）不在 `motion.json` 或要移動時 |
| `--emitter FRAME:X,Y` | cast：那一張的杖尖／出手點，可重複；沒給的張用最近一張 |
| `--emitter-shift 前,上` | cast：把出手點整體移開（astronomer 用，讓星座在望遠鏡前面） |
| `--blade FRAME:X,Y` | melee：hit 前一張、hit、後一張的刀尖 → 刀光走那條弧。連打的玩家：`hit` 前每一拳的拳頭。玩家給了 `hit` 那張，就用它當 `tip`（打在哪裡、衝多遠都照它），不用最前面那一格；敵人不會。wave：hit 那張必填 |
| `--ramp` | 只寫進 manifest；真正的顏色看 `playerAttackFx.ts`／`enemyAttackFx.ts`。不收的新色階填 `arcane` 或 `steel` |
| `--walk-stride 格` | 走路一個循環腳在地上前進幾格。有 `walk` 卻沒給會警告，敵人走起來會滑 |
| `--projectile-png` ＋ `--projectile-at X,Y` | ranged：畫在圖裡的箭（放 `art/parts/`）。位置＝hit 前最後一張上箭圖的左上角。從滿弓那張切出箭：`tools/cut_projectile.py` |
| `--angled-arrow 張:尾X,尾Y:尖X,尖Y` | ranged：舉弓中斜著的箭換成設計的箭（archer 用） |
| `--no-arrow` | ranged：不找箭 |
| `--key '#00ff00'` | 綠底角色一定要加，否則清雜點會把顏色改錯（`report` 會自動帶） |
| `--rare-max`、`--near`、`--island-max`、`--contrast` | 清雜點門檻。不想清就 `--rare-max 0` |

### manifest.json

格式名稱是 `math-grid.pixel-sprite.v2`（只是名字；讀它的程式在 `src/pixel/manifest.ts`）。

| 欄位 | 意義 |
|---|---|
| `slug`、`side`、`facing`、`attackStyle` | 身分與攻擊方式 |
| `bodyHeightRows` | 母圖列數。決定敵人倍率、身體框 |
| `actions.idle／attack／hurt／move` | `image`（檔名）、`cell`（一格多大）、`columns`、`frames`、`durationsMs`、`anchor`（腳底中點）、`loop`、`events{name,atMs,frame}` |
| `walk.cellsPerCycle` | 走路步幅。有 `move` 就必須 >0 |
| `projectile` | ranged：`cellPos`（箭在弓上的位置）、各角度 |
| `cast` | `emitters`（每張一個發光點）、`ramp` |
| `melee` | `hitFrame`、`tip`、`reach`（腳底到刀尖前緣的格數）、`bladeTips` |
| `wave` | `hitFrame`、`tip`、`ramp` |

`idle`、`attack` 必有。cast 要有 `cast_start`、`hit` 兩個事件；melee、wave 要有 `hit`。缺了一載入就丟錯。

## 3 登記

**先匯出，再加列。** 先加列而沒有 manifest，測試和預覽一開就丟 `has no art`。

| 改哪裡 | 做什麼 | 忘了會怎樣 |
|---|---|---|
| `game-ready/names.json` | `"<slug>": ["中文", "English"]` | `gallery.py` 報錯 |
| 玩家：`src/playerDefs.ts` `PLAYER_TYPES` | 加 slug | 預覽選不到、測試不測他 |
| 敵人：`src/enemyDefs.ts` `ENEMY_STATS` | `{ kind: 'melee'｜'ranged', scene: '<場景>' }` | 同上 |
| `src/pixel/playerAttackFx.ts`／`enemyAttackFx.ts` | cast／melee 要有自己的一列（箭、刀氣不用）。近戰玩家要寫 `inFront: true` | 測試擋 |
| 敵人：`src/pixel/defeat.ts` `ENEMY_DEFEAT` | 擊倒特效種類與色階 | 測試擋 |
| 玩家：`preview/previews.ts` `FACES` | 臉的框（待機圖的 `x0,y0,x1,y1`） | 量臉的工具報錯 |
| `preview/face_measure.ts` `OWN_BOX` | 只有自動找臉失敗時。框＝眉毛列到嘴列，不含瀏海和鬍子；x1、y1 那一格不算在內 | `face_cover*.test.ts` 丟錯 |
| 敵人：`src/pixel/layout.ts` `LARGE_ENEMIES` | 大型敵人（玩家縮成 1.5 倍） | **沒人擋**，玩家和牠擠在一起 |
| 敵人：`src/pixel/layout.ts` `NARROW_STAGE_EXTRA_PX` | 窄舞台站不下才加；同時改 `attackStyle.test.ts` 的 `outside` | 測試擋 |
| 敵人：`src/pixel/attackStyle.test.ts` `tall`／`huge` | 顯示高度超過 144 px 的 1.1 倍才要 | 測試擋 |
| 敵人：`src/walk.ts` `REACH_EXTRA_PX` | `stage_hit.py` 印 `DOES NOT WALK` 時（ogre 用 7） | 沒人擋 |
| `05-attack-catalog.md` | 加一列：打法、攻擊的樣子、色階、檔名、擊倒 | 沒人擋，下一個人會做出很像的攻擊 |

然後：

```bash
npm run check                          # 型別＋全部測試
npm run view                           # 看攻擊、受傷、打倒，換幾個對手
$PY tools/film.py <slug>               # 動圖
$PY tools/gallery.py                   # 總覽
zsh tools/check_private.sh             # commit 前
```

`layout.ts`、`walk.ts` 只能 `import type`：`tools/` 的舞台工具用 node 直接載入它們（`walk.test.ts` 會擋）。

## 4 「格」和大小

一格＝母圖的一個像素。畫面上一格＝倍率個 CSS px。特效、箭、衝刺都以整格移動。

| 對象 | 倍率 | 出處 |
|---|---|---|
| 玩家 | 2 | `layout.ts` `PIXEL_SCALE` |
| 玩家對上 `LARGE_ENEMIES` | 1.5 | `PLAYER_SCALE_VS_LARGE` |
| 敵人 | 2 或 2.5，挑 `bodyHeightRows × 倍率` 最接近 144 的 | `enemyScaleOf` |

玩家母圖 80–86 列。新敵人母圖畫 72 列左右剛好是 144 px。騎士不高過最高的玩家，龍最多 1.25 倍。

## 5 站位和走路（近戰敵人）

```bash
$PY tools/stage_mock.py <slug> --hit strike       # 放進舞台看高度、寬度、中間剩多少
$PY tools/stage_hit.py <slug> --picture           # 走不走得到每位玩家、打在哪裡
$PY tools/walk_level.py <slug>                    # 走路時身體上下晃幾格
```

- `DOES NOT WALK … needs +N px`：牠要再往右站 N px 才走得到。先收窄走路圖的右邊；真的不行才在 `REACH_EXTRA_PX` 加一行。
- `largest stride` 裡最小的那個是步幅上限。影片的自然步幅在上限以內就照影片。
- 走過去的距離永遠是整數步，腳才不會滑。

## 6 用在自己的遊戲

- **只要圖**：拿 `game-ready/<side>/<slug>/`。照 `manifest.json` 的 `durationsMs` 換格，`anchor` 對齊地面，`events` 決定什麼時候扣血。任何引擎都能用。
- **連特效**：把 `src/` 一起拿走。特效沒有用到 DOM、React 或計時器：給它「現在幾 ms」，它回答每個像素。最短的完整例子是 `preview/viewer.ts`（載圖 → `setPixelSource` → 每格 `render(ms)` → 畫到 canvas），一次出手的每一步在 `preview/player_scene.ts`、`preview/stage_sim.ts`。
