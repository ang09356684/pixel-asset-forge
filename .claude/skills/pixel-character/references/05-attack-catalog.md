# 05 現有攻擊一覽

管什麼：每個角色的攻擊長什麼樣子、用哪組色階、程式在哪個檔。
什麼時候讀：想新角色的攻擊之前（`05-attack-effects.md`〈1.3〉）。看完要寫得出「和誰最像、差在哪」。
真正的來源是程式：`playerAttackFx.ts`、`enemyAttackFx.ts`、`defeat.ts`。加了新角色，在這裡補一行。

路徑都在 `src/pixel/fx/effects/` 底下。每個檔開頭的英文註解有更細的說明。

## 1 玩家（`player/`）

| 角色 | 打法 | 蓄力 → 飛行 → 打中 | 色階 | 檔 |
|---|---|---|---|---|
| alchemist | 投擲 | 瓶子沸騰，蒸氣寫出六角星 → 瓶子邊飛邊轉，藥水保持水平 → 玻璃碎、綠藥水往下流 | potion | `boilingFlask.ts` |
| arcanist | 施法 | 書頁浮在手上，六個金色小圖案一個個亮 → 書頁飛、圖案跟著 → 貼在目標上，圖案圍一圈一起閃 | bone | `signPage.ts` |
| archer | 弓箭 | 箭是圖，直直飛，沒有打中特效 | — | 無 |
| assassin | 近戰 | 兩道黑色短刀光，只有一條亮邊，交叉點偏一邊 → 黑煙；衝刺留下自己的殘影 | umbra | `shadowBlades.ts`、`shades.ts` |
| astronomer | 施法 | 望遠鏡口長出北斗七星，斗裡裝滿光 → 七顆星一顆顆落下 → 停在目標上又連成北斗 | frost | `plough.ts` |
| ballista_engineer | 重弩 | 弓臂亮起，弦分四下拉緊 → 粗弩箭，前面推著氣浪 → 箭頭插進去，箭身抖 | tension | `heavyBolt.ts` |
| bard | 施法 | 五線譜繞琴頭成螺旋，中間寫出高音譜號 → 譜號帶著音符飛 → 音符散開 | nature | `song.ts` |
| dancer | 投擲 | 抬膝、單腳轉一圈，絲帶從裙襬繞到肩膀跟著轉 → 甩開手臂，絲帶從手像長浪游過去 → 繞住目標、拉緊、打成蝴蝶結 | silk | `silkRibbon.ts` |
| dragoon | 近戰，衝刺突刺 | 紅龍的頭從槍上竄出，張口把敵人夾在上下顎之間 → 合上、往下扯一下，尖牙處噴鱗片 → 從角到鼻尖散成紅金鱗片，槍尖露出來、還刺在敵人身上，約 0.1 秒後才收回（刺中那張至少 270 ms） | scarlet、holy | `lanceDragon.ts` |
| hacker | 施法 | 筆電上開一個小視窗，方塊一個個打進去 → 方塊沿格線排隊飛 → 堆成一塊再逐格熄掉 | matrix | `codeWindow.ts` |
| huntress | 弓（特效箭） | 樹枝在弦上長長、展開葉子 → 短而寬的葉片箭 → 兩條藤蔓往上爬、尾端捲起 | leaf | `leafArrow.ts` |
| martial_artist | 近戰，連打三下 | 左直拳一道往前的白氣、右勾拳一道短橫弧（都不扣血） → 古銅大鐘從上面罩住敵人，被掌打亮、往後歪、再左右晃一次 → 碎成六大塊 | bronze | `bronzeBell.ts`、`struck.ts` |
| necromancer | 施法 | 杖上骷髏燒紫火，三隻小鬼魂被吸過去 → 燃燒的骷髏 → 兩倍大的骷髏張口燒掉 | arcane | `soulFire.ts` |
| ninja | 投擲，分身 | 出手第 0 格起指尖慢慢亮、腳邊起煙，兩道灰白的煙衝出去炸開，跳出兩個影子分身（全黑，紅面罩、背後一道紅光；一個在半空、一個壓低） → 三個人從三個方向先後丟出綁著長條紙符的手裡劍，分身化成煙 → 三枚先後插住，紙符燒完炸三小團，飄碎紙 | steel、basalt、scarlet、holy、bone、steam | `shadowClones.ts`、`ninjaShapes.ts` |
| priestess | 施法 | 杖頭升起小太陽：金環，光芒從上往下一對對亮 → 太陽帶一道長光 → 光柱從天而降 | holy | `sunrise.ts` |
| rogue | 投擲，再扯回來 | 扭身蹲低，抽出一把刀繞著手指轉（刀尖後面一道弧光）、停住變三把張成扇形 → 弓步甩出，三把刀接連飛走，各拖一條暗紅細繩 → 高、中、低先後插中，低的那把插穿腰上的錢袋 → 往後一扯，繩子繃直，刀和錢袋飛回手上，金幣噴出來、幾枚跟著飛回 | dirk、blood（繩）、holy（金幣）、mane（錢袋） | `cutpurse.ts` |
| valkyrie | 近戰，跳起來劈到地上 | 長斧劈進地面，一道細而利的金邊白雷從舞台上緣落在斧刃，地面亮起細裂紋 → 雷熄後斧刃兩側張開一對翅膀（照她頭側的小羽翼：外排寬羽、中排短羽、根部實心、內緣一條金邊），由下往上一根根飛散 | thunder | `skyWings.ts` |
| samurai | 近戰，拔刀 | 往前上方的一條細線，兩端尖；收刀時什麼都不動 → 進鞘那一刻線裂開，八片櫻花瓣往兩側和上方飛 | sakura | `petalCut.ts` |
| scholar | 施法 | 藍綠玻璃的折尺一節節折成沒關起來的三角形 → 收成一條直光 → 座標軸和格線展開再擦掉 | gauge | `foldingRule.ts` |
| sniper | 槍 | 圓準星在敵人身上轉緊，變紅鎖定 → 一條細直線 → 前進後出，準星裂成四段 | laser、steam | `ringSight.ts` |
| sorceress | 施法 | 直立的橢圓門，深紫框鑲金寶石 → 一顆切割紫水晶 → 水晶碎片 | amethyst | `crystalGate.ts` |
| spellblade | 近戰，附魔的劍 | 舉劍時光點聚到劍上，藍光從護手跑到劍尖，劍外面長出光刃、旁邊浮出符文 → 一大片分層的藍色刀光，符文留在弧上 → 三把和她手上同款的大劍影（藍刃、金護手）在敵人周圍現形，接連刺進後肩、前腹、胸口，從傷口往劍柄化成往上飄的光點和符文 | mana、holy | `spellSwords.ts` |
| steamwright | 砲 | 齒輪在砲口一齒一齒裝起來，閥門冒氣 → 齒輪轉著低拋，留下幾團汽 → 咬住空轉，蒸汽噴出，裂成三個小齒輪 | cog、steam | `steamGear.ts` |
| summoner | 施法 | 杖環開一個小洞，狼從裡面爬出來 → 狼跑過去 → 留下一個腳印，火焰往上飄 | arcane | `spiritWolf.ts` |
| shadowmancer | 施法 | 腳下一灘影子長出手臂 → 沿地面伸長 → 從下面抓住目標 | gloom | `shadowArm.ts` |

## 2 敵人（`enemy/`）

| 角色 | 打法 | 刀光／蓄力 → 打中 | 色階 | 檔 | 擊倒（色階） |
|---|---|---|---|---|---|
| abyssal_dragon | 噴火 | 火星吸進嘴裡 → 紫火粉紅心的火柱滾出來 → 燒過身體，腳邊還在燒 | abyss | `dragonBreath.ts` | burn（abyss） |
| banshee | 施法 | 一層層聲波弧，最外層是鋸齒 → 三層音波 → 漣漪抖開 | wail | `wail.ts` | disintegrate（wail） |
| boar | 近戰 | 平直一道，下緣是小鋸齒 → 腰上一條鋸縫，拉、推、拉，噴鐵屑 | iron、filings | `sawKerf.ts` | slump（bristle） |
| chimera | 近戰 | 三道並排：獅鬃、羊角、蛇 → 獅爪、羊角、蛇咬一個接一個 | mane | `threeBeasts.ts` | sunder（mane） |
| dark_lord | 刀氣 | 紅色彎月刀氣飛過去 → 白閃、碎開 | blood | `../bladeWave.ts` | disintegrate（blood） |
| dark_nun | 施法 | 兩條荊棘合成荊冠，倒十字落進去 → 黑十字旋轉飛 → 荊冠往內收緊 | arcane | `thorns.ts` | disintegrate（arcane） |
| death_knight | 近戰 | 寬大的暗紫刀面，邊緣燃燒 → 沉重的震波環，腳下地面裂開 | arcane | `meleeCuts.ts` cleave、`meleeHits.ts` shock | disintegrate（arcane） |
| fire_mage | 施法 | 火輪一舌一舌點起來轉 → 火球拖著火舌 → 小爆炸加煙 | fire | `sunWheel.ts` | burn（fire） |
| frost_witch | 施法 | 六角雪花長出來，靜止不轉 → 一束冰錐 → 冰晶炸開再碎落 | frost | `snowflake.ts` | disintegrate（frost） |
| goblin | 近戰 | 又短又厚、缺角的一刀 → 歪歪的漫畫星星 | brass | `meleeCuts.ts` scimitarCut、`meleeHits.ts` crack | disintegrate（nature） |
| goblin_2 | 近戰 | 外緣是大鋸齒的骨白鐮刀 → 帶刺的裂口，尖刺飛出插地 | bone | `sawTeeth.ts` | disintegrate（rust） |
| goblin_archer | 弓箭 | 箭是圖 | — | 無 | disintegrate（nature） |
| hellhound | 近戰（撲咬） | 一條熱線，背上一排硬鬃 → 黑岩殼蓋上目標，縫裡發光再冷掉 | fire | `magmaCrust.ts` | quench（fire） |
| lich | 施法 | 血一筆筆畫倒五芒星，往下滴 → 戴冠骷髏拖著血帶 → 血濺、骨片 | blood | `pentagram.ts` | disintegrate（blood） |
| naga | 近戰（爪＋尾） | 一段蛇身沿手臂竄出，尖端是金色 → 尾巴從自己身後掃過腰，散成鱗片 | naga | `coilSlam.ts` | moult（naga） |
| ogre | 近戰（鎚） | 鐵球走過的寬痕，有刺刮的溝 → 鐵球砸進地面，石板翹起 | iron、earth | `meleeCuts.ts` maul、`meleeHits.ts` groundBreak | collapse（earth） |
| rock_troll | 近戰（拳） | 一排石板直直往下，越來越大 → 圓石板裂成四塊倒下 | boulder | `stoneSlabs.ts` | tumble（boulder） |
| shaman | 施法 | 粗筆畫出帶角的圖騰面具 → 面具的野獸跑過去咬 → 三道爪痕 | spirit | `totem.ts` | disintegrate（spirit） |
| skeleton_knight | 近戰（騎馬刺） | 沿劍身一根斜向下的長刺 → 白針、黑裂口，背後爆出暗紅刺 | thorn | `boneThorn.ts` | unhorse（thorn） |
| skeleton_soldier_1 | 近戰 | 最細的一條鋼線，後面甩開暗紅披風 → 盾上的紅星被橫切成兩半 | steel、blood | `capeStar.ts` | disintegrate（bone） |
| skeleton_soldier_2 | 近戰 | 三道斷斷續續的鏽痕，掉鏽片 → 四片大骨屑 | rust、bone | `meleeCuts.ts` rustyCut、`meleeHits.ts` splinters | disintegrate（steel） |
| tide_captain | 近戰（船錨） | 水波沿著船錨的路徑落下 → 海浪從地面捲起、拍下，退成薄水 | tide | `seaBreaker.ts` | disintegrate（tide） |
| undead_knight | 近戰（騎馬） | 一條長直線穿過目標，沒有弧 → 胸口一個小閃光 | arcane | `meleeCuts.ts` ridingCut、`meleeHits.ts` pierce | disintegrate（steel） |
| werewolf | 近戰（爪咬） | 一個完整的大彎月，銀色，外緣暗紅 → 狼嘴兩排牙合起來 | moon | `moonBite.ts` | disintegrate（moon，少碎粒） |
| zombie | 近戰（抓） | 沒有刀光，只有甩出的腐肉塊 → 一個大手印滑下去，拖出五道痕 | rot | `rotGrip.ts` | melt（rot） |

## 3 已經有人用的主題

想到這些要換一個，或說得出明顯的差別：
- 圓環、太陽、輪子：priestess、fire_mage、sniper（準星）、steamwright（齒輪）
- 骷髏：necromancer、lich
- 植物：huntress（葉、藤蔓）、samurai（櫻花瓣）、dark_nun（荊棘）、skeleton_knight（刺）
- 動物：summoner（狼）、dragoon（紅龍的頭）、shaman（野獸）、chimera、naga（蛇）
- 爪、牙、手印：werewolf、dragoon（龍咬）、chimera、shaman、zombie、shadowmancer（影子手）
- 星星、星形：astronomer（北斗）、lich（五芒星）、alchemist（六角星）、skeleton_soldier_1（盾上紅星）、goblin（漫畫星）
- 碎片：sorceress（水晶）、frost_witch（冰）、alchemist（玻璃）、rock_troll（石板）
- 書頁、幾何、方塊、樂譜：arcanist、scholar、hacker、bard
- 旋轉飛行：ninja、alchemist、steamwright、dark_nun（十字）
- 布、絲帶：dancer、skeleton_soldier_1（披風）
- 自己的分身、殘影：ninja（站定、有動作的分身）、assassin（衝刺的殘影）
- 紙符、小爆炸：ninja
- 水、海浪：tide_captain
- 繩子、錢袋、金幣，從敵人身上拿走東西：rogue（繩子只有 1 格粗，和 dancer 的寬彩帶分得開）
- 鐘：martial_artist
- 刀劍的影子、符文：spellblade（大劍從空中刺下）、rogue（飛刀，丟出去）
- 閃電、翅膀：valkyrie

## 4 色階給誰用

算的是攻擊的主色，不含擊倒和點綴。

| 用了幾次 | 色階 |
|---|---|
| 很多人用，新角色避開 | `arcane`（necromancer、summoner、dark_nun、death_knight、undead_knight） |
| 兩三個角色 | `frost`（astronomer、frost_witch）、`steel`（ninja、skeleton_soldier_1）、`fire`（fire_mage、hellhound）、`blood`（lich、dark_lord、skeleton_soldier_1）、`bone`（arcanist、goblin_2、skeleton_soldier_2）、`iron`（ogre、boar） |
| 只有一個角色 | 其他出現在上面兩張表裡的 |
| 只當第二組或擊倒用 | `ash`、`glass`、`scarlet`、`steam`、`horn`、`moss`、`basalt`、`scales`、`bristle` |

- 金色點綴大家都用 `holy`（眼睛、寶石、星星），重複沒關係。
- 紫色系：`arcane`、`amethyst`、`gloom`、`umbra`、`abyss`、`naga`；`dirk` 是帶一點紫的鋼色。綠色系：`matrix`、`leaf`、`potion`、`nature`、`spirit`。藍色系：`mana`（很飽和的寶藍，亮處青白）、`tension`、`frost`、`tide`。同一系再加一組，要並排看過。
