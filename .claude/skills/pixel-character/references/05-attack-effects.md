# 05 攻擊方式與特效

管什麼：決定一個角色怎麼打，把攻擊特效從剪影做到完成（蓄力、出手、飛行、打中、刀光、擊倒）。
什麼時候讀：寫姿勢提示詞之前先讀〈1 選攻擊方式〉；開始畫特效時讀全部。
開始前要有：角色的攻擊動作和飛行物的想法；`specs/<slug>.json`；母圖或暫代圖。攻擊姿勢圖還沒有也能開始。
做完會有：`fx/effects/player/<名稱>.ts`（敵人在 `enemy/`）、特效表的一列、三張通過的預覽圖。

另外兩份，用到才讀：
- `05-attack-skeletons.md`：可以直接複製的最小程式（施法、近戰、槍、暫時的特效表、量四個邊的指令）。寫程式時讀。
- `05-attack-catalog.md`：現有每位玩家、每隻敵人的攻擊，一行一個。想新造型之前讀，避免重複。

目錄：1 選攻擊方式 · 2 攻擊物件由誰畫 · 3 準備 · 4 三道關卡 · 5 寫程式 · 6 擊倒 · 7 檢查指令 · 8 標準總表 · 9 坑 · 10 待辦

文中路徑沒寫開頭的，都在 `src/pixel/` 底下。03 是 `03-pixel-art.md`，06 是 `06-export-and-register.md`。指令都在 repo 的根目錄跑（`cd $F`）。「格」是圖上的一個像素（見 06〈4〉）。

## 1 選攻擊方式

先看來源圖：手上拿什麼、打的時候什麼東西飛出去。拿近戰武器的走過去打，不要從遠處放東西。
選好後寫一句「和現有的誰最像、差在哪」，差不出來就換一個。

### 1.1 玩家

毫秒是每張圖停多久；`cast_start`、`hit` 是從頭算的時刻。座標怎麼寫進設定檔見 `03` §5.2，匯出參數見 06〈2〉。

| 打法 | 姿勢與毫秒 | 事件 | 要給的座標 | 程式要做的 | 範例 |
|---|---|---|---|---|---|
| 施法 | 站 60、舉起 160、停住 380、出手 160、收回 100、站 90 ＝ 950 | `cast_start` 220、`hit` 600 | 停住、出手各一個 `emitter`：法術出現的那一格 | 一個 `CastLook` | `sunrise.ts`（priestess）、`soulFire.ts` |
| 施法，光的尾巴離手慢 | 同上，出手改 220 ＝ 1010 | 同上 | 同上 | 同上 | `foldingRule.ts`（scholar） |
| 投擲，手上看得到東西 | 站 60、舉起 160、停住 380、出手 160、空手 360、拿出下一個 60、站 40 ＝ 1220 | 同上 | 同上，點在東西的中心 | 同上 | `boilingFlask.ts`（alchemist） |
| 投擲，圖上一直空手 | 同「出手 220」＝ 1010 | 同上 | 同上，點在手指前面 | 同上 | `shadowClones.ts`（ninja） |
| 投擲，打中後再扯回來 | 蓄力三張 100、120、160（`cast_start` 220）、70、90，揮出 60 ＋ 50（同一隻手）、放開 90、停住 260、扯 110、170、60、站 80 ＝ 1420 | `cast_start` 220、`hit` 600、`custom:yank` 1000 | 蓄力、揮出各點那張的手；`hit` 那格寫**下一張**的指尖，因為刀從那裡飛走 | 同上，讀 `fell`、`moved`；表裡加 `lingers` | `cutpurse.ts`（rogue） |
| 近戰 | 40、120、蓄力 200、揮到 120、收勢 160、站 100 ＝ 740 | `hit` 360 | `hit` 那張的刀尖 `tip` | 刀光 `cut` ＋打擊 `blow` | `shadowBlades.ts`（assassin） |
| 近戰，連打（只有最後一下扣血） | 蹲 140、第一拳 110、第二拳 100、收掌 80、推到一半 40、推掌 140、停住 140、收 180 ＝ 930 | `hit` 470 | 同上，加 `hit` 前每一拳的拳頭（`--blade`） | 同上，`cut` 用 `cutLeadMs` 提早開始 | `bronzeBell.ts`（martial_artist） |
| 近戰，舉起武器時就有特效 | 照自己的動作，`hit` 前至少 300 | spellblade 360 | 同近戰，加 `hit` 前後每一張武器的根和尖（寫在特效檔的表裡） | `cut` 用 `cutLeadMs` 從第 0 格開始，貼著武器走（§5.3 的 `p.drawn`） | `spellSwords.ts`（spellblade） |
| 近戰，先靜止再出手、收刀後才開 | 蹲低不動 260、拔刀 140 ＋ 80（同一張圖兩格）、收刀 90 ＋ 90、進鞘 200、站 100 ＝ 960 | `custom:dash` 260、`hit` 400、`custom:sheathe` 660 | 同上 | 同上，`blow` 讀 `openMs`；表裡加 `onBody`、`lingers`、`seam` | `petalCut.ts`（samurai） |
| 近戰，跳起來劈到地上 | 扭緊 240、躍起 200、劈到底停住 320、拔出來 220、站 120 ＝ 1100 | `custom:dash` 240、`hit` 440 | 武器碰到地面的那一格：`--blade <hit 那張>:X,Y`，玩家會拿它當 `tip` | 同上；`onBody`（要舞台上緣）、`lingers` | `skyWings.ts`（valkyrie） |
| 弓，箭畫在圖裡 | 共 1025 | `hit` 480 | 箭在 `hit` 前最後一張的位置 | 不用寫特效；打中也沒有特效 | archer |
| 弓，有自己的箭或打中特效 | 同「出手 220」＝ 1010 | `cast_start` 220、`hit` 600 | `emitter` 在箭的線上，兩張同一點 | 一個 `CastLook`，箭由特效畫 | `leafArrow.ts`（huntress） |
| 槍、砲、重弩 | 站 60、舉槍 160、瞄準 380、開火 240、舉槍 100、站 60 ＝ 1000 | 同上 | 瞄準、開火各一個 `emitter`，點在槍口 | 一個帶 `shot` 的 `CastLook` | `ringSight.ts`（槍）、`heavyBolt.ts`（弩）、`steamGear.ts`（砲） |

為什麼是這些數字：
- `cast_start` 到 `hit` 一定要超過 96 ms（最後 96 ms 是充能），現在都用 380，圖形才有時間一筆一筆畫完。
- 出手那張要停到飛行物的尾巴離開武器：`hit` 後 96 ms ＋尾巴離手的時間。scholar 是 96 ＋ 110 ＝ 206，所以 160 不夠，用 220。不夠時光會懸在空中。
- 收回那張用「出手」或「停住」的圖，不要用「舉起」，不然手會放下又抬高一次。

玩家近戰會自己衝到敵人面前再退回，姿勢圖不用畫走路。

**動作不可以單調，動多少看角色**。單調是指看不出是這個人在打：每個人都一樣伸手、停住、收回。先決定角色的動法，再決定要幾張圖：

- 動筆前先寫一句「這個人會怎麼打」，寫出別人不會這樣打的地方。例：武鬥家全身都在動、腳步不停；女武神靠重量，躍起、落地；武士大部分時間是靜的，只有拔刀那一下很大，收刀只有手動；學者、駭客這類站著施法的，動手就好，但手勢和節奏要是自己的。
- 該動的地方要真的動：衝出去、跳、轉身的角色，腳和軀幹要跟著換姿勢，不要只換手。該靜的地方就不要硬加動作。
- 節奏也算動作：快慢、停頓、收招要有變化，打完有一個停住的樣子，不要直接彈回站姿。
- `$PY tools/attack_motion.py --folder <攻擊圖的資料夾>` 印出身體動了多少，**只是參考，沒有及格線**：拿來確認和想的一樣（想要全身動卻只有 10 %，就是沒做到）。好不好看實際速度的短片。
- 總長可以到 1100 ms，`hit` 在 480 ms 以內；`hit` 之前每張都要是新的動作，不要用長時間停格湊時間（刻意的停頓除外）。例外要寫理由：`dancer` 的 `hit` 原本就在 600，轉一圈之後總長 1150。連續轉身或勻速的格子，每張用 67 或 83 ms（60 Hz 剛好 4 或 5 個畫面），75 ms 會忽長忽短。

### 1.2 敵人

| 打法 | 毫秒與事件 | 要給的座標 | 程式要做的 | 範例 |
|---|---|---|---|---|
| 近戰（走過來打） | 共 620–870，`hit` 在 310–480。重的慢、快的快：werewolf 620／310，rock_troll 850／480 | `tip`：`hit` 那張最前面打到人的一點 | `cut` ＋ `blow` | `meleeCuts.ts`、`meleeHits.ts`（goblin）、`sawTeeth.ts` |
| 施法 | 60、160、380、160、100、90 ＝ 950，`cast_start` 220、`hit` 600。banshee、fire_mage 是 880（160／540） | 停住、出手各一個 `emitter` | 一個 `CastLook` | `thorns.ts`（dark_nun）、`pentagram.ts`（lich） |
| 弓箭 | 共 960，`hit` 430 | 箭是圖，見 06〈2〉 | 不用寫特效 | goblin_archer（只有牠） |
| 刀氣 | 共 800，`hit` 420 | `hit` 那張的刀尖。刀要平舉，刀尖離地 35–64 格、離錨點 55 格以內 | 不用寫新特效，用 `fx/effects/bladeWave.ts`；高度寫在 `WAVE_STRIKE_AT` | dark_lord（只有牠） |
| 噴火 | 60、160、380、360、100、90 ＝ 1150，`cast_start` 220、`hit` 600 | `emitter` 在張開的嘴裡 | 一個 `CastLook`，火要接在嘴上 | `dragonBreath.ts`（只有 abyssal_dragon） |

噴火那張（360 ms）嘴要張到火尾離開，所以比施法長。

### 1.3 造型怎麼選

1. 先讀 `05-attack-catalog.md`。同一場會一起出現的（玩家對敵人）先比，再比同一種打法的。
2. **形狀比顏色重要。** 顏色相近沒關係，剪影要分得開。圓形魔法陣、圓光球、普通弧形刀光不要再用。
3. 要看得出這個角色：東西來自他手上的武器、衣服或職業（尺、瓶子、弓弦、鎧甲上的太陽）。
4. 這是數學遊戲：不可以像數字、運算符號（`+ − × ÷ √ =`）、英文字母、對錯記號，也不可以像愛心（那是血量）。直的 X 會被看成「答錯」。容易不小心做出來的：
   - 水平的一條線是 −：要有角度、兩端尖、比敵人的身體長。兩條平行線是 =：兩條要在兩端合起來。
   - 線的上面和下面各一堆東西是 ÷：東西往兩側和上方散。四角的亮星是 +。
   - 花瓣的缺口太深、又直直朝上，就是愛心：缺口不超過長度的四分之一，不要剛好朝上。
5. 只有一個主角：打中之後一次只有一樣東西是重點。
6. 從武器上看得出道理的地方出去：杖頭、琴頭、瓶子、刀尖。不要從空中或手腕冒出來。

## 2 攻擊物件由誰畫

先決定，再同時告訴畫姿勢的人和寫特效的人（同一段文字）。兩邊各自猜，會出現兩支箭、兩條弦，或都沒有。

| 物件 | 誰畫 | 怎麼決定 |
|---|---|---|
| 一直握著的武器（杖、劍、弓身、槍） | 圖 | 會被手遮住的一定由圖畫 |
| 丟出去、出手前拿在手上的（瓶子） | `hit` 之前是圖，`hit` 起是特效 | 出手那張開始手就是空的。特效的第一格畫在同一個位置 |
| 丟出去、出手前「變出來」的（手裡劍、飛刀、書頁） | 特效 | 所有姿勢都畫空手，提示詞寫 no knife 之類 |
| 弓的箭 | 用現成的直箭：圖。自己的箭：特效 | 特效畫箭時，姿勢圖裡不可以有箭 |
| 弓弦 | 圖（huntress） | 弦要接到手指，由圖畫最準 |
| 弩的弦 | 特效（ballista_engineer） | 上弦要會動；瞄準、開火那兩張圖沒有弦。弩箭：瞄準的圖有，開火的圖沒有 |
| 砲彈、子彈、火光、煙 | 特效 | 都從 `hit` 開始 |
| 彈殼 | 沒做過 | |
| 刀光、打中 | 特效 | |

**什麼時候離手**
- 飛行物在 `hit`（出手那張的第一格）離手。施法還有 96 ms 的收束，槍砲可以設 0。
- 手上再出現同一種東西，要晚於最慢的命中。alchemist 最慢 1116 ms 打中，所以空手到 1120。
- 檢查方法：放大看 `h-20`、`h0`、`h50` 三格，畫面上只能有一個。

**長武器**：Flow 不照提示詞的長度畫。武器在本機照母圖重畫，見 `03` §3.2。
- 身體往後的格數＋武器往前的格數 ≤ 65。超過時，360 寬手機上會碰到最近的敵人。
- 槍口離兩腳中間 33–35 格，最多 38；前手到槍口至少 6 格。

**拿弓的**：扣弦的手和箭要在下巴下面至少 4 格，不然箭羽蓋住自己的臉（低 1 格時蓋 28–41 %）。

## 3 準備

先開一個分支（`git switch -c <slug>-fx`），做壞了丟掉就好。`npx vite-node` 什麼都沒印、結束碼卻是 0，就先看 `node_modules/vite-node/vite-node.mjs` 是不是變成空的。自己寫的腳本用 `preview/previews.ts` 的 `readArgs` 讀參數。

暫代圖（攻擊姿勢還沒有時）。玩家：

```bash
cd $F
$PY -I tools/old_player.py standin <slug>          # 1 秒 → review/<slug>/standin/{manifest.json,idle.png,attack.png,hurt.png}
cd $F
$PY tools/standin_check.py $F/review/<slug>/standin     # 檢查；要裁邊時後面再加一個新資料夾
```

- 它讀 `requests/<slug>-stage0.json`，裡面要有 `attack` 一段，格式見 `$F/specs/README.md`。
- 之後的指令都加 `standin=<資料夾>`，測試寫成 `STANDIN=<資料夾> npm test`。已經在 `game-ready/` 的角色不用加。
- 沒有來源圖的玩家：用色塊替身，朝右、每個動作都裁到剛好（留白太多時，他會被推到舞台中間，離敵人的距離全錯）。

  ```bash
  cd $F
  $PY -I tools/fx_standin.py <slug> --side player --height 82 --fist 27,38 --angle=-25 --length 34 --head 1.5
  # 自己的節奏：--pose 名稱=x,y,角度[,前傾[,蹲低幾格]] 加姿勢，--frames 排順序和毫秒，--event 加事件（一定要在某一格的開頭）
  $PY -I tools/fx_standin.py samurai --side player --height 82 --fist 27,38 --angle=-25 --length 34 --head 1.5 \
    --pose low=10,31,180,6,18 --pose follow=-12,41,170,6,18 --pose master=9,38,180 \
    --frames low:260,strike:140,strike:80,follow:180,low:200,master:100 --event dash=260 --event hit=400 --event sheathe=660
  ```

敵人：

- 有來源圖：照 `requests/hellhound-fx_standin.py` 改一份（它讀 `specs/<slug>.json` 的 `attack`）。
- 沒有來源圖：用色塊替身。只用來對特效的位置，不是母圖，不送 Flow、不匯入。

  ```bash
  cd $F
  $PY -I tools/fx_standin.py <slug> --height 72 --fist=-32,48 --angle 8 --length 28 --head 9   # → review/<slug>-fx/standin/，打開 look.png
  ```

  `--height` 是牠的身高（格）；`--fist` 是命中那張的拳頭（兩腳中間往前是負的、離地幾格）；`--angle` 是武器從拳頭指的方向（0 往前、90 往下、-90 往上）；`--head` 是武器頭的半寬（斧、鎚大，劍、矛 2）。施法的加 `--style cast --ramp <色階>`。其他姿勢不合用時 `--pose raise=x,y,角度`。
- 全新敵人（`ENEMY_DEFS` 裡沒有的）不用先加那一列：合約測試不讀牠的替身圖（會印一行 `stand-in <slug>: no row in ENEMY_DEFS`），只測特效表那一列；預覽工具照常讀。

暫時的特效表：在 `preview/` 放 `zz_<slug>_tables.ts`，把新特效接到角色上（範例在 `05-attack-skeletons.md` §1）。檔名結尾一定要 `_tables.ts`，工具才會讀；`zz_` 開頭的不進 git。定案後刪掉。

全新的玩家（`PLAYER_TYPES` 裡沒有的）：特效那一列直接寫進 `fx/preview/waitingPlayers.ts`。預覽工具加 `standin=`、測試加 `STANDIN=` 就讀得到，不用先改 `playerDefs.ts`：`preview_setup.ts` 會在記憶體裡補一份角色資料。`npm test` 不加 `STANDIN=` 時，`PLAYER_TYPES` 先有那一列會讓每個測試都說 `has no art`。
替身的待機圖至少 49 格寬（現有最窄的是 rogue），太窄會站得太靠左，`stage_edges_enemy.test.ts` 會怪到敵人身上。
要在 `npm run view` 看替身：把它的圖和 `manifest.json` 複製到 `game-ready/player/<slug>/`，`playerDefs.ts` 加一列，特效那一列從 `waitingPlayers.ts` 移到 `playerAttackFx.ts`。**看完要拿掉，替身圖不要 commit。** 這時跑 `npm test`，`face_cover*.test.ts` 會說找不到替身的臉，等真圖來再量。

## 4 三道關卡

每一關都要管理者看過圖才往下。越後面改越貴：造型在第一關換只要幾分鐘，做完動作再換要整個重來。

### 4.1 第一關：造型剪影

1. **先量空位，再畫。** `from=` 是發光點：錨點前幾格、離地幾格。

   ```bash
   cd $F
   npx vite-node preview/preview_player.ts -- free $F/review/<slug>-fx player=<slug> from=28,58 standin=$F/review/<slug>/standin
   ```

   每個高度印一行「往前幾格碰到哪隻敵人」。敵人只算站著，攻擊時會更前面，所以留 2 格以上。
2. 做 4–6 種造型，每種一個 `CastLook`（只寫 `unfold`、`missile`、`impact` 的樣子就夠）。表裡一種一列，名字自己取。
3. 並排看，附重疊比例：

   ```bash
   cd $F
   npx vite-node preview/preview_player.ts -- shapes $F/review/<slug>-fx who=<造型a>,<造型b> with=<最像的角色>,<最像的角色>
   ```

   圖上有放大、實際大小、單色灰三種。**先只看單色灰**，認不出來的就刪掉。
4. 剩兩三種放進最窄的舞台，對三隻最容易出問題的敵人：

   ```bash
   cd $F
   npx vite-node preview/preview_player.ts -- moments $F/review/<slug>-fx player=<slug> enemy=hellhound,goblin_archer,abyssal_dragon stage=307 at=c200,h-20,f50,i150 cols=4
   ```

5. 「出手前 20 ms」對全部敵人各一格，排成一張（指令在 `05-attack-skeletons.md` §5）。sniper 的準星框住 goblin 的整張臉，就是漏看這張。
6. 選一種接到角色上，跑一次合約測試（〈7〉第 1 列）。這時就會抓到「圖形不是慢慢畫出來的」這種結構問題。

近戰的玩家照同樣六步，差別是：

- 不用跑 `free`（他會走到敵人面前）。一種造型是一組 `cut` ＋ `blow`，不是 `CastLook`。
- 步驟 3 的 `shapes` 看命中後 45 ms。主要的形狀比較晚才出現時加 `t=45,320`（命中後幾 ms，可以寫幾個）。
- 步驟 4 用 `at=h5,h70,h160,h220,h320`；步驟 5 改看 `at=h5,h70 cols=2`：刀光和打中那一下有沒有整個蓋住敵人的臉。
- 走路的敵人會走到面前，那時衝刺是 0 到 20 px。替身要有自己跨步的那一張，才看得出他有出手。

**交給管理者看**：`shapes` 那張（灰色那一排）、三隻敵人的舞台圖、全部敵人那張。
**過的標準**：
- 不看說明，三秒內說得出是什麼；不像 ×、數字、字母。
- 和同一種打法的每個角色重疊 < 62 %（工具會印 `TOO ALIKE`）。
- 出手前不碰到敵人，不框住敵人的臉。

敵人的第一關（還沒有圖的全新敵人照抄就能走完；`free` 和上面步驟 4、5 是玩家用的，不做）：

1. 照〈3〉用 `fx_standin.py` 做替身。
2. 起步的造型：把 `05-attack-skeletons.md` §3 近戰那一段原樣存成 `src/pixel/fx/effects/player/demoStrike.ts`（施法用 §2）。
3. 暫時的特效表。之後每種造型一列，`import` 換成自己的檔：

   ```bash
   cd $F
   cat > preview/zz_<slug>_tables.ts <<'E'
   import { ENEMY_ATTACK_FX, type EnemyAttackFx } from '../src/pixel/enemyAttackFx';
   import { demoBlow, demoCut } from '../src/pixel/fx/effects/player/demoStrike';

   const looks: Record<string, EnemyAttackFx> = {
     a: { kind: 'melee', cut: demoCut, cutRamp: 'steel', blow: demoBlow, blowRamp: 'fire' }, // 施法：{ kind: 'cast', look, ramp }
     b: { kind: 'melee', cut: demoCut, cutRamp: 'frost', blow: demoBlow, blowRamp: 'frost' },
   };
   const table = ENEMY_ATTACK_FX as Record<string, EnemyAttackFx>;
   if (process.env.SHAPES) for (const [n, fx] of Object.entries(looks)) table[`<slug>_${n}`] = fx; // 並排比：每種一列
   else table.<slug> = looks[process.env.LOOK ?? 'a']; // 其他指令：LOOK= 選一種接到牠身上
   E
   ```

4. 並排看，附重疊比例（起步的兩種是同一個形狀，會印 `TOO ALIKE`；換成自己的造型後要消失）：

   ```bash
   SHAPES=1 npx vite-node preview/preview_player.ts -- shapes $F/review/<slug>-fx who=<slug>_a,<slug>_b with=<最像的敵人>,<最像的敵人>
   ```

5. 剩兩三種放進最窄的舞台（`w=614` 是整個 307 寬，少了它敵人會被裁掉一半）：

   ```bash
   for L in a b; do for P in spellblade hacker archer; do
     LOOK=$L npx vite-node preview/preview_fx.ts -- strip $F/review/<slug>-fx/$L enemy=<slug> player=$P stage=307 w=614 cols=4 standin=$F/review/<slug>-fx/standin
   done; done
   ```

6. 選定的那一種跑合約測試和 `check`（`LOOK=` 選別種；不加 `SHAPES`）：

   ```bash
   npm test
   npx vite-node preview/preview_fx.ts -- check $F/review/<slug>-fx enemy=<slug> standin=$F/review/<slug>-fx/standin
   ```

   起步的造型把自己的武器蓋住約 79 %（它畫在刀尖正中間），怎麼調見〈7〉。

造型定了才寫 Flow 的姿勢提示詞，因為造型會決定手的位置、手上有沒有東西。

### 4.2 第二關：出手前一格

只畫 `h-20`（出手前 20 ms，圖形最完整的一刻），先不管動作。

```bash
cd $F
npx vite-node preview/preview_player.ts -- moments $F/review/<slug>-fx player=<slug> enemy=goblin_archer,hellhound,abyssal_dragon stage=307 at=h-20 standin=$F/review/<slug>/standin
npx vite-node preview/clearance.ts -- <slug>          # 只能用在 game-ready/ 已經有圖的角色
```

**交給管理者看**：那三張舞台圖。先看實際大小，再放大看接縫。
**過的標準**：
- 圖形和武器、手接得起來；不蓋住自己的臉。
- 發光點離自己臉的右緣超過 24 格就一定安全；比較近時用 `face` 模式量。
- `clearance` 的 `figure`、`drawing` 都大於 0（離最近的敵人幾 px）；`figure top` 大於 0。
  現有的 necromancer、alchemist、sorceress 在 307 寬是負的，新角色不要照抄。sniper 的準星本來就在敵人身上，看 `drawing` 就好。
- 亮的特效在淺色角色和白閃的敵人身上也看得到。

### 4.3 第三關：完整動作

1. 五段都寫完（〈5〉）。自己先看 27 格左右的密集圖。測試抓不到「少一排方塊」「火花落在臉旁邊」，都是看圖才發現的。

   ```bash
   cd $F
   npx vite-node preview/preview_player.ts -- moments $F/review/<slug>-fx player=<slug> enemy=goblin_archer stage=307 cols=9 at=c10,c40,c80,c120,c160,c200,c240,c280,c320,c360,h10,h30,h60,h90,f5,f20,f40,f60,f80,f95,i5,i25,i60,i110,i170,i230,i300
   ```

   `c`＝從 `cast_start`、`h`＝從 `hit`、`i`＝從打中算的 ms，`f`＝飛行的百分比。
   近戰要寫 `at=h-40,h-15,h5,h40,h100,h180`：預設的 `h-60` 還沒有刀光，會報錯停掉。有 `sheathe` 的再加進鞘後 30、70、120、180、240 ms。
2. 跑〈7〉的檢查，全部過才交。
3. 總覽圖和短片：

   ```bash
   cd $F
   D=$F/review/<slug>-fx
   npx vite-node preview/player_attacks.ts -- strip $D player=<slug> enemy=goblin_archer stage=307      # 蓄力、飛行、打中 3 張
   npx vite-node preview/player_attacks.ts -- frames $D player=<slug> enemy=goblin_archer stage=307     # 印出尺寸，約 550 MB，轉完就刪
   ffmpeg -y -loglevel error -f rawvideo -pix_fmt rgba -s 614x450 -r 60 -i $D/frames.rgba -vf "select='not(mod(n,4))',setpts=N/60/TB,format=yuv420p" -r 60 -crf 14 $D/<slug>.mp4
   ```

   `-s` 填上一行印出的尺寸。

敵人改用這三支，畫面和玩家的相同：

```bash
cd $F
npx vite-node preview/preview_fx.ts -- strip $F/review/<slug>-fx enemy=<slug> player=spellblade stage=307 w=614 standin=<暫代資料夾>   # 近戰
npx vite-node preview/preview_fx.ts -- weapon $F/review/<slug>-fx enemy=<slug>                                                # 近戰：自己的武器被蓋住多少
npx vite-node preview/enemy_attacks.ts -- strip $F/review/<slug>-fx <slug>                                                    # 施法
```

**交給管理者看**：8 格總覽（從 27 格裡挑）、短片、一張實際大小。
**過的標準**：
- 每一段看得懂：東西怎麼來的、什麼時候離手、打到哪裡、留下什麼。
- 和最像的角色「打中後 60、100 ms」並排分得出來。
- 〈8〉的數字全過。

通過的圖不要蓋掉。之後要改就存成 `-v2`，才能新舊並排。

### 4.4 姿勢圖到了之後

暫代圖的手和真的手不會在同一格，一定要重新對位：

1. 照真的手重定 `emitter`／`tip`（`03` §5.2），`h-20`、`h0`、`h50` 放大看，接縫不能斷。
2. 重跑〈7〉全部，特別是自己的臉、離敵人的距離、四個邊。
3. 出手那張停的時間夠不夠讓尾巴離手。
4. 改過的座標寫回 `specs/<slug>.json`。只改匯出指令的話，下次重匯會跑掉。

## 5 寫程式

從 `05-attack-skeletons.md` 複製骨架改。所有特效都遵守：一個畫布像素＝一個圖的像素；不透明度只有 0 和 255；沒有模糊、沒有計時器。畫面是「現在幾 ms」的純函數，同樣的輸入永遠同一張圖。

### 5.1 施法、投擲、槍：`CastLook`

介面在 `fx/effects/castLook.ts`。時間、路徑、扣血、取消由 `SpellCast` 管，你只回答「這一刻長什麼樣子」。

| 函式 | 什麼時候 | 要做到 |
|---|---|---|
| `unfold` | `cast_start` → `hit` | 一筆一筆畫出來，不要整個淡入。用 `writing(s.windowMs, t, 0, FIGURE_DONE)` 當進度；最後 96 ms 用 `charging()` 讓飛行物在中心長出來。`charge` 是 false 時不畫充能 |
| `release` | `hit` 後 96 ms，`u` 0→1 | `u < HERO_FRACTION` 時整個圖形是白的，之後收成飛行物 |
| `flight` | 飛行 110–420 ms，看距離 | 飛行物＋尾巴。尾巴用 `trailPoint(f, tf, 幾ms前)` 查，不要自己記位置 |
| `missile` | 出手的人半空中死掉 | 只畫飛行物本身 |
| `impact` | 打中之後，長度是 `impactMs` | 第一格就要蓋住目標胸口和飛行物最後的位置；前 30 ms 白 |

其他欄位：`name`（不能和別人一樣）；`impactMs`（至少 200，現有 320–516）；`arc`（飛行往上拱幾格，0 是直線，不寫是 −6）；`otherRamps`（用到的第二組色階，漏寫的話取消時那些顏色不會跟著變暗）。

`site` 裡有：中心 `x, y`、`radius`（玩家 20；敵人 10–20，看身高）、`dir`（1 往右、−1 往左）、`ramp`、`seed`、`aim`（目標胸口，只有玩家有）、`stands`（過場走完後目標胸口會在的位置，出手時定一次；要在舞台上擺東西就照它，不照 `aim`，不然敵人進場途中出手會疊到他身上）、`shotMs`（從 `hit` 起算）、`leadMs`（只有寫了 `early` 的畫法有，見下一段）、`fell`（打中後幾 ms 敵人倒下，只有 `lingers` 的角色有）、`moved`（下一擊已經開始幾 ms，沒有就是 `undefined`）、`nobody`（選角預覽才有：東西飛出畫面，沒有人被打中）。選角預覽也會畫特效，`aim`、`stands` 可能沒有，要有預設位置。

`cast_start` 之前的那幾格空空的，就在畫法寫 `early: true`（ninja 的煙、rogue 抽刀）：`unfold` 從第 0 格開始被問，`t` 從 `-site.leadMs` 走到 0，之後照舊。`t < 0` 只畫手上的光、腳邊的煙這類貼著自己的東西，要擺在舞台上的等 `t ≥ 0`：下一隻敵人這時可能還沒進場。選角畫面從 `cast_start` 才開始，沒有 `leadMs`，那裡也要好看。

扣血在 `impact` 的第一格，由程式做，不用管。目標死掉時舊特效會自動在 170–280 ms 內散掉，不用為了這個縮短。
**反過來說，打中 170 ms 之後才出現的東西，最後一擊看不到完整的樣子，280 ms 之後的完全看不到**（打倒一隻平均三下，等於三次少一次）。主角要在打中後約 120 ms 內出現；真的要晚，近戰用〈5.3〉的 `sheathe` 事件，敵人會等到那一刻才倒。

### 5.2 槍砲：加一個 `shot`

```ts
shot: { releaseMs: 0, speed: 1.1, flightMs: [120, 260], lob: 0, kick: [[0, 1], [200, 0]] }   // heavyBolt.ts
```

| 欄位 | 意思 | sniper | ballista_engineer | steamwright |
|---|---|---|---|---|
| `releaseMs` | `hit` 後幾 ms 離膛 | 0 | 0 | 32 |
| `speed`、`flightMs` | px／ms、最短最長 | 3、[48, 96] | 1.1、[120, 260] | 0.75、[160, 340] |
| `lob` | 拋高幾格 | 0 | 0 | 9 |
| `kick` | `[ms, 往後推幾格]`，最後一定回 0 | 2 格 | 1 格 | 1 格 |

- **後座力最多 1 格。** 站姿左邊只有 1 格空位，推多了衣襬被舞台切掉。sniper 推 2 格能過，是因為他開火那張圖比站姿往內收。後座的感覺主要畫在圖上。
- `kick` 要在開火那張圖結束前回到 0。
- 準星畫在 `aimedAt(s)`（比胸口低 8 px，免得框住矮敵人的臉）；槍口火光畫在 `muzzleAt(s, shot)`，會跟著後座；煙和彈道留在 `s` 原地。
- 最短的完整範例是 `fx/preview/plainGun.ts`。

### 5.3 近戰：`cut` ＋ `blow`

兩個 `FxEffect`，各有 `name`、`durationMs`、`draw(target, t, p)`。

- `cut`（`CutParams`）：刀光從 `p.from` 掃到 `p.to`。60 ms 掃到（`SLASH_SWEEP_MS`），**扣血就在那一刻**，所以前端這時要到刀尖，**之前不可以越過刀尖**：白光一穿過敵人，看起來就是打中了，會比扣血早（`strike.test.ts` 擋，差 1 格就紅）。再停 70 ms、收尾。
  - 武器在前一張圖還在身後、下一張就到位的（valkyrie 的斧頭）：弧光提早 60 ms 出現會和武器對不上。`draw` 改成 `t < SLASH_CONTACT_MS` 就不畫，讓它和命中那張同時出現再散掉（`skyWings.ts` 的 `axeFall`）。
- `blow`（`BlowParams`）：從接觸那一刻開始。前 30 ms 在 `p.at` 正中間是 `RAMPS[blowRamp]` 最亮的那一階。`p.groundY` 是地面，碎片落在上面。
- 玩家可以再加 `shades: '<色階>'`，衝刺時留下自己的殘影。只在 assassin 做過。
- `cutLeadMs: <ms>`：`cut` 在 `hit` 前這麼久開始（沒寫是 60 ms）。連打的前幾下用。衝刺 140 ms 就到位，所以第一下最早放在 140 之後。前幾下落在哪裡讀圖：匯入時 `--blade 第幾張:X,Y`，特效從 `p.before` 照順序拿到。拳頭要自己點，不要取「最前面那一格」：弓步時最前面的是鞋尖。先有手的動作才有特效：`hit` 前就要出現的東西（氣團），那一刻的圖手要已經伸出去，不夠就加一張約 40 ms 的「推到一半」。`hit` 之前不要用 `L.white`、`L.hot`，不然看不出哪一刻才打中，`strike.test.ts` 會擋；離 `hit` 100 ms 以上的小火花不受限。
- **特效畫在武器上，從舉起就開始**（spellblade）：`cutLeadMs` 等於 `hit` 的時刻，第 0 格就有。要做三件事：
  - 每一張圖武器的根和尖量成一張表，放在特效檔裡（`SWORD_AT`）。圖是一張一張換的，光也要一張一張跳，不要自己補中間。`preview/spell_swords.test.ts` 拿表去對圖，圖重畫就會紅。
  - 用 `p.drawn?.(t)` 問「畫面上現在是第幾張、還差幾格才到出手的位置」（前 140 ms 人還在衝，特效層不會跟著動）。**不要自己照時間算是第幾張**：把角色和特效分兩層畫的遊戲（例如角色是 DOM 元件），角色換圖可能比特效層晚一格畫面，光會先離開武器 16 ms；這個函式由你的遊戲回答「此刻真的畫著哪一張」。沒有這個函式時才照時間算、當作站在原地。
  - 武器舉到舞台上緣外面時，光要跟著出去，不然上緣像把光切斷、露出一截鐵。TARGET 字樣從上緣外約 11 格開始，光在那之前收成尖端。
  - 手上的光在打中後 140 ms 內全部熄掉：下一擊最早那時開始，劍已經在別的地方。留在空中的刀光、刺在敵人身上的東西可以久一點。
- `onBody: true`：特效要罩住敵人整個身體，不只打在一點。`cut`、`blow` 會多拿到 `p.body()`：身體中心（照畫出來的像素算，不是格子中間）、身高、敵人一格多大、舞台右邊（`edge`）和上緣（`top`）在哪。從天上下來的東西從 `top` 開始畫，再上去是愛心、血條和 TARGET。**對大型敵人時玩家縮成 1.5 倍，特效層從舞台上緣下面約 13 px 才開始，`top` 是負數**：真正畫得到的上緣是 `Math.max(0, top)`，要完整露出來的東西照這個排（`spellSwords.ts` 的 `below`）。靠近右緣的敵人後面沒有位置，把整個形狀縮窄，不要讓它貼著邊被切平（`skyWings.ts` 的 `roomy`）。**每一格都要重問**，敵人被推開時才會跟著走；受傷圖的擊退另外照 `HURT_KNOCKBACK_STEPS` 加。會動的東西，紋路和裂縫用它自己的座標算，不要用畫面座標，不然移動時紋路會爬。範例 `bronzeBell.ts`。
  - 從刀尖畫起、之後要留在他身上的（線、刀痕），用 `p.body().moved`：他現在離「出刀時瞄準的位置」幾格，打中之前是 0。直接加在 `p.at.x` 上。只加「被推開多少」不對：走路的敵人在出刀到打中之間還會往前走，線會跑到他背後。往自己這邊移的時候，記得守住自己的臉；位置不夠就少畫幾個，不要往上推：`p.body().top` 是舞台上緣，再上去就是愛心和 TARGET。線的後端不要碰到他收刀的手和柄，不然看起來像還握著一把光刀：真圖到了，量打中之後每一張的手和柄伸到哪裡，後端再往前 5 格以上。範例 `petalCut.ts`（`LINE_BACK`）。
- **自己的臉整段時間都要看得到**，量到特效演完，不只到打中後 200 ms：碎片是後面才飛過來的。對馬上騎士、`abyssal_dragon`、`rock_troll` 這類寬的敵人最容易蓋到，因為玩家站得貼近、又畫得比較小。往玩家這邊飛的大塊，臉的高度那幾塊改成往下掉，只有腳邊那塊可以飛過來；散開的感覺靠另一側多飛一點補（`bronzeBell.ts` 的 `FACE_GAP`）。
- **起點讀圖，不要寫死**：所有東西都從 `p.at`（`tip`）出來，雷、地裂、翅膀用同一點。姿勢重畫、武器變長時只要在匯入時重點那一格。`tip` 沒給時是最前面那一格，武器砸在地上時那通常是柄頭或刃尖，不是碰地的地方。
- `p.wide`（`cut`、`blow` 都有）：敵人半個身體寬，單位是格。刀痕要比敵人長時用它；沒給時自己有一個預設值。最寬的 abyssal_dragon 是 65，刀痕自己設上限，不然會出舞台。
- **先不動、之後才衝**：攻擊動作加 `custom:dash` 事件，衝刺從那一刻開始，160 ms 內到，最晚在 `hit` 前 80 ms 到。沒有這個事件就和以前一樣從第 0 ms 衝。被下一擊打斷時，會停在當時的位置等。
- **打中後等一個動作才開**：加 `custom:sheathe` 事件，`blow` 會拿到 `p.openMs`（打中到那一刻幾 ms）。等的時候什麼都不要動，也不要加環境光或粒子，開的那一下才有力。
  - 打倒敵人的那一擊，**敵人也等到那一刻才倒**，下一隻再 300 ms 後出場。規則不等：打中那一刻血就是 0、不能再出手。等的時候他停在受傷的樣子。沒有這個事件的角色都是 0。
  - 敵人倒得晚，下一隻也來得晚。接到自己的遊戲時，這段時間內的下一擊要晚一點開始，等「衝出去時下一隻已經在場」。`openMs` 越長，連續出手時越覺得慢。**第一格和收刀那格要是同一個姿勢**：等的時候他一直停在那裡。
- **施法、投擲，打中後身體還要再做一個動作**（把東西扯回來）：攻擊動作加 `custom:yank` 事件。飛多久看敵人多遠，所以出手那一刻 `attackStyle.ts` 的 `yankAt` 把 `yank` 前面那一格拉長或縮短，讓它永遠在打中後 100 ms（`YANK_AFTER_MS`）開始；`hit`、飛行、扣血都不變。`yank` 前面那一格要是可以久停的姿勢（手伸著）。有這個事件的角色，出手的時刻照身體的時鐘算，不是「看到事件的那一格」：手在 100 ms 內換三個位置，差一格就看得到刀不在手上。
  - 連續出手時，施法、投擲的下一擊可以在**放出去**後 140 ms 就開始：東西還在飛，手已經回去蓄力。讀 `site.moved`：還連著手的繩子要放開（繩尾甩在刀後面），打中後不演扯回，在敵人身上就地收掉；已經在扯了才來的下一擊，把飛回來的東西 80 ms 內收完。之後才會出現的東西（路上掉的金幣）要一起取消，不然會憑空冒出來。由 `attackStyle.test.ts` 擋。預覽只畫單獨一擊。
  - 沒有對手的展示畫面讀 `site.nobody`：從敵人身上拿走的東西（錢袋、金幣）和打中的閃光都不畫，丟出去的東西飛回手上，停一下再收起來。
- **手上同時拿幾把小東西**（飛刀、卡片）：一把約 15 格長，畫法要和飛出去的那把同一支函式，不然手上像一團羽毛。每把一圈深色描邊，刀刃一半亮（`hot`）一半暗（`body`），中間不要再加亮點；握在柄尾（離尾端 1 格），刀刃整段在手外面；張開 0.7 弧度，刀尖之間才空得出 2 格。轉的時候只畫一把加一道弧光，不要殘影。放手前三把的柄收在指尖、刀尖往前張開 0.4 弧度，飛行從那個位置和角度接下去。範例 `cutpurse.ts` 的 `held`、`ready`。
  - 動作圖不要用站姿開頭：連打時每一擊都會閃回站直。第一格直接是蓄力。
- `lingers: true`（寫在特效表那一列）：打倒敵人那一擊不套共用的篩子（一顆顆小洞的消散），特效自己收場。兩種時候用：
  - 主角很晚才開（samurai 的花瓣）：照自己的時間演完，要稀疏，因為它會蓋在擊倒特效上。只給有 `sheathe` 事件的特效用，`openMs` 之後 280 ms 內全部收完，下一隻在 300 ms 出場：有東西留到那時，看起來就像砍到新來的。
  - 主角是一整塊實心的東西，打成小洞很難看（martial_artist 的鐘）：讀 `p.fell?.()`，它給「看得到敵人倒下」是打中後幾 ms，沒人倒下是 `null`，**每一格都要重問**。倒下後約 70 ms 開始自己的收場，280 ms 前全部清空；主角打中後才張開的（valkyrie 的翅膀 110 ms 全開），等它全開再收（115 ms 起，140 ms 收完）。一下接一下的（spellblade 的三把劍，平常 600 ms）從倒下那一刻起把自己的時鐘調快，三下都演到、280 ms 前收完（`spellSwords.ts` 的 `clock`）。倒下之前一個像素都不能變。倒下的那一刻特效可能正歪著、正在動，收場要從那個姿勢接下去。
  - 施法、投擲也能寫：主角在打中後 130 ms 才開始的（ninja 的三次爆炸）用它，畫法讀 `site.fell`，倒下後把時鐘加快、不要跳過，280 ms 前清空。rogue 的錢袋要回到手上才算演完：倒下後照常演到 214 ms，回程快 34 ms，碎屑 276 ms 前散光，最後一個消失的是收進懷裡的錢袋。
  - 都由 `killingBlow.test.ts` 擋。`BlowParams.fell` 的來源是 `killingBlow.ts` 的 `fallAfter`，不要自己記時間。
- `seam: <函式>`（寫在特效表那一列）：打倒敵人那一擊，他的身體先從這一刀的線裂開，再照自己的方式散（`defeat.ts`，每一種擊倒特效都適用）。函式拿到和 `blow` 一樣的參數，回答特效層上一點離線幾格。線上有特效在演（兩條細線張開）才好看，只有一道空縫會像破圖。範例 `petalCut.ts` 的 `petalSeam`。用 `npm run view` 選「玩家打倒敵人」看。
- `inFront: true`（寫在特效表那一列）：**新的近戰玩家都要寫**。出手時玩家畫在敵人身體前面，自己的特效還是在他前面。沒寫時敵人的身體在前面，大型敵人會把他的臉整張蓋住（valkyrie 對 abyssal_dragon、rock_troll 100 %）。
  - 由後到前：敵人和擊倒特效 → 出手的玩家 → 特效、飛行物 → 愛心、血條。擊倒特效要在他後面，因為它的第一格就是敵人的身體，放前面會瞬間把臉蓋回去。下一隻敵人還是蓋住擊倒特效。
  - 換回平常的順序要同時滿足：走回原位、敵人沒在揮、擊倒特效播完、兩個人畫出來的身體沒有疊到（`pixel/inFront.ts`）。少一件就先不換，不然會看到跳一下；連續出手時中途也不會換。
  - 只有 `assassin` 沒寫，身體本來就蓋不到臉（0 %），照舊。
- 打擊固定在打中的那一點，敵人會被推開約 0.08 個舞台寬（12 格上下）。短的特效看不出來；停在身上 100 ms 以上的要用 `onBody` 跟著他走。

不要加「命中的星星」蓋住刀光。刀光或打擊只能有一個是主角。

### 5.4 敵人

- 特效一律當作「可能往左」：用 `s.dir`／`p.dir`，或 `facing(target, x, dir)` 先畫朝左再翻。
- 文字、音符、刻度這種有方向的東西不可以翻面，只翻它們的位置（`song.ts`）。
- 打中不能蓋住玩家的臉。`enemyAttackFx.ts` 的 `strikeAt` 是「從頭頂往下多少」：施法不寫是 0.4，現有 0.45–0.62。近戰的 `strikeAt` 只對 `LARGE_ENEMIES` 有效，其他近戰敵人要改刀尖或特效自己往下畫（`crack` 往下 3 格）。
- 刀光擋到臉時用 `meleeCuts.ts` 的 `besideFace()` 把弧線往前移。

### 5.5 顏色

`fx/color.ts` 的 `RAMPS`，每組 7 階，由暗到亮。取色只用 `at(ramp, L.xxx)`：`L.shadow、dark、dim、body、bright、hot、white`。測試會擋任何不在色階裡的顏色。

加新的一組：

```ts
/** ninja 的紅圍巾 */
scarlet: makeRamp(['#1a0508', '#4f0a12', '#86121b', '#c0212a', '#e84a35', '#ff9166', '#ffe6d4']),
```

- 先看現有的能不能用（`05-attack-catalog.md` 最後列了每一組給誰用）。加了要和相近的並排看過。
- 深色特效外面要有一格亮邊，不然在深色敵人和背景上看不見（`shadowBlades.ts`）；淺色特效外面要有一格暗邊，用 `inked()`。
- 匯入指令的 `--ramp` 只是備用值，真正的顏色看特效表那一列。

### 5.6 亂數和共用檔

- 亂數只用 `rng.ts` 的 `rand01`、`randRange(低, 高, s.seed, 編號, i)`、`noise2`。不要 `Math.random`、`Date`、`performance.now`。
- 固定形狀的東西（齒輪、葉子、爪印、骷髏）用 `glyph()` 手寫字元圖，比用數學曲線清楚。
- 碎片往出手的人那一側散（−`s.dir`）。往背後飛的，外框最遠只能到 `FREE_BEHIND`（`fx/geometry.ts`，從命中點算：打敵人 22 格、打玩家 17 格），直接引用，不要自己寫數字。範例：`ringSight.ts`。
- 要在共用檔（`castLook.ts`、`gun.ts`、`brush.ts`、`spellCast.ts`）加功能，做成可以不寫的欄位，並證明別人一格都沒變：

  ```bash
  cd $F
  npx vite-node preview/same_pixels.ts -- write $F/review/<slug>-fx/before.json      # 改之前，1–2.5 分鐘（看機器忙不忙）
  npx vite-node preview/same_pixels.ts -- compare $F/review/<slug>-fx/before.json    # 改之後，1.5–2.5 分鐘，要印 SAME
  ```

### 5.7 登記

```ts
// playerAttackFx.ts 的 PLAYER_ATTACK_FX
hacker:     { kind: 'cast', look: codeWindow, ramp: 'matrix' },
valkyrie:   { kind: 'melee', cut: axeFall, cutRamp: 'steel', blow: skyWings, blowRamp: 'thunder', onBody: true, lingers: true, inFront: true },
```

- 敵人寫在 `enemyAttackFx.ts` 的 `ENEMY_ATTACK_FX`，格式一樣，可以加 `strikeAt`。
- 圖和這一列要一起 commit。特效先好的玩家，放 `fx/preview/waitingPlayers.ts`，圖進來時再搬。
- `05-attack-catalog.md` 補一行。其他要改的檔見 06〈3〉。
- 沒有對手的展示畫面（選角預覽）：讀 `site.nobody`，只演不需要敵人的部分。`blow` 是插在敵人身體裡的東西（spellblade 的三把大劍）時，那一列寫 `inHim: true`，展示畫面就只演 `cut`。所以要確認 `cut` 自己單獨演也好看、不會演到一半斷掉。這個 repo 沒有附展示畫面，只留這兩個欄位給你的遊戲用。
- 檔案開頭的註解寫三件事：這是什麼、和誰分得開、`(site.x, site.y)` 是圖上的哪一點。

### 5.8 錄動圖

```bash
$PY tools/film.py <slug>        # → effects/{player,enemy}/<slug>.webp；敵人另有 <slug>-defeat.webp。每段不到一秒
$PY tools/gallery.py            # game-ready/README.md 和總覽圖
```

換掉現有的特效**之前**，舊的那版先 commit，之後用 git 找得回來。

## 6 擊倒（只有敵人）

`defeat.ts` 的 `ENEMY_DEFEAT` 加一列 `{ kind, ramp }`。身體用死掉那一刻的圖，自動接上。

| `kind` | 樣子 | 用在 |
|---|---|---|
| `disintegrate` | 從頭往下剝離、飄走。大隻的加 `sparse: true` | 14 隻，預設用這個 |
| `burn` | 從腳往上燒成灰 | fire_mage、abyssal_dragon |
| `collapse`／`tumble` | 裂成大塊垮掉／石頭一顆顆滾落 | ogre／rock_troll |
| `melt`／`moult`／`quench` | 融成一灘／剩一張蛇皮／岩殼剝落後熄掉 | zombie／naga／hellhound |
| `sunder`／`unhorse`／`slump` | 三色光影分開／騎士散、馬化煙／跪倒壓扁 | chimera／skeleton_knight／boar |

- 先選現成的。角色的身體很特別才做新的：新檔放 `fx/effects/`，型別 `FxEffect<DefeatParams>`，加進 `defeat.ts` 的 `DEFEAT_EFFECTS`；用到第二組色階要加進 `defeat.test.ts` 的 `EXTRA`。
- 活的身體不要切成幾塊（chimera 第一版像屠宰，重做過）。
- 全新敵人：`defeat_sheet.ts` 不吃 `standin=`（丟 `reading 'spawnX'`）。先把替身的 `manifest.json`、`idle.png`、`attack.png` 放進 `game-ready/enemy/<slug>/`，照 06〈3〉的清單加列，拿掉 `zz_` 表，下面的指令就能跑。那幾列要留著，**替身圖不要 commit**。

```bash
cd $F
npx vite-node preview/defeat_sheet.ts -- strip $F/review/<slug>-fx enemy=<slug> stage=307      # 1 秒
npx vite-node preview/defeat_sheet.ts -- check $F/review/<slug>-fx enemy=<slug>                # 6 秒
npx vitest run src/pixel/defeat.test.ts
```

**過的標準**：身體在 280 ms 內全部不見（`the body is gone at … (limit 280)`）。下一隻敵人 300 ms 出場，晚了會兩隻站在一起。300 ms 那格看不出原本的輪廓；剩下的碎片量現有 0–1926 px 都有，數字只當參考，看圖決定。800 ms 內全部結束。

## 7 檢查指令

都在 repo 的根目錄跑，不開瀏覽器。暫代圖的角色照〈3〉加 `standin=`／`STANDIN=`。

- **玩家先跑第 3 列看臉**。圖匯出後，第 4、8、9 列用 `face_measure.ts` 的框；自動找不到臉（`no face found`）會直接停，先在它的 `OWN_BOX` 填（06〈3〉）。
- **特效先做好、還在等圖的角色**：之後新增過檢查的話，整張表重跑一次，不沿用以前的「已過關」。

| # | 指令 | 時間 | 怎麼讀 |
|---|---|---|---|
| 1 | `npm test` | 約 1 分鐘；邊改邊測只跑 `npx vitest run src/pixel/playerAttackFx.test.ts`（敵人是 `enemyAttackFx`），3 秒 | 合約測試，連暫時的特效表一起測。要全過。例外見下方。加 `STANDIN=` 時也跑 `strike.test.ts`（打中的畫面和扣血同一格） |
| 2 | `npm run check` | 10 秒 | 沒有輸出 |
| 3 | `npx vite-node preview/preview_player.ts -- face <out> player=<slug>` | 1 秒 | 自己的臉被蓋住多少，分兩欄：`effect` 是自己的特效，一直量到畫完；`enemy's body` 是敵人的身體，只有近戰有，列上寫了 `inFront` 就是 0，後面括號是沒寫會變多少。任一欄 25 % 起報錯，會寫是哪隻敵人；實際要接近 0。打開圖看框有沒有框對臉 |
| 4 | `npx vite-node preview/clearance.ts -- <slug>` | 2 秒 | 施法、射擊離每隻敵人幾 px，由近到遠；最後一行是最高點和自己的臉 |
| 5 | `npx vite-node preview/edges.ts -- <slug>` | 1–6 秒（rock_troll 19 秒） | 四個邊、愛心、血條、TARGET，30 個種子，玩家和敵人都能量。每行開頭要是 `ok`。讀法在 `05-attack-skeletons.md` §4 |
| 6 | `npx vite-node preview/player_attacks.ts -- strip <out> player=<slug> enemy=goblin_archer stage=307` | 1 秒 | 槍會多印 `kick:`。出現 `CUT OFF` 就是沒過 |
| 7 | `npx vite-node preview/preview_fx.ts -- check <out> enemy=<slug>` | 30 秒 | 敵人對每位玩家：`outside the stage 0 px`、`HUD -`、`face covered at most …`。出界時括號裡寫哪一邊超出幾 px、最多的那一刻（打中後幾 ms、第幾個種子） |
| 8 | `FACE_LOG=1 npx vitest run preview/face_cover.test.ts preview/face_cover_cast.test.ts preview/gun_kick.test.ts` | 25 秒 | 敵人蓋玩家的臉、槍的後座。會讀暫時的特效表，但 `game-ready/` 要先有圖 |
| 9 | `npx vite-node preview/face_by_enemy.ts` | 每位 4 秒 | 同上，每 4 ms 一格。先改第 4 行的名單 |

- 第 3 列說 `not in FACES`：加 `face=x0,y0,x1,y1`（待機圖上的格子）。之後要寫進 `previews.ts`，見 06〈3〉。
- 第 4 列只認得 `game-ready/` 的圖。
- 第 7 列結尾的 `look: is the weapon still seen?` 不是錯，是要你打開 `strip` 看武器還看不看得到。
- **「武器被蓋住」和「打中要碰到武器」互相牽制，順序是先第 1 列、再第 7 列。**
  - 第 1 列是硬規定（`enemyAttackFx.test.ts`）：扣血那一刻刀光要到刀尖 6 px 內（`PASSES` 裡列名的幾隻放寬），`blow` 第一格在刀尖那一點是白的。
  - 第 7 列是提醒線：命中圖停留期間，刀尖 16 格內的自己的圖平均被蓋超過 60 % 就印 `look:`。
  - 在第 1 列保持綠燈的範圍內調：`cut` 停在刀尖上方多高（刀光的終點）、打中那一下的水花／火花停多久和多大、刀光多寬。只把刀光停高，第 1 列會先紅。
  - 實例 `tide_captain`（`seaBreaker.ts`）：換成真圖後蓋住 62 %；終點 `PAST` 2 → −2（水停在錨頂上方 2 px）、水花 `SPLASH_MS` 75 → 60 ms，兩列都過，蓋住 44–49 %。
  - 替身圖的百分比只能參考（她是 53 %，真圖 62 %），真圖匯入後重量。`weapon` 模式（〈4.3〉）印每一刻蓋住多少，看是哪一段時間蓋的。
- 第 1 列允許的紅字：
  - 沒給 `STANDIN` 的新玩家：`a row is in the game with the sprites…` 這一條。
  - 表裡放了自己取名的造型列（第一關）時會多紅幾條，所以跑測試前只留真的角色那一列。

最後開 `npm run view`，用實際速度和半速各看一次：攻擊、打倒、換幾個對手和背景。

## 8 標準總表

「測試」＝不過會變紅；「工具」＝要自己跑、自己讀；「看圖」＝沒有數字。

| 標準 | 為什麼 | 誰擋 |
|---|---|---|
| 每個角色自己的畫法和 `name`；同打法重疊 < 62 % | 一眼認得出是誰 | 測試 |
| 顏色只來自 `RAMPS`、不透明度只有 0／255、同樣的輸入同一張圖 | 才像像素圖，也才能重現 | 測試 |
| 圖形慢慢畫出來：45 % 時和完成圖相同的不到 80 %；第 8 ms 就有東西 | 蓄力要看得到過程 | 測試 |
| 蓄力的圖形不超過發光點外 24 格；要在別處擺東西的（分身）寫 `reach`，並自己加測試：不蓋臉、不超出舞台左邊、上緣和地面 | 超出會被圖層切掉 | 測試 |
| 飛行物從離手 6 格以內出發；各段接縫有共同的像素 | 不會跳一下 | 測試 |
| 打中第一格蓋住胸口；打中後至少 200 ms 有東西 | 扣血和畫面同時；太短看不到 | 測試 |
| 近戰：扣血那一刻刀光到刀尖、之前不越過，`blow` 第一格是白的 | 同上 | 測試 |
| 自己的臉：自己的特效 0 %，拉弓最多 10 %；近戰被敵人的身體蓋住 0 % | 臉是角色最重要的部分 | 工具（25 % 起報錯） |
| 敵人的攻擊蓋玩家的臉：每一刻 ≤ 12 % | 同上 | 測試 |
| 玩家的特效蓋敵人的臉：不設上限，但出手前不可以 | 打中時蓋到是合理的 | 看圖 |
| 出手前離最近的敵人 > 0 px（全部敵人 × 335／307；窄手機的舞台） | 碰到就看不出「飛過去」 | 工具 |
| 四個邊，同一刻貼到或超出舞台邊的像素：大塊圖形（相連 13 格以上）≤ 4；碎屑左右各 ≤ 12、下面 ≤ 22 | 被切成一直線很難看；零星碎屑飛出去看不出來 | 測試（`stage_edges`） |
| 愛心、血條、TARGET、目標數字：0 px | 那是玩的人要看的字 | 測試（`stage_edges`） |
| 後座力最多 1 格，左邊不被切 | 站姿左邊只有 1 格 | 測試（`gun_kick`） |
| 擊倒：身體 280 ms 內不見 | 下一隻 300 ms 出場 | 測試 |

量高度、距離時每 4 ms 取一次。測試為了快，取得比較疏（臉每 4–16 ms、四個邊每 16 ms 而且只用 5 個種子），漏掉過一瞬間的超出，所以工具還是要跑。

**四個邊沒過怎麼辦**：先看訊息是哪一種，再用 `preview/edge_picture.ts`（`05-attack-skeletons.md` §4）放大看那一格。

- `left`、`right`、`above`、`bottom`：大塊圖形碰到邊。看得出被切平（外框不見、少一截）就要修：把那一塊的距離縮短，造型、顏色、時間不動。範例：`stoneSlabs.ts`（rock_troll 左邊那塊，13 格改 9 格）。
- 名稱後面有 `chips`：碎屑太多，排成一排就看得出來。減少數量、飛近一點或往另一側散。門檻是現有角色的最大值（左右是 dancer 的碎布，下面是 goblin 的火花），不要調高。
- 敵人的大塊圖形超過 4、但放大也看不出被切（貼地的火少最底一列、刺尖短 1 格）：可以留，在 `stage_edges_enemy.test.ts` 的 `KNOWN` 加一列，寫數字和一句原因。目前只有 abyssal_dragon。玩家沒有這份名單，一律修。

## 9 坑

| 做法 | 會怎樣 | 改用 |
|---|---|---|
| 造型和姿勢提示詞同時寫 | 造型一換，姿勢圖要重送 | 第一關過了才寫提示詞 |
| 只對一隻敵人看圖 | 換一隻就框住臉、碰到身體 | `h-20` 對全部敵人排一張 |
| 沒先跑 `free` 就畫 | 往前的空位不夠，整組重排 | 先 `free` |
| 圖形整個淡入 | 測試紅；看不出在做什麼 | `writing()` 當進度 |
| 飛行物結尾突然消失 | 看起來像掉格 | 邊變薄，或碎成 `crumbling()` |
| 特效自己記上一格的位置 | 暫停、掉格後畫面不同，測試紅 | 每格從 `t` 重新算 |
| 紅色碎片畫成「上圓下尖」 | 實際大小看起來是一顆顆小愛心（那是血量） | 斜的菱形、半亮半暗、多用金色；小到 3 格以下就不畫，不然像加號（`lanceDragon.ts`） |
| 要畫「咬住」，嘴整個蓋在敵人前面、口腔填滿、合上時上下排牙碰在一起 | 像一張貼紙貼在他身上 | 嘴裡留空，只在喉嚨畫一小塊；張口時上下顎夾住身體，合上時停在三成開，看得到他在牙齒之間；牙齒落在身體中線，後背留在外面；合上後往下扯 2 格（`lanceDragon.ts`） |
| 特效畫在武器上面，但位置比武器低幾格，武器的上緣從特效的邊露出來 | 刀片像擱在龍的鼻子上；色塊替身的武器太細，看不出來 | 第一張真圖過了就換掉替身那一張再看一次 `moments`：武器不是整段蓋住，就是從嘴裡、開口處露出來。龍頭最多比槍低 8 格（原本 12，25 種敵人有 16 種會露） |
| 命中那 30 ms 把有細節的造型整塊塗白 | 變成一團白，看不出是什麼 | 只把顏色往亮推，輪廓線和眼睛留著（`lanceDragon.ts` 的 `lit()`） |
| 打中後往兩邊平均散 | 右緣被切成一直線 | 往玩家那側多放，背後不超過 `FREE_BEHIND`，跑 `preview/edges.ts` |
| 貼地的裂紋、光畫到 `p.groundY + 2` 以下 | 那是舞台最後一列，算成切到；武器比替身低 1 格就紅 | 最多畫到 `p.groundY + 1`（`skyWings.ts`） |
| 只用一個種子量四個邊 | 種子 7 沒事，種子 10 就超出（dancer 3 px 變 11 px）；遊戲裡每個種子都會出現 | 用 `preview/edges.ts`，它試 30 個 |
| 打中時淺色特效配淺色角色 | 角色被打到先閃白 120 ms，特效看不到 | 看 60、100 ms，對 archer、spellblade、priestess |
| 手動照抄以前的匯出指令 | 之後改過的 `emitter` 不在裡面，法術會移位 | 改過的值先寫回 `specs/<slug>.json`，用 `tools/export.py <slug>`；匯出後 `reimport_check.py <slug>` 要是 SAME |
| 工具印 `CUT OFF`、`LOOK`、`TOO ALIKE` 但沒有紅字，就當作過了 | 交付後才發現衣襬被切 | 這些字一律當沒過，要回報 |
| 只跑 `npm test` 就說量過了 | 離敵人、自己的臉沒有測試擋；四個邊的測試只抽 5 個種子，還沒匯入的角色也不會測 | 〈7〉第 3–6 列要自己跑 |

## 10 待辦

- 貼地的特效不碰舞台最後一列，現在是每個特效自己擋（`skyWings.ts`）。之後改由共用的圖層統一擋；改的時候所有角色的特效都要重跑 `stage_edges`。
