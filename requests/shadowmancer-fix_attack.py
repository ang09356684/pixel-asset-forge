#!/usr/bin/env python3
"""shadowmancer raise/cast/release -> sprites/shadowmancer-<pose>/. No request.

    $PY -I requests/shadowmancer-fix_attack.py [folder instead of sprites]     (from the workspace)

cast, release  Flow's read pictures, made taller like the master (shadowmancer_rows.py), nothing else.
raise          the master with its forward arm sheared down, 2 rows at the elbow to 5 rows at the hand: halfway to the cast.
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image
sys.path.insert(0, str(Path(__file__).resolve().parent)); sys.dont_write_bytecode = True
from pose_copy import read, write
from shadowmancer_rows import taller

T = "requests/shadowmancer-fix_attack.py"; OUT = sys.argv[1] if len(sys.argv) > 1 else "sprites"; S = "shadowmancer"
DOWN = [(46, 2), (48, 3), (51, 4), (99, 5)]                      # cells left of this column go this many rows down
ARM = (44, 26, 50)                                                 # first column, first and last row of the forearm, sleeve and hand

master = np.array(Image.open(f"sprites/{S}/{S}.png").convert("RGBA")); master[master[..., 3] < 128] = 0
x0, y0, y1 = ARM
lowered = master.copy(); lowered[y0:y1 + 1, x0:] = 0
for y in range(y0, y1 + 1):
    for x in range(x0, master.shape[1]):
        if master[y, x, 3]:
            lowered[y + next(n for c, n in DOWN if x < c), x] = master[y, x]
write(T, OUT, S, "raise", lowered, [0, 0], "the master, forward arm sheared halfway down to the cast")
for pose in ("cast", "release"):
    a, at = read(S, pose)
    assert at == [0, 0], at
    write(T, OUT, S, pose, taller(a), at, "read picture, three rows of feathers out, three rows of robe and boots doubled")
