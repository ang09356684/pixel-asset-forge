# pixel-asset-forge

做像素遊戲素材的工具，加上已經做好的成品。

| 素材 | 現有成品 | 怎麼做新的 |
|---|---|---|
| 角色：待機、攻擊、受傷、走路 | 25 位玩家、25 隻敵人 | [從一張圖做出新角色](#從一張圖做出新角色) |
| 特效：每個角色自己的攻擊、敵人被打倒 | 50 種攻擊、25 種擊倒 | [新增或修改攻擊動畫](#新增或修改攻擊動畫) |
| 戰鬥場景 | 6 個 | [`04-battle-scene.md`](.claude/skills/pixel-character/references/04-battle-scene.md) |

![全部角色](game-ready/overview.png)

| 忍者 | 女武神 | 深淵黑龍 | 岩石巨魔被打倒 |
|---|---|---|---|
| ![](effects/player/ninja-attack.webp) | ![](effects/player/valkyrie-attack.webp) | ![](effects/enemy/abyssal_dragon-attack.webp) | ![](effects/enemy/rock_troll-defeat.webp) |

每個角色的名字、動作、特效、動圖列在 [`game-ready/README.md`](game-ready/README.md)。

- [安裝](#安裝)
- [看成品、用在自己的遊戲](#看成品用在自己的遊戲)
- [從一張圖做出新角色](#從一張圖做出新角色)
- [新增或修改攻擊動畫](#新增或修改攻擊動畫)
- [資料夾](#資料夾) · [不在 git 裡的東西](#不在-git-裡的東西) · [commit 之前](#commit-之前)

## 安裝

需要 Python 3.12、Node 22.18 以上、git；要做會走路的敵人再加 `ffmpeg`。在 macOS 上做的，腳本用 `zsh` 跑。

```bash
zsh setup.sh        # 一次就好。最後要看到 ready 和 ready to change: 45 of 49
```

它會裝 Python 和 Node 的套件、下載讀格的核心 [agent-sprite-forge](https://github.com/0x0funky/agent-sprite-forge)（固定版本），再把每個角色的中間圖重做一次。之後覺得哪裡怪，先跑 `zsh tools/check_env.sh`，它會說缺什麼。

## 看成品、用在自己的遊戲

```bash
npm run view        # 開瀏覽器：選玩家、敵人、背景、速度，看攻擊、受擊、打倒
```

**只要圖**：拿 `game-ready/player/<角色>/` 或 `game-ready/enemy/<角色>/`。一個動作一張圖，格子由左到右、由上到下；`manifest.json` 寫了每格停幾毫秒、腳底在哪、哪一刻打中。任何遊戲引擎都能用。

**連特效一起用**（網頁遊戲）：特效是 `src/pixel/` 的 TypeScript，沒有用到 React 或 DOM。告訴它「現在是第幾毫秒」，它就算出每個像素。照著 [`preview/viewer.ts`](preview/viewer.ts) 做，不到 90 行：載入圖 → `setPixelSource` 告訴它像素在哪 → 每一格畫 `render(ms)`。

**只要動圖**：`effects/` 裡的 `.webp`。

## 從一張圖做出新角色

> 最省力的做法：用 Claude Code 打開這個 repo，說「照 `art/source/player/ranger` 的圖做一個新玩家，用弓」。`.claude/skills/pixel-character/` 會帶它走完下面每一步。下面是自己做、或想知道它在做什麼時看的。

一張圖要變成會攻擊的角色，經過這幾站：

```
來源圖 ─Flow→ 設定稿 ─Flow→ 像素母圖 ─┬─本機→ 待機、受傷
（你給的）    （定長相）   （一格一像素） ├─Flow→ 攻擊的幾張姿勢 ─本機→ 排成攻擊動作
                                        └─Flow→ 走路影片（只有近戰敵人）─本機→ 走路
                                                    ↓
                              打包 → 匯出到 game-ready/ → 寫攻擊特效 → 預覽
```

畫新圖用 Google Flow（要自己的 Google 帳號）：一個角色大約 8 次圖片請求，走路再加 1 支影片。其他都在自己的電腦上做。

下面用 `ranger` 當例子。指令都在 repo 的根目錄跑，先設 `PY=.venv/bin/python`。

### 1. 放圖、開設定檔

站姿的圖放在 `art/source/player/ranger/character/frame_01.png`（敵人是 `art/source/enemy/<名字>/idle/frame_01.png`）。然後抄一個最像的角色：

```bash
$PY -I tools/source_ref.py ranger                  # 附給 Flow 的圖：去掉透明邊、放大。圖上不要有特效和文字
$PY -I tools/new_spec.py huntress ranger           # 做法的設定檔 specs/ranger.json
cp art/specs/huntress.json art/specs/ranger.json   # 長相的描述，設定稿照這份畫
$PY tools/character.py check ranger                # 隨時可以跑：還缺什麼
```

- `art/specs/ranger.json`：改成這個角色的長相（英文），`identity_ref.path` 改成 `../refs/ranger-rest-ref.png`。
- `specs/ranger.json`：把 `TO BE WRITTEN` 的地方寫完（武器、每個姿勢在做什麼）。欄位說明在 [`specs/README.md`](specs/README.md)。
- 兩份的 `key`（去背用的底色）要同一色，選身上沒有的：洋紅、綠或藍。

沒有圖、只有想法：不用跑第一行，`new_spec.py` 後面加 `--no-picture --key green`，照 [`02b-no-old-picture.md`](.claude/skills/pixel-character/references/02b-no-old-picture.md) 寫描述。

抄哪一個：空手或丟東西 `ninja`、長杖 `summoner`、弓 `huntress`、槍 `sniper`、近戰 `assassin`；敵人近戰 `goblin_2`、施法 `fire_mage`、四隻腳 `chimera`。

### 2. 設定稿、像素母圖

兩個做法一樣，先 `design`、再 `master`：

```bash
$PY tools/character.py requests ranger design   # 備好附圖和提示詞，印出要傳哪張、貼哪段
#   → 到 Flow 貼上、送出、下載
$PY tools/character.py intake ranger            # 從「下載」資料夾收進來
#   → 看圖。可以用，就在 specs/ranger.json 的 design 寫 "take": 1
$PY tools/character.py build ranger design
```

母圖決定後面的一切。**放大看臉**，兩隻眼睛都要在；不好就用 `requests ranger master --again` 再出一張。通過後把錨點移到兩腳中間：`$PY -I tools/anchor_feet.py ranger`。

Flow 怎麼按、被擋怎麼辦、怎樣才算過：[`02-flow-images.md`](.claude/skills/pixel-character/references/02-flow-images.md)。

### 3. 待機和受傷（不用出圖）

抄 `requests/ninja-lean.json` 成 `requests/ranger-lean.json`，改成這個角色的高度，再：

```bash
$PY -I tools/lean_back.py requests/ranger-lean.json
$PY tools/character.py build ranger idle hurt
```

### 4. 攻擊的姿勢

一次攻擊通常只要 Flow 出 2–4 張姿勢，其他用母圖和本機修改補。

```bash
$PY tools/character.py requests ranger poses      # 送出、下載、intake，和第 2 步一樣
$PY tools/character.py build ranger takes         # 排成一張圖，每個姿勢選一張，寫 "take"
$PY tools/character.py build ranger attack --force
```

動作的節奏寫在設定檔的 `actions.attack`（見[下一節](#改節奏)）。會走路的敵人另外做 `clip:walk`。修手、修武器、走路：[`03-pixel-art.md`](.claude/skills/pixel-character/references/03-pixel-art.md)。

### 5. 打包、匯出

```bash
$PY tools/character.py build ranger
$PY tools/character.py report ranger      # 要是 checks: all passed
$PY tools/export.py ranger                # → game-ready/player/ranger/；最後一行列出還要在哪幾個檔加他
```

照它列的加：`game-ready/names.json` 的名字、`src/playerDefs.ts`（敵人是 `src/enemyDefs.ts`）、下一步的特效；敵人還有 `src/pixel/defeat.ts` 的擊倒方式。完整清單：[`06-export-and-register.md`](.claude/skills/pixel-character/references/06-export-and-register.md)。

### 6. 特效、預覽、收尾

寫這個角色的攻擊特效（[下一節](#換特效)），然後：

```bash
npm run check                       # 型別和全部測試
npm run view                        # 真的看一遍，換幾個對手
$PY tools/film.py ranger            # 動圖
$PY tools/gallery.py                # 總覽
```

## 新增或修改攻擊動畫

一次攻擊有三個部分，可以只改一個：

| 想改什麼 | 改哪裡 | 要不要 Flow |
|---|---|---|
| [特效](#換特效)：飛出去的東西、刀光、打中的樣子 | `src/pixel/fx/effects/`、`src/pixel/playerAttackFx.ts` | 不用 |
| [節奏](#改節奏)：哪一張停多久、什麼時候打中 | `specs/<角色>.json` 的 `actions.attack` | 不用 |
| [姿勢](#換姿勢)：身體怎麼動 | `specs/<角色>.json` 的 `poses` | 要，一張姿勢一次 |

### 換特效

特效是程式畫的，一個角色一種。先看[現在每個角色的攻擊](.claude/skills/pixel-character/references/05-attack-catalog.md)，不要做出很像的。

1. 新增 `src/pixel/fx/effects/player/<名字>.ts`（敵人放 `enemy/`）。從[可以直接複製的骨架](.claude/skills/pixel-character/references/05-attack-skeletons.md)開始：
   - 施法、丟東西、槍、特效箭：一個 `CastLook`，寫五段：`unfold`（蓄力）、`release`（出手）、`flight`（飛行）、`missile`（飛行物本身）、`impact`（打中）。
   - 近戰：`cut`（刀光）和 `blow`（打中）。
2. 接到角色上，寫在 `src/pixel/playerAttackFx.ts`（敵人是 `enemyAttackFx.ts`）：

   ```ts
   hacker:   { kind: 'cast', look: codeWindow, ramp: 'matrix' },
   valkyrie: { kind: 'melee', cut: axeFall, cutRamp: 'steel', blow: skyWings, blowRamp: 'thunder', onBody: true, lingers: true, inFront: true },
   ```

   顏色只能從 `src/pixel/fx/color.ts` 的 `RAMPS` 拿，要新的就在那裡加一組。
3. 開著 `npm run view` 邊改邊看，存檔就更新。
4. `npm run check`（約一分鐘；只測特效：`npx vitest run src/pixel/playerAttackFx.test.ts`），再 `$PY tools/film.py <角色>` 重錄動圖。

測試會擋：還沒打中就閃白光、和別人太像、蓋住臉、超出舞台。怎麼設計、每個數字的理由：[`05-attack-effects.md`](.claude/skills/pixel-character/references/05-attack-effects.md)。

敵人的擊倒特效在 `src/pixel/defeat.ts`，現成 10 種，選一種加一組顏色就好。

### 改節奏

`specs/<角色>.json` 的 `actions.attack.frames`：照順序寫哪個姿勢、停幾毫秒、那一刻發生什麼。

```json
{"pose": "master",  "ms": 60},
{"pose": "raise",   "ms": 160},
{"pose": "cast",    "ms": 380, "event": "custom:cast_start"},
{"pose": "release", "ms": 220, "event": "hit"},
{"pose": "master",  "ms": 90}
```

`cast_start` 是特效開始蓄力，`hit` 是出手（近戰就是打中）。改完：

```bash
$PY tools/character.py build <角色> attack --force     # 沒加 --force 會沿用舊的，檢查也照樣通過
$PY tools/export.py <角色>
```

### 換姿勢

1. 在 `specs/<角色>.json` 的 `poses` 改那個姿勢的 `motion`（英文，說身體和手怎麼動），或加一個新姿勢。蹲、跳、衝這種整個人換位置的加 `"how": "beside"`。
2. 出圖、收圖、選圖：

   ```bash
   $PY tools/character.py requests <角色> <姿勢>
   $PY tools/character.py intake <角色>
   $PY tools/character.py build <角色> takes            # 選好寫 "take"
   $PY tools/character.py build <角色> pose:<姿勢> attack --force
   $PY tools/export.py <角色>
   ```
3. 手的位置變了，特效出發的那一格（`emitter`，近戰是 `tip`）也要重點一次。

改現有的角色之前先跑過 `setup.sh`。`archer`、`goblin`、`goblin_archer`、`sorceress` 四個的動作有一部分從影片來，影片不在這裡，**不能重新產生動作**；成品和特效照樣可以用、可以改。

## 資料夾

| 資料夾 | 內容 |
|---|---|
| `game-ready/` | **成品**：每個角色的圖和 `manifest.json`、6 個場景（各四層）、名字、總覽 |
| `effects/` | 每次攻擊、擊倒的動圖（給人看的） |
| `src/` | 特效、站位、走路的程式 |
| `preview/` | 預覽頁、錄動圖、量特效的工具和測試 |
| `specs/` | 每個角色一份設定檔：長相、姿勢的描述、節奏 |
| `art/specs/`、`art/refs/` | 設定稿的描述、畫風參考圖 |
| `sprites/`、`sets/` | 逐格的像素圖、打包前的動作。`game-ready/` 從這裡產生 |
| `requests/` | 個別角色的修圖腳本（要寫新的就抄一支）、場景的設定 |
| `tools/` | 做圖的工具。主要是 `character.py`、`export.py`、`film.py`、`gallery.py` |
| `.claude/skills/pixel-character/` | 詳細的做法、標準、踩過的坑 |

畫新的戰鬥場景：[`04-battle-scene.md`](.claude/skills/pixel-character/references/04-battle-scene.md)。

## 不在 git 裡的東西

這些只在你的電腦上，`.gitignore` 預設全部擋掉：

| 資料夾 | 是什麼 | 要備份嗎 |
|---|---|---|
| `art/source/` | 你給的來源圖 | 要 |
| `art/inbox/`、`clips/` | 從 Flow 下載的原圖和影片 | **要，沒辦法再做一次** |
| `requests/<角色>.json` | 送出的紀錄和時間 | 做的時候才需要 |
| `frames/`、`art/pixel/`、`art/master/`、`upload/`、`characters/`、`review/`、`rejected/` | 中間圖、檢查圖、被換掉的舊版 | 不用。做完的角色可以整個刪掉 |

`frames/` 刪掉後跑 `zsh tools/prepare.sh` 就回來。

## commit 之前

`setup.sh` 會讓 git 在每次 commit 前自動跑 `zsh tools/check_private.sh`。它擋下信箱、家目錄路徑、帳號或專案網址、密碼、金鑰、點數紀錄，還有不是 GitHub noreply 的作者信箱。

想再擋自己的名字、公司名，把字寫在 repo 外面的檔案，一行一個：

```bash
git config forge.privateWords ~/.config/my-private-words.txt
```

push 之前跑一次 `zsh tools/check_private.sh --history`，看整個歷史。

別人的作品與授權：[`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)。
