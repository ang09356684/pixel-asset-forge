#!/usr/bin/env python3
"""Remove a ground line a video model drew under the feet, from a `pixel_motion.py frames` folder.

    $PY tools/strip_ground_line.py --frames frames/goblin-walk --out frames/goblin-walk-noline [--rows 1]

Why: the goblin walk clip (Veo 3.1 Lite) drew a dark one-cell line along the ground from frame 33 on (45-53 cells
wide, the feet are 15-25), although the prompt says "no floor, contact shadow, horizon". `measure` reads the feet on
the ground rows and `finish` would ship the line. The line lies on the ground row (the row of the soles' outline).

Rule (per frame, on the last --rows rows above and at the ground, ground = the frames record's anchor y - 1): a cell
there is kept only when the cell right above it is opaque (a sole's outline has the foot above it; a line under empty
air does not). Everything else is copied as it is; frames.json gets `groundLineStripped` with the cells removed per
frame. The new folder works with `measure` and `finish` like the old one.
"""
from __future__ import annotations

import argparse
import json
import shutil
from pathlib import Path

import numpy as np
from PIL import Image

WIDE = 15


def longest(row) -> int:
    best = n = 0
    for on in row:
        n = n + 1 if on else 0
        best = max(best, n)
    return best


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--frames", required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--rows", type=int, default=1, help="how many rows at the ground to clean (default 1)")
    o = p.parse_args()
    src, out = Path(o.frames), Path(o.out)
    if out.exists():
        raise SystemExit(f"{out} exists already")
    meta = json.loads((src / "frames.json").read_text())
    ground = int(round(float(meta["anchor"][1]))) - 1
    (out / "frames").mkdir(parents=True)
    shutil.copy2(src / meta["sprite"]["path"], out / meta["sprite"]["path"])
    removed, left = [], {}
    for f in sorted((src / "frames").glob("frame_*.png")):
        a = np.array(Image.open(f).convert("RGBA"))
        n = 0
        for g in range(ground, ground - o.rows, -1):
            row = a[g, :, 3] > 0
            above = a[g - 1, :, 3] > 0
            drop = row & ~above
            n += int(drop.sum())
            a[g, drop] = 0
        # the line can lie one row under the soles: that row is cleaned only when it has a run too wide for a foot (a toe
        # that stands one row lower is left alone)
        g = ground + 1
        if g < a.shape[0] and longest(a[g, :, 3] > 0) > WIDE:
            drop = (a[g, :, 3] > 0) & ~(a[g - 1, :, 3] > 0)
            n += int(drop.sum())
            a[g, drop] = 0
        for g in range(ground - 1, min(ground + 3, a.shape[0])):
            dark = longest((a[g, :, 3] > 0) & (a[g, :, :3].astype(float) @ [.3, .59, .11] < 45))
            if dark > WIDE:
                left.setdefault(g, []).append((int(f.stem.split("_")[-1]), dark))
        removed.append(n)
        Image.fromarray(a, "RGBA").save(out / "frames" / f.name)
    meta["groundLineStripped"] = {"tool": "tools/strip_ground_line.py", "groundRow": ground, "rows": o.rows,
                                  "cellsRemoved": removed}
    meta["note"] = (meta.get("note", "") + " | tools/strip_ground_line.py: model-drawn ground line removed").strip(" |")
    (out / "frames.json").write_text(json.dumps(meta, indent=1))
    shutil.copy2(src / "frames-sheet.png", out / "frames-sheet-before-strip.png") if (src / "frames-sheet.png").exists() else None
    print(json.dumps({"out": str(out), "groundRow": ground, "framesWithLine": sum(1 for n in removed if n > 6),
                      "maxRemoved": max(removed)}))
    for g, hits in sorted(left.items()):
        print(f"WARNING: row {g} (ground {ground}) still has a dark run over {WIDE} cells in {len(hits)} frames, widest {max(w for _, w in hits)}, "
              f"e.g. frame {hits[0][0]}: look whether it is the drawn line or a wide sole")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
