#!/usr/bin/env python3
"""Make a frames folder for a start-stance / end-pose transition clip with exact book-ends and corrected colours.

    $PY tools/fix_transition_frames.py --frames frames/archer-hurt3 --out frames/archer-hurt3-fixed \
        --stance sprites/archer/archer.png --stance-frame 0 \
        --pose sprites/archer-hurt/archer-hurt.png --pose-at -3,3 --pose-frame 34 \
        --learn 34-71 --fix 28,31

Why: a clip pinned at both ends (start = the stance, end = the hurt pose) comes back on the sprite's lattice, but the
provider shifts the colours (an Omni 1.2 Flash clip: ~40 percent of the cells one shade darker from frame 5 on), and
`frames` reads every frame against the stance sprite's palette, so the pose's own new colours are lost. The frames
that hold the end image have the pose's exact silhouette, so they show how the clip's colours map back to the
pose's: for every colour, the pose colour that most often lies under it there (`--learn`). That table is applied to
the in-between frames (`--fix`). The stance frame and the pose frame are replaced by the exact sprites placed where
`frames` put them (`spriteAt` of frames.json; the pose `--pose-at` cells from the stance's top-left corner).
Everything else is copied unchanged, frames.json included (with a note), so `pixel_motion.py finish` reads it.
"""
from __future__ import annotations

import argparse
import json
import shutil
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
from PIL import Image


def place(sprite: Path, canvas: tuple[int, int], at: tuple[int, int]) -> np.ndarray:
    s = np.asarray(Image.open(sprite).convert("RGBA"))
    out = np.zeros((canvas[1], canvas[0], 4), np.uint8)
    out[at[1]:at[1] + s.shape[0], at[0]:at[0] + s.shape[1]] = s
    return out


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--frames", required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--stance", required=True)
    p.add_argument("--stance-frame", type=int, required=True)
    p.add_argument("--pose", required=True)
    p.add_argument("--pose-at", required=True, help="dx,dy of the pose's top-left from the stance's top-left, in cells")
    p.add_argument("--pose-frame", type=int, required=True)
    p.add_argument("--learn", required=True, help="a-b: frames that show the end image (the pose's silhouette)")
    p.add_argument("--fix", required=True, help="a,b,...: in-between frames whose colours are mapped")
    o = p.parse_args()
    src, out = Path(o.frames), Path(o.out)
    if out.exists():
        raise SystemExit(f"{out} exists already")
    meta = json.loads((src / "frames.json").read_text())
    W, H = meta["canvas"]
    sx, sy = meta["spriteAt"]
    dx, dy = (int(v) for v in o.pose_at.split(","))
    stance = place(Path(o.stance), (W, H), (sx, sy))
    pose = place(Path(o.pose), (W, H), (sx + dx, sy + dy))
    frame = lambda i: np.asarray(Image.open(src / "frames" / f"frame_{i:03d}.png").convert("RGBA"))
    a, b = (int(v) for v in o.learn.split("-"))
    votes: dict[tuple, Counter] = defaultdict(Counter)
    for i in range(a, b + 1):
        f = frame(i)
        both = (f[..., 3] > 0) & (pose[..., 3] > 0)
        for c, q in zip(map(tuple, f[both][:, :3]), map(tuple, pose[both][:, :3])):
            votes[c][q] += 1
    table = {c: v.most_common(1)[0][0] for c, v in votes.items()}
    shutil.copytree(src, out)
    report = {"learnedFrom": [a, b], "coloursMapped": len(table), "fixed": {}}
    for i in (int(v) for v in o.fix.split(",")):
        f = frame(i).copy()
        on = f[..., 3] > 0
        changed = 0
        for y, x in zip(*np.where(on)):
            c = tuple(f[y, x, :3])
            if c in table and table[c] != c:
                f[y, x, :3] = table[c]
                changed += 1
        Image.fromarray(f, "RGBA").save(out / "frames" / f"frame_{i:03d}.png")
        report["fixed"][i] = {"cells": int(on.sum()), "recoloured": changed,
                              "unmappedColours": int(len({tuple(c) for c in f[on][:, :3]} - set(table.values()) - set(table)))}
    Image.fromarray(stance, "RGBA").save(out / "frames" / f"frame_{o.stance_frame:03d}.png")
    Image.fromarray(pose, "RGBA").save(out / "frames" / f"frame_{o.pose_frame:03d}.png")
    meta["note"] = (f"tools/fix_transition_frames.py: frame {o.stance_frame} = {o.stance} exactly, frame {o.pose_frame} = "
                    f"{o.pose} exactly (at {dx},{dy} cells from the stance), frames {o.fix} recoloured with the table "
                    f"learned from frames {o.learn}")
    (out / "frames.json").write_text(json.dumps(meta, indent=1))
    report["stanceFrame"], report["poseFrame"] = o.stance_frame, o.pose_frame
    (out / "fix.json").write_text(json.dumps(report, indent=1, default=str))
    print(json.dumps(report, default=str))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
