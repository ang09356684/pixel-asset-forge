#!/usr/bin/env python3
"""玩家的新設定稿像不像同一個人畫的：和現有玩家並排（全身、臉、遊戲大小），量眼睛和肩膀。

用法（從 forge 工作區跑）：
  $PY -I tools/player_beside.py <slug> <圖.png>                                  # 第一次：只畫尺 review/<slug>/style-ruler.png
  $PY -I tools/player_beside.py <slug> <圖.png> --eye X,上,下 --chin Y --head 左,右 --shoulder 左,右
                                                                                # 第二次：review/<slug>/style-beside.png，並印數字
  $PY -I tools/player_beside.py players                                          # 21 位玩家的數字
  選填：--with sniper,hacker,…（要並排的玩家，至少 5 位；預設六位都不是附給 Flow 的畫風參考）

<圖.png> 要透明背景。讀尺：數字都是那張圖自己的 px，從左上角算。
  --eye       靠近畫面這邊的那隻眼：中心的 x、上睫毛的上緣 y、眼睛的下緣 y
  --chin      臉的最低點 y，不算鬍子
  --head      頭最寬的左右 x：含頭髮和帽子，不含馬尾、披在背後的長髮、羽毛、翅膀
  --shoulder  肩膀最外面的左右 x：含肩甲和袖子，不含舉起的手、背包、武器
眼高比＝眼高 ÷（眼睛中心到下巴）；眼睛幾列＝縮成 83 列時的眼高；肩頭比＝肩寬 ÷ 頭寬；下巴第幾格＝8 ×（下巴 − 最高點）÷ 全身高。
PLAYERS 是在設定稿上用眼睛讀的（全身高＝1000），讀數誤差約 ±2。
"""
import argparse
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

F = Path(__file__).resolve().parent.parent
BG, RED, BLUE, H, ROWS = (112, 118, 130), (255, 90, 90), (150, 200, 255), 620, 83
FONT = next(p for p in ("/System/Library/Fonts/PingFang.ttc", "/System/Library/Fonts/STHeiti Medium.ttc", "/System/Library/Fonts/Hiragino Sans GB.ttc") if Path(p).exists())
DEFAULT = "sniper,hacker,ballista_engineer,bard,dancer,huntress"
ADULT = ("necromancer", "shadowmancer")      # the two grown-up faces: no models for a new player

# slug: eye x, eye top, eye bottom, chin, head left, head right, shoulder left, shoulder right (None: hidden)
PLAYERS = {
    "alchemist": (298, 192, 225, 293, 134, 451, 162, 452), "arcanist": (305, 222, 261, 337, 137, 470, 186, 465),
    "archer": (375, 185, 207, 271, 254, 459, 166, 480), "assassin": (314, 180, 210, 276, 170, 465, 164, 473),
    "astronomer": (326, 222, 250, 319, 188, 467, 177, 467), "ballista_engineer": (233, 174, 204, 273, 88, 390, 56, 356),
    "bard": (283, 158, 193, 256, 139, 401, 142, 418), "dancer": (315, 206, 241, 307, 196, 444, 215, 459),
    "hacker": (336, 214, 253, 329, 172, 512, 165, 467), "huntress": (338, 208, 247, 314, 232, 474, 189, 487),
    "necromancer": (458, 200, 217, 307, 329, 566, 235, 596), "ninja": (374, 234, 274, None, 252, 550, 258, 514),
    "priestess": (252, 196, 232, 297, 128, 369, 94, 412), "rogue": (258, 158, 182, 235, 121, 376, 63, 389),
    "scholar": (255, 152, 174, 240, 119, 379, 73, 389), "shadowmancer": (390, 262, 283, 355, 265, 518, None, None),
    "sniper": (342, 181, 210, 279, 191, 486, 182, 493), "sorceress": (328, 254, 290, 350, None, None, 215, 471),
    "spellblade": (545, 181, 212, 277, 425, 680, 354, 685), "steamwright": (299, 155, 185, 256, 146, 434, 108, 413),
    "summoner": (288, 252, 292, 353, 195, 421, 182, 438)}


def figure(path: Path) -> tuple[Image.Image, int, int]:
    i = Image.open(path).convert("RGBA")
    on = np.asarray(i)[..., 3] > 127
    if not on.any() or on.mean() > .9:
        raise SystemExit(f"{path}: the picture needs one figure on a transparent background")
    ys, xs = np.where(on.any(1))[0], np.where(on.any(0))[0]
    return i.crop((int(xs[0]), int(ys[0]), int(xs[-1]) + 1, int(ys[-1]) + 1)), int(xs[0]), int(ys[0])


def numbers(m: tuple) -> dict[str, float | None]:
    _, top, low, chin, hl, hr, sl, sr = m
    return {"eye": None if chin is None else (low - top) / (chin - (top + low) / 2), "rows": (low - top) * ROWS / 1000,
            "wide": None if None in (hl, hr, sl, sr) else (sr - sl) / (hr - hl), "chin": None if chin is None else 8 * chin / 1000}


def show(name: str, n: dict[str, float | None]) -> str:
    t = {k: "  —" if v is None else f"{v:.2f}" for k, v in n.items()}
    return f"{name:20s} 眼高比 {t['eye']}　眼睛 {n['rows']:.1f} 列　肩頭比 {t['wide']}　下巴第 {t['chin']} 格"


def span(key: str) -> tuple[float, float, float]:
    v = [numbers(m)[key] for s, m in PLAYERS.items() if s not in ADULT]
    v = [x for x in v if x is not None]
    return min(v), float(np.median(v)), max(v)


def ruler(slug: str, path: Path) -> None:
    i, x0, y0 = figure(path)
    part = i.crop((0, 0, i.width, round(i.height * .45)))
    z = 1700 / part.height
    big = part.resize((round(part.width * z), 1700), Image.LANCZOS)
    o = Image.new("RGB", (big.width + 90, 1750), BG)
    o.paste(big, (90, 40), big)
    d, font = ImageDraw.Draw(o), ImageFont.truetype(FONT, 20)
    step = 10 if i.height > 1200 else 5
    for v in range(-(-y0 // step) * step, y0 + part.height, step):
        y = 40 + (v - y0) * z
        main = v % (5 * step) == 0
        d.line((60 if main else 75, y, o.width, y), fill=RED if main else (150, 156, 168))
        if main:
            d.text((4, y - 13), str(v), font=font, fill="white")
    for v in range(-(-x0 // step) * step, x0 + part.width, step):
        x = 90 + (v - x0) * z
        main = v % (5 * step) == 0
        d.line((x, 28 if main else 34, x, 1740 if main else 40), fill=BLUE)
        if main:
            d.text((x + 3, 4), str(v), font=font, fill="white")
    out = F / f"review/{slug}/style-ruler.png"
    out.parent.mkdir(parents=True, exist_ok=True)
    o.save(out)
    print(out)


def beside(slug: str, path: Path, mine: tuple, peers: list[str]) -> None:
    font, cols = ImageFont.truetype(FONT, 24), []
    for s, p, m in [(f"新：{slug}", path, mine)] + [(s, F / f"art/master/{s}/master_rgba.png", PLAYERS[s]) for s in peers]:
        i = figure(p)[0]
        u = i.height / 1000
        mid = (m[1] + m[2]) / 2
        whole = i.resize((round(i.width * H / i.height), H), Image.LANCZOS)
        face = i.crop((round((m[0] - 190) * u), round((mid - 200) * u), round((m[0] + 170) * u), round((mid + 160) * u))).resize((480, 480), Image.LANCZOS)
        small = i.resize((max(1, round(i.width * ROWS / i.height)), ROWS), Image.BOX)
        a = np.asarray(small).copy()
        a[..., 3] = np.where(a[..., 3] > 127, 255, 0)
        small = Image.fromarray(a).resize((small.width * 3, ROWS * 3), Image.NEAREST)
        cols.append((s, whole, face, small))
    wide = [max(c[1].width, 480) + 30 for c in cols]
    o = Image.new("RGB", (sum(wide) + 30, 40 + H + 30 + 480 + 30 + ROWS * 3 + 20), BG)
    d, x = ImageDraw.Draw(o), 30
    for (s, *three), w in zip(cols, wide):
        d.text((x, 6), s, font=font, fill="white")
        for i, y in zip(three, (40, 70 + H, 100 + H + 480)):
            o.paste(i, (x, y), i)
        x += w
    out = F / f"review/{slug}/style-beside.png"
    out.parent.mkdir(parents=True, exist_ok=True)
    o.save(out)
    n = numbers(mine)
    print(show(slug, n))
    for key, name, bad in (("eye", "眼高比", lambda v, lo, hi: v < lo), ("rows", "眼睛列數", lambda v, lo, hi: v < lo), ("wide", "肩頭比", lambda v, lo, hi: v > hi)):
        lo, half, hi = span(key)
        if n[key] is not None:
            print(f"  {name}：玩家 {lo:.2f}–{hi:.2f}（中位 {half:.2f}）{'　不在範圍' if bad(round(n[key], 2), round(lo, 2), round(hi, 2)) else ''}")
    print(out)


def main() -> None:
    if __import__("sys").argv[1:] == ["players"]:
        for s, m in PLAYERS.items():
            print(show(s, numbers(m)) + ("　大人臉，不當範本" if s in ADULT else ""))
        for key, name in (("eye", "眼高比"), ("rows", "眼睛列數"), ("wide", "肩頭比"), ("chin", "下巴第幾格")):
            print(f"{name}（不含兩位大人臉）：{' / '.join(f'{v:.2f}' for v in span(key))}　最小／中位／最大")
        return
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    pair = lambda t: tuple(float(v) for v in t.split(","))
    a.add_argument("slug")
    a.add_argument("picture", type=Path)
    a.add_argument("--eye", type=pair)
    a.add_argument("--chin", type=float)
    a.add_argument("--head", type=pair, default=(None, None))
    a.add_argument("--shoulder", type=pair, default=(None, None))
    a.add_argument("--with", dest="peers", default=DEFAULT)
    q = a.parse_args()
    if q.eye is None and q.chin is None:
        return ruler(q.slug, q.picture)
    if q.eye is None or q.chin is None or len(q.eye) != 3 or len(q.head) != 2 or len(q.shoulder) != 2:
        raise SystemExit("give --eye X,top,bottom and --chin Y together; --head and --shoulder are left,right")
    peers = q.peers.split(",")
    if len(peers) < 5 or any(s not in PLAYERS for s in peers):
        raise SystemExit(f"--with needs at least 5 of: {', '.join(PLAYERS)}")
    i, x0, y0 = figure(q.picture)
    u = i.height / 1000
    x, y = (lambda v: None if v is None else (v - x0) / u), (lambda v: (v - y0) / u)
    mine = (x(q.eye[0]), y(q.eye[1]), y(q.eye[2]), y(q.chin), x(q.head[0]), x(q.head[1]), x(q.shoulder[0]), x(q.shoulder[1]))
    if not 0 < mine[1] < mine[2] < mine[3] < 600:
        raise SystemExit("the eye is above the chin, and both are in the upper part of the figure: read the ruler again")
    beside(q.slug, q.picture, mine, peers)


if __name__ == "__main__":
    main()
