#!/usr/bin/env python3
"""The overview of the finished characters: game-ready/overview.png and game-ready/README.md (names, attack effect, film).

    .venv/bin/python tools/gallery.py            # after a new or changed character in game-ready/

Names come from game-ready/names.json (slug -> [Chinese, English]), the effects from src/pixel/{player,enemy}AttackFx.ts.
A character without a name or a film is named and the exit code is 1.
"""
import json, re, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
READY = ROOT / "game-ready"
ZOOM, COLS, GAP = 2, 9, 14
SIDES = (("player", "玩家"), ("enemy", "敵人"))


def first_drawing(folder: Path, action: str) -> Image.Image:
    a = json.loads((folder / "manifest.json").read_text())["actions"][action]
    w, h = a["cell"]
    im = Image.open(folder / a["image"]).convert("RGBA").crop((0, 0, w, h))
    return im.crop(im.getbbox())


def effects(side: str) -> dict[str, str]:
    """slug -> the names of its drawings, as the table gives them"""
    out = {}
    for m in re.finditer(r"^  (\w+): \{ kind: '(\w+)', (.*)$", (ROOT / f"src/pixel/{side}AttackFx.ts").read_text(), re.M):
        out[m[1]] = " + ".join(f"`{x}`" for x in re.findall(r"\b(?:look|cut|blow): (\w+)", m[3]))
    return out


def main() -> int:
    names = json.loads((READY / "names.json").read_text())
    font = ImageFont.load_default(13)
    who = {s: sorted(p.parent.name for p in (READY / s).glob("*/manifest.json")) for s, _ in SIDES}
    bad = [n for s, _ in SIDES for n in who[s] if n not in names or not (ROOT / f"effects/{s}/{n}-attack.webp").exists()]
    rows = []
    for side, _ in SIDES:
        pics = [(n, first_drawing(READY / side / n, "idle")) for n in who[side]]
        pics = [(n, im.resize((im.width * ZOOM, im.height * ZOOM), Image.NEAREST)) for n, im in pics]
        rows += [pics[i:i + COLS] for i in range(0, len(pics), COLS)]
    width = max(sum(max(im.width, 112) + GAP for _, im in r) for r in rows) + GAP
    height = sum(max(im.height for _, im in r) + 34 for r in rows) + GAP
    sheet = Image.new("RGB", (width, height), (38, 42, 58))
    d, y = ImageDraw.Draw(sheet), GAP
    for r in rows:
        tall = max(im.height for _, im in r)
        x = (width - sum(max(im.width, 112) + GAP for _, im in r)) // 2 + GAP // 2
        for n, im in r:
            w = max(im.width, 112)
            sheet.paste(im, (x + (w - im.width) // 2, y + tall - im.height), im)
            d.text((x + w / 2, y + tall + 12), n, font=font, fill=(214, 220, 236), anchor="mm")
            x += w + GAP
        y += tall + 34
    sheet.save(READY / "overview.png", optimize=True)

    text = ["# 完成的角色", "", "由 `tools/gallery.py` 產生，不要手改。每個資料夾：一個動作一張圖（格子由左到右、由上到下）加 `manifest.json`（每格毫秒、事件、錨點）。", "",
            "![總覽](overview.png)", ""]
    for side, title in SIDES:
        fx = effects(side)
        text += [f"## {title}（{len(who[side])}）", "", "| 角色 | slug | 動作 | 特效（`src/pixel/fx/effects/`） | 動圖 |", "|---|---|---|---|---|"]
        for n in who[side]:
            m = json.loads((READY / side / n / "manifest.json").read_text())
            acts = "、".join({"idle": "待機", "attack": "攻擊", "hurt": "受傷", "move": "走路"}[a] for a, v in m["actions"].items() if v)
            films = f"[攻擊](../effects/{side}/{n}-attack.webp)" + (f"、[擊倒](../effects/{side}/{n}-defeat.webp)" if side == "enemy" else "")
            zh, en = names.get(n, ["?", "?"])
            text.append(f"| {zh} {en} | [`{n}`]({side}/{n}/) | {acts} | {fx.get(n) or ('`bladeWave`' if m.get('wave') else '箭是圖')} | {films} |")
        text.append("")
    (READY / "README.md").write_text("\n".join(text))
    print(f"{len(who['player'])} players, {len(who['enemy'])} enemies; overview {sheet.size}; without a name or a film: {bad or 'none'}")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
