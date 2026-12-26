#!/usr/bin/env python3
"""huntress only: lift, draw (Flow's read pictures, take 1) and release -> sprites/huntress-<pose>/. No request.

    $PY -I requests/huntress-fix_attack.py [folder instead of sprites]     (from the workspace; replaces only folders it wrote itself)

lift     the two pieces of the old string that Flow left are removed; the string is one column, soft cream, without the dark lines beside it where only air is
draw     the piece of old string between the hands removed; the lower half drawn whole from the drawing hand to the lower tip of the bow; the upper half
         goes behind the head as read (nothing is drawn on the face)
release  from the draw: the string straight from tip to tip, the drawing hand 2 cells back
The face and every other cell are Flow's. The hands stay where they are (release: the rear hand only).
"""
import json, shutil, sys
from pathlib import Path
import numpy as np
from PIL import Image

SLUG = "huntress"; OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("sprites")
STRING = (251, 222, 182, 255)
mrec = json.loads(Path(f"sprites/{SLUG}/{SLUG}.json").read_text())


def load(p): a = np.array(Image.open(p).convert("RGBA")); a[a[..., 3] < 128] = 0; return a
def dark(c): return c[3] > 0 and .3 * c[0] + .59 * c[1] + .11 * c[2] < 45
def on(a, x, y): return 0 <= x < a.shape[1] and 0 <= y < a.shape[0] and a[y, x, 3] > 0


def bare_lines(a, line):
    """the dark cells beside the string that outline nothing but the string become empty"""
    cells = {(x, y) for x, y in line}; drop = []
    for x, y in line:
        for s in (-1, 1):
            n = x + s
            if (n, y) in cells or not dark(a[y, n]) or on(a, n + s, y):
                continue
            if any(on(a, i, j) and (i, j) not in cells and not dark(a[j, i]) for i, j in ((n + s, y), (n, y - 1), (n, y + 1))):
                continue
            drop.append((n, y))
    for x, y in drop: a[y, x] = 0
    return len(drop)


def string(a, line):
    for x, y in line: a[y, x] = STRING


def take_out(a, cells):
    for x, y in cells: assert a[y, x, 3], (x, y); a[y, x] = 0


# ---- lift
L = load(f"art/pixel/{SLUG}-lift-g1/{SLUG}-lift.png")
take_out(L, [(52, 26), (52, 27), (51, 28), (51, 29), (46, 38), (46, 39), (45, 40), (45, 41)])
line = [(49, y) for y in range(7, 57)]
string(L, line)
for y in (32, 33, 34):                                                  # across the forearm: the arm's own colours beside the string
    for n, far in ((48, 47), (50, 51)):
        if dark(L[y, n]) and L[y, far, 3]: L[y, n] = L[y, far]
bare_lines(L, line)

# ---- draw
D0 = load(f"art/pixel/{SLUG}-draw-g1/{SLUG}-draw.png")
STRAY = [(47, 41), (47, 42), (46, 43), (46, 44), (45, 45), (45, 46)]
upper = [(49 - i, 5 + i) for i in range(11)]                           # (49,5) .. (39,15), then behind the head
lower = [(int(28 + (y - 35) * 12 / 14 + .5), y) for y in range(35, 49)] + [(40, 49), (41, 50), (42, 51), (43, 52), (44, 53), (44, 54), (45, 55), (46, 56), (47, 57), (48, 58), (49, 59)]
D = D0.copy(); take_out(D, STRAY); string(D, upper + lower); bare_lines(D, upper + lower)

# ---- release
R = D0.copy(); take_out(R, STRAY)
air = upper + [(x, y) for x, y in lower if y >= 49]
bare_lines(R, air); take_out(R, air)
for x, y in ((35, 43), (36, 44)): R[y, x] = R[y, x - 1]                 # the two cells of Flow's lower string over the clothes
for x, y in upper[:1] + lower[-1:]: R[y, x] = STRING
HAND = [(x, y) for y in range(31, 37) for x in range(23, 29)]
hand = {(x, y): D0[y, x].copy() for x, y in HAND}
for y in range(31, 37):
    for x in range(21, 27): R[y, x] = hand[(x + 2, y)]
    R[y, 27] = D0[y, 29]; R[y, 28] = D0[y, 29] if y != 34 else D0[y, 28]
line = [(49, y) for y in range(5, 60)]
string(R, line)
for y in range(32, 37):
    for n, far in ((48, 47), (50, 51)):
        if dark(R[y, n]) and R[y, far, 3] and not dark(R[y, far]): R[y, n] = R[y, far]
bare_lines(R, line)

for pose, a, note in (("lift", L, "old string removed, one-cell string"), ("draw", D, "old string removed, lower half whole"), ("release", R, "from the draw: string straight, rear hand 2 back")):
    ys, xs = np.where(a[..., 3] > 0); assert xs.min() == 0 and ys.min() == 0 and ys.max() == a.shape[0] - 1, (pose, xs.min(), ys.min(), ys.max())
    a = a[:, :xs.max() + 1]; at = [0, a.shape[0] - mrec["size"][1]]
    n = f"{SLUG}-{pose}"; d = OUT / n
    rec = {"schema": mrec["schema"], "tool": f"requests/{SLUG}-fix_attack.py", "kind": "pose", "name": n, "masterAt": at, "anchor": [mrec["anchor"][0] + at[0], mrec["anchor"][1] + at[1]], "size": [a.shape[1], a.shape[0]], "cells": int((a[..., 3] > 0).sum()), "madeFrom": note}
    if d.exists():
        if not (d / "made-by-fix_attack").exists(): sys.exit(f"{d} exists and is not from this script")
        shutil.rmtree(d)
    d.mkdir(parents=True); (d / "made-by-fix_attack").write_text(f"requests/{SLUG}-fix_attack.py\n"); Image.fromarray(a, "RGBA").save(d / f"{n}.png"); (d / f"{n}.json").write_text(json.dumps(rec, indent=1) + "\n")
    print(f"{pose:8} {rec['size']} masterAt {at}")
