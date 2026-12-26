#!/usr/bin/env python3
"""選造型時用：把候選角色用色塊畫成遊戲裡的大小，和現有角色排在一起，一排彩色、一排單色剪影。只給人看，不送 Flow。

用法（從 forge 工作區跑）：
  $PY -I tools/candidate_shapes.py <候選.json> <輸出.png>                 # 自動挑剪影最像的現有角色來並排，並印重疊幾 %
  $PY -I tools/candidate_shapes.py <候選.json> <輸出.png> <角色,角色>      # 自己指定並排哪些角色

<候選.json> 的範例 art/specs/example_candidates.json：
  {"side": "enemy", "candidates": {"A 名字": [圖形, 圖形, …], "B 名字": […]}}      side 是 player 時，畫好會自動翻成面向右
座標是格，一律畫成面向左：x 向右、腳底是 y=75、身體中間約 x=42。超出去也可以（x -28 到 111，y -40 到 75）。先寫的在下面。圖形有：
  ["body", 外套色, 外套暗色, 褲子色, 靴子色, 下襬加寬幾格]      現成的兩腳身體（肩 y=25、腰 y=40、下襬 y=61）
  ["head", 皮膚色, 頭髮色]                                    現成的頭（y=8 到 25）
  ["poly", 色, [x, y], [x, y], …]   ["line", 色, 寬, [x, y], …]   ["rect", 色, x0, y0, x1, y1]   ["ellipse", 色, x0, y0, x1, y1]   ["ring", 色, 寬, x0, y0, x1, y1]
重疊：腳底對齊、兩腳中間對齊後，兩個剪影共同的格數 ÷ 合起來的格數。只幫忙找最像的人，不是門檻。
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

F = Path(__file__).resolve().parent.parent
BG, INK, K, SIZE, OFF, EACH = (112, 118, 130), (28, 28, 32, 255), 3, (140, 116), (28, 40), 6
FONT = next(p for p in ("/System/Library/Fonts/PingFang.ttc", "/System/Library/Fonts/STHeiti Medium.ttc", "/System/Library/Fonts/Hiragino Sans GB.ttc") if Path(p).exists())
NO_SPEC = {"player": ["spellblade"]}         # finished before specs/<slug>.json existed


def parts(shape: list) -> list:
    if shape[0] == "body":
        coat, dark, trousers, boots, wide = shape[1:]
        return [["rect", trousers, 34, 56, 40, 66], ["rect", trousers, 44, 56, 50, 66], ["rect", boots, 31, 64, 40, 75], ["rect", boots, 43, 64, 52, 75],
                ["rect", boots, 29, 72, 32, 75], ["rect", boots, 41, 72, 44, 75], ["poly", coat, [35, 25], [50, 25], [53, 40], [57 + wide, 61], [31 - wide, 61], [33, 40]],
                ["poly", dark, [46, 25], [50, 25], [53, 40], [57 + wide, 61], [48, 61]]]
    if shape[0] == "head":
        return [["ellipse", shape[1], 33, 8, 49, 25], ["poly", shape[2], [42, 8], [50, 10], [52, 26], [45, 26], [45, 15], [34, 13], [36, 8]],
                ["rect", "#111111", 35, 16, 36, 18], ["rect", "#111111", 40, 16, 41, 18]]
    return [shape]


def draw(name: str, shapes: list, side: str) -> Image.Image:
    i = Image.new("RGBA", SIZE)
    d = ImageDraw.Draw(i)
    at = lambda *p: [(x + OFF[0], y + OFF[1]) for x, y in p]
    for shape in shapes:
        for kind, colour, *v in parts(shape):
            if kind == "poly":
                d.polygon(at(*v), fill=colour)
            elif kind == "line":
                d.line(at(*v[1:]), fill=colour, width=v[0])
            elif kind == "rect":
                d.rectangle(at(v[:2], v[2:]), fill=colour)
            elif kind == "ellipse":
                d.ellipse(at(v[:2], v[2:]), fill=colour)
            elif kind == "ring":
                d.ellipse(at(v[1:3], v[3:]), outline=colour, width=v[0])
            else:
                raise SystemExit(f"{name}: unknown shape {kind} (body, head, poly, line, rect, ellipse, ring)")
    box = i.getbbox()
    if not box:
        raise SystemExit(f"{name}: nothing is drawn")
    if box[0] == 0 or box[1] == 0 or box[2] == SIZE[0]:
        raise SystemExit(f"{name}: a shape reaches the edge of the canvas and may be cut (x {-OFF[0]} to {SIZE[0] - OFF[0] - 1}, y from {-OFF[1]})")
    i = i.crop(box)
    return i.transpose(Image.Transpose.FLIP_LEFT_RIGHT) if side == "player" else i


def finished(side: str) -> dict:
    slugs = [s["slug"] for p in sorted((F / "specs").glob("*.json")) if (s := json.loads(p.read_text(encoding="utf-8")))["side"] == side] + NO_SPEC.get(side, [])
    found = {s: Image.open(q).convert("RGBA") for s in slugs if (q := F / f"sprites/{s}/{s}.png").exists()}
    return {s: i.crop(i.getbbox()) for s, i in found.items()}


def shadow(i: Image.Image) -> np.ndarray:
    """The outline on one common field: the soles on the last row, the middle of the feet on the middle column."""
    on = np.asarray(i)[..., 3] > 127
    xs = np.where(on[-3:].any(0))[0]
    field, x0 = np.zeros((200, 400), bool), 200 - round((xs[0] + xs[-1]) / 2)
    field[200 - on.shape[0]:, x0:x0 + on.shape[1]] = on
    return field


def main() -> None:
    if len(sys.argv) not in (3, 4):
        raise SystemExit(__doc__)
    given = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    side, new = given["side"], {n: draw(n, s, given["side"]) for n, s in given["candidates"].items()}
    old = finished(side)
    if not old:
        raise SystemExit("side is enemy or player")
    dark, near = {s: shadow(i) for s, i in old.items()}, []
    for n, i in new.items():
        a = shadow(i)
        like = sorted(((a & b).sum() / (a | b).sum(), s) for s, b in dark.items())[::-1][:3]
        near += [s for _, s in like]
        print(f"{n}：{i.height} 列高、{i.width} 格寬；剪影最像 " + "、".join(f"{s} {100 * v:.0f}%" for v, s in like))
    peers = sys.argv[3].split(",") if len(sys.argv) == 4 else list(dict.fromkeys(near))
    if missing := [s for s in peers if s not in old]:
        raise SystemExit(f"not a finished {side}: {', '.join(missing)}")
    cells, font = list(new.items()) + [(s, old[s]) for s in peers], ImageFont.truetype(FONT, 20)
    w, h = max(i.width for _, i in cells) * K + 24, max(i.height for _, i in cells) * K + 14
    o = Image.new("RGB", (w * min(EACH, len(cells)), -(-len(cells) // EACH) * (2 * h + 34)), BG)
    d = ImageDraw.Draw(o)
    for k, (n, i) in enumerate(cells):
        x, y, big = k % EACH * w + 12, k // EACH * (2 * h + 34), i.resize((i.width * K, i.height * K), 0)
        grey = Image.new("RGBA", big.size, INK)
        grey.putalpha(big.getchannel("A"))
        d.text((x, y + 4), n, font=font, fill="white" if k >= len(new) else (255, 225, 110))
        for r, pic in enumerate((big, grey)):
            o.paste(pic, (x, y + 34 + (r + 1) * h - 8 - big.height), pic)
    Path(sys.argv[2]).parent.mkdir(parents=True, exist_ok=True)
    o.save(sys.argv[2])
    print(sys.argv[2])


if __name__ == "__main__":
    main()
