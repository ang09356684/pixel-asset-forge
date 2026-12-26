#!/usr/bin/env python3
"""dragoon: the poses of her charge, from the pictures that tools/pose_beside.py read -> sprites/dragoon-rush-<pose>/. No request.

    $PY -I requests/dragoon-fix_attack.py [folder instead of sprites]     (from the workspace; replaces only folders it wrote itself)

All: the master's own colours; cells of skin in the skirt are cloth again, cells of cloth in the blade steel; the brown patch behind the elbow is hair again; the rear
fist, read small and without an outline, is as large as the front one. The shaft has two rows of red between two of outline, also where it
crosses the red armour (read it was single cells there and looked like a strap). The lance was
drawn 95 to 108 long, on the master it is 88 (from the golden cap to the tip): shaft and blade are cut to about 91.
coil   the cap 5 columns nearer to the fist, the guard 2 and the tip 5 nearer; the figure 3 forward (its cap ended 8 columns off the stage)
dash   the cap 7 columns nearer, the guard 2 and the tip 6; two rows lower, on the ground, and
       6 columns back, so that her head never goes back between coil, dash and hit
hit    the cap 9 columns nearer, the guard 2 and the tip 9: the front fist is 34 columns behind the tip. One row lower
pull   the cap 3 columns nearer, the figure 3 forward, one row lower
"""
import json, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent)); sys.dont_write_bytecode = True
import numpy as np
from PIL import Image
from pose_copy import on, write

ME, S, OUT = "requests/dragoon-fix_attack.py", "dragoon", sys.argv[1] if len(sys.argv) > 1 else "sprites"
M = np.array(Image.open(f"sprites/{S}/{S}.png").convert("RGBA")); OWN = np.unique(M[M[..., 3] > 0][:, :3], axis=0).astype(int)
L = "1e130f"


def read(pose, folder="b1"):
    d = Path(f"art/pixel/{S}-{pose}-{folder}"); a = np.array(Image.open(d / f"{S}-{pose}.png").convert("RGBA")); a[a[..., 3] < 128] = 0
    for y, x in zip(*np.where(on(a))): a[y, x, :3] = OWN[((OWN - a[y, x, :3].astype(int)) ** 2).sum(1).argmin()]      # the master's own colours only
    return a, json.loads((d / f"{S}-{pose}.json").read_text())["masterAt"]


def paint(a, x, y, colours):
    """cells of a row from x on; '-' is empty, '.' stays"""
    for i, c in enumerate(colours.split()):
        if c != ".": a[y, x + i] = 0 if c == "-" else (*bytes.fromhex(c), 255)


def tip(name, a):
    b = a[np.where(on(a).any(1))[0][0]:]; xs = np.where(on(b).any(0))[0]; ys = np.where(on(b)[:, xs[-1]])[0]
    print(f"  tip of {name}: [{xs[-1] - xs[0]}, {(ys[0] + ys[-1]) // 2}]")


SKIN = {"ffdfc0": "f7efda", "f2b593": "cfb9aa", "f1c8a8": "cfb9aa", "eaa582": "cfb9aa", "f2b28f": "cfb9aa"}
HAIR = {"ae6f43", "a5663b", "b97a3e", "c68050", "c08341", "ce8b4a", "8e543b", "884e38", "985b3d", "7d4736"}
STEEL = {"cfb9aa": "dee0e5", "d1beb1": "dee0e5", "f7efda": "f6f8fb", "bca29a": "9397a6", "ac8e8b": "9397a6", "a68684": "9397a6"}
STRAND = "985b3d c68050 d79759 c68050 985b3d c68050 a5663b 8e543b".split()
name = lambda a, y, x: "%02x%02x%02x" % tuple(a[y, x, :3])


def cloth(a, below=25):
    for y, x in zip(*np.where(on(a))):
        if y >= below and name(a, y, x) in SKIN: paint(a, x, y, SKIN[name(a, y, x)])


def hair(a, x0, y0, x1, y1):
    """the brown patch behind the elbow, inside the box: strands"""
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            if a[y, x, 3] and name(a, y, x) in HAIR: paint(a, x, y, STRAND[(x + y // 3) % 8])


def take(a, x0, y0, x1, y1):
    """cut a box out -> (its cells, where they were)"""
    p = a[y0:y1 + 1, x0:x1 + 1].copy(); a[y0:y1 + 1, x0:x1 + 1] = 0
    return p, x0, y0


def put(a, piece, dx, dy):
    p, x0, y0 = piece
    for y, x in zip(*np.where(on(p))): a[y0 + y + dy, x0 + x + dx] = p[y, x]


def steel(a, x0):
    """cells of cloth in the blade, right of column x0"""
    for y, x in zip(*np.where(on(a))):
        if x >= x0 and name(a, y, x) in STEEL: paint(a, x, y, STEEL[name(a, y, x)])


def shaft(a, columns, light):
    """two rows of red between two of outline. light(x): the row of the lighter red"""
    for x in columns:
        for d, c in ((-1, L), (0, "d85761"), (1, "992e41"), (2, L)): paint(a, x, light(x) + d, c)


FIST = [f"{L} a5663b ae6f43 ae6f43 ae6f43 a5663b {L}", f"{L} ae6f43 ae6f43 ae6f43 ae6f43 ae6f43 {L}", f"{L} a5663b ae6f43 ae6f43 ae6f43 a5663b {L}",
        f"{L} ae6f43 653a25 ae6f43 653a25 ae6f43 {L}", f"{L} 884e38 653a25 884e38 653a25 884e38 {L}", f". {L} 754232 754232 754232 {L} ."]


def fist(a, x, y, turned=False):
    """the rear fist, as large as the front one, with an outline. The wrist is above it, turned: below it"""
    rows = FIST
    if turned: rows = [f". {L} a5663b ae6f43 a5663b {L} .", *FIST[1:5], FIST[5].replace(f". {L}", f"{L} 754232").replace(f"{L} .", f"754232 {L}")]
    for i, row in enumerate(rows): paint(a, x, y + i, row)
    paint(a, x + 2, y - 1 if turned else y + 6, f"{L} {L} {L}")


a, at = read("coil"); H, W = a.shape[:2]                                     # ---- coil: the lance rises 5 rows in 12 columns
end = take(a, 87, 0, W - 1, 24); a[0:30, 84:] = 0; put(a, end, -3, 1)        # the blade 3 columns shorter
front = take(a, 67, 0, W - 1, 30); put(a, front, -2, 1)
butt = take(a, 0, 44, 11, 52); a[43:53, 12:17] = 0; put(a, butt, 5, -2)
hair(a, 25, 31, 31, 38); cloth(a)
shaft(a, [*range(11, 17), *range(24, 54), *range(60, 65)], lambda x: round(40 - (x - 25.5) * 0.407)); fist(a, 17, 40)
steel(a, 74)
write(ME, OUT, S, "rush-coil", a, [at[0] - 3, H - M.shape[0]], "coil, take 1, a shorter lance"); tip("rush-coil", a)

a, at = read("dash"); H, W = a.shape[:2]                                     # ---- dash: it rises 5 rows in 100 columns
end = take(a, 92, 25, W - 1, 40); a[25:41, 88:] = 0; put(a, end, -4, 0)
front = take(a, 71, 24, W - 1, 42); a[30:38, 66:71] = 0; put(a, front, -2, 0)
butt = take(a, 0, 34, 6, 40); a[34:41, 7:21] = 0; put(a, butt, 7, -1)
shaft(a, [*range(13, 21), *range(27, 60), *range(66, 69)], lambda x: 35 if x < 28 else 34 if x < 57 else 33)
hair(a, 28, 26, 37, 31); cloth(a); fist(a, 20, 33)
steel(a, 78)
write(ME, OUT, S, "rush-dash", a, [at[0] + 6, H - M.shape[0]], "dash, take 1, a shorter lance"); tip("rush-dash", a)

a, at = read("hit"); H, W = a.shape[:2]                                      # ---- hit: level
end = take(a, 98, 25, W - 1, 42); a[25:43, 91:] = 0; put(a, end, -7, 0)
front = take(a, 71, 25, W - 1, 42); put(a, front, -2, 0)
butt = take(a, 0, 32, 6, 36); a[32:37, 7:9] = 0; put(a, butt, 9, 0)
shaft(a, [*range(15, 21), *range(27, 61), *range(67, 70)], lambda x: 33)
for y in range(12, 16):                                                      # the closed hole in the hair
    for x in range(19, 26):
        if name(a, y, x) in (L, "5a282c"): paint(a, x, y, "8e543b" if name(a, y, x) == L else "985b3d")
hair(a, 27, 27, 33, 31); cloth(a); fist(a, 21, 31)
steel(a, 78)
write(ME, OUT, S, "rush-hit", a, [at[0], H - M.shape[0]], "hit, take 1, a shorter lance"); tip("rush-hit", a)

a, at = read("pull"); H, W = a.shape[:2]                                     # ---- pull: it falls 11 rows in 21 columns
butt = take(a, 0, 17, 7, 22); a[17:25, 8:10] = 0; put(a, butt, 3, 1)
hair(a, 18, 33, 25, 45); cloth(a)
shaft(a, [*range(8, 10), *range(17, 48), *range(54, 57)], lambda x: round(26 + (x - 18) * 0.527)); fist(a, 10, 22, turned=True)
steel(a, 67)
write(ME, OUT, S, "rush-pull", a, [at[0] - 3, H - M.shape[0]], "pull, take 1, a shorter lance"); tip("rush-pull", a)
