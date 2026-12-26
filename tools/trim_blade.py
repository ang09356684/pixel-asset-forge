#!/usr/bin/env python3
"""Shorten a blade drawn too long in an ask-pose sprite: cut a piece out of its middle and move the tip back.

    $PY tools/trim_blade.py --pose art/pixel/goblin-windup-r2-t2/goblin-windup.png --guard 11,10 --tip 28,2 \
        --shift -4,2 --keep-tip 6 --out sprites/goblin-windup [--width 5] [--review review/goblin-windup-trim.png]

Why: image models draw a raised or swung weapon longer than the stance's (goblin: stance blade ~12.5 px, the raised
blade came back 18.8 px even when the prompt said "about twelve pixels, NOT longer"). The weapon must keep one size
in every frame, and a model retake does not fix it. spellblade's windup was trimmed by hand the same way (§11.3,
`bladeTrim`); this tool does it from numbers, deterministically, with the sprite's own cells only.

How: the blade is the cells near the guard->tip line (perpendicular distance <= --width, beyond the guard). With L the
guard->tip length and |s| the length of --shift, the cells of the blade farther than L - keep_tip - |s| from the guard
are cleared, and the tip piece (farther than L - keep_tip) is pasted back moved by --shift (whole cells, toward the
guard), so the tip keeps its drawn shape and the blade loses |s| px in its straight middle. --shift should point from
the tip toward the guard (about -|s| x the unit guard->tip vector, rounded). Nothing else in the sprite changes.
The sprite's json is copied with `bladeTrim` added (guard, tip, shift, keepTip, width, lengthBefore, lengthAfter).
Look at the review picture: a kink of one pixel can appear where the two pieces meet on a curved blade.
"""
from __future__ import annotations

import argparse
import json
import math
import shutil
from pathlib import Path

import numpy as np
from PIL import Image


def pair(text: str) -> tuple[int, int]:
    a, b = (int(v) for v in text.split(","))
    return a, b


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--pose", required=True)
    p.add_argument("--guard", required=True, type=pair, help="X,Y cell where the blade leaves the guard")
    p.add_argument("--tip", required=True, type=pair, help="X,Y cell at the blade's tip")
    p.add_argument("--shift", required=True, type=pair, help="DX,DY whole cells the tip piece moves (toward the guard)")
    p.add_argument("--keep-tip", type=float, default=6.0, help="length of the tip piece kept as drawn (px)")
    p.add_argument("--width", type=float, default=5.0, help="max distance of a blade cell from the guard->tip line")
    p.add_argument("--start", type=float, default=2.0, help="blade cells start this far beyond the guard")
    p.add_argument("--out", required=True, help="new folder: <stem>.png and <stem>.json")
    p.add_argument("--review", help="optional before/after picture (x8)")
    o = p.parse_args()
    src = Path(o.pose)
    out = Path(o.out)
    if out.exists():
        raise SystemExit(f"{out} exists already")
    img = np.array(Image.open(src).convert("RGBA"))
    H, W = img.shape[:2]
    gx, gy = o.guard
    tx, ty = o.tip
    L = math.hypot(tx - gx, ty - gy)
    ux, uy = (tx - gx) / L, (ty - gy) / L
    sx, sy = o.shift
    s = math.hypot(sx, sy)
    if (sx * ux + sy * uy) >= 0:
        raise SystemExit("--shift must point from the tip toward the guard")
    ys, xs = np.mgrid[0:H, 0:W]
    proj = (xs - gx) * ux + (ys - gy) * uy
    perp = np.abs((xs - gx) * uy - (ys - gy) * ux)
    opaque = img[..., 3] > 0
    blade = opaque & (proj > o.start) & (perp <= o.width)
    tip_piece = blade & (proj > L - o.keep_tip)
    cleared = blade & (proj > L - o.keep_tip - s)
    new = img.copy()
    new[cleared] = 0
    ty_, tx_ = np.where(tip_piece)
    ny, nx = ty_ + sy, tx_ + sx
    ok = (ny >= 0) & (ny < H) & (nx >= 0) & (nx < W)
    new[ny[ok], nx[ok]] = img[ty_[ok], tx_[ok]]
    # crop to the figure again (the tip may have left the old box), remember the move of the top-left corner
    a = new[..., 3] > 0
    yy, xx = np.where(a)
    x0, y0, x1, y1 = int(xx.min()), int(yy.min()), int(xx.max()) + 1, int(yy.max()) + 1
    crop = new[y0:y1, x0:x1]
    out.mkdir(parents=True)
    stem = src.stem
    Image.fromarray(crop, "RGBA").save(out / f"{stem}.png")
    meta = json.loads(src.with_suffix(".json").read_text()) if src.with_suffix(".json").exists() else {}
    if "masterAt" in meta and (x0 or y0):
        mx, my = meta["masterAt"]
        meta["masterAtBeforeTrim"] = [mx, my]
        meta["masterAt"] = [mx - x0, my - y0]
    meta["size"] = [int(crop.shape[1]), int(crop.shape[0])]
    meta["bladeTrim"] = {"tool": "tools/trim_blade.py", "from": str(src), "guard": [gx, gy], "tip": [tx, ty],
                         "shift": [sx, sy], "keepTip": o.keep_tip, "width": o.width,
                         "lengthBefore": round(L, 1), "lengthAfter": round(L - s, 1),
                         "cellsCleared": int(cleared.sum()), "cellsMoved": int(tip_piece.sum()),
                         "cropMoved": [x0, y0]}
    (out / f"{stem}.json").write_text(json.dumps(meta, indent=1))
    if o.review:
        z = 8
        pad = 2
        canvas = Image.new("RGBA", ((W + pad) * 2 * z, (H + pad) * z), (90, 92, 104, 255))
        for i, arr in enumerate((img, new)):
            big = Image.fromarray(arr, "RGBA").resize((W * z, H * z), Image.NEAREST)
            canvas.alpha_composite(big, (i * (W + pad) * z, 0))
        Path(o.review).parent.mkdir(parents=True, exist_ok=True)
        canvas.save(o.review)
    print(json.dumps({"out": str(out / f"{stem}.png"), "lengthBefore": round(L, 1), "lengthAfter": round(L - s, 1),
                      "cleared": int(cleared.sum()), "moved": int(tip_piece.sum()), "cropMoved": [x0, y0],
                      "masterAt": meta.get("masterAt")}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
