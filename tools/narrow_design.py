#!/usr/bin/env python3
"""設定稿背後太寬（披風、外套下襬、辮子）時，做一份收窄的，只當送母圖的附圖。身體、頭、手、武器不動，原設定稿不動。

用法（從 forge 工作區跑）：
  $PY -I tools/narrow_design.py <slug>                    # 只量：一格幾 px、兩腳中間、背後每一段離兩腳中間幾格；review/<slug>/narrow.png
  $PY -I tools/narrow_design.py <slug> --to 26            # 再印一組建議的 --band（背後收到 26 格）
  $PY -I tools/narrow_design.py <slug> --band 612,740,850,900,376,229,277      # 做出 art/master/<slug>-narrow/（六個檔）
  選填：--foot X（兩腳中間抓錯時自己給，設定稿的 px）  --rows N（母圖列數；預設讀設定檔 master.height）
        --design DIR（從另一份改；預設 art/master/<slug>）  --out DIR  --force（已經有就先搬到 rejected/_replaced/ 再做）

--band 是設定稿的 px：開始的列, 完全收窄的第一列, 最後一列, 結束的列, 軸, 原本的邊, 新的邊。可以寫好幾個。
軸外面的每一列往軸的方向縮，軸裡面不動。軸要放在手、手臂、武器、後腳的外側，不然會一起變窄。邊在軸的左邊或右邊都可以。
一格幾 px ＝ 設定稿裡人的高 ÷ 母圖列數。
"""
import argparse
import json
import shutil
import time
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

F = Path(__file__).resolve().parent.parent
COPIED = ("master.json", "spec.json", "prompt.txt", "source.png")       # the other two of the six are drawn here
FONT = next(p for p in ("/System/Library/Fonts/PingFang.ttc", "/System/Library/Fonts/STHeiti Medium.ttc", "/System/Library/Fonts/Hiragino Sans GB.ttc") if Path(p).exists())


def pull_in(a: np.ndarray, band: tuple, fill: tuple) -> np.ndarray:
    """Beyond the pivot column each row is scaled towards it, so the outline keeps its shape and hangs steeper. a: H x W x C, float."""
    y0, y1, y2, y3, pivot, old, new = band
    if old > pivot:         # the right side: the same on the mirrored picture
        m = a.shape[1] - 1
        return pull_in(a[:, ::-1], (y0, y1, y2, y3, m - pivot, m - old, m - new), fill)[:, ::-1]
    out, x = a.copy(), np.arange(a.shape[1], dtype=float)
    for y in range(max(0, int(np.ceil(y0))), min(a.shape[0] - 1, int(y3)) + 1):
        w = (y - y0) / (y1 - y0) if y < y1 else (y3 - y) / (y3 - y2) if y > y2 else 1.0
        s = 1 - (1 - (pivot - new) / (pivot - old)) * w
        src = np.where(x < pivot, pivot - (pivot - x) / s, x)
        for c in range(a.shape[2]):
            out[y, :, c] = np.interp(src, x, a[y, :, c], left=fill[c])
    return out


def all_bands(a: np.ndarray, bands: list, fill: tuple) -> np.ndarray:
    for b in bands:
        a = pull_in(a, b, fill)
    return a


class Figure:
    def __init__(self, alpha: np.ndarray, rows: int, foot: float | None, back_left: bool):
        self.on, self.back_left = alpha > 127, back_left
        ys = np.where(self.on.any(1))[0]
        self.top, self.bottom = int(ys[0]), int(ys[-1])
        self.cell = (self.bottom - self.top + 1) / rows
        xs = np.where(self.on[self.bottom - round(2 * self.cell):self.bottom + 1].any(0))[0]
        self.foot = foot if foot is not None else (xs[0] + xs[-1]) / 2

    def reach(self, y: int, back: bool = True) -> tuple[int, float] | None:
        """The outermost column of a row behind (or in front of) the feet, and how many cells it is from them."""
        xs = np.where(self.on[y])[0]
        if not len(xs):
            return None
        left = self.back_left == back
        x = int(xs[0] if left else xs[-1])
        return x, (self.foot - x if left else x - self.foot) / self.cell

    def boot(self) -> float:
        """How many cells behind the middle the rear foot reaches (the lowest two cells)."""
        return max(r[1] for y in range(self.bottom - round(2 * self.cell), self.bottom + 1) if (r := self.reach(y)))

    def presses_foot(self, band: tuple) -> bool:
        return band[3] > self.bottom - 8 * self.cell and self.boot() > abs(band[4] - self.foot) / self.cell

    def widest(self, back: bool = True) -> tuple[float, int, int]:
        return max((r[1], r[0], y) for y in range(self.top, self.bottom + 1) if (r := self.reach(y, back)))


def suggest(g: Figure, to: float) -> tuple | None:
    wide = [y for y in range(g.top, g.bottom + 1) if g.reach(y)[1] > to] if g.widest()[0] > to else []
    if not wide:
        return None
    c, sign = g.cell, -1 if g.back_left else 1
    y1, y2 = wide[0], wide[-1]
    while y2 < g.bottom and g.reach(y2 + 1) and g.reach(y2 + 1)[1] > .7 * to:      # down to where the cloth ends, or its lower tips are bent
        y2 += 1
    y3 = y2 if g.bottom - y2 < 4 * c else y2 + 4 * c
    pivot = .6 * to
    if y3 > g.bottom - 8 * c and g.boot() > pivot:         # the rear foot would be pressed flat: put the pivot outside it, or stop above the ankle
        if g.boot() + 1 < .85 * to:
            pivot = g.boot() + 1
        else:
            y3 = g.bottom - 8 * c
            y2 = min(y2, y3 - 4 * c)
            y1 = min(y1, y2)
    return tuple(round(v) for v in (max(g.top, y1 - 8 * c), y1, y2, y3, g.foot + sign * pivot * c, g.widest()[1], g.foot + sign * to * c))


def picture(out: Path, sides: list) -> None:
    """Before (and after): the middle of the feet, every ten cells behind it, the pivot of each band."""
    font, o = ImageFont.truetype(FONT, 18), Image.new("RGB", (sum(i.width for _, i, _, _ in sides), sides[0][1].height), (112, 118, 130))
    x0 = 0
    for name, i, g, bands in sides:
        o.paste(i, (x0, 0), i)
        d, sign = ImageDraw.Draw(o), -1 if g.back_left else 1
        for k in range(0, 50, 10):
            x = x0 + g.foot + sign * k * g.cell
            if x0 <= x < x0 + i.width:
                d.line((x, 0, x, i.height), fill=(255, 220, 90) if k == 0 else (200, 205, 215))
                d.text((x + 3, 56 if k == 0 else 30), "兩腳中間" if k == 0 else f"{k} 格", font=font, fill="white")
        for b in bands:
            d.line((x0 + b[4], b[0], x0 + b[4], b[3]), fill=(255, 90, 90), width=2)
            d.rectangle((x0 + min(b[4], b[5]), b[0], x0 + max(b[4], b[5]), b[3]), outline=(255, 90, 90))
        d.text((x0 + 8, 6), name, font=font, fill="white")
        x0 += i.width
    out.parent.mkdir(parents=True, exist_ok=True)
    o.save(out)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("slug")
    ap.add_argument("--to", type=float)
    ap.add_argument("--band", action="append", default=[])
    ap.add_argument("--foot", type=float)
    ap.add_argument("--rows", type=int)
    ap.add_argument("--design")
    ap.add_argument("--out")
    ap.add_argument("--force", action="store_true")
    o = ap.parse_args()
    spec = json.loads((F / f"specs/{o.slug}.json").read_text(encoding="utf-8"))
    rows = o.rows or spec["master"]["height"]
    src = F / (o.design or f"art/master/{o.slug}")
    if not (src / "master_rgba.png").exists():
        raise SystemExit(f"{src.relative_to(F)} has no master_rgba.png: build {o.slug} design first")
    bands = [tuple(float(v) for v in b.split(",")) for b in o.band]
    for b in bands:
        if len(b) != 7 or not b[0] <= b[1] <= b[2] <= b[3] or not (b[5] < b[6] < b[4] or b[5] > b[6] > b[4]):
            raise SystemExit("--band is seven numbers: four rows from top to bottom, then pivot, old edge, new edge (the new edge between the other two)")
    rgba = np.array(Image.open(src / "master_rgba.png").convert("RGBA")).astype(float)
    g = Figure(rgba[..., 3], rows, o.foot, spec["facing"] == "right")
    edge = "左" if g.back_left else "右"
    print(f"人高 {g.bottom - g.top + 1} px ÷ {rows} 列 ＝ 一格 {g.cell:.2f} px；兩腳中間 x={g.foot:.0f}；背後在{edge}邊")
    print(f"背後最遠 {g.widest()[0]:.1f} 格（x={g.widest()[1]}, y={g.widest()[2]}）；前面最遠 {g.widest(False)[0]:.1f} 格")
    print("  離地幾格   y      背後的邊 x   離兩腳中間")
    for k in range(rows - 4, -1, -8):
        y = round(g.bottom - k * g.cell)
        if r := g.reach(y):
            print(f"  {k:5d}   {y:5d}   {r[0]:8d}   {r[1]:8.1f} 格")
    if o.to is not None:
        s = suggest(g, o.to)
        print("建議：" + (f"--band {','.join(map(str, s))}（看圖，軸的外側不能有手或武器；有就把第 5 個數字往外移）" if s else f"背後沒有超過 {o.to:g} 格，不用收"))
        if s and not bands:
            bands_shown = [s]
    shown = bands or (bands_shown if o.to is not None and s else [])
    for b in bands:
        if g.presses_foot(b):
            print(f"!! 後腳伸到 {g.boot():.1f} 格，有一部分在軸的外側，會被壓扁：軸往外移，或讓範圍在離地 8 格以上結束")
    view = lambda a: Image.fromarray(a.round().clip(0, 255).astype(np.uint8), "RGBA")
    sides = [("原本", view(rgba), g, shown)]
    if bands:
        dst = F / (o.out or f"art/master/{o.slug}-narrow")
        if dst.resolve() == src.resolve():
            raise SystemExit("the result needs a folder of its own")
        if dst.exists():
            if not o.force:
                raise SystemExit(f"{dst.relative_to(F)} exists already: nothing written. --force moves it to rejected/_replaced/ first, or give --out")
            old = F / "rejected/_replaced" / o.slug / time.strftime("%Y%m%d-%H%M%S") / dst.relative_to(F)
            old.parent.mkdir(parents=True, exist_ok=True)
            shutil.move(dst, old)
            print("moved the old one to", old.relative_to(F))
        a = rgba.copy()
        a[..., :3] *= a[..., 3:] / 255
        b = all_bands(a, bands, (0, 0, 0, 0))
        b[..., :3] = np.where(b[..., 3:] > 0, b[..., :3] * 255 / np.maximum(b[..., 3:], 1e-6), 0)
        flat = np.array(Image.open(src / "master.png").convert("RGB")).astype(float)
        dst.mkdir(parents=True)
        for f in COPIED:
            shutil.copy2(src / f, dst / f)
        view(b).save(dst / "master_rgba.png")
        Image.fromarray(all_bands(flat, bands, tuple(flat[0, 0])).round().astype(np.uint8)).save(dst / "master.png")
        after = Figure(b[..., 3], rows, g.foot, g.back_left)
        sides.append((f"收窄後：背後最遠 {after.widest()[0]:.1f} 格", view(b), after, []))
        print(f"{dst.relative_to(F)}：背後最遠 {after.widest()[0]:.1f} 格。設定檔 master 寫 \"design\": \"{dst.relative_to(F)}\"")
    out = F / f"review/{o.slug}/narrow.png"
    picture(out, sides)
    print(out.relative_to(F))


if __name__ == "__main__":
    main()
