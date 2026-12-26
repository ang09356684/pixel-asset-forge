#!/usr/bin/env python3
"""Move a raised weapon arm (forearm, hand, weapon) as one piece in a pose sprite, stretching the upper arm to follow.

    $PY tools/raise_arm.py --pose art/pixel/X-windup-g1/X-windup.png --master sprites/X/X.png --cut 27 --arm 6,13 \
        --shift=-3,-4 --weapon 14,12:41,2:7 --out sprites/X-windup [--review review/X-raise-arm.png]

Why: the model holds a weapon so low over the head that it covers a horn (dark_lord windup, two requests), and asking
for more height does not move the hand. The arm is a separate shape beside the head, so it can be moved by whole cells.

How: the piece is every cell above row --cut that is not the master's own cell at that place (the pose reader keeps
unchanged cells identical to the master), plus the weapon band GUARD:TIP:WIDTH where weapon and head overlap. It is
moved by --shift (whole cells, up). The rows between the piece and the cut are filled with the arm row at --cut
(columns --arm), sliding sideways evenly. Where the piece uncovers the head, the master's cells come back.
`given` in the spec: the sprite this writes is used as it is. The json is copied with `armRaise` added.
"""
from __future__ import annotations

import argparse
import json
import math
from pathlib import Path

import numpy as np
from PIL import Image


def pair(t: str) -> tuple[int, int]:
    a, b = (int(v) for v in t.split(","))
    return a, b


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--pose", required=True)
    p.add_argument("--master", required=True)
    p.add_argument("--cut", required=True, type=int, help="row of the pose sprite: the piece is above it")
    p.add_argument("--arm", required=True, type=pair, help="X0,X1 columns of the arm at the cut row (inclusive)")
    p.add_argument("--shift", required=True, type=pair, help="DX,DY whole cells (DY negative = up)")
    p.add_argument("--weapon", required=True, help="GX,GY:TX,TY:WIDTH the weapon's line and half width")
    p.add_argument("--out", required=True)
    p.add_argument("--review")
    o = p.parse_args()
    src, out = Path(o.pose), Path(o.out)
    if out.exists():
        raise SystemExit(f"{out} exists already")
    img = np.array(Image.open(src).convert("RGBA"))
    mas = np.array(Image.open(o.master).convert("RGBA"))
    meta = json.loads(src.with_suffix(".json").read_text())
    ax, ay = meta["masterAt"]
    dx, dy = o.shift
    if dy >= 0:
        raise SystemExit("--shift must go up")
    H, W = img.shape[:2]
    m = np.zeros_like(img)                      # the master on the pose's canvas
    for y in range(H):
        for x in range(W):
            if 0 <= y - ay < mas.shape[0] and 0 <= x - ax < mas.shape[1]:
                m[y, x] = mas[y - ay, x - ax]
    g, t, w = o.weapon.split(":")
    (gx, gy), (tx, ty), w = pair(g), pair(t), float(w)
    L = math.hypot(tx - gx, ty - gy)
    ys, xs = np.mgrid[0:H, 0:W]
    proj = ((xs - gx) * (tx - gx) + (ys - gy) * (ty - gy)) / L
    perp = np.abs((xs - gx) * (ty - gy) - (ys - gy) * (tx - gx)) / L
    on = img[..., 3] > 0
    own = on & ~((img == m).all(axis=2))
    piece = (own | (on & (proj >= -2) & (proj <= L + 2) & (perp <= w))) & (ys < o.cut)
    pad_l, pad_t = max(0, -dx), -dy
    new = np.zeros((H + pad_t, W + pad_l + max(0, dx), 4), np.uint8)
    rest = img.copy()
    rest[piece] = m[piece]
    new[pad_t:, pad_l:pad_l + W] = rest
    x0, x1 = o.arm
    row = img[o.cut, x0:x1 + 1]
    for j in range(1, -dy + 1):                 # the stretched upper arm
        sx = round(dx * j / -dy)
        for i, c in enumerate(row):
            if c[3]:
                new[o.cut - j + pad_t, x0 + i + sx + pad_l] = c
    py, px = np.nonzero(piece)
    new[py + dy + pad_t, px + dx + pad_l] = img[py, px]
    yy, xx = np.nonzero(new[..., 3])
    cx, cy = int(xx.min()), int(yy.min())
    crop = new[cy:int(yy.max()) + 1, cx:int(xx.max()) + 1]
    out.mkdir(parents=True)
    Image.fromarray(crop, "RGBA").save(out / src.name)
    meta["masterAtBeforeRaise"] = [ax, ay]
    meta["masterAt"] = [ax + pad_l - cx, ay + pad_t - cy]
    meta["size"] = [int(crop.shape[1]), int(crop.shape[0])]
    meta["armRaise"] = {"tool": "tools/raise_arm.py", "from": str(src), "cut": o.cut, "arm": [x0, x1], "shift": [dx, dy],
                        "weapon": o.weapon, "cellsMoved": int(piece.sum())}
    (out / f"{src.stem}.json").write_text(json.dumps(meta, indent=1))
    if o.review:
        z = 8
        cv = Image.new("RGBA", ((W + crop.shape[1] + 4) * z, max(H, crop.shape[0]) * z), (90, 92, 104, 255))
        for at, a in ((0, img), (W + 4, crop)):
            cv.alpha_composite(Image.fromarray(a, "RGBA").resize((a.shape[1] * z, a.shape[0] * z), Image.NEAREST),
                               (at * z, cv.height - a.shape[0] * z))
        Path(o.review).parent.mkdir(parents=True, exist_ok=True)
        cv.convert("RGB").save(o.review)
    print(json.dumps({"out": str(out / src.name), "moved": int(piece.sum()), "size": meta["size"], "masterAt": meta["masterAt"]}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
