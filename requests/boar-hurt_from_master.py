#!/usr/bin/env python3
"""boar only: the two hurt poses, made from the master alone (no request, no cell drawn by hand). Same way as ogre-hurt_from_master.py.

    $PY requests/boar-hurt_from_master.py   (from the workspace, after `build boar idle`; replaces only folders it wrote itself)

The master moves backwards (to the right) row by row over its whole width, the mane most, the snout less. From row 40 down nothing
moves: the rear bracer is the right edge of the figure, the front fist holds the cleaver (the right edge must not pass the idle's).
The closed eyes are the blink of the idle tool (frames/boar-idle-prog), copied cell for cell.
"""
import json, shutil, sys
from pathlib import Path
import numpy as np
from PIL import Image

SLUG = "boar"
load = lambda p: np.array(Image.open(p).convert("RGBA"))
master, mrec = load(f"sprites/{SLUG}/{SLUG}.png"), json.loads(Path(f"sprites/{SLUG}/{SLUG}.json").read_text())
fr = json.loads(Path(f"frames/{SLUG}-idle-prog/frames.json").read_text())
seq = fr["sequence"]
opened, shut = (load(f"frames/{SLUG}-idle-prog/frames/frame_{seq.index(s):03d}.png") for s in ("b", "bk"))
H, W = master.shape[:2]
ox, oy = fr["spriteAt"]
assert (opened[oy:oy + H, ox:ox + W] == master).all()
face = shut[oy:oy + H, ox:ox + W].copy()
steps = lambda *rows: lambda y: next((v for r, v in rows if y < r), 0)
HURT = {"hurt-light": (steps((20, 3), (31, 2), (40, 1)), "mane 3, snout 2, chin and shoulder 1 to the right; eyes shut"),
        "hurt": (steps((14, 5), (21, 4), (31, 3), (35, 2), (40, 1)), "mane 5-4, snout 3, chin and shoulder 2-1 to the right; eyes shut")}


def beside(m):
    s = np.zeros_like(m); s[1:] |= m[:-1]; s[:-1] |= m[1:]; s[:, 1:] |= m[:, :-1]; s[:, :-1] |= m[:, 1:]
    return s


LINE = np.array([0, 0, 0, 255], np.uint8)
assert (master.reshape(-1, 4) == LINE).all(1).any()
for pose, (back, note) in HURT.items():
    a = np.zeros((H, W + 8, 4), np.uint8)
    for y in range(H):
        a[y, back(y):back(y) + W] = face[y]
    on = a[..., 3] > 0
    bare = on & beside(~on) & ((a[..., :3] @ np.array([.3, .59, .11])) >= 96)      # light cells a step laid open: outline beside them
    grow = beside(bare) & ~on
    grow[-1] = False
    was = np.zeros_like(on)
    for y in range(H):
        m = np.zeros(W + 8, bool); m[back(y):back(y) + W] = beside((face[..., 3] == 0) & True)[y] & (face[y, :, 3] > 0); was[y] = m
    grow &= beside(bare & ~was)                                                    # cells already bare in the master stay as they are
    a[grow] = LINE
    on = a[..., 3] > 0
    xs = np.where(on.any(0))[0]; ys = np.where(on.any(1))[0]
    x0, x1 = int(xs[0]), int(xs[-1]) + 1
    assert ys[0] == 0 and ys[-1] == H - 1 and x1 <= W, "the figure must keep its rows and must not pass the rear bracer"
    p = a[:, x0:x1]
    assert {tuple(c) for c in p[p[..., 3] > 0].tolist()} <= {tuple(c) for c in master[master[..., 3] > 0].tolist()}
    rec = {"schema": mrec["schema"], "tool": f"requests/{SLUG}-hurt_from_master.py", "kind": "pose", "name": f"{SLUG}-{pose}", "masterAt": [-x0, 0],
           "anchor": [mrec["anchor"][0] - x0, mrec["anchor"][1]], "size": [int(p.shape[1]), H], "cells": int(on.sum()), "madeFrom": "the master: " + note}
    out = Path(f"sprites/{SLUG}-{pose}")
    if out.exists():
        if not (out / "made-by-hurt_from_master").exists():
            sys.exit(f"{out} exists and is not from this script")
        shutil.rmtree(out)
    out.mkdir(parents=True)
    (out / "made-by-hurt_from_master").write_text(f"requests/{SLUG}-hurt_from_master.py\n")
    Image.fromarray(p.copy(), "RGBA").save(out / f"{SLUG}-{pose}.png")
    (out / f"{SLUG}-{pose}.json").write_text(json.dumps(rec, indent=1, ensure_ascii=False) + "\n")
    print(pose, rec["size"], "masterAt", rec["masterAt"], "| columns", x0, "-", x1 - 1, "| line cells", int(grow.sum()), "|", note)
