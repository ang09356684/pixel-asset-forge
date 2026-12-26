#!/usr/bin/env python3
"""tide_captain only: the four attack poses. No new request.

    $PY -I requests/tide_captain-fix_attack.py      (from the workspace; replaces only folders it wrote itself; run again after a new master)

raise   from the master: fist and anchor 8 rows up, the forearm slanted column by column from the elbow (col 18) to the hand
windup  the read picture (take 1) as it is
strike  the read picture (take 1) with the upper body leaning 3 columns forward from the sash up; the arm and the anchor move with it as one piece
follow  the same with 2 columns
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np
from PIL import Image
from pose_copy import PAD, lay, moved, on, read, write

S, ME = "tide_captain", "requests/tide_captain-fix_attack.py"
LINE = np.array([0x1e, 0x13, 0x0f, 255], np.uint8)
out = sys.argv[1] if len(sys.argv) > 1 else "sprites"


def beside(m):
    s = np.zeros_like(m); s[1:] |= m[:-1]; s[:-1] |= m[1:]; s[:, 1:] |= m[:, :-1]; s[:, :-1] |= m[:, 1:]
    return s


def closed(a, was):
    """outline beside every light cell that the change laid open (`was`: the cells that were open before)"""
    lum = a[..., :3] @ np.array([.3, .59, .11]); bare = on(a) & beside(~on(a)) & (lum >= 40) & ~was; grow = beside(bare) & ~on(a)
    a[grow] = LINE
    return a


# --- raise
m = np.array(Image.open(f"sprites/{S}/{S}.png").convert("RGBA")); H, W = m.shape[:2]
yy, xx = np.mgrid[0:H, 0:W]
hand = (xx <= 11) & (yy >= 21) & (yy <= 50)                                              # fist, ring, crossbar, shank, left fluke
fluke = (xx >= 12) & (xx <= 16) & (yy >= 39) & (yy <= 48) & ~((xx == 16) & (yy >= 45))   # right fluke; its last column is the coat's edge
arm = (xx >= 12) & (xx <= 18) & (yy >= 30) & (yy <= 37)
UP = {12: 7, 13: 6, 14: 5, 15: 4, 16: 3, 17: 2, 18: 1}
a = m.copy(); a[(hand | fluke | arm) & on(m)] = 0
a[39:45, 17][on(a)[39:45, 17]] = LINE                                                    # the coat gets its own edge where the fluke hid it
r = np.zeros_like(m)
for y, x in zip(*np.where(arm & on(m))): r[y - UP[int(x)], x] = m[y, x]
for y, x in zip(*np.where((hand | fluke) & on(m))): r[y - 8, x] = m[y, x]
lay(a, r)
write(ME, out, S, "raise", closed(a, on(m) & beside(~on(m))), [0, 0], "the master: fist and anchor 8 rows up, the forearm slanted")

# --- windup
a, at = read(S, "windup")
write(ME, out, S, "windup", a, at, "read picture take 1, unchanged")

# --- strike, follow: the lean
for pose, far, arm_x, arm_y in (("strike", 3, 36, 40), ("follow", 2, 31, 72)):
    a, at = read(S, pose); (mx, my) = at
    lean = lambda y: next(round(far * f) for top, f in ((30, 1), (33, .7), (36, .34), (999, 0)) if y - my < top)
    step = lambda x, y: -far if x < arm_x and y < arm_y and x - mx < 15 - (y - my >= 38) * 99 or (x < mx - 1) else -lean(y)
    b = moved(a, step); open_ = np.zeros(b.shape[:2], bool)
    for y, x in zip(*np.where(on(a) & beside(~on(a)))): open_[y, x + PAD + step(x, y)] = True
    write(ME, out, S, pose, closed(b, open_), [mx + PAD, my], f"read picture take 1, the upper body {far} columns forward from the sash up")
