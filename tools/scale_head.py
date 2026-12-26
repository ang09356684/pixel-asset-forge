#!/usr/bin/env python3
"""設定稿的頭太小（或太大）時，本機只改頭的大小，不重送。下巴以上整塊放大，下巴到肩膀之間倍率慢慢變回 1，所以不剪開，頭髮、領子、辮子不會斷。

用法（從 forge 工作區跑）：
  $PY -I tools/scale_head.py <slug>                                            # 只畫尺：review/<slug>/head-ruler.png，用來讀下巴和肩膀的 y
  $PY -I tools/scale_head.py <slug> --scale 1.2 --chin 540 --shoulder 613      # 做出 art/inbox/<slug>-take<N>-head.png 和對照圖 review/<slug>/head.png
  選填：--take N（預設：設定檔的 design.take，沒寫就 1）  --picture 圖.png（從別的圖改，例如已經修過的 -fix.png；要畫別人的尺也用它）
        --x X（左右放大的中心，預設：下巴那一列最寬那一段的中間；對照圖上的紅直線）  --out 圖.png  --force（已經有就先搬到 rejected/_replaced/ 再做）

y、x 都是那張圖自己的 px，從左上角算。下巴＝臉的最低點，不算鬍子；肩膀＝脖子兩側接到身體的地方。
下巴以上的東西全部一起變大：舉高的手、武器、帽子也會。手或武器比下巴高時不要用這支，改字重送。
第幾格＝8 ×（下巴 − 最高點）÷ 全身高，最高點含帽子和頭飾。
"""
import argparse
import json
import shutil
import time
from pathlib import Path

import numpy as np
import scipy.ndimage as nd
from PIL import Image, ImageDraw, ImageFont

F = Path(__file__).resolve().parent.parent
BG, RED, YELLOW = (112, 118, 130), (255, 90, 90), (255, 225, 110)
FONT = next(p for p in ("/System/Library/Fonts/PingFang.ttc", "/System/Library/Fonts/STHeiti Medium.ttc", "/System/Library/Fonts/Hiragino Sans GB.ttc") if Path(p).exists())


def box(i: Image.Image) -> tuple[int, int, int, int]:
    on = np.asarray(i)[..., 3] > 127
    if not on.any() or on.mean() > .9:
        raise SystemExit("the picture needs one figure on a transparent background")
    ys, xs = np.where(on.any(1))[0], np.where(on.any(0))[0]
    return int(xs[0]), int(ys[0]), int(xs[-1]) + 1, int(ys[-1]) + 1


def middle(i: Image.Image, y: int) -> float:
    """The middle of the widest unbroken stretch of the figure on one row."""
    row = np.r_[False, np.asarray(i)[y, :, 3] > 127, False]
    cuts = np.where(row[1:] != row[:-1])[0].reshape(-1, 2)
    a, b = max(cuts, key=lambda c: c[1] - c[0])
    return (a + b) / 2


def scaled(i: Image.Image, scale: float, chin: float, shoulder: float, x: float) -> tuple[Image.Image, float]:
    """The figure with everything above `chin` scaled about the column `x`, and the chin's row in the new picture. Same size of picture."""
    x0, y0, x1, y1 = box(i)
    pad, side = 120, 20 + int(abs(scale - 1) * (x1 - x0))
    a = np.zeros((y1 - y0 + pad + 20, x1 - x0 + 40, 4))
    cut = np.asarray(i.crop((x0 - 20, y0 - 20, x1 + 20, y1 + 20))).astype(float)
    a[pad - 20:pad - 20 + cut.shape[0]] = cut
    x, chin, shoulder = x - x0 + 20, chin - y0 + pad, shoulder - y0 + pad
    pre = np.concatenate([a[..., :3] * a[..., 3:] / 255, a[..., 3:]], -1)
    ys = np.arange(a.shape[0], dtype=float)
    u = np.clip((shoulder - ys) / (shoulder - chin), 0, 1)
    s = 1 + (scale - 1) * u * u * (3 - 2 * u)               # the scale of each row: all of it above the chin, 1 below the shoulder
    new = ys.copy()                                         # where each row lands; the feet stay
    for y in range(len(ys) - 2, -1, -1):
        new[y] = new[y + 1] - (s[y] + s[y + 1]) / 2
    top = int(np.ceil(max(0, -new[0])))
    rows = np.interp(np.arange(-top, len(ys), dtype=float), new, ys, left=-9)
    cols = np.arange(-side, a.shape[1] + side, dtype=float)
    mx = (cols[None, :] - x) / np.interp(rows, ys, s)[:, None] + x
    my = np.repeat(rows[:, None], mx.shape[1], 1)
    o = np.stack([nd.map_coordinates(pre[..., k], [my, mx], order=1) for k in range(4)], -1)
    alpha = o[..., 3:] / 255
    o[..., :3] = np.where(alpha > 0, o[..., :3] / np.maximum(alpha, 1e-3), 0)
    o[o[..., 3] < 8] = 0
    fig = Image.fromarray(np.clip(o, 0, 255).astype(np.uint8), "RGBA")
    b = box(fig)
    fig, chin = fig.crop((b[0] - 4, b[1] - 4, b[2] + 4, b[3] + 4)), float(np.interp(chin, ys, new)) + top - b[1] + 4
    k = min(1, i.height * 2000 / 2048 / fig.height, i.width * 2000 / 2048 / fig.width)
    if k < 1:
        fig = fig.resize((round(fig.width * k), round(fig.height * k)), Image.LANCZOS)
    big, at = Image.new("RGBA", i.size), ((i.width - fig.width) // 2, (i.height - fig.height) // 2)
    big.alpha_composite(fig, at)
    return big, chin * k + at[1]


def ruler(i: Image.Image, out: Path) -> None:
    x0, y0, x1, y1 = box(i)
    y1 = y0 + round((y1 - y0) * .5)
    k, step = 1200 / (y1 - y0), 20 if y1 - y0 > 500 else 10
    o = Image.new("RGB", (round((x1 - x0) * k) + 160, 1200), BG)
    p = i.crop((x0, y0, x1, y1)).resize((round((x1 - x0) * k), 1200), Image.LANCZOS)
    o.paste(p, (80, 0), p)
    d, font = ImageDraw.Draw(o, "RGBA"), ImageFont.truetype(FONT, 20)
    for y in range(y0 - y0 % step + step, y1, step):
        long, at = y % (5 * step) == 0, (y - y0) * k
        d.line((0, at, o.width, at), fill=(255, 225, 110, 200) if long else (255, 255, 255, 80))
        d.text((4, at - 24), str(y), font=font, fill=YELLOW if long else (225, 228, 235))
    out.parent.mkdir(parents=True, exist_ok=True)
    o.save(out)


def compare(sides: list, out: Path) -> None:
    h, font, x = 1000, ImageFont.truetype(FONT, 22), 20
    pics = []
    for name, i, chin, mid in sides:
        b = box(i)
        k = h / (b[3] - b[1])
        pics.append((name, i.crop(b).resize((round((b[2] - b[0]) * k), h), Image.LANCZOS), (chin - b[1]) * k, None if mid is None else (mid - b[0]) * k))
    o = Image.new("RGB", (sum(max(p.width, 420) + 40 for _, p, _, _ in pics) + 20, h + 60), BG)
    d = ImageDraw.Draw(o)
    for n in range(9):
        d.line((0, 40 + h * n // 8, o.width, 40 + h * n // 8), fill=(160, 166, 178) if n % 4 else (225, 228, 235))
    for name, p, chin, mid in pics:
        o.paste(p, (x, 40), p)
        d.text((x, 6), name, font=font, fill="white")
        d.line((x, 40 + chin, x + p.width, 40 + chin), fill=RED, width=2)
        if mid is not None:
            d.line((x + mid, 40, x + mid, 40 + chin), fill=RED, width=2)
        x += max(p.width, 420) + 40
    out.parent.mkdir(parents=True, exist_ok=True)
    o.save(out)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("slug")
    ap.add_argument("--scale", type=float)
    ap.add_argument("--chin", type=float)
    ap.add_argument("--shoulder", type=float)
    ap.add_argument("--x", type=float)
    ap.add_argument("--take", type=int)
    ap.add_argument("--picture", type=Path)
    ap.add_argument("--out", type=Path)
    ap.add_argument("--force", action="store_true")
    o = ap.parse_args()
    spec = F / f"specs/{o.slug}.json"
    take = o.take or (json.loads(spec.read_text(encoding="utf-8")).get("design", {}).get("take") if spec.exists() else None) or 1
    src = o.picture or F / f"art/inbox/{o.slug}-take{take}.png"
    i = Image.open(src).convert("RGBA")
    x0, y0, x1, y1 = box(i)
    given = [o.scale, o.chin, o.shoulder]
    if given == [None] * 3:
        out = F / f"review/{o.slug}/head-ruler.png"
        ruler(i, out)
        print(f"{src}：人從 y={y0} 到 y={y1 - 1}\n{out}")
        return
    if None in given:
        raise SystemExit("--scale, --chin and --shoulder go together (none of them: only the ruler)")
    if not y0 < o.chin < o.shoulder < y1:
        raise SystemExit(f"from top to bottom: the figure's top {y0}, chin, shoulder, soles {y1 - 1}")
    if not .7 <= o.scale <= 1.5 or o.scale == 1:
        raise SystemExit("--scale is 0.7 to 1.5; a head that needs more is a design to ask for again")
    out = o.out or F / f"art/inbox/{o.slug}-take{take}-head.png"
    if out.resolve() == src.resolve():
        raise SystemExit("the result needs a name of its own (--out)")
    if out.exists():
        if not o.force:
            raise SystemExit(f"{out} exists already: nothing written. --force moves it to rejected/_replaced/ first, or give --out")
        old = F / "rejected/_replaced" / o.slug / time.strftime("%Y%m%d-%H%M%S") / out.name
        old.parent.mkdir(parents=True, exist_ok=True)
        shutil.move(out, old)
        print("moved the old one to", old)
    x = o.x if o.x is not None else middle(i, round(o.chin))
    big, chin = scaled(i, o.scale, o.chin, o.shoulder, x)
    out.parent.mkdir(parents=True, exist_ok=True)
    big.save(out)
    b = box(big)
    parts = [8 * (o.chin - y0) / (y1 - y0), 8 * (chin - b[1]) / (b[3] - b[1])]
    view = F / f"review/{o.slug}/head.png"
    compare([(f"原本：下巴第 {parts[0]:.2f} 格", i, o.chin, x), (f"{o.scale:g} 倍：下巴第 {parts[1]:.2f} 格", big, chin, None)], view)
    print(f"放大的中心 x={x:.0f}\n下巴：第 {parts[0]:.2f} 格 → 第 {parts[1]:.2f} 格；新圖的下巴 y={chin:.0f}；寬/高 {(x1 - x0) / (y1 - y0):.2f} → {(b[2] - b[0]) / (b[3] - b[1]):.2f}")
    print(f"{out}\n{view}")
    if out.is_relative_to(F):
        print(f"看過可以用：設定檔 design 寫 \"take\": {take}, \"still\": \"{out.relative_to(F)}\"，再 build {o.slug} design")


if __name__ == "__main__":
    main()
