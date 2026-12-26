#!/usr/bin/env python3
"""Make one `pixel_motion.py frames` folder out of frames from several clips and exact sprites, in a chosen order.

    $PY tools/compose_frames.py --out frames/goblin_archer-attack-final \
        --item frames/goblin_archer-attack2:9 --item frames/goblin_archer-attack2:12 \
        --item sprite:sprites/goblin_archer-draw/goblin_archer-draw.png:-9,0 \
        --item frames/goblin_archer-attack3:156 ...

Every source folder must share one placement (canvas, spriteAt, scale: clips made from inputs on the same job
placement). `sprite:<png>:dx,dy` puts an exact sprite on the canvas with its top-left `dx,dy` cells from the master's
top-left (`spriteAt`); for a pose read by `pixel_look.py pose` that is minus its `masterAt`. The new folder's frames are
numbered 0..N-1 in the order given, its frames.json is the first source's with `clip.frames` = N and one record per
item (a copy of the source frame's record, or a plain one for a sprite), and `sources` says where each came from, so
`pixel_motion.py finish --pick 0,1,...` packages it as usual.
"""
from __future__ import annotations

import argparse
import json
import shutil
from pathlib import Path

import numpy as np
from PIL import Image


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--out", required=True)
    p.add_argument("--item", action="append", required=True, help="<frames dir>:<index> or sprite:<png>:<dx>,<dy>")
    o = p.parse_args()
    out = Path(o.out)
    if out.exists():
        raise SystemExit(f"{out} exists already")
    metas, base = {}, None
    for item in o.item:
        if not item.startswith("sprite:"):
            d = item.rsplit(":", 1)[0]
            if d not in metas:
                metas[d] = json.loads((Path(d) / "frames.json").read_text())
                base = base or d
    if base is None:
        raise SystemExit("at least one item must come from a frames folder (it gives the placement)")
    ref = metas[base]
    for d, m in metas.items():
        for k in ("canvas", "spriteAt", "scale"):
            if m[k] != ref[k]:
                raise SystemExit(f"{d} has another {k} ({m[k]} against {ref[k]}): not the same placement")
    W, H = ref["canvas"]
    sx, sy = ref["spriteAt"]
    (out / "frames").mkdir(parents=True)
    shutil.copy2(Path(base) / ref["sprite"]["path"], out / ref["sprite"]["path"])
    records, sources = [], []
    for n, item in enumerate(o.item):
        if item.startswith("sprite:"):
            _, png, off = item.split(":")
            dx, dy = (int(v) for v in off.split(","))
            s = np.asarray(Image.open(png).convert("RGBA"))
            canvas = np.zeros((H, W, 4), np.uint8)
            canvas[sy + dy:sy + dy + s.shape[0], sx + dx:sx + dx + s.shape[1]] = s
            Image.fromarray(canvas, "RGBA").save(out / "frames" / f"frame_{n:03d}.png")
            records.append({"index": n, "shift": [0, 0], "cells": int((canvas[..., 3] > 0).sum()), "notFlat": 0,
                            "keyMixed": 0, "touchesEdge": False, "drift": 0.0})
            sources.append({"frame": n, "sprite": png, "offset": [dx, dy]})
        else:
            d, idx = item.rsplit(":", 1)
            i = int(idx)
            shutil.copy2(Path(d) / "frames" / f"frame_{i:03d}.png", out / "frames" / f"frame_{n:03d}.png")
            rec = dict(next(r for r in metas[d]["frames"] if r["index"] == i))
            rec["index"] = n
            records.append(rec)
            sources.append({"frame": n, "from": d, "index": i})
    meta = dict(ref)
    meta["clip"] = dict(ref["clip"], frames=len(o.item))
    meta["frames"] = records
    meta["sources"] = sources
    meta["note"] = "tools/compose_frames.py: frames taken from several clips and exact sprites, see sources"
    (out / "frames.json").write_text(json.dumps(meta, indent=1))
    print(json.dumps({"out": str(out), "frames": len(o.item), "sources": sources}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
