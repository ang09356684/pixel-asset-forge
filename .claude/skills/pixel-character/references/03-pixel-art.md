# 03 本機製圖：圖收回來之後的一切

管什麼：母圖讀格與檢查，待機、攻擊、受傷、走路的素材，本機修補，打包，凍結。
什麼時候讀：`character.py intake` 收完圖之後，到匯出（`06-export-and-register.md`）之前。
開始前要有：`$F/specs/<slug>.json`、`$F/art/inbox/` 裡的圖（走路另有 `$F/clips/` 的影片）。
做完會有：`$F/sprites/<slug>*/`、`$F/sets/<slug>-px/<動作>/`（commit 之後就是凍結的成品）。
送圖、提示詞、選圖重送見同資料夾的 `02-flow-images.md`。
文中的 05 是 `05-attack-effects.md`（攻擊特效），06 是 `06-export-and-register.md`（匯出、登記、站位）。

下面的指令都在 `cd $F` 之後跑。讀下載來的圖時，自己寫的 Python 一律加 `-I`。

目錄：[1 原則](#1-原則) · [2 母圖](#2-母圖讀格與檢查) · [3 姿勢讀格與修補](#3-姿勢圖讀格與修補) · [4 待機](#4-待機) · [5 攻擊](#5-攻擊) · [6 受傷](#6-受傷) · [7 走路](#7-走路只有敵人) · [8 修補工具](#8-本機修補工具) · [9 特別角色](#9-特別角色) · [10 打包與凍結](#10-打包確認凍結) · [11 坑](#11-坑)

## 1 原則

- 設定稿和像素母圖一定由 Flow 出。本機只做母圖出來之後的修改。本機逐格排母圖時，自動檢查全過、臉卻不能用。
- 本機寫出的每個顏色都要是母圖（或那張姿勢圖）已有的顏色。打包的去背檢查會擋掉新顏色。
- 一次性的修改寫成腳本放 `$F/requests/<slug>-…`，重跑要得到同樣結果。不要手改 PNG：重建時會被蓋掉。
- 不改 `$F/art/pixel/` 的讀格原檔。腳本讀它，寫到 `$F/sprites/`。
- 每改一張都放大看。自動檢查看不出臉和手好不好看。

兩邊的差別：

| | 玩家 | 敵人 |
|---|---|---|
| 面向 | 右 | 左 |
| `master.height` | 83（讀出約 80–86 列；連頭飾超過 86 列會出舞台上緣） | 一般 72；駝背 80；騎馬 84；大型到 88 |
| 走路 | 沒有 | 近戰才有 |
| 打包 | 每個動作寫 `"closedOutline": false` | 預設；有一格寬的細線或鏤空才寫 false |
| 受傷 | `lean_back.py` | `lean_back.py`（`"facing": "left"`），做不出來才用 Flow 姿勢 |

## 2 母圖讀格與檢查

### 2.1 看 intake 印的量測

`intake` 對每張母圖印三件事。用暫存區讀一次，不寫進 `sprites/`。

| 印出的字 | 意思 | 過的標準 | 沒過 |
|---|---|---|---|
| `drawn in N rows, asked M` | Flow 實際畫幾列 | 差 10% 以內 | 印 `!!` 就先看臉再決定。有通過的例子 |
| `drawn too finely`（量值小於 0.5 格） | 畫得比尺規細，讀格會漏格，眼睛和頭髮先糊 | 沒印（好圖 0.77 以上） | 看臉；多半重送。此時它印的列數不準，數 sprite 的列數 |
| `colour changes fall on every second line` | 用兩倍大的方格畫，解析度少一半 | 約 0.50；大於 0.60 不可用 | 重送 |

### 2.2 讀格

設定檔寫 `master.take` 後：

```bash
cd $F
$PY tools/character.py build <slug> master
```

產出 `art/pixel/<slug>-redraw-t<N>/` 和 `sprites/<slug>/<slug>.png`＋`.json`。透明背景的圖會先自動鋪回底色（`tools/alpha_to_key.py`），因為讀格工具只認純色底。

`master` 的欄位（改了尺規相關的要重備請求，見 02）：

| 欄位 | 用途 |
|---|---|
| `cell` | 尺規一格幾 px，不寫＝8。9 px 常被畫得更細 |
| `rulerColors` | 尺規顏色數，不寫 16；棕、綠糊在一起用 32 |
| `readColors` | 讀圖留幾色，不寫 48。每張 48 和 64 各讀一次，挑臉好的 |
| `line` | 外框色（例 `#1e130f`）。外框是純黑時要寫這個；只在提示詞寫「不要黑」沒有用，因為讀格用尺規的外框色收邊 |

64 色比較讀法（`<H>` 是請求資料夾名裡的列數，`<N>` 是 take）：

```bash
cd $F
$PY $SK/generate2dsprite/scripts/pixel_look.py redraw --image art/inbox/<slug>-redraw-take<N>-onkey.png \
  --request art/pixel/<slug>-ask-h<H> --name <slug> --output-dir art/pixel/<slug>-redraw-t<N>-c64 --colors 64
```

64 色好就在 `master` 寫 `"readColors": 64` 和 `"read": "art/pixel/<slug>-redraw-t<N>-c64"`。

換 take 後一定要加 `--force` 重建，再看 `sprites/<slug>/<slug>.json` 的 `source.image` 是不是那一張。不加時工具印 `[kept]`、沿用來源圖。

有 `requests/<slug>-fix_master.py` 時，`--force` 重建母圖會停下。要重建就加 `--overwrite-fixed-master`，跑完再跑那支腳本，之後依賴母圖的姿勢也要重做。

### 2.3 看臉（交給管理者看）

放大臉，和設定稿、兩三個已通過的角色並排。放大任一塊：

```bash
cd $F
$PY -I -c "
from PIL import Image; import sys
a=Image.open(sys.argv[1]).convert('RGBA').crop(tuple(int(v) for v in sys.argv[2].split(',')))
o=Image.new('RGBA',(a.width*14,a.height*14),(112,118,130,255)); o.alpha_composite(a.resize(o.size,0)); o.save(sys.argv[3])
" sprites/<slug>/<slug>.png 12,8,34,30 <輸出.png>
```

過的標準：兩隻眼睛都在（先放大數；瀏海蓋眼在縮小圖看不出來）；臉和髮、衣不混色；遊戲大小看得出是誰；小裝飾放大和 2 倍各看一次，不可以像字母、數字、骷髏，3–5 格的裝飾不要有洞。接近側臉只剩一隻眼可以接受，但要管理者決定，不在本機補眼。

**臉要夠高（只管玩家，敵人不用）**：`$PY -I tools/face_height.py <slug>` 印下巴、眉毛離地幾格，和現有玩家的最低、中間值比。下巴 58 以上過；54–57 看臉的寬窄位置，要試匯入跑 `face_cover*.test.ts` 才知道；53 以下敵人的攻擊一定蓋掉超過 12 %（數字來源在工具檔頭）。臉＝眉毛列到嘴列，不含鬍子和瀏海；找不到就給 `--face 眉毛列,嘴的下一列`。設定稿先估：`--design art/master/<slug>/master.png --chin <嘴下緣的 y>`。

### 2.4 能本機修的和一定要重送的

| 本機修 | 重送（02） |
|---|---|
| 整列刪除或重複（只動沒有臉和手的列，`move_rows.py`） | 臉或手本身的大小、位置不對 |
| 雜格、小洞、外框缺口 | 臉看不出、眼睛被蓋 |
| 錨點不在兩腳中間 | 方格兩倍大、畫得太細到臉糊 |
| 頭飾、天線超高（`summoner-fix_master.py`、`hacker-fix_master.py`） | 面向反了、姿勢體型和來源圖不符 |
| 細格畫法讀出的糊臉，照原圖逐格重排（`shaman-fix_master.py`） | 多出武器、肢體、特效 |
| 手、武器的位置或長度略偏 | 手和手臂整個接不起來 |

不要整張等比縮放，會更糊。母圖不好就重送一張，它決定後面一切。

**臉太低怎麼救（不重出圖）**：頭髮以上的帽子、羽毛抽掉幾列，袍襬和靴子重複同樣列數，總高不變、不畫新格。那些列要避開手臂會動的高度；母圖和讀回的姿勢圖用同一組列號：先 `$PY -I tools/move_rows.py <slug> --drop 3,6,12 --double 67,73,78 --out <新資料夾>` 看結果和它印的手臂重疊數，再把 `move_rows()` 寫進母圖和姿勢的修補腳本（用法在工具檔頭）。抽列和重複列之間的東西整段上移（y 變小），`lean` 的列號、發光點要重量。在做任何動作之前改好。

### 2.5 錨點

讀格工具只抓後腳。**做任何動作之前**把錨點改到兩腳外緣的中間，否則遊戲裡站偏十幾格。

- `cd $F && $PY -I tools/anchor_feet.py <slug>`（`--dry-run` 只看）。它寫 `anchor`、`anchorFromFeet`、`anchorNote`（有 note 工具才沿用）。下襬或尾巴垂到腳邊用 `--rows` 調小。
- 規格 `notes` 寫一行。重建母圖會蓋掉，要再跑；有 `fix_master` 腳本的在裡面呼叫 `anchor_feet()`（工具檔頭）。漂浮角色不用它，手改到最低那塊布。

`lean_back.py` 會檢查：差超過 2 格又沒有 `anchorNote` 就停下並印中間值。

## 3 姿勢圖讀格與修補

```bash
cd $F
$PY tools/character.py build <slug> takes      # 每張讀回，排成 review/<slug>-pose-takes.png
```

先縮到遊戲大小（一格 2 px）看舉起的手有沒有一路連到肩膀，斷開就先修，再做後面的。然後交給管理者看：姿勢、同一張臉、武器一樣大、沒有第二把、沒有特效。選定後每個姿勢寫 `"take": N`。
讀格產出在 `art/pixel/<slug>-<姿勢>-g<N>/`，json 的 `masterAt` 是母圖左上角在姿勢圖的哪一格。母圖錨點改過之後，舊讀格 json 的 `anchor` 是舊值，腳本要用母圖現在的錨點。

自己重讀一張（一般不用，`build` 會做）：

```bash
cd $F
$PY tools/pose_relaxed.py --image art/inbox/<slug>-<姿勢>-take<N>-onkey.png \
  --request art/pixel/<slug>-ask-<姿勢> --name <slug>-<姿勢> --output-dir <新資料夾>
```

### 3.1 自己寫修補腳本

讀格可以直接用就不必寫。要改時抄一支現成的：

| 要做什麼 | 抄哪支（`$F/requests/`） |
|---|---|
| 讀圖照用、補一張過渡格 | `rogue-fix_attack.py` |
| 上半身後移、個別顏色換回母圖色 | `dancer-fix_attack.py` |
| 弩、槍整組往身體平移，拿掉弦 | `ballista_engineer-fix_attack.py` |
| 開火：砲口上跳、上半身後退、腳不動 | `steamwright-fix_attack.py` |
| 弓弦重畫 | `huntress-fix_attack.py` |
| `beside` 四張姿勢收窄到身後 26 格、上身後斜、補「再蹲低一點」的中間格 | `rogue-fix_steal.py` |
| 長杖沿手滑動 | `summoner-fix_attack.py` |
| 圓環杖頭 | `priestess-fix_poses.py` |
| 武器抽掉中間幾欄縮短 | `shaman-fix_poses.py` |
| 手沿用母圖像素 | `frost_witch-fix_poses.py` |
| 前臂斜著往下移（空手角色用母圖做 `raise`） | `shadowmancer-fix_attack.py`，函式 `pose_copy.sheared` |

`requests/pose_copy.py` 是共用小函式：`read(slug, pose)` 讀讀格，`moved(a, step)` 逐格水平移（自動補縫，兩側各多 4 欄），`write(...)` 寫成 `sprites/<slug>-<姿勢>/`（只覆蓋自己寫過的資料夾）。搬格後邊上露出亮色格就用 `closed(a, was)` 補外框：沒橫移的 `was=edges(原圖)`，用過 `moved` 的 `was=edges_after(原圖, step)`。
`sheared(a, box, down)` 把一塊逐欄上下移：`box` ＝前臂、袖子、手的框 `(x0,y0,x1,y1)`（含兩端），`down(x)` ＝那一欄往下幾格（負數是往上）。手肘那側移得少、手那側移得多，一次就像手臂放下一點。下面是面向右的例子；面向左時欄的大小順序反過來。移完放大看手肘接縫和原位置有沒有露洞。

```python
from pose_copy import sheared, write
down = lambda x: next(n for col, n in [(46, 2), (48, 3), (51, 4), (999, 5)] if x < col)   # 手肘 2 格，手 5 格
raised = sheared(master, (44, 29, master.shape[1] - 1, 53), down)
write("requests/<slug>-fix_attack.py", "sprites", "<slug>", "raise", raised, [0, 0], "母圖前臂斜移到 cast 的一半")
```

本機做出的姿勢在規格寫 `"given": true`，`build` 才不會重讀蓋掉。修過的姿勢另取名字（請求叫 `steal-coil`，修好的叫 `theft-coil`）：同名會寫進同一個 `sprites/<slug>-<姿勢>/`，重讀時互相蓋掉。

### 3.2 長武器

- 姿勢圖只求手、袖、身體畫對。槍、弩、長武器常被畫長 6–13 格，提示詞寫長度沒有用。
- 收短：整組往身體移，或抽掉中間幾欄幾列，拳頭和尖端形狀不動。斜的要沿斜線移。收短時前手到槍口至少留 6 格。
- 長度（玩家槍、弩）：離兩腳中間約 33–35 格，最多 38 格。再用真舞台量（06〈5〉）。
- 直的長條（尺、杖身、槍身）可以用 `long_weapon.py` 照母圖粗細重畫。它只畫直條；弩臂、弓臂、斧頭另外處理。
- 手和手臂要 Flow 出。不要在本機轉武器再貼手：前臂接不起來、邊緣成階梯。
- 開火那張的弦、箭、手上東西由圖畫還是特效畫，先定一種（05），凍結前看一次圖上有沒有重複。特效畫弦時，圖上的弦要拿掉；裝著的箭由圖畫。

## 4 待機

一輪不超過 3 秒：選角畫面會先播完一輪待機。兩種做法：

**(a) 本機做兩張姿勢**（玩家多數用這個）：`lean_back.py` 一次做出 `idle-low`、`idle-blink`、`hurt-light`、`hurt`。

```bash
cd $F
$PY -I tools/lean_back.py requests/<slug>-lean.json      # 第二個參數給資料夾就寫到那裡（試做用）
```

```json
"idle": {"kind": "compose", "loop": "cycle", "closedOutline": false, "base": {"room": "4,3,4,3"}, "frames": [
  {"pose": "master", "ms": 640}, {"pose": "idle-low", "ms": 600}, {"pose": "master", "ms": 420},
  {"pose": "idle-blink", "ms": 120}, {"pose": "master", "ms": 260}, {"pose": "idle-low", "ms": 600}]}
```

**(b) 程式下沉**（敵人，部分玩家）：`{"kind": "program", "loop": "cycle", "sequence": "b,d,b,bk,b,d", "ms": [700,650,380,120,200,650]}`。
`b` 原樣、`d` 上半身下沉 1 格、`k` 閉眼（要寫 `eyes: "x,y:x,y"`）、`h` 身沉頭不沉、`uN` 上浮 N 格（漂浮用 `b,u1,u2,u1`）。大型敵人節奏放慢到每張約 800 ms。

```bash
cd $F
$PY tools/character.py build <slug> idle
```

### lean 設定檔

範例 `requests/ninja-lean.json`、`requests/steamwright-lean.json`。欄位全部寫在 `tools/lean_back.py` 檔頭。要點：

- `sink`：待機下沉時，這一列以上整體降 1 格。選靴子或小腿直的地方。
- `face.clear`：先把張開的眼（含上睫毛）塗成膚色，再畫閉眼線。不清睫毛會看起來像兩對眼。
- 眼睛只有一列高：閉眼線畫在原本那一列。重受傷畫外高內低的斜線、最多兩列；不要畫「> <」，像在笑。
- 眼睛三列高：閉眼線畫在最下一列。
- 戴眼鏡：鏡框留著，鏡片裡一條深橫線；重受傷嘴張開。
- 眼鏡、嘴的顏色都從母圖挑。
- `groups`：背包、馬尾、前伸的手、武器另訂移動量。`on_top` 的蓋在身體前面。框要框到最尖那一格，少一列會留下孤立黑點；工具會數碎塊並停下。

過的標準：四張放大看臉和武器尖端；沒有碎塊、斷線、洞。

## 5 攻擊

攻擊全用姿勢圖組，不拍影片（影片會把武器拉長、多揮一次）。

### 5.0 動多少看角色

攻擊看起來單調，多半是只有手在動，身體和腳鎖在母圖的位置。做法不是一律全身動，是先決定這個角色會怎麼打（05〈1.1〉），該動的地方真的動。要衝、跳、轉身的姿勢，臉還是用母圖的，但整顆頭跟著身體移動、傾斜，不要為了對齊臉把身體鎖回原位。

### 5.1 幀序與毫秒

都是 `"kind": "compose", "loop": "oneshot"`，寫 `base.room`（站姿四周留的格 `L,T,R,B`，姿勢要放得下）。有 `base` 就至少要一張 `master` 幀。

| 打法 | 幀（姿勢:ms；`*`＝事件） | 總長 | 範例規格 |
|---|---|---|---|
| 玩家施法 | master:60 raise:160 cast:380*`custom:cast_start` release:220*`hit` release:100 master:90 | 1010 | `dancer.json` |
| 施法（出手短） | 同上但 release:160 | 950 | `necromancer.json`、敵人的 `lich.json` |
| 投擲、手上有東西 | …release:160*hit belt:360 raise:60 master:40 | 1220 | `alchemist.json` |
| 投擲後再扯回來 | coil:100 coil-low:120 coil-deep:160*cast_start coil-low:70 coil-deep:90 swing:60 swing-on:50*hit throw:90 throw-low:260 yank:110*`custom:yank` yank-low:170 yank:60 master:80 | 1420 | `rogue.json` |
| 玩家槍、砲、重弩 | master:60 raise:160 aim:380*cast_start fire:240*hit raise:100 master:60 | 1000 | `sniper.json`、`steamwright.json` |
| 玩家近戰（衝刺） | master:40 dash:120 windup:200 strike:120*hit follow:160 master:100 | 740 | `assassin.json` |
| 敵人近戰 | master:60 raise:~110 windup:~250 strike:90*hit follow:~150 master:90 | 約 750 | `goblin_2.json`；重武器 `ogre.json` 加一張 swing:45 |

- **收回那格（出手後的下一張）預設用 `release`**（或 `cast`）。只有 `raise` 剛好落在出手和站姿中間才用它（槍放低一半這種）。直接沿用 `raise` 常讓放下的手或杖又舉高一次，像閃一下。有些做完的角色是 `raise`，照抄前先比三張的手高。
- **`raise` ＝站姿和 `cast`（敵人近戰是 `windup`）的正中間**。用手的格座標算：兩邊相加除以 2。只寫「從 cast 低幾格」容易低回站姿高度，等於沒動。

抄來的設定檔（`tools/new_spec.py`）沒有 `actions`、`game`：**施法、敵人近戰的可貼骨架在 `03-skeletons.md`**。
- 出手那張停到光的尾端離開武器：有飛行物時用 220。
- 事件：`hit`＝打中或放出。施法另要 `custom:cast_start`。
- 揮刀那下中心跳很大是正常的：寫 `"jumpOk": [[2,3],[3,4]]`（幀號從 0）。`report` 對超過 2.5 格的跳動報錯，確認是故意的才寫。

### 5.2 發光點、刀尖、槍口

- 寫在姿勢上：`poses.<名>.emitter` 或 `.tip` ＝ **那張姿勢 sprite** 的格 `[x, y]`。寫在動作的幀上時，座標改以母圖左上角起算。
- 施法：手心、指尖、杖頭、琴頭（從看得出道理的地方出）。槍砲：槍口**外框上下左右取中間**。重弩：弩中央的弦道上。近戰：真正的刀尖。
- 近戰要寫 `hit` 前、`hit`、`hit` 後三張的 `tip`。姿勢搬動或換過就重量。蓄力刀尖太高太後，刀光弧會衝出舞台，改點在護手旁的刀身（`undead_knight.json`）。
- 發光點在地面、不在圖上（影子、地刺從腳邊出來）：照樣填姿勢 sprite 的格，用那張 sprite json 的 `anchor` 換算。面向右 `x = 錨點x + 前`、面向左 `x = 錨點x − 前`，`y = 錨點y − 高`。例（`shadowmancer`，錨點 `[28,82]`）：前 20、高 1 ＝ `"emitter": [48, 81]`，`report` 印 `[20.5, -0.5]`，那一格是空的，3 格內有人物就不警告；離得更遠會印 `<-- this cell is EMPTY`，確認是故意的即可。
- 量法：用 2.3 的放大指令或 `$PY tools/peek_frames.py <frames 資料夾> 0,1,2 <輸出.png>`。
- `build` 之後 `report` 印每張在 set 裡的格座標、離錨點多遠，以及匯入指令要帶的 `--emitter`／`--blade`。出現 `<-- this cell is EMPTY` 就是點錯格。
- 敵人近戰的打中距離由匯入腳本取 `hit` 那張最前面一格（`report` 的 `front-most cell`）。

```bash
cd $F
$PY tools/character.py build <slug> attack --force
$PY tools/character.py report <slug>
```

敵人打中姿勢定案就用真圖算走不走得到玩家，步幅和右寬的上限在出走路影片前就知道：

```bash
cd $F
$PY tools/stage_mock.py <slug>            # 只支援敵人（面向左）
$PY tools/stage_hit.py <slug>             # 看到 DOES NOT WALK 就要處理（06〈5〉）
```

玩家的舞台圖用 `tools/old_player.py stage <slug>`（02）。

### 5.3 量長度和身後

- 右緣與左緣取**所有動作裡最寬的那一張**：它決定站位。一張甩出的披風尖會讓敵人每個動作都往旁站（`clip_right.py` 收掉）。
- 玩家攻擊往身後不要超過站姿（站姿後面不到 22 格的，以 22 為準）。開火的後座多半畫在圖上：上半身連武器後退 1–2 格，腳不動。
- **攻擊時武器要和待機一樣長（差 1.2 倍以內），匯入前逐張量**：量武器兩端的直線距離，待機一張、攻擊每一張。舉起、拉滿、放出、收回都是同一把，只有角度和彎度可以變。例子：`archer` 待機的弓 47 格，攻擊卻畫成 70–83 格（比身高 80 還長），玩家看到的是「拉弓時弓放大」。修法不是縮圖（會糊、線寬不一），是清掉舊弓、用同一把乾淨的弓按各張角度重畫，手、身體、箭不動（`requests/archer-bow_redraw.py`，攻擊 0–10 張約 56 格、收回的第 11 張 52 格）。重畫的那把形狀也要和待機同一把（弓梢的鉤、握把的凸飾、弓臂的節和明暗）：長度對了、形狀換了，一樣看得出來。
- **弓和弦的顏色要和待機一樣，匯入前要量**：只取弓的格子，逐張量亮色（亮度 40 以上）的平均亮度和金色比例，和待機那把差 10% 以內；弦用待機的米色，不畫成深色。`requests/archer-bow_redraw.py` 會印出每一張和待機的數字。
- **飛行物和武器是同一套**：也要有深色描邊、用角色身上的色票（分明暗，不整條同色、不用純白和亮橘）、不比武器長。例子：`archer` 的箭原本 63 格、沒描邊，比弓（56）還長，看起來像別的遊戲貼上去的；改成 40 格（匯入腳本的 `draw_arrow`，任何角度同一套畫法、箭桿固定 1 格）。箭變短不能改到命中時刻：manifest 的 `projectile.timedLength` 記原本的長度，遊戲照它算飛行時間。

### 5.4 整個人換位置、兩腳離地的姿勢

一般的 `ask-pose` 靠找回母圖的格子對位，只適合「母圖大部分沒動」的姿勢。整個人抬高 1–4 格會**被拉回地面而且不報錯**，8 格以上被拒收。腰、兩腳都換位置的姿勢（蹲、衝、跳、弓步）改用 `"how": "beside"`：母圖在左邊當尺規，右邊畫同一個人的新姿勢，一張 3:2 的圖。只有手動的姿勢照舊。

設定檔要寫兩個地方，之後的指令和平常一樣（`requests`、`intake`、`build takes`、`build poses`）：

```json
"master": {"head": {"box": "14,0,45,24", "without": ["14,10,18,24"]}},
"poses": {"leap": {"how": "beside", "weapon": "moves", "motion": "…", "stand": {"lift": 12, "top": 89, "x": 3, "wide": 74},
                   "swing": "the braid is as long and as thick as now, it flies UP and back to the left …", "detail": ["…"]}}
```

| 欄位 | 寫什麼 |
|---|---|
| `stand.lift` | 最低那一格離地幾格。腳掌或腳尖碰地都寫 0，跳起來寫離地的格數。地面＝母圖最低那一格的下緣 |
| `stand.top` | 最高那一格離地幾格，頭髮、布、武器都算。蹲低就比母圖矮 |
| `stand.x` | 兩腳中間比站姿的兩腳中間往前幾格，往後寫負的。圖上左右沒有意義，照草圖填；讀完看對照圖再調 |
| `stand.wide` | 草圖從最左到最右寬幾格。寫進提示詞，放不下會先報錯 |
| `stand.move` | 讀完想再抬高幾格才寫，會記進 json |
| `stand.head` | 平常不寫。`false`＝不貼母圖的頭（轉到背面、沒有臉可以貼的姿勢）；`{"turn": 往前傾幾度, "at": [x, y]}`＝自動找錯時手動指定 |
| `master.head` | 母圖頭的框 `x0,y0,x1,y1`（格，兩端都含）。`without` 挖掉會甩動的東西（頭帶尾巴、辮子），它們留用新畫的 |
| `swing` | 會甩動的東西、這一張甩到哪。提示詞會要求長度和寬度不變、只有方向變。每張都一樣就寫在 `prompt.swing`；沒有就寫 `""` |
| `detail` | 選填，一句一項：只有這張要提醒的（哪裡要留空）|

- 這種姿勢不能寫 `room`、`changed`、`feet`、`smallest`、`minShare`、`reader`（會報錯），`prompt.keep` 也不會用到（它說的是「留在原位」）。`motion` 要寫腳步、重心、軀幹角度，格數和「第一個人」比。
- 讀回來會量 `lift`、`top`，**和設定差超過 2 格就報錯，什麼都不搬**。先看圖：畫錯就重送；畫得好就把量到的數字寫進 `stand`。差 2 格以內照畫的留著，`build takes` 會印出量到的和設定的。
- 整個人是重畫的，所以頭會自動換回母圖的頭：找出位置和傾斜（每 5 度一階），貼上去，外圍 2 格內多出來的舊頭清掉。相似度低於 0.5 就報錯。
- 自動傾斜 5 度時，頭的右半會往下錯一列：額飾斷成兩截、嘴巴歪。放大看到就在 `stand.head` 寫 `{"turn": 0, "at": [讀回紀錄 `head.at` 的兩個數字]}`，`build <slug> pose:<姿勢> --force` 重讀。頭擺正後，原圖頭飾多出來的尖端用母圖的格子蓋掉（`requests/valkyrie-fix_attack.py` 的 `wing()`）。
- 看 `art/pixel/<slug>-<姿勢>-b<N>/<slug>-<姿勢>-review.png`：上面是原圖，左下是讀回來的，右下是貼好頭的，淡影是站姿，黃線是地面。武器長度照母圖重量，太長照 3.2 收短。
- 攻擊的第一張腳要踩在地上：`report` 的地面檢查只看第一張，中間離地不會報錯。近戰的第一張直接用蓄力，不要先放站姿：連續答對時上一擊會直接接到第一張，先站直 30 ms 臉會往後閃一下（`valkyrie` 50 px，直接接 `coil` 是 10 px）。要看起來勻速的幾張（轉圈）每張寫 67 或 83 ms；75 ms 在 60 Hz 的手機上會變成 5、4、5、4 個畫面，一快一慢。
- `report` 會印 `finish warning: … the clip redrew the figure` 和 `the figure's centre jumps`：整個人換位置本來就會這樣。先看 `review.png` 確認是故意的，再把那幾格寫進 `jumpOk`。
- 工具是 `tools/pose_beside.py`（開頭有完整說明）。
- **先算舞台，再動圖。** 玩家站哪裡只看待機圖，姿勢再寬也不會讓他往右站。`$PY -I requests/stage_room.py <slug> <姿勢>…` 印出身後剩幾格（負的＝被舞台邊切掉）、離最近的敵人幾 px。身後放不下，先讓那幾格往前移（只改姿勢 json 的 `masterAt`、`anchor`），前面也放不下才收窄圖。範例 `requests/dancer-fix_dance.py`：張開的裙襬 35 格，前移 9 格就不用收。**整個攻擊最寬 119 格**（身後最遠＋身前最遠，各張一起算）：超過時選角畫面所有角色一起從 3 倍縮成 2 倍（遊戲的 `previewScale.test.ts` 擋）。**長武器的 `tip` 寫打中敵人的那一點，不一定是刀尖**：離錨點最多 79 格（307 寬的舞台上 `goblin` 最近），再遠就刺過頭、也沒有距離可以衝。範例 `requests/samurai-fix_attack.py`：刀尖 88 格，`tip` 寫刀身中段 66 格；身後的刀改成往下指，從 48 格收到 30 格（只轉刀身會在鍔那裡折一角，像刀斷了：柄要一起轉，和刀身同一條線）。
- **Flow 會照動作畫，不太照格數畫。** 那張要求離地 12、最高 89、寬 74、斧頭和母圖一樣 66 格，畫出來是 10、106、80、76：後腿伸直了，人就高 17 格。工具會擋下來（報錯）。讀回來一定要量武器長度，並對照舞台上限（最高點 91 格）。長槍要求 88 格，四張畫成 95–108 格：不用重送，在本機抽掉桿和刃的幾欄、槍尾往拳頭移（`requests/dragoon-fix_attack.py` 的 `take()`、`put()`）。武器超過 69 格工具不認得長度（`is not a weapon length`）：姿勢的 `weapon` 寫 `none`，樣子和長度寫進 `prompt.looks`。
- **姿勢對、只有長武器畫長了：在本機收短，不用重送。** 把斧頭那一端和柄尾各沿著柄往手的方向搬幾格（`requests/valkyrie-fix_attack.py` 的 `slid()`，直的格數照柄的斜度算），`coil` 76→65、`leap` 83→68 格。再排腳的位置：相鄰兩張同一隻腳離錨點一樣遠，就像釘在地上；一張圖的身體整個在前或在後時，看下一條。
- **每張攻擊圖的身體要在站姿身體的位置或前面，不可以畫在後面。** 遊戲把 `tip` 對準敵人，差多少就衝多少；身體畫在錨點後面幾格，衝刺就多幾格，換圖時變成臉的跳動。`valkyrie` 第一版的 `slam`、`pull` 在後面約 31 格：起跳時臉倒退最多 40 px，收招換回站姿時往前跳約 60 px。把這兩張的 `STEP` 往前 31 格（`requests/valkyrie-fix_attack.py`），衝刺自動少 31 格，打中時在舞台上的位置、特效都不變，兩個問題一起消失。不要用拆小步去遮：起跳拆三步量起來是 8 px，連續答對時還是倒退 28 px，收招也沒有好。移完重看 `base.room`（左右留白要跟著改）、最寬 119 格、`tip` 最遠 79 格。
- **有衝刺的攻擊要量臉，不要量右邊緣**：每一刻臉的位置＝錨點在舞台上的位置（衝刺算進去）＋臉離錨點幾格。相鄰兩個畫面倒退或前跳超過 8 px 就放慢看。三種情況都要量：只打一下、敵人走到面前（衝刺 0）、上一擊的 `hit` 那張還停著就再答對。蹲著的人站起來、頭往後回到腳上方是動作本身，不算。
- 不要用 `pixel_look.py view` 印的 `solesBelowMasters` 當離地高度：它找至少 6 格寬的一列當腳底，腳尖著地會被說成離地 1–3 格。

## 6 受傷

時間：master:40 hurt-light:70~80 hurt:150~160 hurt-light:80 master:80。身體重的敵人用較長那組。

```json
"hurt": {"kind": "compose", "loop": "oneshot", "closedOutline": false, "base": {"room": "6,10,16,4"}, "frames": [
  {"pose": "master", "ms": 40}, {"pose": "hurt-light", "ms": 70}, {"pose": "hurt", "ms": 150},
  {"pose": "hurt-light", "ms": 80}, {"pose": "master", "ms": 80}]}
```

- **玩家**：用第 4 節的 `lean_back.py`，不送圖。頭和上身逐列後移，輕約 3 格、重 5 格；閉眼、張嘴或咬牙；腳不動。長袍角色最合適。
- **敵人**：優先照母圖改。`lean_back.py` 的設定寫 `"facing": "left"`、`"poses": ["hurt-light","hurt"]`、`"outline": "#1e130f"`，`rows` 的數字一樣是「往後幾格」（往右）。它做不到的（手和武器另外動很多）才抄 `requests/dark_nun-fix_poses.py`、`boar-hurt_from_master.py`，再不行才送受傷姿勢。
- 受傷圖往後傾時，朝前那一緣不可超過待機那張，否則遊戲把腳往旁推。
- 模型畫的受傷臉常像另一個人：貼回母圖的臉，再改眼和嘴。
- 過的標準：用程式量頭的位移，放大臉並排看；附一排和已通過角色的受傷對照。不要從縮小圖估。

```bash
cd $F
$PY tools/character.py build <slug> hurt --force
```

## 7 走路（只有敵人）

影片請求與提示詞見 02。影片放 `clips/`，設定見範例 `skeleton_soldier_2.json`（`lock`）、`ogre.json`。

```bash
cd $F
$PY tools/character.py build <slug> clip:walk     # 讀格、清地線（clips.walk.stripGroundLine）、量步伐（measure）
```

1. 看 `frames/<slug>-walk/frames-sheet.png`，挑一個完整循環寫 `actions.walk.pick` 和 `ms`。四足一輪 12–14 張；8 張會一頓一頓。
2. 步幅沒有固定目標：先用 `stage_hit.py <slug> --right <格> --stride 55 --strides 36-80` 量這隻的上限（印出的 `largest stride` 裡最小的那個，`80+` 是至少 80）；影片的自然步幅在上限以內就照影片，超過才縮短（只取腳著地的中段，或重挑格）。例：`tide_captain` 上限 80 以上，照影片用 54。提示詞寫「步子小」沒有用。挑格前用 `$PY -I tools/foot_slide.py <slug> --clip --range 20-60` 看每格最低兩列的左右端點，追一隻著地的腳。
3. `measure` 在武器靠近地面時不準。改追一隻著地的腳：每張往後幾格 × 一輪張數＝步幅，寫進 `game.extraArgs` 的 `["--walk-stride","N"]`。
4. 修走路格用 `$PY -I tools/walk_body.py <slug>`，步驟寫在 `requests/<slug>-walk_body.json`（寫法在工具檔頭；範例 `tide_captain` 兩腳、`rock_troll` 大型、`skeleton_knight` 騎馬雙來源），不再抄一支腳本。影片會重畫整個身體：`lock.parts` 把母圖的頭、軀幹、盾貼回（格式 `名稱:X0,Y0,X1,Y1:replace|interior:最低比例`），看 `lock.review` 的前後圖。頭會前伸的整顆頭一次貼（`requests/zombie-walk_body.py`），分塊會裂一欄。
5. `clearCells` 手清幾格雜點；改完加 `--force`。
6. 腿常暗一階。`report` 印 `look: walk: the lower legs are darker` 就放大並排看，用 `leg_colours.py` 換回母圖色。
7. 高度：`$PY tools/walk_level.py <slug>`（量匯入後的圖，或 `--from review/<slug>/trial-import/enemy`）。body 差 0 到 ±1 正常；平均差 1.5 格以上 exit 1。
8. 管理者看：走路每張排一列＋`npm run view` 用實際速度看。

**著地腳滑動**：`$PY -I tools/foot_slide.py <slug>`（走路 build 完就能量）是粗篩，印 `OK` 就過。它自己找腳，四腳動物常抓到擺盪中或遠側的腳；不是 `OK` 就看放大格子，每半個循環標同一隻著地腳的 x，加 `--marks "0:9,1:14;4:14,5:19" --strip <圖>` 重量，以這個為準：每步移動 6 px 以內過，10 以內看實際速度短片，超過改步幅或重挑格。

走路圖定案前量清楚右寬；它決定站多遠。

## 8 本機修補工具

全部在 `$F/tools/`。寫到新資料夾，看過才換進 `sprites/`。

| 症狀 | 工具 | 指令（範例角色） |
|---|---|---|
| 待機、受傷 4 張 | `lean_back.py` | `$PY -I tools/lean_back.py requests/ninja-lean.json <out>` |
| 直長條武器被畫細畫長 | `long_weapon.py` | 見下方（scholar） |
| 刀被畫長 | `trim_blade.py` | `$PY tools/trim_blade.py --pose art/pixel/goblin-windup-r2-t2/goblin-windup.png --guard 11,10 --tip 28,2 --shift=-4,2 --keep-tip 6 --out <out> --review <png>`（`--shift` 一定用 `=`）。也可寫在 `poses.<名>.trim` |
| 舉起的手擋住角或臉 | `raise_arm.py` | `$PY tools/raise_arm.py --pose art/pixel/dark_lord-windup-g1-trim/dark_lord-windup.png --master sprites/dark_lord/dark_lord.png --cut 23 --arm 6,12 --shift=-4,-5 --weapon 14,12:39,3:4.5 --out <out>` |
| 某張比別張寬、把站位推開 | `clip_right.py` | `$PY tools/clip_right.py --pose art/pixel/dark_lord-hurt-g1/dark_lord-hurt.png --keep 69 --out <out>`（只切右邊） |
| 影片畫了地線 | `strip_ground_line.py` | `$PY tools/strip_ground_line.py --frames frames/goblin-walk --out <out>`（`build` 的 `stripGroundLine` 會自動跑。印 WARNING 就放大選用格的腳底看：`chimera`、`ogre`、`goblin` 是寬腳底的外框，沒有線） |
| 影片把頭胸重畫 | `lock_parts.py` | `$PY tools/lock_parts.py --frames <清過地線的> --out <out> --master sprites/goblin/goblin.png --picks 85,88,91 --part head:10,0,45,26:replace:0.45 --part torso:20,24,37,41:interior:0.30 --review <png>` |
| 影片把臉重畫 | `restore_face.py` | `$PY tools/restore_face.py --frames frames/goblin_archer-attack2 --out <out> --master sprites/goblin_archer/goblin_archer.png --head-box 9,0,38,27 --face-box 13,11,28,25 --picks 9,12,14`（分數低於 0.6 不動，看印出的 `applied`） |
| 走路腿變暗、偏色 | `leg_colours.py` | `$PY tools/leg_colours.py requests/chimera-walk_legs.json --out <out> --labels <png>`（先看 labels 分腿對不對） |
| 姿勢整身移動太大、forge 拒收 | `pose_relaxed.py` | 第 3 節 |
| 透明底的圖要給讀格工具 | `alpha_to_key.py` | `$PY tools/alpha_to_key.py --image art/inbox/rogue-cast-take1.png --request art/pixel/rogue-ask-cast --out <png>` |
| 影片格和精確姿勢拼一段 | `compose_frames.py` | `$PY tools/compose_frames.py --out <out> --item frames/goblin_archer-attack2:9 --item sprite:sprites/goblin_archer-draw/goblin_archer-draw.png:-9,0` |
| 不經規格做呼吸待機 | `idle_frames.py` | `$PY tools/idle_frames.py --sprite sprites/goblin/goblin.png --out <out> --sequence b,b,d,d,b,bk --eyes 16,14:22,15` |
| 臉太低、比例要差幾列 | `move_rows.py` | 見 2.4 |
| 錨點只抓到後腳 | `anchor_feet.py` | 見 2.5 |
| 走路像在滑 | `foot_slide.py` | 見 7 |
| 放大看幾格影片 | `peek_frames.py` | `$PY tools/peek_frames.py <frames 資料夾> 85,91,97 <png>` |
| 量步伐 | forge `pixel_motion.py` | `$PY $SK/video2dsprite/scripts/pixel_motion.py measure --frames-dir <frames> --output-dir <out>` |

`long_weapon.py`（`--bands` 在母圖量一次，每張姿勢用同一行）：

```bash
cd $F
$PY tools/long_weapon.py --pose art/pixel/scholar-raise-g1/scholar-raise.png --out <png> --start 22.3,37.2 --degrees 0 --length 27.6 \
  --bands "-2.25:#1e130f,-1.2:#d8b072,-0.15:#f8ead0,4.5:#c79e64,5.55:#1e130f,6.6" \
  --clear "34-43:38-59,36-42:23-37" --tip "34-42:53-59>-4,0" --in-front "35:23-37,35-41:13-22,34-38:39-44,39-43:37-44" \
  --ticks "#f8ead0,1.5,3,4,1,3,#422c1f"
```

`fix_transition_frames.py`、`pose_input.py` 只用於頭尾釘住的過場影片（舊做法，新角色沒用）。

## 9 特別角色

- **騎馬**（`undead_knight.json`）：`prompt.keep` 寫馬不動、只有騎士上身動；母圖武器立在身前。命中前傾、刀尖過馬鼻。走路挑四蹄各走一次的一輪；四蹄同時著地時間接近 0%，每張身體移動不超過約 10 px。前後腳成對落地就讓後腿提早幾張（`requests/undead_knight-stagger_walk.py`）。馬頭用 `lock` 的 `interior`、`reach` 5 貼回。匯入加 `--near 5`，否則馬眼被當雜點。
- **四足**：影片請求寫 `legs: 4`（02）。pick 12–14 張；前後腿影格可分開挑成輪流落地。腿用 `leg_colours.py`（`chimera-walk_legs.json`，`keep` 留爪色、`tidy` 清洋紅染色）。
- **漂浮**：`idle.sequence` 用 `b,u1,u2,u1`；錨點改到最低那塊布（`banshee.json` 的 `notes`）；`prompt.feet` 設 `free`。
- **沒有腳**（naga）：同樣 `feet: free`。整段走路由本機做時，寫程式產 `frames/<slug>-walk/`，再用 `clips.<n>.frames` 指過去、`"kind": "clip"`（`requests/naga-crawl_from_master.py`）。母圖重建後要先重跑它。
- **長杖**：高低不靠提示詞。收圖後本機沿手滑動到位。敵人長武器施法，發光點不一定在頂端（`dark_nun`：橫桿交叉處）。
- **圓環杖頭**：斜的杖環會畫成方的。貼母圖的圓環、用腳本重畫杖身；每個動作 `closedOutline: false`，否則洞內緣被描黑。
- **細線**（弓弦、天線、鏈）：同樣 `closedOutline: false`。空中的亮線讀格會在兩側加黑邊，像劍；本機拿掉黑邊（`huntress-fix_attack.py`）。
- **紫色角色**：紫離洋紅底太近，讀格會清掉。設定檔寫 `"key": "green"`（`art/specs/<slug>.json` 的 `key` 同色）。身上有綠的不能用。匯入帶 `--key "#00ff00"`（`report` 會自動印）。
- **鮮豔小色塊**（刀上紅線、紅眼）：匯入加 `--rare-max 0`，寫進 `game.extraArgs`；匯入後和素材逐格比。

## 10 打包、確認、凍結

一個人做完整條（沒有另外的管理者）時，本章的「交給管理者看」「管理者通過」就是自己放大看過、照過的標準判斷，合格就往下做和凍結，不停下來等。

### 10.1 build

階段順序：`design master poses clips <各動作> lineup collect report`。指名只跑那幾段。

```bash
cd $F
$PY tools/character.py check <slug>                  # 缺什麼
$PY tools/character.py build <slug> --dry-run        # 只看指令和 [kept]
$PY tools/character.py build <slug>                  # 做還沒做的
$PY tools/character.py build <slug> pose:hurt hurt --force   # 重做指名的
$PY tools/character.py report <slug>
```

**什麼時候一定要 `--force`**：姿勢圖、母圖、take、lock、tip、clearCells 任何一樣改過。不加會沿用舊成品，之後的檢查對舊的跑、全部通過。舊輸出移到 `rejected/_replaced/`，不會刪。

### 10.2 確認成品是新的、對的

```bash
cd $F
$PY -I tools/pack_check.py <slug>       # 要印 unchanged
$PY tools/stale_check.py <slug>         # 沒有輸出＝沒有過期
```

碎塊檢查（本機搬過格子之後；比母圖多碎塊就印 `LOOSE`）：

```bash
cd $F
$PY -I - <slug> <姿勢...> <<'EOF'
import sys, numpy as np
from PIL import Image
from scipy import ndimage
def bits(p):
    a = np.array(Image.open(f'sprites/{p}/{p}.png').convert('RGBA'))[..., 3] > 0
    lab, n = ndimage.label(a)
    return [(int(x[0]), int(y[0]), len(x)) for y, x in (np.where(lab == i) for i in range(1, n + 1)) if len(x) < 5]
slug = sys.argv[1]
for p in sys.argv[2:]:
    b = bits(f'{slug}-{p}')
    print(f'{slug}-{p}', 'LOOSE' if len(b) > len(bits(slug)) else 'ok', b)
EOF
```

過的標準：`report` 是 `checks: all passed`、`lineup verdict: same`；`look:` 行逐條看（多半要處理）；`pack_check` unchanged；沒有 `沿用舊的` 的 `!!!!!!` 行。`finish warning: … differ from the sprite` 在姿勢組的動作是正常的。

看圖（交給管理者；一個人做就自己看）：`sets/<slug>-px/<動作>/review.png`（每格同一人、武器一樣大、頭尾是站姿）、`review/<slug>-lineup-sets/lineup.png`。另做一張攻擊各幀放大＋臉部並排。

### 10.3 凍結

管理者（或自己）通過後：

```bash
cd $F
git add specs/<slug>.json art/specs/<slug>.json sprites/<slug> sprites/<slug>-* sets/<slug>-px requests/<slug>-*.py
zsh tools/check_private.sh && git commit -m "feat(<slug>): idle, attack, hurt"          # 會走路的加 walk
```

凍結後：

- commit 過的 sets 和它用到的 sprites、規格不再改。要改先告訴管理者。
- 要改時只重做那一個動作，再看 `git status sets/<slug>-px`；確認只有預期的格變了，發光點跟著更新。舊版用 `git checkout` 拿回來。
- 匯出到 `game-ready/<side>/<slug>/`（`$PY tools/export.py <slug>`，見 06），一起 commit。
- 自己接到別的遊戲時要給的：set 路徑、尺寸、錨點、各幀發光點（用 `report` 的數字，不要自己算；`clean` 的高和 `cell` 的高差 1，寫清楚是哪一個），最好附匯入指令。

## 11 坑

| 做法 | 會怎樣 | 改用什麼 |
|---|---|---|
| 改了姿勢沒加 `--force` | 沿用舊成品，檢查全過 | 一律 `--force`，再 `stale_check` |
| 換 take 後只 `build` | 母圖還是舊的 | `--force`，看 json 的 `source.image` |
| 錨點晚改 | 待機、受傷全部重組 | 母圖一定案就改 |
| 本機寫了新顏色 | 打包報 `key residue`，整段沒產出 | 換成母圖最近的色（`dancer-fix_attack.py` 尾段） |
| 平移框少一列 | 尖端留一顆孤立黑點 | 框到尖端；跑碎塊檢查 |
| 兩部分移不同格數 | 中間裂一欄透明縫 | 用 `pose_copy.moved`（會補縫） |
| `compose` 全是姿勢、沒有 `master` 幀 | 工具停下 | 頭尾放站姿 |
| 整塊武器往身體移後被衣領蓋住或壓到臉 | 臉被擋 | 原本在上方的身體格疊回武器之上；放大看臉 |
| 用整張等比縮放救細格母圖 | 更糊 | 逐格重排臉、刪重複列 |
| 在本機轉武器角度貼手 | 前臂斷、邊成階梯 | 手臂讓 Flow 出；直條才本機重畫 |
| 收回格沿用 `raise` | 手或杖多舉一次 | 預設用 `release` |
| 預設外框收邊用在細線角色 | 弓弦、環變黑 | `closedOutline: false` |
| 敵人的 `lean` 設定漏 `facing` | 往前倒，不是後仰 | 寫 `"facing": "left"` |
| 看縮小總覽判斷臉和位移 | 誤判 | 放大並排、用程式量 |
