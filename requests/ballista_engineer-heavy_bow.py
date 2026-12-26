#!/usr/bin/env python3
"""ballista_engineer only: the crossbow of the approved design made heavy in the picture that goes to Flow with the ruler.

    $PY -I requests/ballista_engineer-heavy_bow.py      (from the workspace; writes only art/master/ballista_engineer-heavy, safe to run again)

At 83 rows the steel bow was 1.3 to 2 cells thick, the string half a cell and the bolt head 2.5 cells wide. Here both arms are 3 to 4 cells with a
dark line, the string is one light cell, the bolt head is 5 cells wide; the foot loop in front of the stock is gone. Everything else is the design,
pixel for pixel (spec: master.design). Coordinates are pixels of the 1024 px design; one cell of the master is 9.5 of them.
"""
import shutil
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

SRC, DST, K = Path("art/master/ballista_engineer"), Path("art/master/ballista_engineer-heavy"), 4
LINE, DARK, MID, LIGHT, CORD = (44, 29, 24), (104, 106, 114), (158, 161, 168), (228, 231, 235), (232, 214, 170)
GONE = [[(728, 716), (800, 700), (800, 830), (678, 830), (678, 756), (697, 752), (718, 740)],     # foot loop and old bolt head
        [(722, 700), (733, 680), (736, 640), (748, 612), (780, 608), (780, 700), (729, 722)]]     # old upper arm
STOCK = [(612, 575), (705, 685), (728, 716), (718, 741), (698, 750), (684, 749), (664, 713), (640, 690), (606, 645)]
LOWER = [(692, 730), (650, 752), (604, 742), (554, 722)]    # control points of the arms, from the stock to the tip
UPPER = [(706, 710), (742, 700), (758, 660), (757, 614)]


def curve(p, n=160):
    t = np.linspace(0, 1, n)[:, None]; p = np.array(p, float)
    return (1 - t) ** 3 * p[0] + 3 * (1 - t) ** 2 * t * p[1] + 3 * (1 - t) * t ** 2 * p[2] + t ** 3 * p[3]


def dots(d, pts, r, colour):
    for (x, y), q in zip(pts, r):
        d.ellipse([(x - q) * K, (y - q) * K, (x + q) * K, (y + q) * K], fill=(*colour, 255))


def arm(d, p, side):
    c = curve(p); r = np.linspace(15, 10.5, len(c)); s = np.array(side, float)
    dots(d, c, r + 5, LINE); dots(d, c, r, DARK); dots(d, c + s * 3, r * .78, MID); dots(d, c + s * 6, r * .42, LIGHT)


a = Image.open(SRC / "master_rgba.png").convert("RGBA"); big = a.resize((a.width * K, a.height * K), Image.LANCZOS)
keep = big.copy()
up = lambda pts: [(x * K, y * K) for x, y in pts]
hole = Image.new("L", big.size, 0); h = ImageDraw.Draw(hole)
for g in GONE:
    h.polygon(up(g), fill=255)
h.polygon(up(STOCK), fill=0)
big.paste((0, 0, 0, 0), (0, 0), hole)
d = ImageDraw.Draw(big)
arm(d, LOWER, (0, -1)); arm(d, UPPER, (-.9, -.3))
m = Image.new("L", big.size, 0); ImageDraw.Draw(m).polygon(up(STOCK), fill=255)
m = Image.fromarray(np.minimum(np.array(m), np.array(keep.getchannel("A")))); big.paste(keep, (0, 0), m)
d = ImageDraw.Draw(big); nock = (634, 609)
for tip in ((566, 727), (755, 625)):
    d.line(up([nock, tip]), fill=(*LINE, 255), width=15 * K); 
for tip in ((566, 727), (755, 625)):
    d.line(up([nock, tip]), fill=(*CORD, 255), width=9 * K)
u, v = np.array([.6, .8]), np.array([.8, -.6]); b = np.array([724., 737.]); tip = b + 74 * u
tri = lambda grow: [tuple((b - u * grow + v * (26 + grow * 1.3)) * K), tuple((tip + u * grow * 2.4) * K), tuple((b - u * grow - v * (26 + grow * 1.3)) * K)]
d.polygon(tri(5), fill=(*LINE, 255)); d.polygon(tri(0), fill=(*MID, 255))
d.polygon([tuple((b + v * 26) * K), tuple(tip * K), tuple(b * K)], fill=(*LIGHT, 255))
out = big.resize(a.size, Image.LANCZOS)
DST.mkdir(exist_ok=True)
for f in ("master.json", "spec.json", "prompt.txt", "source.png"):
    shutil.copy2(SRC / f, DST / f)
o, i = np.array(out), np.array(a); far = np.ones(i.shape[:2], bool); far[575:840, 530:800] = False; o[far] = i[far]      # nothing outside the weapon changes
out = Image.fromarray(o, "RGBA"); out.save(DST / "master_rgba.png")
key = Image.open(SRC / "master.png").convert("RGB").getpixel((0, 0)); flat = Image.new("RGBA", a.size, (*key, 255)); flat.alpha_composite(out); flat.convert("RGB").save(DST / "master.png")
print("written", DST, out.getbbox())
