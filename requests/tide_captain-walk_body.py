#!/usr/bin/env python3
"""tide_captain walk, from the one clip (0 points more): arms, anchor, coat and legs are the clip's own drawings. Repairs:

1 PICK   clip frames 24,27,30,33 (one foot on the ground) and 38,41,44,47 (the other): the planted foot goes back 6.7 cells from drawing to drawing, 54 a cycle.
         From frame 57 on the anchor goes behind her legs: not used.
2 MASTER head (hat, face, braid, seaweed), chest and sash are the master's own cells: the clip loses the light of the eyes. A hand in front of the sash stays.
3 SPECKS the drawn ground line is taken out; red cells away from the sash and olive ones away from the seaweed are taken off (at the edge) or get the colour beside them.
4 LINE   dark cells on the edge get the one outline colour.
5 BOB    the clip's soles end one row above the master's (the drawn line was there). In the two widest steps (24, 38) the whole figure goes one row down;
         in the others only what is below row 54 (that row of the skirt is there twice). So the soles stand on the master's ground and the head moves one row.
6 SOLES  what is left of the line under a lifted foot goes; the planted sole is one dark row and not two.

usage (from the workspace): $PY -I requests/tide_captain-walk_body.py      frames/tide_captain-walk-noline -> frames/tide_captain-walk-body
"""
import collections, colorsys, json, shutil, sys
from pathlib import Path
import numpy as np
from PIL import Image

F = Path(__file__).resolve().parent.parent; N = "tide_captain"; SRC, OUT = F / f"frames/{N}-walk-noline", F / f"frames/{N}-walk-body"
PICK, STRIDE = [24, 27, 30, 33, 38, 41, 44, 47], 54; WIDE, ROW = (24, 38), 54
FOOT = {24: -14, 27: -7, 30: -1, 33: 6, 38: -15, 41: -8, 44: -1, 47: 5}                 # left edge of the planted foot, rows 69-70, from the anchor
j = json.loads((SRC / "frames.json").read_text()); X, Y = j["spriteAt"]
M = np.array(Image.open(F / f"sprites/{N}/{N}.png").convert("RGBA")); H, W = M.shape[:2]; mo = M[..., 3] > 0; yy, xx = np.mgrid[:H, :W]
lum = lambda c: np.asarray(c)[..., :3].astype(float) @ [.3, .59, .11]
LINE = np.array([0x1e, 0x13, 0x0f, 255], np.uint8)


def near(on): p = np.pad(on, 1); return p[:-2, 1:-1].astype(int) + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:]


def kind(c):
    h, s, v = colorsys.rgb_to_hsv(*(int(q) / 255 for q in c[:3])); h *= 360
    return "red" if s > .5 and v > .4 and (h > 345 or h < 12) else "olive" if s > .55 and v > .28 and 58 < h < 90 else ""


glove = lambda c: int(c[0]) > 125 and 20 < int(c[0]) - int(c[2]) and int(c[0]) > int(c[1]) > int(c[2])
head = mo & ((yy <= 18) | ((yy <= 20) & (xx >= 36))); chest = mo & (yy >= 19) & (yy <= 33) & (xx >= 22) & (xx <= 31); sash = mo & (yy >= 34) & (yy <= 38) & (xx >= 20) & (xx <= 33)
if OUT.exists():
    if "walkBody" not in json.loads((OUT / "frames.json").read_text()): sys.exit(f"{OUT} is not from this script")
    shutil.rmtree(OUT)
shutil.copytree(SRC, OUT)
for i in PICK:
    p = OUT / f"frames/frame_{i:03d}.png"; big = np.array(Image.open(p).convert("RGBA")); big[Y + H - 1:] = 0; n = collections.Counter()
    # the hat and the seaweed of the clip go first, then the master's cells
    a = big; top = np.zeros(a.shape[:2], bool); top[:Y + 19, X + 12:X + 50] = True; a[top] = 0
    for part in (head, chest) + (() if i in (33, 38) else (sash,)):                      # 33, 38: the hand is in front of the sash, the clip's own is good
        for y, x in zip(*np.where(part)):
            if part is sash and (glove(a[Y + y, X + x]) or (a[Y + y, X + x, 3] and x >= 27 and any(glove(a[Y + v, X + u]) for v in range(y - 1, y + 2) for u in range(x - 1, x + 2)))): continue
            a[Y + y, X + x] = M[y, x]
    bad = np.zeros(a.shape[:2], bool)
    for y, x in zip(*np.where(a[..., 3] > 0)):
        k = kind(a[y, x]); r, c = y - Y, x - X
        bad[y, x] = (k == "red" and not (33 <= r <= 39 and 18 <= c <= 35)) or (k == "olive" and not (r <= 20 and c >= 33)) or (22 <= r <= 33 and c >= 34 and int(a[y, x, 0]) > int(a[y, x, 1]) + 8 and lum(a[y, x]) > 30)
    while True:                                                                          # from the outside in
        go = bad & (near(a[..., 3] > 0) < 4)
        if not go.any(): break
        a[go] = 0; bad &= ~go; n["taken off"] += int(go.sum())
    for y, x in zip(*np.where(bad)):
        c = [tuple(a[v, u]) for v in range(y - 1, y + 2) for u in range(x - 1, x + 2) if a[v, u, 3] and not bad[v, u]]; a[y, x] = collections.Counter(c).most_common(1)[0][0]; n["recoloured"] += 1
    low = np.zeros(a.shape[:2], bool); low[Y + 50:, X + 14:] = True
    for k in range(3): on = a[..., 3] > 0; crumb = on & ((near(on) == 0) | (low & (near(on) == 1))); a[crumb] = 0; n["crumbs"] += int(crumb.sum())
    on = a[..., 3] > 0
    e = on & (near(on) < 4) & (lum(a) < 45); n["outline"] = int((a[e] != LINE).any(-1).sum()); a[e] = LINE
    b = a.copy(); b[Y + ROW + 1:] = a[Y + ROW:-1]
    if i in WIDE: b[1:] = a[:-1]; b[0] = 0
    a = b; f0, f1 = X + 27 + FOOT[i], X + 27 + FOOT[i] + 11                               # 6 SOLES
    if i not in WIDE: a[Y + 70:, :f0 - 1] = 0; a[Y + 70:, f1 + 1:] = 0
    for x in range(f0 - 1, f1 + 1):
        if (a[Y + 69:Y + 71, x - 1:x + 2, 3] > 0).all() and lum(a[Y + 69, x]) > 30: a[Y + 70, x] = a[Y + 69, x]
    Image.fromarray(a).save(p); print(i, dict(n), "rows", int(np.where((a[..., 3] > 0).any(1))[0].min()) - Y, "to", int(np.where((a[..., 3] > 0).any(1))[0].max()) - Y, "cells right of the anchor", int(np.where((a[..., 3] > 0).any(0))[0].max()) - int(j["anchor"][0]))
j["walkBody"] = {"tool": f"requests/{N}-walk_body.py", "picks": PICK, "stride": STRIDE}; (OUT / "frames.json").write_text(json.dumps(j, ensure_ascii=False, indent=2))
v = STRIDE / len(PICK)
for g in (PICK[:4], PICK[4:]): x = [FOOT[i] for i in g]; d = [b - x[0] - v * k for k, b in enumerate(x)]; mid = (max(d) + min(d)) / 2; print(g, "foot at", x, "slide against the ground, cells", [round(q - mid, 1) for q in d])
