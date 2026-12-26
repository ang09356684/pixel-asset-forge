#!/usr/bin/env python3
"""沒有來源圖可比時用：把新設定稿和已完成角色的設定稿並排，或列出現有角色選造型。

用法（從 forge 工作區跑）：
  $PY -I tools/design_beside.py roster enemy <輸出.png>              # 現有敵人（或 player）的像素圖和列數，選造型時看
  $PY -I tools/design_beside.py <slug> <圖.png> <角色,角色,角色>      # review/<slug>/design-beside.png，並印每個人的數字
      後面加 --chin Y：Y 是 <圖.png> 裡下巴的 y（px，從圖的最上面算；用 tools/scale_head.py 畫的尺讀），多印下巴在第幾格，圖上畫紅線

<圖.png> 是 art/inbox/<slug>-take<N>.png（透明背景）。全部縮放成一樣高；橫線把身高分成 8 等份，用來數頭身比；下排是上半身放大。
roster 從 specs/ 找角色；spellblade 在設定檔流程之前就做完，沒有 specs/spellblade.json，所以另外加進來（NO_SPEC）。
下巴第幾格＝8 ×（下巴 − 最高點）÷ 全身高，最高點含帽子和頭飾。
數字只幫忙看，不是門檻：寬/高、亮度（暗 5%、中間、亮 95%，0–255）、接近黑的比例、細節（相鄰點亮度差大的比例）。
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

F = Path(__file__).resolve().parent.parent
BG, INK, H = (112, 118, 130), (24, 24, 30), 760
FONT = next(p for p in ("/System/Library/Fonts/PingFang.ttc", "/System/Library/Fonts/STHeiti Medium.ttc", "/System/Library/Fonts/Hiragino Sans GB.ttc") if Path(p).exists())

NO_SPEC = {"slug": "spellblade", "side": "player", "type": "melee"}


def figure(path: Path) -> Image.Image:
    i = Image.open(path).convert("RGBA")
    a = np.asarray(i)[..., 3]
    if (a > 127).mean() > .9:
        raise SystemExit(f"{path}: the background is not transparent; run `build <slug> design` first and give art/master/<slug>/master_rgba.png")
    ys, xs = np.where(a > 127)
    return i.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))


def numbers(i: Image.Image) -> str:
    a = np.asarray(i.resize((round(i.width * 400 / i.height), 400), Image.LANCZOS)).astype(float)
    on, y = a[..., 3] > 200, a[..., :3] @ (.299, .587, .114)
    p = on[:-1, :-1] & on[1:, :-1] & on[:-1, 1:]
    step = np.maximum(abs(np.diff(y, axis=0))[:, :-1], abs(np.diff(y, axis=1))[:-1])
    lo, mid, hi = np.percentile(y[on], (5, 50, 95))
    return f"寬/高 {i.width / i.height:.2f}　亮度 {lo:.0f} / {mid:.0f} / {hi:.0f}　接近黑 {100 * (y[on] < 25).mean():.0f}%　細節 {100 * (step[p] > 18).mean():.0f}%"


def chin_part(picture: str, chin: float) -> float:
    """How far down the figure the chin is, 0 at its highest point and 8 at its soles."""
    ys = np.where((np.asarray(Image.open(picture).convert("RGBA"))[..., 3] > 127).any(1))[0]
    if not ys[0] < chin < ys[-1]:
        raise SystemExit(f"--chin is a row of the picture itself: the figure goes from y={ys[0]} to y={ys[-1]}")
    return float(8 * (chin - ys[0]) / (ys[-1] + 1 - ys[0]))


def beside(slug: str, picture: str, peers: str, chin: float | None = None) -> None:
    rows = [(f"新：{slug}", figure(Path(picture)))] + [(s, figure(F / f"art/master/{s}/master_rgba.png")) for s in peers.split(",")]
    big = [(n, i.resize((round(i.width * H / i.height), H), Image.LANCZOS)) for n, i in rows]
    top = [(n, i.crop((0, 0, i.width, round(i.height * .45)))) for n, i in rows]
    top = [(n, i.resize((round(i.width * H / i.height), H), Image.LANCZOS)) for n, i in top]
    font, wide = ImageFont.truetype(FONT, 26), max(sum(i.width + 40 for _, i in r) + 20 for r in (big, top))
    o = Image.new("RGB", (wide, 2 * (H + 70)), BG)
    d = ImageDraw.Draw(o)
    for k in range(9):
        d.line((0, 50 + H * k // 8, wide, 50 + H * k // 8), fill=(160, 166, 178) if k % 4 else (225, 228, 235))
    for y, r in ((50, big), (H + 120, top)):
        x = 20
        for n, i in r:
            d.text((x, y - 40), n, font=font, fill="white")
            o.paste(i, (x, y), i)
            x += i.width + 40
    part = None if chin is None else chin_part(picture, chin)
    if part is not None:
        for y0, scale in ((50, 1), (H + 120, 1 / .45)):
            y = y0 + H * part / 8 * scale
            if y < y0 + H:
                d.line((20, y, 20 + (big if scale == 1 else top)[0][1].width, y), fill=(255, 90, 90), width=2)
    out = F / f"review/{slug}/design-beside.png"
    out.parent.mkdir(parents=True, exist_ok=True)
    o.save(out)
    for n, i in rows:
        print(f"{n:24s} {numbers(i)}")
    if part is not None:
        print(f"{slug} 的下巴在第 {part:.2f} 格")
    print(out)


def roster(side: str, out: str) -> None:
    found = []
    for s in [json.loads(p.read_text(encoding="utf-8")) for p in sorted((F / "specs").glob("*.json"))] + [NO_SPEC]:
        q = F / f"sprites/{s['slug']}/{s['slug']}.png"
        if s["side"] == side and q.exists():
            i = Image.open(q).convert("RGBA")
            found.append((f"{s['slug']}  {s['type']}", i.crop(i.getbbox())))
    if not found:
        raise SystemExit("the side is enemy or player")
    font, w, h = ImageFont.truetype(FONT, 18), max(i.width for _, i in found) * 3 + 20, max(i.height for _, i in found) * 3 + 50
    o = Image.new("RGB", (6 * w, -(-len(found) // 6) * h), BG)
    d = ImageDraw.Draw(o)
    for k, (n, i) in enumerate(found):
        x, y = k % 6 * w + 10, k // 6 * h
        o.paste(i.resize((i.width * 3, i.height * 3), 0), (x, y + h - 40 - i.height * 3), i.resize((i.width * 3, i.height * 3), 0))
        d.text((x, y + h - 32), f"{n}  {i.height} 列", font=font, fill="white")
    o.save(out)
    print(len(found), side, out)


if __name__ == "__main__":
    args, chin = sys.argv[1:], None
    if "--chin" in args:
        k = args.index("--chin")
        try:
            chin = float(args[k + 1])
        except (IndexError, ValueError):
            raise SystemExit("--chin needs a number: the row of the chin in the picture")
        del args[k:k + 2]
    if len(args) != 3:
        raise SystemExit(__doc__)
    roster(*args[1:]) if args[0] == "roster" else beside(*args, chin)
