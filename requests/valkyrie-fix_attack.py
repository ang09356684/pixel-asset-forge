#!/usr/bin/env python3
"""valkyrie: the poses of her leap with the axe, from the pictures that tools/pose_beside.py read -> sprites/valkyrie-axe-<pose>/. No request.

    $PY -I requests/valkyrie-fix_attack.py [folder instead of sprites]     (from the workspace; replaces only folders it wrote itself)

Every pose: only the master's own colours; the shaft has a light upper edge and a dark lower edge, as on the master.
Where she stands: `STEP` columns forward of the read place (negative: back). Behind her home there are 29 columns on the stage.
The body of every pose has to be where the stance's body would be, not behind it: the game puts the tip on the enemy and dashes only as far as is
missing, so columns that the body lies behind come back as a jump of the face (first version: 31 columns, 24 back at the take-off, 35 forward at the end).
coil   the shaft 11 columns shorter (76 squares as drawn, the master's is 66); she steps forward, so that the axe stays on the stage behind her
leap   the shaft 14 columns shorter (83 as drawn); 3 rows up, the head in the column that it has in `slam`
fly    the same drawing 6 rows up: from here the dash alone carries her
slam   31 columns forward: the face is 5 columns in front of `coil`, the rear foot where the stance has its own
pull   the shaft was two squares thick -> three, as on the master;
       her feet stay exactly where they are in `slam`; the axe head is 9 columns less far in the enemy
slam   the black gap in the flying hair is deep auburn; the holes of one square beside the neck and between the arms are closed; the brown
       under the skirt is the teal lining; the rest of the drawn wing beside the pasted one is gone;
       read one square above the floor -> the soles and the blade stand on it
"""
import json, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent)); sys.dont_write_bytecode = True
import numpy as np
from PIL import Image
from pose_copy import on, write

ME, S, OUT = "requests/valkyrie-fix_attack.py", "valkyrie", sys.argv[1] if len(sys.argv) > 1 else "sprites"
M = np.array(Image.open(f"sprites/{S}/{S}.png").convert("RGBA")); OWN = np.unique(M[M[..., 3] > 0][:, :3], axis=0).astype(int)
LINE, HAIR, LOCK, LIGHT, TEAL, DARK = "1e130f", "8a3839", "943f3e", "4f8180", "25525c", "1e3a43"
BROWN = {"583d2e": DARK, "33180f": DARK, "76523d": TEAL, "74492e": TEAL}; DEEP = {"583d2e": DARK, "33180f": DARK}      # DEEP: the gold edges beside it keep their brown


STEP = {"coil": 12, "leap": -10, "fly": -10, "slam": 31, "pull": 19}; LIFT = {"leap": 3, "fly": 6}


def out(pose, a, at, note):
    """at: as read, soles on the ground"""
    n = f"{S}-axe-{pose}"; write(ME, OUT, S, f"axe-{pose}", a, [at[0] - STEP[pose], at[1]], f"{note}; {STEP[pose]} columns forward, {LIFT.get(pose, 0)} rows off the ground")
    p = Path(OUT) / n / f"{n}.json"; r = json.loads(p.read_text())      # write() wants the soles on the ground; the lift is only in the place
    for k in ("masterAt", "anchor"): r[k][1] += LIFT.get(pose, 0)
    p.write_text(json.dumps(r, indent=1) + "\n")


def read(pose, take="b1"):
    d = Path(f"art/pixel/{S}-{pose}-{take}"); a = np.array(Image.open(d / f"{S}-{pose}.png").convert("RGBA")); a[a[..., 3] < 128] = 0
    for y, x in zip(*np.where(on(a))): a[y, x, :3] = OWN[((OWN - a[y, x, :3].astype(int)) ** 2).sum(1).argmin()]      # the master's own colours only
    return a, json.loads((d / f"{S}-{pose}.json").read_text())["masterAt"]


def put(a, colour, *cells):
    for x, y in cells: a[y, x] = 0 if colour is None else (*bytes.fromhex(colour), 255)


def lining(a, x0, y0, x1, y1, brown=BROWN):
    """brown squares of a box -> the teal lining of the skirt"""
    for y in range(y0, y1):
        for x in range(x0, x1):
            c = brown.get(a[y, x, :3].tobytes().hex()) if a[y, x, 3] else None
            if c: put(a, c, (x, y))


def shaft(a, steps, last):
    """steps: {first column: middle row}"""
    for x in range(min(steps), last + 1):
        y = steps[max(k for k in steps if k <= x)]
        for dy, c in ((-1, LIGHT), (0, TEAL), (1, DARK)):
            if a[y + dy, x, :3].tobytes().hex() != LINE: put(a, c, (x, y + dy))


def wing(a, dx, dy, x0, y0, x1, y1):
    """the pasted head stands upright, the drawn one leaned: what is left of the drawn wing in this box -> the master's squares (his x 0, y 0 at dx, dy)"""
    for y in range(y0, y1):
        for x in range(x0, x1): a[y, x] = M[y - dy, x - dx] if y >= dy else 0


def slid(a, box, dx, dy, stays=None):
    """a part of the axe moved along its shaft, so that the shaft is as long as the master's: what it leaves is empty, it lies in front of everything.
    stays: a box inside that is not the axe"""
    x0, y0, x1, y1 = box; was = a.copy(); p = a[y0:y1, x0:x1].copy(); a[y0:y1, x0:x1] = 0
    if stays: sx0, sy0, sx1, sy1 = stays; a[sy0:sy1, sx0:sx1] = was[sy0:sy1, sx0:sx1]; p[sy0 - y0:sy1 - y0, sx0 - x0:sx1 - x0] = 0
    to = a[y0 + dy:y1 + dy, x0 + dx:x1 + dx]; to[on(p)] = p[on(p)]


a, at = read("coil"); at[1] -= 1
slid(a, (0, 45, 25, 68), 8, -2, (14, 45, 25, 48)); slid(a, (73, 33, 81, 41), -3, 1)
put(a, LINE, (75, 63)); put(a, HAIR, *((x, y) for y in (19, 20, 21) for x in (34, 35, 36, 37)))
put(a, "6e6972", (28, 52), (29, 52), (30, 52), (30, 51), (31, 51), (25, 53), (26, 53), (27, 53), (28, 53), (29, 53))
lining(a, 47, 44, 52, 54, DEEP); lining(a, 58, 44, 65, 55, DEEP)
out("coil", a, at, "coil, take 1, shaft as long as the master's, lining")

a, at = read("leap", "r2-b1"); at[1] -= 12
slid(a, (0, 9, 26, 33), 7, 2); a[36:44, 75:80] = 0; slid(a, (80, 35, 87, 43), -7, -2)
put(a, HAIR, *((x, 15) for x in (31, 32, 33)), *((x, 16) for x in (30, 31, 32, 33, 34))); put(a, LINE, (30, 17), (31, 17)); put(a, HAIR, *((x, y) for y in (27, 28) for x in range(24, 28) if not a[y, x, 3]))
lining(a, 42, 49, 50, 57, DEEP); lining(a, 57, 43, 63, 53, DEEP)
for pose in ("leap", "fly"): out(pose, a, at, "leap, take 1, shaft as long as the master's, lining")

a, at = read("pull"); at[1] -= 1; put(a, LINE, (9, 38))
for x0, x1 in ((33, 42), (49, 52), (59, 79)):
    for x in range(x0, x1): put(a, LIGHT, (x, 39)); put(a, TEAL, (x, 40)); put(a, DARK, (x, 41))
put(a, LINE, *((x, 42) for x in (49, 50, 51, *range(59, 86)))); put(a, "583d2e", *((x, 41) for x in range(79, 86)))
lining(a, 29, 47, 36, 54, DEEP); lining(a, 40, 47, 47, 56, DEEP)
out("pull", a, at, "pull, take 1, lining")

a, at = read("slam"); at[1] -= 1
wing(a, 22, 2, 32, 0, 46, 9)
put(a, HAIR, (24, 12), (25, 12), (26, 12), (26, 13), (27, 13), (57, 26), (58, 27), (58, 28)); put(a, LOCK, (59, 27), (59, 28))
put(a, LINE, (51, 37), (52, 39), (53, 40)); put(a, DARK, (52, 37), (53, 39)); put(a, "4f454c", (54, 40))
lining(a, 29, 46, 35, 53); lining(a, 45, 46, 50, 53); put(a, DARK, (44, 45), (45, 51), (46, 52), (47, 52), (31, 53), (32, 52), (57, 50))
shaft(a, {65: 51, 69: 52, 72: 53, 75: 54, 78: 55}, 80)
out("slam", a, at, "slam, take 1, holes closed, the master's colours"); print("  tip of axe-slam (lowest square of the blade): [93, 69]")
