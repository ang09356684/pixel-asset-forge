#!/usr/bin/env python3
"""dancer raise/cast/release -> sprites/dancer-<pose>/. No request.

    $PY -I requests/dancer-fix_attack.py [folder instead of sprites]     (from the workspace)

cast, release  Flow's read pictures as they are.   raise  from cast: everything above the belt one cell back.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent)); sys.dont_write_bytecode = True
from pose_copy import PAD, read, moved, write

T = "requests/dancer-fix_attack.py"; OUT = sys.argv[1] if len(sys.argv) > 1 else "sprites"
cast, cat = read("dancer", "cast"); release, rat = read("dancer", "release")
write(T, OUT, "dancer", "raise", moved(cast, lambda x, y: -1 if y < 46 else 0), [cat[0] + PAD, cat[1]], "from cast: upper body one cell back")
write(T, OUT, "dancer", "cast", cast, cat, "read picture")
write(T, OUT, "dancer", "release", release, rat, "read picture")

# one pink of the release is not a colour of the master (the package's key gate only lets the master's own through): take the nearest
import json, numpy as np
from PIL import Image
M = np.array(Image.open("sprites/dancer/dancer.png").convert("RGBA")); own = np.unique(M[M[..., 3] > 0][:, :3], axis=0).astype(int)
for pose in ("raise", "cast", "release"):
    p = Path(OUT) / f"dancer-{pose}" / f"dancer-{pose}.png"; a = np.array(Image.open(p).convert("RGBA")); n = 0
    for y, x in zip(*np.where(a[..., 3] > 0)):
        if not (own == a[y, x, :3]).all(1).any():
            a[y, x, :3] = own[((own - a[y, x, :3].astype(int)) ** 2).sum(1).argmin()]; n += 1
    if n:
        Image.fromarray(a, "RGBA").save(p); print(f"dancer-{pose}: {n} cell(s) to the master's colour")
