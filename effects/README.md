# 攻擊特效的動圖

| 位置 | 內容 |
|---|---|
| `player/<角色>-attack.webp` | 每位玩家出手一次（對 goblin） |
| `enemy/<敵人>-attack.webp`、`-defeat.webp` | 每隻敵人打中玩家一次、被打倒一次（對 archer） |

特效是程式畫的，不是圖：誰用哪一個在 `src/pixel/playerAttackFx.ts`、`enemyAttackFx.ts`，畫法在 `src/pixel/fx/effects/`，擊倒在 `src/pixel/defeat.ts`。動圖只給人看。

改了攻擊或特效就重錄（不用瀏覽器）：

```sh
.venv/bin/python tools/film.py ninja spellblade     # 不寫名字就全部
```

想換對手、換背景、放慢看：`npm run view`。
