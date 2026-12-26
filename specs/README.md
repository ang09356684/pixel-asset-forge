# 角色設定檔 `specs/<slug>.json` 說明

一個角色一份設定檔，`tools/character.py` 照它做完全部素材。欄位以 `tools/character.py` 原始碼為準；寫錯或多寫的欄位會直接報錯。這份只管欄位。流程看 skill `pixel-character`：`.claude/skills/pixel-character/references/` 的 `02-flow-images.md`（出圖和 Flow 操作）、`02b-no-old-picture.md`（沒有來源圖的新角色）、`03-pixel-art.md`（像素化和動作）。

```bash
cd <這個 repo>; PY=$PWD/.venv/bin/python
$PY -I tools/new_spec.py <最像的 slug> <新 slug>            # 做一份新的：舊角色的句子換成 TO BE WRITTEN，沒寫完 requests 會停
$PY tools/character.py check <slug>                       # 缺什麼
$PY tools/character.py requests <slug> design|master|poses|clips [--dry-run]   # 送 Flow 前的準備
$PY tools/character.py requests <slug> <姿勢> --again       # 同一句再出一張
$PY tools/character.py requests <slug> <名稱> --redo         # 備好但還沒送出，改了設定檔後重新準備
$PY tools/character.py intake <slug> [--dry-run]          # 把 ~/Downloads 的新檔收進來
$PY tools/character.py build <slug> takes                 # 讀回每一張姿勢圖，排成一張圖給人選
$PY tools/character.py build <slug> [階段…] [--force] [--dry-run]
$PY tools/character.py build <slug> pose:hurt hurt --force   # 只重做一個姿勢和用到它的動作
$PY tools/character.py report <slug>                      # 數字與匯入指令
$PY tools/character.py log <slug>                         # 把結果填回提示詞記錄
```

`<slug>` 也可以寫成設定檔的路徑。`--root <資料夾>` 換工作區（試驗用）。

## 一、先弄懂四個詞

| 詞 | 意思 |
|---|---|
| take | 同一個請求拿回來的第幾張圖。檔名 `…-take1`、`…-take2` |
| takes | 第一次要出幾張。**預設 1**（設定稿、母圖、姿勢都是） |
| `--again` | **同一句提示詞**再出一張。用在「句子沒問題，這張運氣不好」。工具會多一個 take，參考圖與提示詞不變 |
| `round` | **換句子重問**。姿勢：先改 `motion`，再把 `round` 加 1，跑 `requests`，會產生新的請求 `<slug>-ask-<姿勢>-r2`。設定稿：見第三節的 `round`。母圖：用 `tools/master_resend.py`。舊的都不動 |

## 二、最外層

| 欄位 | 必填 | 說明 |
|---|---|---|
| `schema` | | 固定寫 `forge.character.v1` |
| `slug` | ✓ | 遊戲裡的角色代號（`enemyDefs.ts`／`playerDefs.ts` 的 key） |
| `side` | ✓ | `enemy` 或 `player` |
| `facing` | ✓ | `left` 或 `right`。敵人 `left`，玩家 `right` |
| `type` | ✓ | `ranged`（弓箭）、`melee`（近戰）、`cast`（施法） |
| `walks` | | 會不會走路。只是給人看的記錄；要走路得自己寫 `clips.walk` 與 `actions.walk` |
| `subject` | 有影片時 | 一句英文描述，放進影片提示詞 |
| `notes` | | 備註 |
| `key` | | 送圖用的純色底：`magenta`、`green`、`blue`。母圖（ask-redraw）和每個姿勢（ask-pose）都用這色。**不寫＝腳本自己挑**（和以前一樣，可能這張綠、下一張洋紅）。`art/specs/<slug>.json` 的 `key` 要寫同一色（`#FF00FF`／`#00FF00`／`#0000FF`），不同會報錯。已經備好的請求不會跟著變，要 `--redo` |
| `promptLog` | | 提示詞記錄寫到哪個檔，不寫＝`requests/<slug>-index-pending.json`。只在自己的電腦，不進 git；`--redo`、`--again`、`log` 也讀寫這個檔 |
| `design` `master` `prompt` `poses` `clips` `actions` `lineup` `game` | | 見下面各節 |

## 三、`design`：設定稿（清晰大圖，定長相）

| 欄位 | 說明 |
|---|---|
| `spec` | 設定稿的描述檔 `art/specs/<slug>.json`（格式照抄 `art/specs/skeleton_soldier_2.json`）。有這欄 `requests` 才會準備 |
| `ref` | 來源圖參考 `art/refs/<slug>-rest-ref.png`。沒有來源圖就不寫，`spec` 那個檔也不寫 `identity_ref`（兩個要一起有或一起沒有）；做法看 skill 的 `02b-no-old-picture.md` |
| `takes` | 第一次出幾張，預設 1 |
| `take` | 選中的那張。寫了之後 `build <slug> design` 才會做 |
| `round` | 換句子重問：改 `spec` 那個檔，寫 `"round": 2`，跑 `requests <slug> design`。新請求 `<slug>-design-t02`，提示詞在 `art/master/<slug>-prompt-r2`；圖的號碼接在已有的後面。要和 `take` 同一輪 |
| `run` `still` `out` `route` | 不用寫，只有設定稿在本機修過時，`still` 寫修好的那張圖。預設 `art/master/<slug>-prompt`（第 2 輪起加 `-r2`）、`art/inbox/<slug>-take<N>`、`art/master/<slug>`、`flow-nano-banana-3` |

## 四、`master`：像素母圖（所有動作都從它出發）

| 欄位 | 說明 |
|---|---|
| `height` | 身高幾列。有這欄 `requests` 才會準備。敵人約 72（遊戲裡 2 倍＝144 px） |
| `takes` `take` | 同上 |
| `cell` | 尺規一格幾 px，不寫＝8。以前由工具挑「放得下的最大格」，常是 9 px：量過，8 px 的 29 張只有 1 張、9 px 的 12 張有 5 張，Flow 沒照尺規的格子畫（畫得更細）。太寬放不下時會報錯，再改小（abyssal_dragon 是 7）。已通過的角色不重產，實際用的格子在請求資料夾的 `request.json` |
| `rulerColors` | 送母圖時尺規的顏色數，不寫＝16。棕色、綠色糊在一起時用 32 |
| `head` | 有 `beside` 姿勢時要寫：母圖的頭在哪 `{"box": "x0,y0,x1,y1", "without": [會甩動的部分]}`（格，兩端都含）。母圖定案後才量 |
| `readColors` | 讀圖留幾色，不寫＝48。做法見下面「讀圖留 48 色還是 64 色」 |
| `line` | 尺規的外框色，例 `"#1e130f"`（深棕）、`"#1e1318"`（很深的紫棕）。母圖的外框會變成同一個顏色。不寫＝設定稿最暗的顏色。`requests` 印 `!! the ruler's outline is …, nearly black` 時就要寫，見下面「外框變黑」 |
| `words` | 這個角色要對 Flow 多說的句子（英文），三欄都可不寫：`size`（全身和頭各幾格高，取代工具原本那句身高）、`face`（眼睛怎麼畫，取代工具原本那句臉）、`more`（接在臉後面，例如頭髮分幾階）。有兩件事工具每次都會自己加，不用寫：外框不是純黑、暗部不用黑色填；衣服每一塊用 2–3 種顏色畫成整片，裡面沒有零星的亮點暗點。可以寫 `{rows}`、`{columns}`、`{cell}`，工具會填實際的數字。不寫時提示詞只比以前多了這兩句（用 scholar、bard 比過）；工具原本的句子改過、找不到要取代的那句時會停下來報錯。範例：`ninja.json` |
| `beside` | 另一個角色的母圖（例 `sprites/goblin/goblin.png`）。送出前先出一張比身高的圖 `review/<slug>-lineup-h<N>/lineup.png` |
| `design` `request` `image` `read` `sprite` | 不用寫。預設 `art/master/<slug>`、`art/pixel/<slug>-ask-h<N>`、`art/inbox/<slug>-redraw-take<N>`、`art/pixel/<slug>-redraw-t<N>`、`sprites/<slug>/<slug>.png` |

有 `requests/<slug>-fix_master.py`、而且 `sprites/<slug>` 的圖和讀出來的不同時，`build <slug> [master] --force` 會停下來、什麼都不寫（不然本機修過的母圖會被蓋掉）。真的要重建就加 `--overwrite-fixed-master`，跑完再跑一次那支腳本（寫到哪裡看它開頭的說明）。

母圖一下載，`intake` 先印 Flow 實際畫的格子大小和列數，和 `height` 差 10% 以上會提醒（`!!`）：
- 「its squares are not the ruler's」：畫得比尺規細。讀圖照尺規的格子取，會漏格，眼睛和頭髮最先糊掉。讀出來的列數看起來正常，所以只看列數抓不到。
- 「the figure itself has the wrong height」：格子對，人畫太高或太矮。
- 「drawn too finely」：色塊比格子小很多，細線、眼睛、布料讀出來會斷或變雜。這時它後面印的格子大小和列數不準，不要看。量法是把同色的連續長度依面積加權取一半的位置，huntress 第 1 張是 0.31 格，其他 48 張母圖最低 0.77，門檻 0.5。

提醒不等於不能用：priestess、shaman、dark_nun 都會提醒，看過臉以後通過了。先看臉再決定。

### 外框變黑

只在提示詞寫「外框不要純黑」沒有用。尺規的外框取設定稿最暗的顏色，讀圖時又用尺規的外框色把新母圖的外框補齊，所以設定稿最暗的地方接近黑，母圖的外框就一定是黑的（huntress 第 1 張是 #060402）。要改的是尺規：在 `master` 寫 `line`。

`requests <slug> master` 做好尺規後會自己量，接近純黑（亮度低於 14，滿分 255）而且沒寫 `line` 就提醒。還沒送的請求，寫好 `line` 後加 `--redo` 重做；已經有圖、要改字句再送一張的，用 `tools/master_resend.py <slug> <第幾輪>`，它也會讀 `line`。

### 衣服畫成整片（固定保留）

固定段落有一句「衣服畫成整片」（`tools/character.py` 的 `ask_outline`，從 `The clothes are calmer than on the first figure:` 開始），說相鄰格子的那句也只管衣服以外（`ask_square_size`）。用 ninja、huntress 的母圖試過，兩隻都有效。規格的 `words` 不用再自己寫衣服要畫成整片。

### 設定稿還沒有，先試母圖的句子

`words` 在第 0 段就要寫好。用來源圖當設定稿的替身試產一次，把整段讀過，看句子有沒有接好、有沒有互相打架、數字會不會被看錯：
```
$PY tools/master_try.py <slug> <暫存夾>
```
不會登記請求，也沒有東西要送。用它抓到過 summoner 的「one solid shape of FIVE squares」：想說的是 5 格寬，會被看成總共 5 格，改成「FIVE squares across」。

### 讀圖留 48 色還是 64 色

每張母圖用 48 和 64 各讀一次，臉放大並排，挑好的那個。scholar 的 48 色把臉頰併成外套的米白，臉上出現色塊；64 色就正常。
```
$PY $PL redraw --image art/inbox/<slug>-redraw-take<N>-onkey.png --request art/pixel/<slug>-ask-h<H> --name <slug> --output-dir art/pixel/<slug>-redraw-t<N>-c64 --colors 64
```
48 色好就什麼都不寫。64 色好就在 `master` 寫 `"readColors": 64` 和 `"read": "art/pixel/<slug>-redraw-t<N>-c64"`。

## 五、`prompt`：每個姿勢請求共用的句子（英文）

漏寫會報錯，這些都是以前漏掉而重送過的條件。

| 欄位 | 必填 | 說明 |
|---|---|---|
| `pronoun` | ✓ | `he`、`she`、`it` |
| `identity` | ✓ | 不能變的臉，例 `the same skull` |
| `keep` | ✓ | 陣列：要留在原位的東西（盾、箭筒、裙擺）。沒有就寫 `[]` |
| `noAdded` | ✓ | 一句話：不可以多出什麼 |
| `weapon` | ✓ | 物件，或 `null`（空手） |
| `weapon.noun` `design` `lengthCells` `lengthFrom` `heldIn` | 有武器時 | 名稱、樣子、長度幾格、從哪裡量起、拿在哪隻手。長度在母圖上量 |
| `weapon.stillClause` | | 武器不動的姿勢改用這句話 |
| `swing` | 有 `beside` 姿勢時 | 會甩動、但長度不能變的東西（頭帶尾巴、腰帶兩端、辮子）。沒有就寫 `""`。姿勢自己有寫 `swing` 就用姿勢的 |
| `looks` | | 只有 `beside` 姿勢會用：還想提醒的穿著，一句話 |
| `unarmed` | 空手時 | 為什麼沒有武器（給人看） |
| `noEffects` | `cast` 必填 | 手上和手旁沒有光、球、煙。特效由遊戲用程式畫 |
| `facing` | | 預設用最外層的 `facing` |
| `feet` | | 全部姿勢的腳：`stay`（預設，腳不動）、`free`（不寫），或自己寫一句。沒有腳的角色（例如 naga）一開始就寫 `free`，不然提示詞會多一句「腳留在原地」 |
| `background` | | **`transparent`（預設）**：提示詞改成要真透明背景的 PNG。**`key`**：舊做法，要純色底，讀回時再依底色去背 |

`background` 對設定稿、母圖、姿勢圖都有效；影片永遠是純色底。附給 Flow 的參考圖兩種都一樣是純色底。

## 六、`poses.<名稱>`：一個姿勢一次請求

名稱用小寫英文，不可以叫 `master`（那是站姿）。

| 欄位 | 說明 |
|---|---|
| `motion` | 這個姿勢的動作，英文。只寫動作，武器長度、腳、臉那些由 `prompt` 自動補。沒有這欄就不會準備請求 |
| `weapon` | `moves`（武器跟著動）、`still`（武器不動）、`none`（空手） |
| `feet` | 只改這個姿勢的腳 |
| `takes` `take` `round` | 見第一節 |
| `label` | 中文說明，寫進提示詞記錄 |
| `note` | 結果備註，寫進提示詞記錄 |
| `changed` | 新角色一律寫 `"groups"`：原位留下的舊手臂、第二把刀會一起清掉。不寫是舊讀法 |
| `smallest` | 至少幾格的差異才讀進來，預設 10。原位殘留幾格舊手的顏色時改小（`fire_mage` 的 `hurt` 用 2） |
| `trim` | 模型把武器畫太長時縮短：`guard`、`tip`、`shift`（都是 `[x, y]` 格）、`keepTip`、`width`、`start`、`review`。詳見 `tools/trim_blade.py --help` |
| `tip` | 近戰必填：刀尖在這張姿勢圖的哪一格 `[x, y]`。`hit` 前、`hit`、`hit` 後三個姿勢都要寫 |
| `emitter` | 施法必填：法術出現的位置 `[x, y]`（手或杖尖） |
| `room` | 參考圖四周多留幾格 `L,T,R,B`。武器會超出畫面，或兩個姿勢分不出來時才寫 |
| `minShare` | 讀回時至少要有多少比例和母圖相同，預設 0.45 |
| `reader` | `relaxed`（預設）或 `forge` |
| `how` | 不寫＝從母圖改（大部分留在原位）。`beside`＝整個人換位置：蹲、衝、跳、弓步。寫了就不能用 `room`、`changed`、`feet`、`smallest`、`minShare`、`reader` |
| `stand` | `how` 是 `beside` 時必填 `lift`、`top`（最低、最高那一格離地幾格），選填 `x`、`move`、`wide`（草圖寬幾格，放不下會先報錯）、`head`。說明和範例看 skill 的 `03-pixel-art.md`〈5.4〉 |
| `swing` `detail` | 只有 `beside` 能用。`swing`：這一張裡會甩動的東西和方向，一段話；`detail`：只有這張要提醒的，陣列 |
| `identity` | 只有 `beside` 能用。這一張看不到臉（背面）才寫：一整句，說朝哪邊、頭上看得到什麼。會取代「朝同一邊、同一張臉」那一句。看不到臉時 `stand.head` 也要寫 `false`，不然會貼上母圖的頭 |
| `on` | 拿另一張**已經讀好的姿勢**當底圖，不用母圖，例 `"on": "grip"`：沒改到的身體和那張一格不差，連續幾格才不會晃。只給「從母圖改」的姿勢用，不能和 `beside` 一起寫；`motion`、`feet` 說的「現在」都是指那張。那張還沒選 `take`、還沒 `build`、名字不存在、繞圈都會報錯；備好請求以後那張又改過，讀回時也會報錯 |
| `request` `image` `read` `readName` `given` `copyReview` | 舊角色才用到，新角色不用寫 |

## 七、`clips.<名稱>`：影片（只有走路需要）

| 欄位 | 說明 |
|---|---|
| `file` | 必填。下載後放的位置，例 `clips/<slug>-walk-t01-veo31lite.mp4` |
| `request.extra` | 英文：怎麼走。有 `request` 才會準備 |
| `request.legs` | 四足寫 `4`：通用段落換成四隻腳輪流走的寫法（四拍慢步、一輪約 1.2 秒、手臂不擺）。不寫＝2，和以前一樣。騎馬的也是 4，但 `extra` 要說明走的是馬、騎士的手不擺 |
| `request.kind` | `walk`（預設，只釘開始）或 `transition`（兩張圖之間的過場，另需 `pose`、`poseIs`、`promptFile`） |
| `request.duration` `action` `label` `baseJob` `baseExtra` | 選填 |
| `stripGroundLine` | `true`：清掉模型自己畫的地線。或 `{"rows": N}` |
| `measure` | `true`：量步伐。可加 `{"facing", "perStep"}`。武器靠近地面時量不準 |
| `points` `note` | 花了幾點、用了哪幾格。寫進提示詞記錄 |
| `reverse` `framesOptions` `fix` `job` `frames` `model` | 過場影片與舊角色才用到 |

## 八、`actions.<動作>`

動作名稱用 `idle`、`walk`、`attack`、`hurt`。共通欄位：

| 欄位 | 說明 |
|---|---|
| `kind` | `program`（程式做）、`compose`（姿勢排起來）、`clip`（影片切出來） |
| `loop` | `cycle`（循環）或 `oneshot`（播一次） |
| `ms` | `program` 與 `clip`：每張幾毫秒的陣列。`compose` 改寫在每一格 |
| `events` | `[{"name", "ms"}]` 或 `[{"name", "frame"}]`。`compose` 可以直接寫在格子的 `event` |
| `closedOutline` | 預設 `true` |
| `finish` | 打包時的細部選項，平常不用寫：`mode start period shortest longest count from to headRows headBox breathe bodyBox bodyLock line flip noTrim` |
| `framesDir` `name` `set` | 不用寫 |

**`program`（待機）**：`sequence` 是狀態串。`b` 原樣、`d` 上半身下沉 1 格、`uN` 整個上浮 N 格（漂浮用）、`h` 身體沉頭不沉；後面加 `k` 是閉眼（`bk`）。`eyes` 寫睜眼的格子 `x,y:x,y`，有眨眼才要；`lid` 眼皮顏色、`row` 下沉抽掉哪一列、`headBox`、`room`、`fps` 選填。

**`compose`（攻擊、受傷）**：

- `base`: `{"room": "L,T,R,B"}` — 整段都是姿勢圖時必填，是站姿四周留的空格，姿勢圖要放得下。
- 一段動作裡至少要有一張母圖（`pose: master`），否則會停下，說 "an action with a `base` needs at least one master frame"。整段都是本機做的圖時（例如 naga 的推進），不要用 `compose`：自己寫一支小程式把每一張排成 `frames/<slug>-<動作>/`（`sprite.png`、`frames.json`、`frames/frame_NNN.png`；`frames.json` 從 `frames/<slug>-idle-prog/` 抄，改 `canvas`、`spriteAt`、`anchor`、`frames`），規格裡 `clips.<n>.frames` 指到那個資料夾，動作寫 `{"kind": "clip", "clip": "<n>", "loop": "cycle", "pick": [...], "ms": [...]}`。例子：`requests/naga-crawl_from_master.py`。母圖重建後要先再跑一次那支程式，再 `build <slug> walk --force`。
- `frames`: 每格寫 `pose`（或 `clip`＋`frame`）、`ms`，可加 `event`、`tip`、`emitter`。站姿寫 `"pose": "master"`，至少要有一格。
- `event`: `hit`＝打中或放出。施法另外要一格 `custom:cast_start`＝魔法陣開始展開。
- `jumpOk`: `[[3, 4]]` — 揮刀那一下本來就跳很大，寫進來檢查才不會報錯。
- `restoreFace` `clearCells`: 用到影片格或要手動清格子時才寫。

**`clip`（走路）**：`clip` 影片名稱、`pick` 要用的格號、`ms`；`lock.parts` 把母圖的頭、軀幹貼回去，格式 `名稱:X0,Y0,X1,Y1:replace|interior:最低比例`，`lock.review` 出前後對照圖。`clearCells` 手動清掉幾格雜點。

走路做完後 `report` 會自己比腿的亮度：最下面 15% 高度（小腿加腳，不算外框），照母圖分成暗、中、亮三階，印出母圖和走路各佔多少。亮階平均少 15 個百分點以上（或暗階多 25 以上）就印 `look: walk: the lower legs are darker …`；這是提醒，不會擋交件，看到就把走路和母圖放大並排看。

`report` 的地面線檢查同時量腳底和上半身（量法同 `tools/walk_level.py`，和母圖比）。腳底和身體都低 = 整張放低，印 `!! ground line: … stands too low`；沒有一張的腳碰到地面線，或腳在地上但身體平均高 0.75 格以上 = `stands too high`，也算錯。只有腳底低、身體沒動 = 走路那隻腳的鞋底多一格，遊戲裡看不出來，只印 `look: ground line: … only the sole is lower`，不用改。走路蹲得太低或某一張突然沉下去不歸它管，匯入後跑 `tools/walk_level.py`。

## 九、`lineup`、`game`

- `lineup`: 不用寫。預設把所有動作排在同一條地平線上比。
- `game.style`: `ranged`、`cast`、`melee`，預設跟 `type` 一樣。
- `game.ramp`: 施法的特效色：`arcane fire frost holy nature steel blood`。
- `game.extraArgs`: 直接加在匯入指令後面。會走路的一定要有步幅：`["--walk-stride", "41"]`（`measure` 量得準時報告會自動帶）。
- `game.projectile`: 弓箭才用，看 `goblin_archer.json`。`game.slug`、`game.key` 平常不用寫。

## 十、少用的欄位（補救影片格時才用）

| 欄位 | 說明 |
|---|---|
| 格子的 `raw`、`clip` 動作的 `raw` | `true`：用沒清地線、沒校色的原始影片格 |
| `clip` 動作的 `wrap` | `[[174, 191], [1, 20]]`：把影片的幾段接成一段再找循環 |
| `lock.reach` | 貼回部位時最多找幾格位移 |
| `framesOptions.room` `refit` `rawEdges` | 傳給 `pixel_motion.py frames` |
| `fix` 的 `stance stanceFrame pose poseFrame learn frames` | 過場影片兩端換成精確姿勢、中間校色（`tools/fix_transition_frames.py`） |
| `restoreFace` 的 `headBox faceBox search minScore picks` | 把母圖的臉貼回影片格（`tools/restore_face.py`） |
| `clearCells` 的 `frame cells why` | 手動清掉的格子，留下記錄。`compose` 的 `frame` 是第幾格（從 0 數），`clip`（走路）是 `pick` 裡的影片格號，不在 `pick` 裡會報錯；`cells` 是畫布上的格 `[x, y]`。走路清在 `frames/<slug>-<動作>-cleared` 這份副本，影片原本的格不動。清完打包還會補外框：貼著身體的格可能變成外框色，不是全透明，要看成品。改了清單要加 `--force` 重做那個動作 |
| `projectile` 的 `frame compare cells exclude png` | 從弓上切出那支箭（`tools/cut_projectile.py`） |

## 十一、最小範例

兩份都用 `character.py check` 跑過：格式正確，只列出「還沒做」的項目。母圖做好後，把 `lengthCells`、`tip`、`emitter`、`eyes` 換成量到的數字。

<!-- example:melee -->
```json
{
  "schema": "forge.character.v1",
  "slug": "example_melee",
  "side": "enemy",
  "facing": "left",
  "type": "melee",
  "walks": true,
  "subject": "a skeleton soldier with a short curved falchion and a round wooden shield",
  "design": {"spec": "art/specs/example_melee.json", "ref": "art/refs/example_melee-rest-ref.png"},
  "master": {"height": 72, "beside": "sprites/goblin/goblin.png"},
  "prompt": {
    "pronoun": "he",
    "identity": "the same skull",
    "weapon": {
      "noun": "falchion",
      "design": "a SHORT curved falchion of rusty dark-red steel with a small iron crossguard",
      "lengthCells": 14,
      "lengthFrom": "the crossguard",
      "heldIn": "his forward hand"
    },
    "keep": ["the round wooden shield stays on his rear forearm (on the viewer's right) exactly as it is now, the same size and in the same place"],
    "noAdded": "no second weapon and no extra armour is added anywhere"
  },
  "poses": {
    "raise": {"weapon": "moves", "changed": "groups", "label": "攻擊：舉起",
      "motion": "he lifts his falchion for a big downward slash: his forward arm (the arm on the viewer's left, the one that holds the falchion) is bent and raised so that his sword hand is in front of his face, and the falchion points straight up"},
    "windup": {"weapon": "moves", "changed": "groups", "label": "攻擊：蓄力", "tip": [30, 2],
      "motion": "he raises his falchion for a big downward slash: his forward arm (the arm on the viewer's left) lifts the sword up and back so that his sword hand is just above the front of his skull, and the falchion points up and back toward the upper right corner; his upper body leans back a little toward the right"},
    "strike": {"weapon": "moves", "changed": "groups", "label": "攻擊：命中", "tip": [1, 24],
      "motion": "he is in the middle of a fast slash toward the left: his forward arm (on the viewer's left) is stretched straight out toward the left edge at shoulder height, and the falchion points straight forward to the left, level, ahead of his fist; his upper body leans forward a little toward the left"},
    "follow": {"weapon": "moves", "changed": "groups", "label": "攻擊：收勢", "tip": [2, 50],
      "motion": "he has just finished a fast downward slash toward the left: his forward arm (on the viewer's left) is stretched forward and down toward the lower left, and the falchion points down and forward toward the lower left, its tip never lower than the soles of his feet; his upper body leans forward a little toward the left"},
    "hurt-light": {"weapon": "still", "changed": "groups", "label": "受傷：輕",
      "motion": "he flinches from a hit coming from the left (the side he faces): his skull is thrown back a little and his upper body leans back a little toward the right edge of the picture"},
    "hurt": {"weapon": "still", "changed": "groups", "label": "受傷：重",
      "motion": "he is knocked back by a hard hit coming from the left (the side he faces): his whole upper body and skull tilt back toward the right edge of the picture (the shoulders move about three pixels to the right), his skull tips back so it faces up and his jaw hangs wide open; his knees stay bent"}
  },
  "clips": {
    "walk": {"file": "clips/example_melee-walk-t01-veo31lite.mp4", "stripGroundLine": true, "measure": true, "points": 10,
      "request": {"extra": "He walks in place toward the LEFT, keeping exactly the same three-quarter view facing left as in the first frame for the whole clip; he never turns toward the camera or away. His two legs step in turn: the front leg and the back leg swing forward and back one after the other, the knees bend, and one foot is always on the ground line. His forward hand grips the short falchion for the whole clip, held low in front of him, swinging a little with the step; the round shield stays on his rear forearm, the same size. The body bobs up and down by about one big pixel. Nothing is added: no ground line, no shadow, no dust, no motion lines."}}
  },
  "actions": {
    "idle": {"kind": "program", "loop": "cycle", "sequence": "b,d", "ms": [700, 650]},
    "walk": {"kind": "clip", "clip": "walk", "loop": "cycle", "pick": [91, 94, 97, 100, 103, 106, 109, 112], "ms": [125, 125, 125, 125, 125, 125, 125, 125]},
    "attack": {"kind": "compose", "loop": "oneshot", "base": {"room": "24,16,12,4"}, "jumpOk": [[2, 3], [3, 4]], "frames": [
      {"pose": "master", "ms": 60}, {"pose": "raise", "ms": 100}, {"pose": "windup", "ms": 240},
      {"pose": "strike", "ms": 90, "event": "hit"}, {"pose": "follow", "ms": 160}, {"pose": "master", "ms": 90}]},
    "hurt": {"kind": "compose", "loop": "oneshot", "base": {"room": "24,16,12,4"}, "frames": [
      {"pose": "master", "ms": 40}, {"pose": "hurt-light", "ms": 70}, {"pose": "hurt", "ms": 150}, {"pose": "hurt-light", "ms": 80}, {"pose": "master", "ms": 80}]}
  },
  "game": {"style": "melee", "extraArgs": ["--walk-stride", "41"]}
}
```

<!-- example:cast -->
```json
{
  "schema": "forge.character.v1",
  "slug": "example_cast",
  "side": "enemy",
  "facing": "left",
  "type": "cast",
  "walks": false,
  "subject": "a hooded mage in a long dark robe",
  "design": {"spec": "art/specs/example_cast.json", "ref": "art/refs/example_cast-rest-ref.png"},
  "master": {"height": 72, "beside": "sprites/banshee/banshee.png"},
  "prompt": {
    "pronoun": "he",
    "identity": "the same face under the same hood",
    "weapon": null,
    "unarmed": "he casts with bare hands",
    "keep": ["the long robe and its hem stay exactly as they are"],
    "noAdded": "no staff, no book and no extra armour is added anywhere",
    "noEffects": "nothing is in or around his hands: no fire, no glow, no orb, no light, no smoke, no particles"
  },
  "poses": {
    "raise": {"weapon": "none", "changed": "groups", "label": "施法：舉手（來回共用）", "emitter": [2, 19],
      "motion": "he begins a spell: his forward arm (the arm on the viewer's left) bends and lifts forward so that his open hand is in front of his chest, the fingers curled; his head tilts forward a little"},
    "cast": {"weapon": "none", "changed": "groups", "label": "施法：伸手停住＝cast_start", "emitter": [3, 14],
      "motion": "he casts a spell toward the left: his forward arm (the arm on the viewer's left) is stretched straight out toward the left edge at shoulder height with the palm open and facing left and the fingers spread wide; his rear arm (on the viewer's right) is pulled back behind him"},
    "release": {"weapon": "none", "changed": "groups", "label": "施法：推出＝hit", "emitter": [2, 13],
      "motion": "he hurls a spell toward the left: both arms thrust forward toward the left edge, the forward arm fully stretched with the palm pushed out flat and facing left, the rear arm reaching forward at chest height; his upper body and head lean forward toward the left"},
    "hurt-light": {"weapon": "none", "changed": "groups", "label": "受傷：輕",
      "motion": "he flinches from a hit coming from the left (the side he faces): his head is thrown back a little, his eyes are squeezed shut and his upper body leans back a little toward the right edge of the picture"},
    "hurt": {"weapon": "none", "changed": "groups", "label": "受傷：重",
      "motion": "he is knocked back by a hard hit coming from the left (the side he faces): his whole upper body and head tilt back toward the right edge of the picture (the shoulders move about three pixels to the right), his eyes are squeezed shut and his mouth is wide open, his arms fly out a little to the sides"}
  },
  "actions": {
    "idle": {"kind": "program", "loop": "cycle", "sequence": "b,d", "ms": [700, 650]},
    "attack": {"kind": "compose", "loop": "oneshot", "base": {"room": "24,16,12,4"}, "frames": [
      {"pose": "master", "ms": 60}, {"pose": "raise", "ms": 100}, {"pose": "cast", "ms": 380, "event": "custom:cast_start"},
      {"pose": "release", "ms": 160, "event": "hit"}, {"pose": "release", "ms": 90}, {"pose": "master", "ms": 90}]},
    "hurt": {"kind": "compose", "loop": "oneshot", "base": {"room": "24,16,12,4"}, "frames": [
      {"pose": "master", "ms": 40}, {"pose": "hurt-light", "ms": 70}, {"pose": "hurt", "ms": 150}, {"pose": "hurt-light", "ms": 80}, {"pose": "master", "ms": 80}]}
  },
  "game": {"style": "cast", "ramp": "fire"}
}
```

做完的真實範例：近戰會走路 `skeleton_soldier_2.json`、`goblin.json`；施法 `banshee.json`（漂浮）、`sorceress.json`；弓箭 `goblin_archer.json`、`archer.json`。`spellblade` 沒有設定檔：它在設定檔流程之前就做完了，不要拿它當範例。

## 十二、第 0 段：玩家還沒有設定稿時（`tools/old_player.py`）

用來源圖做設定稿之前要的四樣東西。每個角色只寫一份 `requests/<slug>-stage0.json`，不用再各寫一套 `*-ref.py`、`*-stage_est.py`、`*-key.py`、`*-standin.py`。

```bash
$PY -I tools/old_player.py ref <slug>       # art/refs/<slug>-rest-ref.png：送設定稿要附的來源圖站姿（去白邊、補小洞、放大 5 倍，不重畫）
$PY -I tools/old_player.py stage <slug>     # review/<slug>/stage0-307.png、stage0-335.png：來源圖放進舞台，印出和每隻敵人的間距
$PY -I tools/old_player.py key <slug>       # 三種去背底色各離身上顏色多遠，邊緣模糊時會多出或掉幾格
$PY -I tools/old_player.py standin <slug>   # review/<slug>/standin/：替身素材，給 player_attacks.ts 的 standin=，特效可以先做
```

設定檔範例（`requests/sniper-stage0.json`，四個指令都跑過；座標都是來源圖的像素，放大看圖時要除回來）：

```json
{
  "rows": 83,
  "ref": {"frame": 1},
  "poses": {
    "stand": {"frame": 1, "top": 4},
    "raise": {"frame": 3, "top": 5},
    "aim": {"frame": 19, "top": 5, "point": [162, 55]},
    "fire": {"frame": 3, "top": 5, "point": [160, 46]}
  },
  "plan": {"coat": "#37333d", "coat light": "#5d5860", "gold": "#c08a3c", "gold light": "#e8c070", "skin": "#f3cfa8", "hair": "#2a2430"},
  "attack": [["stand", 60], ["raise", 160], ["aim", 380, "cast_start"], ["fire", 240, "hit"], ["raise", 100], ["stand", 60]]
}
```

| 欄位 | 意思 |
|---|---|
| `rows` | 母圖要幾列高（頭髮或頭飾頂到腳底） |
| `ref` | 站姿用來源圖第幾張（`art/source/player/<slug>/character/frame_NN.png`）；`clear` 是要拿掉的特效，一串多邊形 `[[[x,y],…]]` |
| `poses` | 姿勢名 → `frame`、`clear`、`top`（這張圖裡頭頂在第幾列，用它換算大小；手或弓高過頭時不寫就會縮錯）、`point`（發射點，特效從這裡出發）。第一個一定是站姿 |
| `plan` | 預定要用的顏色，`key` 會另外量；來源圖太髒、量出來不可信時看這幾個。可以不寫 |
| `attack` | 只有 `standin` 要：依序是哪張姿勢、停幾 ms、那一刻的事件。有事件的姿勢要有 `point` |
| `style` | 只有 `standin` 要：`cast`（不寫就是）或 `melee`。近戰只要 `hit` 一個事件，那張的 `point` 是刀尖（範例：`requests/assassin-stage0.json`） |
| `cover` | `ref` 和姿勢都可以寫：把來源圖露出的皮膚補成布料，`[{"area": [[x,y],…], "cloth": ["#暗",…,"#亮"]}]`，只換多邊形裡膚色的格子。設定稿要改成完整服裝時，附圖也要先補，不然圖和文字會打架（範例：`requests/dancer-stage0.json`） |
| `lines` | 寫在某個姿勢裡：在來源圖上畫直線當替身的刀，`[[x0,y0,x1,y1,寬,"#rrggbb"],…]`。來源圖空手、新圖要拿刀時用；不會進附圖 |

`standin` 的每個動作各自裁到實際畫到的範圍，和正式匯入一樣，不用再裁一次。

看 `stage` 的數字：每一列依序是站姿和各姿勢離敵人左緣幾 px，再來是發射點離敵人幾 px，最後是超出舞台幾 px（要是 0）。發射點那幾個數字是負的，代表手或槍口已經伸進敵人身體裡，要先把武器畫短或讓身體往後的部分收窄，再寫設定稿提示詞。
