#!/usr/bin/env python3
"""Make a transition-clip job: the same placement as an existing job, with an exact pose as the other end image.

    $PY tools/pose_input.py --job jobs/spellblade-px-attack --pose sprites/spellblade-windup/spellblade-windup.png \
        --out jobs/spellblade-px-raise [--end | --start] [--prompt-file <txt>]

Why: a clip pinned at two different images (start = the stance, end = a pose drawn with ask-pose, or the reverse)
must have both images on the identical placement (scale, offset, ground line), otherwise the model slides the figure
between them and `pixel_motion.py frames` cannot read the frames on the sprite's lattice. `prepare` cannot place a
pose by its `masterAt` (it centres the root again), so the pose is placed here with Pillow: its top-left cell goes to
the job's `referenceOffset` minus `masterAt` x `referenceScale`, nearest-neighbour, on the job's key colour.

Writes a copy of the job folder with `input-end.png` (default, --end) or `input-start.png` (--start) and checks that
(1) the master placed the same way is byte-identical to the job's input.png, and (2) the bottom rows of the feet are
pixel-identical in both images (the ground line did not move). The pose sprite's json (from pixel_look pose or
tools/pose_relaxed.py) gives `masterAt`; `--master-at X,Y` overrides it.
"""
from __future__ import annotations

import argparse
import json
import shutil
from pathlib import Path

import numpy as np
from PIL import Image

KEYS = {"magenta": (255, 0, 255), "green": (0, 255, 0), "blue": (0, 0, 255)}


def place(sprite: np.ndarray, canvas: tuple[int, int], at: tuple[int, int], scale: int, key: tuple[int, int, int]) -> np.ndarray:
    W, H = canvas
    out = np.zeros((H, W, 3), np.uint8)
    out[...] = key
    big = np.repeat(np.repeat(sprite, scale, axis=0), scale, axis=1)
    x, y = at
    h, w = big.shape[:2]
    x0, y0, x1, y1 = max(0, x), max(0, y), min(W, x + w), min(H, y + h)
    part = big[y0 - y:y1 - y, x0 - x:x1 - x]
    on = part[..., 3] > 0
    region = out[y0:y1, x0:x1]
    region[on] = part[on][:, :3]
    return out


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--job", required=True)
    p.add_argument("--pose", required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--master-at")
    p.add_argument("--start", action="store_true", help="write input-start.png instead of input-end.png")
    p.add_argument("--prompt-file", help="a prompt.txt to put in the new job (else the old one is kept)")
    p.add_argument("--feet-rows", type=int, default=3)
    o = p.parse_args()
    job, out = Path(o.job), Path(o.out)
    if out.exists():
        raise SystemExit(f"{out} exists already")
    meta = json.loads((job / "registration_job.json").read_text())
    scale = int(meta["referenceScale"])
    ox, oy = meta["referenceOffset"]
    W, H = meta["referenceCanvas"]
    key = KEYS[meta["keyColor"]]
    master = np.asarray(Image.open(job / "master.png").convert("RGBA"))
    pose = np.asarray(Image.open(o.pose).convert("RGBA"))
    if o.master_at:
        mx, my = (int(v) for v in o.master_at.split(","))
    else:
        rec = json.loads(Path(o.pose).with_suffix(".json").read_text())
        mx, my = rec["masterAt"]
    again = place(master, (W, H), (ox, oy), scale, key)
    given = np.asarray(Image.open(job / "input.png").convert("RGB"))
    same_input = bool((again == given).all())
    at = (ox - mx * scale, oy - my * scale)
    img = place(pose, (W, H), at, scale, key)
    # the feet: the lowest opaque rows of the master, compared in the two placed images
    rows = np.where((master[..., 3] > 0).any(axis=1))[0]
    y_feet0 = oy + int(rows.max() + 1 - o.feet_rows) * scale
    y_feet1 = oy + int(rows.max() + 1) * scale
    feet_same = bool((img[y_feet0:y_feet1] == given[y_feet0:y_feet1]).all())
    shutil.copytree(job, out)
    name = "input-start.png" if o.start else "input-end.png"
    Image.fromarray(img, "RGB").save(out / name)
    if o.prompt_file:
        shutil.copy2(o.prompt_file, out / "prompt.txt")
    note = {"pose": str(o.pose), "masterAt": [mx, my], "placedAt": list(at), "scale": scale, "file": name,
            "masterReplacedIdentical": same_input, "feetRowsIdentical": feet_same, "feetRows": o.feet_rows}
    (out / "pose_input.json").write_text(json.dumps(note, indent=1))
    print(json.dumps(note))
    return 0 if (same_input and feet_same) else 2


if __name__ == "__main__":
    raise SystemExit(main())
