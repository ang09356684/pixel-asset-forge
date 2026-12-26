# 02b 沒有來源圖的新角色

管什麼：完全沒有來源圖的角色（`art/source/` 裡沒有它的資料夾），怎麼決定造型、寫設定稿描述、備好請求、判斷收回來的圖過不過。
什麼時候讀：要做一個全新的角色時，在 `02-flow-images.md`（下面寫 02）的第 2 節之前讀。Flow 操作、收圖、紀錄、重送都照 02。
開始前要有：slug（英文小寫加底線）、打法（近戰／施法）、`zsh $F/tools/check_env.sh` 印 `ready`。變數定義在 `../SKILL.md`，指令都在 `cd $F` 之後跑。
做完會有：`specs/<slug>.json`、`art/specs/<slug>.json`、一個備好的設定稿請求（敵人只有文字；玩家附一張現有玩家的圖當畫風參考）。
**先看 1.1：玩家和敵人的寫法不同，拿錯範本整批要重畫。**

**實際做過的例子（敵人）**：`tide_captain`（沉船船長，兩腳近戰、會走路）照這份從零做到進遊戲。送了 5 張圖、1 支影片，**全部第 1 次就採用**：

| 送出 | 點數 | 收回來後在本機改了什麼 |
|---|---|---|
| 設定稿（只有文字） | 0 | 頭放大 1.2 倍、對比加強（`requests/tide_captain-fix_design.py`） |
| 母圖 72 列 | 0 | 膚色、辮子、帽上的藤壺，錨點移到兩腳中間（`tide_captain-fix_master.py`） |
| 命中、蓄力、收勢 | 0 | 命中、收勢的上身前傾 3 格和 2 格；蓄力沒改（`tide_captain-fix_attack.py`） |
| 走路影片 | 10 | 頭和胸口換回母圖、清地線和雜點（`tide_captain-walk_body.py`） |

舉起、兩張受傷從母圖改，不送圖。時間：選造型和寫描述約 25 分鐘，第一張圖到影片約 30 分鐘，開工到進遊戲約 1.5 小時（攻擊特效先用色塊替身做，不等圖）。
全程的描述和句子看 `art/specs/tide_captain.json`、`specs/tide_captain.json`。

敵人只送文字出設定稿共 3 次（另外是施法的 `frost_witch`、`lich`），都是第 1 張就採用。最常見的毛病是**頭太小**：3 張裡有 2 張要在本機放大（`lich` 1.36 倍，寫的是四個半頭高；`tide_captain` 1.2 倍，寫了四個頭高還是偏小），先當作會發生。

目錄：[1 差在哪](#1-差在哪) · [2 決定造型](#2-決定造型) · [3 設定檔](#3-設定檔) · [4 設定稿描述](#4-設定稿描述) · [5 備好請求](#5-備好請求) · [6 判斷過不過](#6-收回來怎麼判斷) · [7 之後](#7-之後的步驟)

## 1 差在哪

### 1.1 玩家和敵人是兩種寫法

三位新玩家（`valkyrie`、`martial_artist`、`samurai`）照敵人的範本寫成三十到四十五歲，壯碩、寬肩或有鬍子。設定稿和母圖都通過了當時的驗收，和其他玩家放在一起才看出畫風很不同，全部重畫。

| | 玩家 | 敵人 |
|---|---|---|
| 人 | 年輕的成年人，瘦、輕快，頭大身體短 | 年齡、體型不限 |
| 臉 | 眼睛大、鼻子嘴巴小；沒有皺紋、鬍子、顴骨陰影 | 可以寫實 |
| 頭髮 | 一束一束尖的、有亮帶、瀏海完整 | 分三階就好 |
| 衣服 | 一層疊一層，每條邊有亮色滾邊 | 兩三塊大的就好 |
| 附圖 | 現有玩家的圖，**只當畫風參考**（`style_ref`） | 不附 |
| 描述的範本 | `art/specs/bard.json` | `art/specs/example_new_enemy.json` |
| 句子 | 4.1 ＋ 4.3 | 4.2 ＋ 4.3 |
| 收回來 | 6.1：和 5 位以上玩家並排，**使用者看過造型才做母圖** | 6.2：和 3 個同類敵人並排 |

`necromancer`、`shadowmancer` 是大人臉，因為來源圖就是那樣；不拿來當新玩家的範本。

### 1.2 和有來源圖時差在哪

| 步驟 | 有來源圖 | 沒有來源圖 |
|---|---|---|
| 造型 | 照來源圖 | 寫 3 個候選，選 1 個（第 2 節） |
| 附圖 | `design.ref`、`identity_ref` | 玩家：`design.ref`、`style_ref`。敵人：都不寫。只寫一個，`requests` 會停下來說 |
| `old_player.py`、做附圖那段（02〈2.3〉） | 要跑 | 跳過 |
| 去背底色 `key` | 用工具量 | 照身上顏色選（第 3 節） |
| `master_try.py`（設定稿還沒有時） | 用來源圖當替身 | 後面加一個最像的已完成角色當替身 |
| 設定稿、母圖過不過 | 和來源圖比 | 和已完成的角色比（第 6 節） |

## 2 決定造型

1. 看現有的角色，**敵人和玩家都要看**：兩邊會同時在場上，造型不能撞（例：`sorceress` 已經是大帽子）。圖打開來看，不要只讀名字：

```bash
cd $F
$PY -I tools/design_beside.py roster enemy <暫存夾>/roster-enemy.png      # 全部敵人的像素圖和列數
$PY -I tools/design_beside.py roster player <暫存夾>/roster-player.png    # 全部玩家
```

2. 讀 `05-attack-catalog.md`，看哪些攻擊已經有了；選攻擊的規則在 `05-attack-effects.md`〈1.3 造型怎麼選〉。
3. 寫 3 個候選，每個 5 項：

   | 項目 | 寫什麼 |
   |---|---|
   | 外形 | 一句話：年齡感、體型（玩家照 1.1）、頭上戴什麼、最大的一塊衣服是什麼形狀 |
   | 武器 | 一把、哪隻手、多長（用身高比） |
   | 攻擊 | 怎麼揮、打中留下什麼。不可以像 `×`、數字、運算符號、字母 |
   | 主色 | 最大的兩塊各一色，加一個亮色。避開同場常見的（綠哥布林、灰骷髏、黑甲） |
   | 差別 | 和**最像的現有角色**差在哪。只差顏色就淘汰 |

4. 把 3 個候選用色塊畫成草圖，和現有角色比剪影。草圖只給人看，**不送 Flow**：

```bash
cd $F
cp -n art/specs/example_candidates.json requests/<slug>-candidates.json      # 改成自己的 3 個候選；圖形怎麼寫在工具檔頭
$PY -I tools/candidate_shapes.py requests/<slug>-candidates.json review/<slug>/candidates.png
```

   產出：上排彩色、下排單色剪影，旁邊是工具自動挑的、剪影最像的現有角色（要指定就在後面加 `goblin_2,ogre`）。只看下排問三件事，有一個不過就改草圖或淘汰：

   - 不看顏色，認得出是誰、拿什麼嗎？
   - 和旁邊的人分得開嗎？印出的重疊 % 只幫忙找最像的人，不是門檻。現成的身體都一樣，要靠頭飾、武器、衣服下襬分開。
   - 武器像不像字母、數字、運算符號，或別的武器？（`tide_captain` 的另外兩個候選就是這樣淘汰的：大鑰匙的齒像字母，鏟子像長矛，只讀文字看不出來。）
   玩家是 83 列：頭頂畫在 y=-7、下巴約 y=14（離地 61 格，要 58 以上）。現成的 `body`、`head` 只有敵人的大小，玩家的身體自己用 `poly` 畫，範例 `requests/samurai-candidates.json`。頭飾往後長、不要往上長：每往上 3 格，臉就低約 2–3 格。武器最低點離地 4 格以上，碰到地面會被當成腳，左右寬度就量錯。

5. 選一個。順序：縮成 72 格高還認得出來 → 和現有的剪影不同 → 武器和攻擊一看就是她的。
6. 3 個候選、選哪個、理由，寫進 `specs/<slug>.json` 的 `notes`。把選好的一段交給管理者看過再送圖。

不可以像任何現成作品的角色（frost_witch 第一版就因為像常見的冰雪女王整個重做）。**使用者給了別的作品的圖當參考時**：只取氣質和一兩個大方向（長髮、白盔甲、小羽翼），髮色、主色、頭飾、花紋、武器至少換掉三樣；圖不附給 Flow，描述不寫作品名。不要照著圖一項一項寫：`valkyrie` 這樣寫的一版，每樣都對，合起來就是那個角色，只能作廢。收圖後拿參考圖並排再問一次「認得出是誰嗎」。

**女性角色**：這是數學遊戲，要適合所有年齡。衣服要完整：領口到脖子，手臂有袖子或手套，腿有褲子、長裙或長靴，腰不外露，不緊身，布料不透視。姿勢是一般的備戰站姿，不要側腰、挺胸、擺拍。寫成年人（敵人 `an adult woman`，玩家 `a young adult woman`）。衣著可參考：玩家 `bard`、`priestess`、`spellblade`；敵人 `tide_captain`、`dark_nun`、`frost_witch`。`banshee` 露肩、`ninja` 露上臂，不要拿來當衣著的範例。

## 3 設定檔

1. 選底色 `key`：身上完全沒有的顏色。先想 `green`；身上有綠、黃綠、藍綠就用 `magenta`；兩種都有就用 `blue`。身上有紫、粉紅不用 `magenta`。
2. 選一份最像的來抄（02〈2.2〉的表；兩腳近戰有武器的敵人：`goblin_2`）。玩家抄玩家，敵人抄敵人：

```bash
cd $F
$PY -I tools/new_spec.py <最像的 slug> <slug> --no-picture --key <green、magenta 或 blue>
$PY tools/character.py check <slug>
```

   產出 `specs/<slug>.json`：沒有附圖，舊角色的句子都換成 `TO BE WRITTEN`。`check` 會列出是哪幾欄。
3. 玩家加一行附圖：`design` 裡寫 `"ref": "art/refs/player-style-men.png"`（男）或 `player-style-women.png`（女）。
4. 現在要改的：`subject`、`master.height`（玩家 83、一般兩腳敵人 72）、`master.beside`（同類、高度相近的已完成角色）、`master.line`、`master.words`（02〈2.5〉）。`words` 留著舊角色的句子當樣板，要整段改成自己的。
5. `prompt`、每個 `motion`、走路的 `extra` 現在先留著 `TO BE WRITTEN`，等母圖回來量過才寫。設定稿和母圖照樣可以備（後面要寫名稱：`requests <slug> design`）；備姿勢或走路時，用到的欄位沒寫完會停下來。
6. 舊角色的字要是 0 個：

```bash
cd $F
/usr/bin/grep -noiE '<舊角色的特徵字，例 goblin|helmet|saw-toothed>' specs/<slug>.json | sort | uniq -c
```

## 4 設定稿描述

```bash
cd $F
cp -n art/specs/bard.json art/specs/<slug>.json                   # 玩家：只附畫風圖、第 1 張就採用
cp -n art/specs/example_new_enemy.json art/specs/<slug>.json      # 敵人：女礦工頭，拿短鎬（沒有送過圖）；送過的對照 art/specs/tide_captain.json
```

範本只示範寫法和順序，**造型要換成自己選的**。`subject`、`identity`、`pose`、`recap`、`opaque_parts`、`extra_bans` 全部重寫，`name` 改成 slug，`key` 和設定檔同一色（`green`＝`#00ff00`、`magenta`＝`#ff00ff`、`blue`＝`#0000ff`；不同會報錯）。英文。

### 4.1 玩家的句子

照抄，只換顏色和表情（來源 `astronomer`、`ninja`、`assassin`）。現有 21 位玩家裡，體型那句 17 位都有，眼睛那句 15 位都有。他們大多附了自己的來源圖；只附畫風圖就成功的目前只有 `bard`。

| 要得到 | 句子（寫在 `identity`） |
|---|---|
| 體型 | `a slim, quick young man with a rather LARGE head and a short body, like a small game hero: the figure from the top of the hair to the soles is NOT more than four heads tall` |
| 臉 | `a fair face with a calm look, a small closed mouth and two large, OPEN, clearly visible deep-BLUE eyes with a dark pupil, a clear white and a small light glint, both eyes fully visible below the fringe` |
| 頭髮 | `a full fringe of long pointed locks`，再接 `the hair is painted in at least three clearly different steps, a very dark blue only in the gaps, a dark slate blue on most of the locks and a light grey-blue as a broad band of sheen, so that the single locks can be told apart`。主色比黑色亮 |
| 外框 | `every edge of the figure has a thin outline in a very dark brown, not pure black, and no shadow is filled with black` |
| 衣服有層次 | 從外到內寫 6 樣以上，每樣有顏色和形狀。例 `astronomer`：外套、短披肩、米白內襯、領巾、背心、腰帶和大扣環、垂布、蓬褲、靴子。滾邊寫 `a clean gold edge along every hem` |
| 衣服不扁 | `the same richness of layered clothes and the same strong light and shadow as the reference characters, nothing on him is painted flat` |
| 縮小後分得開 | `the hair, the coat, the trousers and the gold have clearly different lightness, so that they can be told apart at a very small size` |

畫風圖的欄位（`art/refs/player-style-men.png`＝assassin、astronomer、steamwright；`player-style-women.png`＝spellblade、ninja、priestess）：

```json
"style_ref": {
  "path": "../refs/player-style-men.png",
  "what": "three separate heroes of this game standing side by side, shown only as the guide for the drawing style: the same big head on a short, slim body, the same face type with large bright eyes, a small nose and a small mouth, the same shiny hair in many pointed locks, the same richly layered clothes; the new picture shows ONE new person",
  "do_not_copy": "the faces, hair styles, clothes, colours, weapons or poses of the three, and do not draw three figures"
}
```

三人一張的圖有效：`valkyrie` 只畫出一個人，沒有抄三人的臉和衣服，頭身比、眼睛、上色和現有玩家一致。附一位玩家也可以（`bard` 附 priestess，寫法看 `art/specs/bard.json`）；工具自動加的 `match its … figure size and position` 是給單人圖用的，三人圖收回來先看大小和位置；畫出多個人或抄了衣服，就換成附一位。

送之前檢查，要印 0 行（現有玩家除了大人臉的 `shadowmancer` 都是 0；被退的三位有 2–8 個）：

```bash
cd $F
jq -r '.subject,.identity,.recap' art/specs/<slug>.json | /usr/bin/grep -oiE 'years|middle-aged|seasoned|weathered|muscular|stocky|broad-shouldered|beard|wrinkl[a-z]*'
```

### 4.2 敵人的句子

| 要得到 | 句子（寫在 `identity`） |
|---|---|
| 比例和其他敵人一致 | 第一句：`a BIG head, the whole figure … only about FOUR heads tall: the chin lies about one quarter of the whole height below the top` |
| 臉放得下 | `BOTH eyes are open, whole and clearly visible below the fringe`，瞳孔和眼白寫顏色（母圖的眼睛怎麼看、怎麼修：02〈3.2〉）；瀏海停在眉毛上方；頭髮分三階 |
| 縮小後分得開 | 哪塊最亮、哪塊中間、哪塊最暗；`outlines are a very dark brown and never pure black` |

`style_ref` 不寫。`"class": "mob"`。

### 4.3 兩邊都要寫

| 要得到 | 寫在哪 | 句子（照抄再改內容） |
|---|---|---|
| 單人 | `subject` | `… an original character, an adult woman standing on the ground, full body`（玩家 `a young …`） |
| 沒有別人 | `extra_bans` | `second person, animal, enemy or companion in the picture` |
| 衣服完整 | `identity` | `closed up to the chin`、`long sleeves down to the wrists`、褲子和靴子。寫「有什麼」，不要只靠 `extra_bans` |
| 小裝飾不像字 | `identity`、`master.words` | 徽章、藤壺、釦子縮成 3–5 格會像字母或骷髏。寫成沒有洞、不對稱的小丘或色塊：`low, uneven, solid mounds without any hole or opening`（這句還沒送過）；不要寫 `with one dark opening`，試過，像字母 A |
| 站姿 | `pose` 第一句 | `standing upright on both feet, the feet a little apart and both flat on the ground on the same line` |
| 面向 | `pose` ＋ `facing` | 敵人 `"facing": "left"`、`the body turned three-quarters toward the left`；玩家 `"right"`。手用 `the arm on the viewer's left` 指，不寫左右手 |
| 武器一把、看得全 | `identity`、`pose` | 形狀、長度是身高的幾分之幾；在哪個高度；`clearly LOWER than her chin`；`nothing covering it but her fingers` |
| 寬度 | `pose` 最後 | 最左、最右、最高各是什麼；`taller than it is wide (about six parts wide to ten parts tall)` |
| 空背景 | 不用寫 | 工具會自動加「全透明、沒有地面、沒有影子」和畫面裡的位置 |

其他欄位照範本：`"finish": "hd"`、`"pronoun": "she"`；玩家 `"class": "hero"`。**不寫 `identity_ref`**。

## 5 備好請求

```bash
cd $F
$PY tools/character.py check <slug>                          # 格式錯會報錯；列出「還沒做」的是正常的
$PY tools/character.py requests <slug> design --dry-run      # 只看會跑什麼
$PY tools/character.py requests <slug> design
```

看到這三樣才算好：`設定：` 裡敵人寫 **不附圖**、玩家寫 **附參考圖**；`附圖…：` 敵人是 `無`、玩家是那一張畫風圖；印出 `upload/<slug>-design-prompt-flat.txt`。打開那個檔整段讀一遍：

- 敵人：沒有 `Reference image`、`attached image`。玩家：只有一段 `Reference image`，說的是畫風，沒有 `copy … exactly`。
- 沒有範本角色的字（`lute`、`pickaxe`、`cap`……），除非你的角色真的有。
- 句子沒有互相矛盾：武器的高度、手的位置、「最左邊是什麼」對得起來。

| 印出 | 做法 |
|---|---|
| `design.ref and identity_ref … go together` | 玩家：`design.ref` 和 `style_ref` 都要有。敵人：兩個都拿掉 |
| `key is … but art/specs/… says …` | 兩個檔的 `key` 寫同一色 |
| `nothing new to prepare` | 已經備過。還沒送、要改字：加 `--redo`。送過、要改字：02〈6〉的 `"round": 2` |

母圖的句子也可以先讀一遍（最後一個是最像的已完成角色，只借它的圖）：

```bash
cd $F
$PY tools/master_try.py <slug> <暫存夾> goblin_2
```

然後照 02 第 4 節送出，第 6 步選 1:1。敵人**不用上傳任何圖**，第 3–5 步跳過；玩家只上傳那一張畫風圖。送出前看輸入框上方的縮圖：敵人 0 張、玩家 1 張（上一個請求留下的要移除）。

## 6 收回來怎麼判斷

### 6.1 玩家：像不像同一個人畫的

這一關先做，沒過就不用看別的。

```bash
cd $F
$PY -I tools/player_beside.py <slug> art/inbox/<slug>-take1.png        # 畫尺：review/<slug>/style-ruler.png，從圖上讀數字（讀哪裡寫在工具檔頭）
$PY -I tools/player_beside.py <slug> art/inbox/<slug>-take1.png --eye <X,上,下> --chin <Y> --head <左,右> --shoulder <左,右>
```

產出 `review/<slug>/style-beside.png`：新角色在最左邊，旁邊是 6 位現有玩家（都不是畫風圖上的人；要換用 `--with`，至少 5 位）。上排全身、中排臉、下排縮成 83 列。三排各問一次：**像不像同一個人畫的？** 看頭身比、眼睛大小、鼻子畫法、頭髮的尖束和亮帶、衣服的層次和滾邊。有一排答不像就重送。

數字幫忙看，不在範圍就是沒過；在範圍也要看圖：

| 量什麼 | 現有玩家 最小／中位／最大 | 被退的 `valkyrie`／`martial_artist`／`samurai` | 分得開嗎 |
|---|---|---|---|
| 眼高比：眼高 ÷（眼睛中心到下巴） | 0.29／0.39／0.49 | 0.20／0.15／0.14 | 三位都分得開 |
| 縮成 83 列時眼睛幾列 | 1.8／2.7／3.3 | 1.4／1.3／1.1 | 三位都分得開 |
| 肩頭比：肩寬 ÷ 頭寬（含頭髮） | 0.84／1.05／1.53 | 2.41／2.00／1.45 | 只擋得到壯的 |
| 下巴在第幾格（6.2 的量法） | 1.9／2.3／2.8 | 2.1／2.0／2.0 | **分不開**，不能只看這項 |

衣服的顏色塊數、線條密度也量過，新舊混在一起，不用；衣服用眼睛看。範圍不含兩位大人臉（`necromancer`、`shadowmancer`），每個人的數字：`$PY -I tools/player_beside.py players`。

過了再看 6.2 表裡的線條、明暗、人、武器、寬度、衣著、像誰。都過了，把 `style-beside.png` 交給管理者**給使用者看造型。使用者說好之前，母圖、姿勢文字、請求都不做**；造型退回時這些全部作廢。

### 6.2 敵人

`intake` 之後，和 3 個同類的敵人並排：一個最像的、一個同打法的、一個同性別或同體型的。女性：`dark_nun`、`naga`、`frost_witch`；兩腳近戰：`goblin_2`、`skeleton_soldier_1`、`dark_lord`。

```bash
cd $F
$PY -I tools/design_beside.py <slug> art/inbox/<slug>-take1.png dark_nun,naga,goblin_2
```

產出 `review/<slug>/design-beside.png`：上排全身縮放成一樣高，橫線把身高分成 8 等份；下排是上半身放大。每一項都要過：

| 看什麼 | 過 | 沒過 |
|---|---|---|
| 頭身比 | 下巴在第 2.0–2.2 格（`frost_witch` 2.0、`dark_nun`、`tide_captain` 2.1、`naga` 2.2；量法在表格下面） | 頭太小：本機只放大頭（表格下面的 `scale_head.py`）；手或武器比下巴高、或要放大超過 1.3 倍：改字重送 |
| 線條 | 外框和裡面的線跟旁邊的人一樣粗，一樣是深色硬邊 | 變細線、水彩、3D 感：改字重送 |
| 明暗 | 主要色塊的亮度分得開；`亮度` 中間值在 29–100 | 太暗、糊成一塊，或比旁邊的人灰：本機調色（範例 `requests/frost_witch-fix_design.py`、`tide_captain-fix_design.py`） |
| 細節多少 | 裝飾數量和旁邊差不多；`細節` 在 25–43% | 太花：句子刪掉小配件再送。太平：多寫一兩塊大的 |
| 人 | 一個人、全身、面向對（敵人左、玩家右）、兩隻眼完整、手指正常 | 重送 |
| 武器 | 一把、在前面那隻手、沒蓋住臉和身體 | 重送 |
| 寬度 | `寬/高` 0.5–0.9 | 太寬會離玩家太近：收披風、收手肘再送 |
| 衣著 | 第 2 節的規則全過 | **一定重送**，不在本機補 |
| 像誰 | 和 roster 裡每一個都分得出來，也不像現成作品 | 換候選 |

**量下巴、放大頭**：

```bash
cd $F
$PY -I tools/scale_head.py <slug>                # 只畫尺：review/<slug>/head-ruler.png。從圖上讀下巴和肩膀的 y
$PY -I tools/design_beside.py <slug> art/inbox/<slug>-take1.png dark_nun,naga,goblin_2 --chin <下巴 y>     # 多印「下巴在第幾格」，圖上畫紅線
$PY -I tools/scale_head.py <slug> --scale 1.2 --chin <下巴 y> --shoulder <肩膀 y>      # 頭太小才跑
```

- 下巴是臉的最低點，不算鬍子；肩膀是脖子兩側接到身體的地方。第幾格＝8 ×（下巴 − 最高點）÷ 全身高，最高點含帽子。
- 下巴以上整塊放大，到肩膀之間慢慢變回原本大小，不剪開。例：`tide_captain` 放大 1.2 倍，下巴從 1.85 格變 2.12 格，辮子和領子都沒斷。
- 產出 `art/inbox/<slug>-take1-head.png` 和對照圖 `review/<slug>/head.png`。過的標準：臉沒有歪，頭髮、領子連著，下巴 2.0–2.2 格。左圖的紅直線是放大的中心，要穿過頭；沒有就加 `--x`。倍率不對就換數字加 `--force`。
- 過了，設定檔 `design` 寫 `"take": 1, "still": "art/inbox/<slug>-take1-head.png"`，再 `build <slug> design`。還要調色就從 `-head.png` 改、另存 `-fix.png`，`still` 指最後那張。

數字是現有 14 個敵人量到的範圍，只幫忙看，不是門檻；以眼睛看並排圖為準。背景不透明會停下來：先 `build <slug> design`，再給它 `art/master/<slug>/master_rgba.png`。

重送照 02〈6〉：句子沒問題用 `--again`；要換句子改 `art/specs/<slug>.json`、寫 `"round": 2`。敵人同一個毛病改兩次文字都沒變，也可以附一個已完成的敵人當畫風參考（`style_ref` 加 `design.ref`；敵人還沒用過）。

## 7 之後的步驟

設定稿通過（玩家還要使用者看過）、寫 `take`、`build <slug> design` 之後，就和有來源圖的角色一樣，照 02〈3.2〉做母圖；送出前放大尺規的臉數眼睛，糊掉就照那節補附圖。要跟來源圖比的地方改成跟設定稿和同類角色比：

```bash
cd $F
$PY -I tools/master_vs_old.py <slug> art/pixel/<slug>-redraw-t<N>/<slug>.png dark_nun,goblin_2      # 沒有來源圖會自己跳過那一欄
```

- **先看小裝飾**：放大看一次、2 倍看一次，不可以像字母、數字、骷髏。`tide_captain` 帽上的藤壺寫了「上面一個深色開口」，72 列時像字母 A，改了兩次；最後改成沒有洞的矮丘才好（`requests/tide_captain-fix_master.py`）。
- 送姿勢的順序：命中先送，量過、把實際的握法寫進蓄力和收勢，再一起送那兩張（02〈2.6〉）。
- `stage_mock.py`、`stage_hit.py`、`report` 不需要來源圖，也不需要遊戲裡已經有這個角色。命中一定案就跑 `stage_hit.py`，走路的步幅上限也從這裡來（02〈3.4〉）。
- `walk_level.py <slug>` 量的是匯入後的圖；匯入前加 `--from review/<slug>/trial-import/enemy`（03〈7 走路〉）。
- 匯出、登記名字和攻擊：`06-export-and-register.md`。
