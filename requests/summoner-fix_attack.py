#!/usr/bin/env python3
"""summoner raise/cast/release -> sprites/summoner-<pose>/. No request.

    $PY -I requests/summoner-fix_attack.py [folder instead of sprites]     (from the workspace; replaces only folders it wrote itself)

raise, cast  Flow's read pictures with the staff slid down through the hand (9 and 10 cells) and the hand 4 and 6 cells lower
             on a sleeve sheared from the shoulder, so the ring is at chin height. cast was asked from the old 95-row master:
             9 cells up, and the head and feather are the new master's.
release      from cast: above the belt two cells forward, the belt one; the arm and the staff two.
All rows and columns below are the master's (85 = soles).
"""
import json, shutil, sys
from pathlib import Path
import numpy as np
from PIL import Image

SLUG = "summoner"; OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("sprites"); H, W = 86, 80
TOOL = f"requests/{SLUG}-fix_attack.py"; LINE = (30, 19, 24, 255)


def load(p, up=0):
    a = np.array(Image.open(p).convert("RGBA")); a[a[..., 3] < 128] = 0
    out = np.zeros((H, W, 4), np.uint8); a = a[up:]; out[:a.shape[0], :a.shape[1]] = a; return out


M = load(f"sprites/{SLUG}/{SLUG}.png"); mrec = json.loads(Path(f"sprites/{SLUG}/{SLUG}.json").read_text())
yy, xx = np.mgrid[:H, :W]
def on(a): return a[..., 3] > 0
def lay(a, top): a[on(top)] = top[on(top)]
def only(a, m): return np.where(m[..., None], a, 0).astype(np.uint8)


def pose(src, spec):
    a = src.copy(); a[0:30, 0:41] = M[0:30, 0:41]                        # the head and feather of the master
    top = (yy <= spec["handTop"] - 2) & (xx >= spec["ringLeft"]) & on(a)
    bottom = np.zeros((H, W), bool)
    for y, (x0, x1) in spec["shaft"].items():
        bottom[y, x0:x1 + 1] = True
    bottom &= on(a)
    arm = np.zeros((H, W), bool)
    for y0, y1, x0, x1 in spec["arm"]:
        arm[y0:y1 + 1, x0:x1 + 1] = True
    arm &= on(a) & ~top & ~bottom
    body = a.copy(); body[top | bottom | arm] = 0

    # the staff, down: its upper part, its lower part, and the stretch between them repeated from one row of bare shaft
    n = spec["slide"]; staff = np.zeros_like(a)
    lay(staff, np.roll(only(a, bottom), n, 0))
    lay(staff, np.roll(only(a, top), n, 0))
    y0 = spec["handTop"] - 2 + n; y1 = min(spec["shaft"]) + n
    row, (c0, c1) = spec["bare"]
    piece = a[row, c0:c1 + 1].copy()
    for y in range(y0 + 1, y1):
        t = (y - y0) / (y1 - y0)
        x = int(round(c0 + (spec["shaft"][min(spec["shaft"])][0] - c0) * t))
        lay(staff[y:y + 1, x:x + len(piece)], piece[None])

    # the arm, down: nothing at the shoulder, all of it from the wrist on
    lo, hi = spec["shear"]; down = spec["hand"]; moved = np.zeros_like(a)
    for x in range(W):
        d = int(round(down * min(max((x - lo) / (hi - lo), 0), 1)))
        lay(moved, np.roll(only(a, arm & (xx == x)), d, 0))
    for y in range(1, H - 1):                                             # a step of the shear may open the outline
        for x in range(lo, hi + 1):
            if not moved[y, x, 3] and not body[y, x, 3] and not staff[y, x, 3] and moved[y + 1, x, 3] and moved[y, x - 1, 3] and tuple(moved[y + 1, x]) != LINE:
                moved[y, x] = LINE
    return body, staff, moved


def compose(*layers):
    out = layers[0].copy()
    for l in layers[1:]:
        lay(out, l)
    return out


R = load(f"art/pixel/{SLUG}-raise-g1/{SLUG}-raise.png"); C = load(f"art/pixel/{SLUG}-cast-g1/{SLUG}-cast.png", 9)
def line(y0, y1, a, b): return {y: (int(round(a + (b - a) * (y - y0) / (y1 - y0) - 1.5)), int(round(a + (b - a) * (y - y0) / (y1 - y0) + 1.5))) for y in range(y0, y1 + 1)}

rspec = {"slide": 9, "hand": 4, "handTop": 30, "ringLeft": 41, "shear": (39, 46), "bare": (27, (50, 52)),
         "shaft": {**{y: (50, 52) for y in range(37, 54)}, **{y: (49, 53) for y in range(54, 60)}},
         "arm": [(30, 36, 39, 55), (37, 43, 39, 49), (44, 58, 40, 48)]}
cspec = {"slide": 10, "hand": 6, "handTop": 28, "ringLeft": 48, "shear": (39, 50), "bare": (25, (57, 59)),
         "shaft": {**line(35, 57, 57.4, 54.6), **{y: (53, 57) for y in range(58, 63)}},
         "arm": [(28, 34, 39, 61), (35, 48, 41, 53), (49, 56, 44, 51)]}
rb, rs, ra = pose(R, rspec); cb, cs, ca = pose(C, cspec)
raise_, cast = compose(rb, rs, ra), compose(cb, cs, ca)
fwd = np.zeros_like(cb)
for y, x in zip(*np.where(on(cb))):
    fwd[y, x + (2 if y < 48 else 1 if y < 56 else 0)] = cb[y, x]
release = compose(fwd, np.roll(cs, 2, 1), np.roll(ca, 2, 1))

for name, f, note in (("raise", raise_, "read picture, staff 9 and hand 4 cells down"), ("cast", cast, "read picture, staff 10 and hand 6 cells down, the master's head"),
                      ("release", release, "from cast: upper body, arm and staff forward")):
    ys, xs = np.where(on(f)); assert ys.max() == H - 1 and xs.min() == 0 and ys.min() == 0, (name, ys.min(), ys.max(), xs.min())
    a = f[:, :xs.max() + 1]; n = f"{SLUG}-{name}"; D = OUT / n
    rec = {"schema": mrec["schema"], "tool": TOOL, "kind": "pose", "name": n, "masterAt": [0, 0], "anchor": mrec["anchor"], "size": [a.shape[1], H], "cells": int(on(a).sum()), "madeFrom": note}
    if D.exists():
        if not (D / "made-by-fix_attack").exists(): sys.exit(f"{D} exists and is not from this script")
        shutil.rmtree(D)
    D.mkdir(parents=True); (D / "made-by-fix_attack").write_text(TOOL + "\n"); Image.fromarray(a, "RGBA").save(D / f"{n}.png"); (D / f"{n}.json").write_text(json.dumps(rec, indent=1) + "\n")
    print(f"{name:8} {rec['size']}")
