---
name: pixel-character
description: 把一張角色圖做成像素動作圖（待機、攻擊、受傷、走路）和攻擊特效的完整流程：用 Google Flow 出圖、本機讀格、修圖、打包、寫特效、預覽。只要提到新增角色、像素角色、設定稿、像素母圖、姿勢圖、走路影片、Flow 出圖、攻擊動畫、攻擊特效、擊倒特效、character.py、specs、sets、game-ready、母圖的臉糊掉、武器長短不一、重做某個動作、沒有來源圖的全新角色、戰鬥場景的背景，就先讀這份。Use for making or fixing pixel-art character sprites from a reference picture, their attack and defeat effects, and the layered backgrounds of battle scenes.
---

# 角色圖 → 像素動作圖 → 攻擊特效

輸入一張角色圖（放 `art/source/`；沒有圖、只有想法的先讀 `references/02b-no-old-picture.md`）。輸出一個角色的 `idle`、`attack`、`hurt`（會走路的加 `walk`）和他的攻擊特效，放在 `game-ready/` 和 `src/pixel/`。

```bash
F=$(git rev-parse --show-toplevel)          # 在這個 repo 裡面執行
PY=$F/.venv/bin/python
SK=$F/vendor/agent-sprite-forge/skills
```

先跑 `zsh $F/tools/check_env.sh`，最後一行要是 `ready`。

## 步驟

一個角色一份設定檔 `specs/<slug>.json`，`tools/character.py` 照它做完圖。

| # | 做什麼 | 指令（在 `cd $F` 之後） | 讀 |
|---|---|---|---|
| 1 | 決定怎麼打、特效的造型 | 圖還沒有也能用暫代圖試 | `references/05-attack-effects.md` §1、`05-attack-catalog.md` |
| 2 | 抄最像的角色的設定檔來改 | `$PY -I tools/new_spec.py <舊> <新>`、`$PY tools/character.py check <slug>` | `references/02`、`actions` 可貼的骨架 `references/03-skeletons.md`、欄位總表 `specs/README.md` |
| 3 | 備好請求、到 Flow 送出、下載、收圖 | `… requests <slug> design`，再 `… intake <slug>` | `references/02` |
| 4 | 母圖讀格、看臉、改錨點 | `… build <slug> master` | `references/03` §2 |
| 5 | 待機、受傷（本機） | `lean_back.py`、`… build <slug> idle hurt` | `references/03` §4、§6 |
| 6 | 攻擊姿勢：出圖、修補、排毫秒 | `… build <slug> takes`、`… build <slug> attack --force` | `references/03` §3、§5 |
| 7 | 走路（近戰敵人） | `… build <slug> clip:walk` | `references/03` §7 |
| 8 | 打包、確認 | `… build <slug>`、`… report <slug>`、`tools/pack_check.py`、`tools/stale_check.py` | `references/03` §10 |
| 9 | 匯出、登記 | `$PY tools/export.py <slug>` | `references/06-export-and-register.md` |
| 10 | 寫攻擊特效、擊倒特效 | `npm test`、`npm run view` | `references/05-attack-effects.md`、骨架 `05-attack-skeletons.md` |
| 11 | 錄動圖、更新總覽 | `$PY tools/film.py <slug>`、`$PY tools/gallery.py` | |

只改現有角色的攻擊：從第 6 步開始（動作不變、只換特效就直接第 10 步）。
要畫的是**戰鬥場景的背景**，不是角色：讀 `references/04-battle-scene.md`。

## 三件最容易出錯的事

- **改了圖沒加 `--force`**：會沿用舊成品，而且所有檢查照樣全過。
- **母圖的錨點沒先改到兩腳中間**：之後每個動作都站偏。
- **只看縮小圖就說臉沒問題**：一定放大，和設定稿、已完成的角色並排。

## 規則

- 設定稿和母圖一定由 Flow 出，本機只做之後的修改。額度被擋就等。
- 圖片請求一次 1 張，不合格才再送；一個角色大約 8 次。
- 文件裡的「管理者」是負責驗收的人；一個人做就是自己放大看過、照標準判斷。
- **帳號、密碼、信箱、姓名、餘額、送出時間不寫進任何會 commit 的檔。** commit 前跑 `zsh tools/check_private.sh`（`setup.sh` 已經設成自動跑），push 前加 `--history`。
- **不能刪**：`art/source/`、`art/inbox/`、`clips/`，不在 git 裡，也沒辦法再做一次。角色做完後可以刪：`frames/`（`zsh tools/prepare.sh` 會做回來）、`art/pixel/`、`art/master/`、`upload/`、`characters/`、`review/`、`rejected/`。
- 帳號、權限被擋、要接受條款：停下來告訴使用者。
