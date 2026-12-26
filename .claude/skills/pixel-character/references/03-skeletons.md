# 03 附：`actions` 骨架

管什麼：新角色的設定檔（`tools/new_spec.py` 產生的沒有 `actions`、`game`）要貼的兩份。
什麼時候讀：`03-pixel-art.md` 第 5 節。毫秒、幀序、發光點的規則在那裡。
貼完跑 `$PY tools/character.py check <slug>`。

## 玩家施法

```json
"idle": {"kind": "program", "loop": "cycle", "sequence": "b,d", "ms": [700, 650]},
"attack": {"kind": "compose", "loop": "oneshot", "closedOutline": false, "base": {"room": "24,16,12,4"}, "frames": [
  {"pose": "master", "ms": 60}, {"pose": "raise", "ms": 160}, {"pose": "cast", "ms": 380, "event": "custom:cast_start"},
  {"pose": "release", "ms": 220, "event": "hit"}, {"pose": "release", "ms": 100}, {"pose": "master", "ms": 90}]}
```

玩家的待機多半改用 `lean_back.py` 的兩張姿勢，`idle`、`hurt` 的寫法在 03 第 4、6 節。`game` 寫 `{"style": "cast", "ramp": "<色階>"}`。
敵人施法：`release` 那格改 160、收回那格 90，拿掉 `closedOutline`。

## 敵人近戰

```json
"actions": {
  "idle": {"kind": "program", "loop": "cycle", "sequence": "b,d,b,bk,b,d", "ms": [700, 700, 450, 120, 130, 700], "eyes": "<x,y:x,y 睜眼的格>"},
  "attack": {"kind": "compose", "loop": "oneshot", "base": {"room": "36,16,12,4"}, "jumpOk": [[1, 2], [2, 3], [3, 4], [4, 5]], "frames": [
    {"pose": "master", "ms": 60}, {"pose": "raise", "ms": 110}, {"pose": "windup", "ms": 250},
    {"pose": "strike", "ms": 90, "event": "hit"}, {"pose": "follow", "ms": 160}, {"pose": "master", "ms": 90}]},
  "hurt": {"kind": "compose", "loop": "oneshot", "base": {"room": "36,16,12,4"}, "frames": [
    {"pose": "master", "ms": 40}, {"pose": "hurt-light", "ms": 70}, {"pose": "hurt", "ms": 150},
    {"pose": "hurt-light", "ms": 80}, {"pose": "master", "ms": 80}]}
},
"game": {"style": "melee"}
```

- 數值取自做完的 `goblin_2`、`tide_captain`。重武器把蓄力、收勢拉長。
- `eyes` 是閉眼（`bk`）要塗的格；不眨眼就用 `"b,d"`、`[700, 650]`，不寫 `eyes`。
- `room` 姿勢放不下時工具會停，加大那一邊。
- `jumpOk` 先照抄；看過 `review.png`，只留真的是揮擊的那幾對。
- 會走路的另加 `actions.walk`（03 第 7 節），量到步幅後在 `game` 加 `"extraArgs": ["--walk-stride", "<格>"]`。不要先填假數字，`stage_hit.py` 會照用。
