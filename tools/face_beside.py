#!/usr/bin/env python3
"""母圖或附圖的臉和現有玩家並排（放大 10 倍、遊戲大小 2 倍），看眼睛在遊戲大小清不清楚（看什麼、怎麼修：02〈3.2〉）。

用法（從 forge 工作區跑）：
  $PY -I tools/face_beside.py <slug> <圖.png> [更多圖.png …] [--with hacker,dancer,huntress]
<圖.png>：透明背景、一格一像素，例如 art/pixel/<slug>-ask-h83/master.png（附圖那一格一像素的版本）或 sprites/<slug>/<slug>.png。
產出 review/<slug>/face-beside.png。格線每 5 格一條、每 10 格黑線，數格子用。
"""
import argparse
import json
import os
from pathlib import Path

from PIL import Image, ImageDraw

F = Path(__file__).resolve().parent.parent
GAME = Path(__file__).resolve().parent.parent / "game-ready/player"
BG, K, W, H = (112, 118, 130), 10, 38, 32


def idle(slug):
    a = json.loads((GAME / slug / "manifest.json").read_text())["actions"]["idle"]
    w, h = a["cell"]
    return Image.open(GAME / slug / a["image"]).convert("RGBA").crop((0, 0, w, h))


def head(im):
    """the top 32 rows, the head in the middle"""
    top = im.getbbox()[1]
    box = im.crop((0, top + 10, im.width, top + 24)).getbbox()
    left = (box[0] + box[2]) // 2 - W // 2
    out = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    out.paste(im, (-left, -top))
    flat = Image.new("RGBA", (W, H), BG + (255,))
    flat.alpha_composite(out)
    return flat.convert("RGB"), left, top


ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
ap.add_argument("slug")
ap.add_argument("pictures", nargs="+")
ap.add_argument("--with", dest="others", default="hacker,dancer,huntress")
o = ap.parse_args()
items = [(Path(p).parent.name + "/" + Path(p).name, Image.open(p).convert("RGBA")) for p in o.pictures] + [(s, idle(s)) for s in o.others.split(",")]
sheet = Image.new("RGB", (len(items) * (W * K + 8), H * K + 24 + H * 2 + 8), BG)
d = ImageDraw.Draw(sheet)
for i, (name, im) in enumerate(items):
    assert im.height <= 130, f"{name}: {im.size}, one pixel per square is needed"
    face, left, top = head(im)
    x = i * (W * K + 8)
    sheet.paste(face.resize((W * K, H * K), 0), (x, 20))
    sheet.paste(face.resize((W * 2, H * 2), 0), (x, 24 + H * K))
    d.text((x + 4, 4), f"{name[-44:]}  x0={left} y0={top}", fill="white")
    for g in range(0, W, 5):
        d.line((x + g * K, 20, x + g * K, 20 + H * K), fill=(80, 84, 92) if g % 10 else (0, 0, 0))
    for g in range(0, H, 5):
        d.line((x, 20 + g * K, x + W * K, 20 + g * K), fill=(80, 84, 92) if g % 10 else (0, 0, 0))
out = F / "review" / o.slug / "face-beside.png"
out.parent.mkdir(parents=True, exist_ok=True)
sheet.save(out)
print(out, sheet.size)
