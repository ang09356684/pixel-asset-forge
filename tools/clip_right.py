#!/usr/bin/env python3
"""Cut the columns of a pose sprite right of --keep and close the outline there.

    $PY tools/clip_right.py --pose art/pixel/X-hurt-g1/X-hurt.png --keep 69 --out sprites/X-hurt [--review review/X/clip.png]

Why: the game places an enemy by the widest drawing of ALL its actions (layout.ts enemyFootMaxX), so a cape tip that
reaches a few cells farther in one drawing moves the enemy toward the player in every action (dark_lord: 3 cells = 6 px).
How: columns > --keep are cleared; the cells left in column --keep become the outline colour (black). The json is
copied with `clipRight` added. masterAt does not change (the left edge stays).
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--pose", required=True)
    p.add_argument("--keep", required=True, type=int, help="last column that stays")
    p.add_argument("--out", required=True)
    p.add_argument("--review")
    o = p.parse_args()
    src, out = Path(o.pose), Path(o.out)
    if out.exists():
        raise SystemExit(f"{out} exists already")
    img = np.array(Image.open(src).convert("RGBA"))
    cut = int((img[:, o.keep + 1:, 3] > 0).sum())
    new = img[:, :o.keep + 1].copy()
    edge = (img[:, o.keep, 3] > 0) & (img[:, o.keep + 1, 3] > 0)
    new[edge, o.keep] = (0, 0, 0, 255)
    meta = json.loads(src.with_suffix(".json").read_text())
    meta["size"] = [int(new.shape[1]), int(new.shape[0])]
    meta["clipRight"] = {"tool": "tools/clip_right.py", "from": str(src), "keep": o.keep, "cellsCut": cut, "cellsOutlined": int(edge.sum())}
    out.mkdir(parents=True)
    Image.fromarray(new, "RGBA").save(out / src.name)
    (out / f"{src.stem}.json").write_text(json.dumps(meta, indent=1))
    if o.review:
        z, H, W = 8, *img.shape[:2]
        cv = Image.new("RGBA", ((2 * W + 4) * z, H * z), (90, 92, 104, 255))
        for at, a in ((0, img), (W + 4, new)):
            cv.alpha_composite(Image.fromarray(a, "RGBA").resize((a.shape[1] * z, H * z), Image.NEAREST), (at * z, 0))
        Path(o.review).parent.mkdir(parents=True, exist_ok=True)
        cv.convert("RGB").save(o.review)
    print(json.dumps({"out": str(out / src.name), "cellsCut": cut, "cellsOutlined": int(edge.sum()), "size": meta["size"]}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
