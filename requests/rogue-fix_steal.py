#!/usr/bin/env python3
"""rogue: the poses of her theft, from the pictures that tools/pose_beside.py read -> sprites/rogue-theft-<pose>/. No request.

    $PY -I requests/rogue-fix_steal.py [folder instead of sprites]     (from the workspace; replaces only folders it wrote itself)

The stage has 26 columns behind her feet, so every pose starts exactly there (`BEHIND`); her front foot then stays on nearly the same spot
from the coil to the pull.
coil       the hole between the front panel and the coat tail is closed
coil-low   the same, the body one row lower; coil-deep two rows lower: the weight sinks before she springs
swing      without the loose end of the scarf behind the shoulder (the master has none)
swing-on   the same, the body three columns further: the second half of the spring
throw      without the scarf end; the rear leg and coat tail are 5 columns shorter, the throwing arm 4, or her fingers would touch the near enemies
throw-low  the same, the body one row lower: the weight lands on the front knee
yank       everything above the belt leans back (the head 6 columns), the front forearm 4 columns shorter: both fists come home to the belt;
           the front shin 4, the rear elbow 2, the coat tail 3 columns shorter: the front foot stays where it stood in the throw
yank-low   the same, the body one row lower and one more column back
"""
import json, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent)); sys.dont_write_bytecode = True
import numpy as np
from PIL import Image
from pose_copy import beside, edges, on, write

ME, S, OUT = "requests/rogue-fix_steal.py", "rogue", sys.argv[1] if len(sys.argv) > 1 else "sprites"
BEHIND = 26
M = np.array(Image.open(f"sprites/{S}/{S}.png").convert("RGBA")); OWN = np.unique(M[M[..., 3] > 0][:, :3], axis=0).astype(int)
FEET = json.loads(Path(f"sprites/{S}/{S}.json").read_text())["anchor"][0]
LINE = tuple(int(v) for v in OWN[OWN.sum(1).argmin()]) + (255,)


def read(pose):
    d = Path(f"art/pixel/{S}-steal-{pose}-b1"); a = np.array(Image.open(d / f"{S}-steal-{pose}.png").convert("RGBA")); a[a[..., 3] < 128] = 0
    for y, x in zip(*np.where(on(a))): a[y, x, :3] = OWN[((OWN - a[y, x, :3].astype(int)) ** 2).sum(1).argmin()]      # only the master's own colours
    return a, json.loads((d / f"{S}-steal-{pose}.json").read_text())["masterAt"][1]


def cut(a, rows, columns, keep):
    """the cells of rows[0]..rows[1] lose `columns`; the side that is not `keep` ('left'/'right') closes up"""
    o = a.copy(); y0, y1 = rows; part = a[y0:y1 + 1]; left = [x for x in range(a.shape[1]) if x not in columns]; gap = a.shape[1] - len(left)
    new = np.zeros_like(part); new[:, gap:] = part[:, left]
    if keep == "left": new[:] = 0; new[:, :len(left)] = part[:, left]
    o[y0:y1 + 1] = new
    return o


def closed(a):
    """outline beside every cell that a change laid open; the outline colour is the master's darkest"""
    bare = edges(a) & (a[..., :3].astype(int).sum(-1) > 150); o = np.pad(a, ((1, 1), (1, 1), (0, 0))); b = np.pad(bare, 1)
    ring = beside(b) & ~on(o); o[ring] = LINE
    return o


def lower(a, by, knee):
    """everything above row `knee` goes `by` rows down, the row at the knee is covered"""
    b = np.zeros_like(a); b[knee:] = a[knee:]; top = a[:knee - by]; b[by:knee][on(top)] = top[on(top)]
    return b


def shift(a, step):
    """step(y) columns to the right for each row (negative: left); two columns of room on both sides, 8 when it leans"""
    room = 8; o = np.zeros((a.shape[0], a.shape[1] + 2 * room, 4), np.uint8)
    for y in range(a.shape[0]): o[y, room + step(y):room + step(y) + a.shape[1]] = a[y]
    return o


def out(pose, a, top, note, behind=BEHIND, ahead=0):
    x0 = int(np.where(on(a).any(0))[0].min()); y0 = int(np.where(on(a).any(1))[0].min())
    write(ME, OUT, S, f"theft-{pose}", a, [x0 + behind - FEET - ahead, a.shape[0] - M.shape[0]], note)


def soles(a): return a[:int(np.where(on(a).any(1))[0].max()) + 1]


# ---- coil
a, top = read("coil")
DARK = a[53, 38].copy()
for y in range(53, 60):
    for x in range(35, 40):
        if not on(a)[y, x]: a[y, x] = DARK
out("coil", a, top, "coil, take 1")
out("coil-low", lower(a, 1, 60), top, "coil, take 1, the body one row lower")
out("coil-deep", lower(a, 2, 60), top, "coil, take 1, the body two rows lower")

# ---- swing
a, top = read("swing")
a[:25, :13] = 0; a[:24, :17] = 0; a[:23, :19] = 0; a[:20, :26][~on(a)[:20, :26]] = 0; a[19:21, 13:22] = 0
a = soles(closed(a))
out("swing", a, top, "swing, take 1, without the scarf end")
b = np.zeros((a.shape[0], a.shape[1] + 4, 4), np.uint8); b[70:, :a.shape[1]] = a[70:]
for y in range(70): d = 3 if y < 48 else 3 - (y - 48) // 8; b[y, d:d + a.shape[1]] = a[y]
out("swing-on", soles(closed(b)), top, "swing, take 1, the body three columns further")

# ---- throw
a, top = read("throw")
a[:20, :35] = 0; a[13:15, 32:42] = 0; a[20, 24:30] = 0
a = cut(a, (38, a.shape[0] - 1), [9, 12, 15, 18, 21], "right")
a = cut(a, (14, 26), [69, 73, 76, 79], "left")
a = soles(closed(a)); a[15, 30:32] = 0                                # the guard's corner, where the scarf end left it
out("throw", a, top, "throw, take 1, without the scarf end, the rear leg 5 and the arm 4 columns shorter")
out("throw-low", lower(a, 1, 56), top, "the same, the body one row lower")

# ---- yank
a, top = read("yank")
fist = a[28:37, 35:].copy(); a[28:37, 35:] = 0; keep = [x for x in range(fist.shape[1]) if x not in (2, 4, 6, 8)]
a[28:37, 35:35 + len(keep)] = fist[:, keep]
a = cut(a, (55, a.shape[0] - 1), [47, 50, 53, 56], "left")
elbow = a[29:40, :15].copy(); keep = [x for x in range(15) if x not in (7, 10)]; a[29:40, :15] = 0; a[29:40, 2:15] = elbow[:, keep]
tail = a[55:72, :9].copy(); keep = [x for x in range(9) if x not in (3, 5, 7)]; a[55:72, :9] = 0; a[55:72, 3:9] = tail[:, keep]


def lean(most): return lambda y: -most if y <= 22 else 0 if y >= 40 else -round(most * (40 - y) / 18)


b = soles(closed(shift(a, lean(6)))); out("yank", b, top, "yank, take 1, the upper body leans back, both fists nearer to the belt")
b = soles(closed(shift(lower(a, 1, 66), lean(7)))); out("yank-low", b, top, "the same, one row lower and one more column back")
