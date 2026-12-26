# 完成的角色

由 `tools/gallery.py` 產生，不要手改。每個資料夾：一個動作一張圖（格子由左到右、由上到下）加 `manifest.json`（每格毫秒、事件、錨點）。

![總覽](overview.png)

## 玩家（25）

| 角色 | slug | 動作 | 特效（`src/pixel/fx/effects/`） | 動圖 |
|---|---|---|---|---|
| 煉金術師 Alchemist | [`alchemist`](player/alchemist/) | 攻擊、受傷、待機 | `boilingFlask` | [攻擊](../effects/player/alchemist-attack.webp) |
| 魔法學者 Arcanist | [`arcanist`](player/arcanist/) | 攻擊、受傷、待機 | `signPage` | [攻擊](../effects/player/arcanist-attack.webp) |
| 弓箭手 Archer | [`archer`](player/archer/) | 攻擊、受傷、待機 | 箭是圖 | [攻擊](../effects/player/archer-attack.webp) |
| 刺客 Assassin | [`assassin`](player/assassin/) | 攻擊、受傷、待機 | `shadowCut` + `shadowPuff` | [攻擊](../effects/player/assassin-attack.webp) |
| 天文學家 Astronomer | [`astronomer`](player/astronomer/) | 攻擊、受傷、待機 | `ploughLook` | [攻擊](../effects/player/astronomer-attack.webp) |
| 弩砲技師 Ballista Engineer | [`ballista_engineer`](player/ballista_engineer/) | 攻擊、受傷、待機 | `heavyBolt` | [攻擊](../effects/player/ballista_engineer-attack.webp) |
| 吟遊詩人 Bard | [`bard`](player/bard/) | 攻擊、受傷、待機 | `song` | [攻擊](../effects/player/bard-attack.webp) |
| 舞者 Dancer | [`dancer`](player/dancer/) | 攻擊、受傷、待機 | `silkRibbon` | [攻擊](../effects/player/dancer-attack.webp) |
| 龍騎士 Dragoon | [`dragoon`](player/dragoon/) | 攻擊、受傷、待機 | `dragonRush` + `dragonBite` | [攻擊](../effects/player/dragoon-attack.webp) |
| 駭客 Hacker | [`hacker`](player/hacker/) | 攻擊、受傷、待機 | `codeWindow` | [攻擊](../effects/player/hacker-attack.webp) |
| 獵手 Huntress | [`huntress`](player/huntress/) | 攻擊、受傷、待機 | `leafArrow` | [攻擊](../effects/player/huntress-attack.webp) |
| 武鬥家 Martial Artist | [`martial_artist`](player/martial_artist/) | 攻擊、受傷、待機 | `threeStrikes` + `bronzeBell` | [攻擊](../effects/player/martial_artist-attack.webp) |
| 死靈法師 Necromancer | [`necromancer`](player/necromancer/) | 攻擊、受傷、待機 | `soulFire` | [攻擊](../effects/player/necromancer-attack.webp) |
| 忍者 Kunoichi | [`ninja`](player/ninja/) | 攻擊、受傷、待機 | `shadowClones` | [攻擊](../effects/player/ninja-attack.webp) |
| 祭司 Priestess | [`priestess`](player/priestess/) | 攻擊、受傷、待機 | `sunrise` | [攻擊](../effects/player/priestess-attack.webp) |
| 盜賊 Rogue | [`rogue`](player/rogue/) | 攻擊、受傷、待機 | `cutpurse` | [攻擊](../effects/player/rogue-attack.webp) |
| 武士 Samurai | [`samurai`](player/samurai/) | 攻擊、受傷、待機 | `petalDraw` + `petalBlow` | [攻擊](../effects/player/samurai-attack.webp) |
| 學者 Scholar | [`scholar`](player/scholar/) | 攻擊、受傷、待機 | `foldingRule` | [攻擊](../effects/player/scholar-attack.webp) |
| 暗影巫師 Shadowmancer | [`shadowmancer`](player/shadowmancer/) | 攻擊、受傷、待機 | `shadowArm` | [攻擊](../effects/player/shadowmancer-attack.webp) |
| 狙擊手 Sniper | [`sniper`](player/sniper/) | 攻擊、受傷、待機 | `ringSight` | [攻擊](../effects/player/sniper-attack.webp) |
| 魔法師 Sorceress | [`sorceress`](player/sorceress/) | 攻擊、受傷、待機 | `crystalGate` | [攻擊](../effects/player/sorceress-attack.webp) |
| 魔法劍士 Spellblade | [`spellblade`](player/spellblade/) | 攻擊、受傷、待機 | `spellCharge` + `spellSwords` | [攻擊](../effects/player/spellblade-attack.webp) |
| 蒸汽技師 Steamwright | [`steamwright`](player/steamwright/) | 攻擊、受傷、待機 | `steamGear` | [攻擊](../effects/player/steamwright-attack.webp) |
| 召喚師 Summoner | [`summoner`](player/summoner/) | 攻擊、受傷、待機 | `spiritWolf` | [攻擊](../effects/player/summoner-attack.webp) |
| 女武神 Valkyrie | [`valkyrie`](player/valkyrie/) | 攻擊、受傷、待機 | `axeFall` + `skyWings` | [攻擊](../effects/player/valkyrie-attack.webp) |

## 敵人（25）

| 角色 | slug | 動作 | 特效（`src/pixel/fx/effects/`） | 動圖 |
|---|---|---|---|---|
| 深淵黑龍 Abyssal Dragon | [`abyssal_dragon`](enemy/abyssal_dragon/) | 攻擊、受傷、待機 | `dragonBreath` | [攻擊](../effects/enemy/abyssal_dragon-attack.webp)、[擊倒](../effects/enemy/abyssal_dragon-defeat.webp) |
| 女妖 Banshee | [`banshee`](enemy/banshee/) | 攻擊、受傷、待機 | `wail` | [攻擊](../effects/enemy/banshee-attack.webp)、[擊倒](../effects/enemy/banshee-defeat.webp) |
| 野豬怪 Boar Beast | [`boar`](enemy/boar/) | 攻擊、受傷、待機、走路 | `sawSweep` + `sawKerf` | [攻擊](../effects/enemy/boar-attack.webp)、[擊倒](../effects/enemy/boar-defeat.webp) |
| 奇美拉 Chimera | [`chimera`](enemy/chimera/) | 攻擊、受傷、待機、走路 | `beastCut` + `beastMarks` | [攻擊](../effects/enemy/chimera-attack.webp)、[擊倒](../effects/enemy/chimera-defeat.webp) |
| 黑暗領主 Dark Lord | [`dark_lord`](enemy/dark_lord/) | 攻擊、受傷、待機 | `bladeWave` | [攻擊](../effects/enemy/dark_lord-attack.webp)、[擊倒](../effects/enemy/dark_lord-defeat.webp) |
| 黑暗修女 Dark Nun | [`dark_nun`](enemy/dark_nun/) | 攻擊、受傷、待機 | `thorns` | [攻擊](../effects/enemy/dark_nun-attack.webp)、[擊倒](../effects/enemy/dark_nun-defeat.webp) |
| 死亡騎士 Death Knight | [`death_knight`](enemy/death_knight/) | 攻擊、受傷、待機、走路 | `cleave` + `shock` | [攻擊](../effects/enemy/death_knight-attack.webp)、[擊倒](../effects/enemy/death_knight-defeat.webp) |
| 火焰法師 Fire Mage | [`fire_mage`](enemy/fire_mage/) | 攻擊、受傷、待機 | `sunWheel` | [攻擊](../effects/enemy/fire_mage-attack.webp)、[擊倒](../effects/enemy/fire_mage-defeat.webp) |
| 冰霜女巫 Frost Witch | [`frost_witch`](enemy/frost_witch/) | 攻擊、受傷、待機 | `snowflake` | [攻擊](../effects/enemy/frost_witch-attack.webp)、[擊倒](../effects/enemy/frost_witch-defeat.webp) |
| 哥布林 Goblin | [`goblin`](enemy/goblin/) | 攻擊、受傷、待機、走路 | `scimitarCut` + `crack` | [攻擊](../effects/enemy/goblin-attack.webp)、[擊倒](../effects/enemy/goblin-defeat.webp) |
| 哥布林2 Goblin Variant | [`goblin_2`](enemy/goblin_2/) | 攻擊、受傷、待機、走路 | `sawSickle` + `thornRip` | [攻擊](../effects/enemy/goblin_2-attack.webp)、[擊倒](../effects/enemy/goblin_2-defeat.webp) |
| 哥布林弓箭手 Goblin Archer | [`goblin_archer`](enemy/goblin_archer/) | 攻擊、受傷、待機 | 箭是圖 | [攻擊](../effects/enemy/goblin_archer-attack.webp)、[擊倒](../effects/enemy/goblin_archer-defeat.webp) |
| 地獄犬 Hellhound | [`hellhound`](enemy/hellhound/) | 攻擊、受傷、待機、走路 | `maneLunge` + `crustBrand` | [攻擊](../effects/enemy/hellhound-attack.webp)、[擊倒](../effects/enemy/hellhound-defeat.webp) |
| 巫妖 Lich | [`lich`](enemy/lich/) | 攻擊、受傷、待機 | `pentagram` | [攻擊](../effects/enemy/lich-attack.webp)、[擊倒](../effects/enemy/lich-defeat.webp) |
| 蛇女 Naga | [`naga`](enemy/naga/) | 攻擊、受傷、待機、走路 | `slither` + `coilSlam` | [攻擊](../effects/enemy/naga-attack.webp)、[擊倒](../effects/enemy/naga-defeat.webp) |
| 食人魔 Ogre | [`ogre`](enemy/ogre/) | 攻擊、受傷、待機、走路 | `maul` + `groundBreak` | [攻擊](../effects/enemy/ogre-attack.webp)、[擊倒](../effects/enemy/ogre-defeat.webp) |
| 岩石巨魔 Rock Troll | [`rock_troll`](enemy/rock_troll/) | 攻擊、受傷、待機、走路 | `slabRow` + `slabBreak` | [攻擊](../effects/enemy/rock_troll-attack.webp)、[擊倒](../effects/enemy/rock_troll-defeat.webp) |
| 薩滿 Shaman | [`shaman`](enemy/shaman/) | 攻擊、受傷、待機 | `totem` | [攻擊](../effects/enemy/shaman-attack.webp)、[擊倒](../effects/enemy/shaman-defeat.webp) |
| 骷髏騎士 Skeleton Knight | [`skeleton_knight`](enemy/skeleton_knight/) | 攻擊、受傷、待機、走路 | `thornStab` + `runThrough` | [攻擊](../effects/enemy/skeleton_knight-attack.webp)、[擊倒](../effects/enemy/skeleton_knight-defeat.webp) |
| 骷髏兵1 Skeleton Soldier I | [`skeleton_soldier_1`](enemy/skeleton_soldier_1/) | 攻擊、受傷、待機、走路 | `capeCut` + `splitStar` | [攻擊](../effects/enemy/skeleton_soldier_1-attack.webp)、[擊倒](../effects/enemy/skeleton_soldier_1-defeat.webp) |
| 骷髏兵2 Skeleton Soldier II | [`skeleton_soldier_2`](enemy/skeleton_soldier_2/) | 攻擊、受傷、待機、走路 | `rustyCut` + `splinters` | [攻擊](../effects/enemy/skeleton_soldier_2-attack.webp)、[擊倒](../effects/enemy/skeleton_soldier_2-defeat.webp) |
| 沉船船長 Tide Captain | [`tide_captain`](enemy/tide_captain/) | 攻擊、受傷、待機、走路 | `anchorWake` + `breaker` | [攻擊](../effects/enemy/tide_captain-attack.webp)、[擊倒](../effects/enemy/tide_captain-defeat.webp) |
| 不死騎士 Undead Knight | [`undead_knight`](enemy/undead_knight/) | 攻擊、受傷、待機、走路 | `ridingCut` + `pierce` | [攻擊](../effects/enemy/undead_knight-attack.webp)、[擊倒](../effects/enemy/undead_knight-defeat.webp) |
| 狼人 Werewolf | [`werewolf`](enemy/werewolf/) | 攻擊、受傷、待機、走路 | `moonClaw` + `wolfBite` | [攻擊](../effects/enemy/werewolf-attack.webp)、[擊倒](../effects/enemy/werewolf-defeat.webp) |
| 殭屍 Zombie | [`zombie`](enemy/zombie/) | 攻擊、受傷、待機、走路 | `rotDrops` + `rotPrint` | [攻擊](../effects/enemy/zombie-attack.webp)、[擊倒](../effects/enemy/zombie-defeat.webp) |
