#!/usr/bin/env python3
"""samurai: the poses of his drawing cut, from the pictures that tools/pose_beside.py read -> sprites/samurai-iai-<pose>/. No request.

    $PY -I requests/samurai-fix_attack.py [folder instead of sprites]     (from the workspace; replaces only folders it wrote itself)

How far forward each pose stands is `stand.x` in the spec (the stage ends 30 columns behind the stance).
grip   as read, in the master's colours
cut    the end of the handle, seen behind the fist, 4 columns shorter: read 17 long, on the master it is 13; the hand at the sheath lighter
behind the picture `sheathe` on the body of grip: the sash in its cream again, the line of the old sleeve in the trousers gone, the blade drawn
       anew and steeper, the handle in one line with it (read, its tip was 48 columns behind the stance: off the stage by 18, now 30)
half   no picture: the body and the sleeve of grip, the front hand and the open sheath of `behind`, the rear hand with the handle and the
       guard 8 columns forward and 4 rows up, a bare forearm behind it and the blade between the guard and the sheath
home   grip once more, the sword back in the sheath
behind, half and home stand FORWARD columns further on than grip: after the cut the front foot stays where it is and the rear one comes up to it
"""
import json, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent)); sys.dont_write_bytecode = True
import numpy as np
from PIL import Image
from pose_copy import on, write

FORWARD = 7
ME, S, OUT = "requests/samurai-fix_attack.py", "samurai", sys.argv[1] if len(sys.argv) > 1 else "sprites"
M = np.array(Image.open(f"sprites/{S}/{S}.png").convert("RGBA")); OWN = np.unique(M[M[..., 3] > 0][:, :3], axis=0).astype(int)


def read(pose, folder="b1"):
    d = Path(f"art/pixel/{S}-{pose}-{folder}"); a = np.array(Image.open(d / f"{S}-{pose}.png").convert("RGBA")); a[a[..., 3] < 128] = 0
    for y, x in zip(*np.where(on(a))): a[y, x, :3] = OWN[((OWN - a[y, x, :3].astype(int)) ** 2).sum(1).argmin()]      # the master's own colours only
    return a, json.loads((d / f"{S}-{pose}.json").read_text())["masterAt"]


g, gat = a, at = read("grip"); write(ME, OUT, S, "iai-grip", a, at, "grip, take 1, the master's colours")


def paint(a, x, y, colours):
    """cells of a row from x on; '-' is empty, '.' stays"""
    for i, c in enumerate(colours.split()):
        if c != ".": a[y, x + i] = 0 if c == "-" else (*bytes.fromhex(c), 255)


a, at = read("cut"); L = "1e130f"
end = {y: ["%02x%02x%02x" % tuple(a[y, x, :3]) for x in (59, 60, 61)] for y in (39, 40)}      # the golden end
for y, row in {37: ["-", L, *end[39]], 38: ["-", "-", "-", L, *end[40]], 39: ["-", "-", "-", "-", "-", L, L, L], 40: ["-"] * 6, 41: ["-"] * 4}.items():
    paint(a, {37: 61, 38: 59}.get(y, 58), y, " ".join(row))
paint(a, 38, 41, "773e4a"); paint(a, 38, 42, "eee6c6")                      # a blue and a pink cell in the sash
paint(a, 48, 40, "dc9372 fdd7ad fdd7ad"); paint(a, 47, 41, "d3896c"); paint(a, 50, 42, "dc9372")
paint(a, 47, 43, "d3896c fdd7ad fdd7ad d3896c fdd7ad"); paint(a, 48, 44, "d3896c dc9372 dc9372 d3896c")                      # the hand at the sheath
write(ME, OUT, S, "iai-cut", a, at, "cut, take 1, the end of the handle 4 columns shorter, the hand at the sheath lighter")
x = np.where(on(a).any(0))[0][-1] - np.where(on(a).any(0))[0][0]; b = a[np.where(on(a).any(1))[0][0]:]; ys = np.where(on(b)[:, -1])[0]; print(f"  tip of cut: [{x}, {(ys[0] + ys[-1]) // 2}]")

a, at = read("sheathe", "g1"); C, D = "eee6c6", "b7a885"
paint(a, 51, 38, "b4a9b6 b4a9b6 d7cbcc d7cbcc b4a9b6 b4a9b6"); paint(a, 51, 39, f"{D} {C} {C} {C} {C} {C} {D}")
paint(a, 50, 40, f"{D} {C} {C} {C} {C} {D} {C} {D}"); paint(a, 50, 41, f"{D} {D} {C} {C} {D} {C} {C} {D}"); paint(a, 55, 42, f"{C} {D}"); paint(a, 56, 43, D)
for y in range(42, 74):                                                      # the blade as read, away
    a[y, :{42: 20, 43: 21, 44: 21, 45: 20, 46: 19}.get(y, 18 if y < 68 else 9)] = 0
paint(a, 17, 41, f"- {L}"); blade = np.zeros_like(a)
for y in range(41, 72):                                                      # one even bow: the steps get longer from the guard to the tip
    d = y - 41; w = "5a687f f5f1e7 d7cbcc 5a687f".split()
    w = w if y < 65 else w[:3] if y < 68 else w[:2] if y < 70 else w[:1] if y < 71 else []
    x = round(17.4 - 0.37 * d + 0.0065 * d * d); paint(blade, x - 1, y, " ".join([L, *w, L] if w else ["-", L]))
blade[on(a)] = 0; a[on(blade)] = blade[on(blade)]
for y, x, row in ((28, 28, "- -"), (29, 27, "- - -"), (30, 27, "- - -"), (31, 26, f"- - - {L}"), (32, 25, f"- - - {L}"), (33, 22, " ".join([L] * 7))):
    paint(a, x, y, row)                                                      # the handle as read (it pointed 45 degrees up, the blade 75 down), away
G, W, B = "d9a547 f2cc6a d49d42", "f5f1e7 986e41 d7cbcc", "986e41 eee6c6 986e41"
for y, x, row in ((28, 24, f"{L} {L} {L}"), (29, 23, f"{L} {G} {L}"), (30, 23, f"{L} {G} {L}"), (31, 22, f"{L} {W} {L}"), (32, 22, f"{L} {B} {L}"), (33, 21, f"{L} {W} {L}")):
    paint(a, x, y, row)                                                      # in one line with the blade
for x, y in ((58, 44), (57, 45), (48, 46), (56, 46), (49, 47), (55, 47), (50, 48), (54, 48), (51, 49), (52, 49), (53, 49)): a[y, x] = a[y - 1, x]
cut = np.where(on(a).any(0))[0][0]
write(ME, OUT, S, "iai-behind", a[:, cut:], [at[0] - cut - FORWARD, at[1]], "sheathe, take 1, the cream sash, no line of the old sleeve, a steeper blade")

dx = at[0] - gat[0]; assert at[1] == gat[1]
h = np.zeros((g.shape[0], g.shape[1] + 8, 4), np.uint8); h[:, :g.shape[1]] = g
hand = np.zeros_like(h)                                                      # the rear hand, the handle and the guard of grip
for y, x0, x1 in ((31, 48, 64), (32, 47, 64), (33, 46, 64), (34, 45, 64), (35, 44, 62), (36, 44, 59), (37, 44, 56), (38, 44, 53), (39, 49, 52), (40, 49, 52), (41, 50, 51)):
    hand[y, x0:x1 + 1] = h[y, x0:x1 + 1]
h[31:43, 43:] = 0; h[31:43, 43:a.shape[1] - dx] = a[31:43, 43 + dx:]                      # the front hand and the open sheath
for x in range(52, 59):                                                      # the blade
    c = 38 - (x - 51) // 2
    for y, k in ((c - 2, L), (c - 1, "f5f1e7"), (c, "d7cbcc"), (c + 1, "849bb5"), (c + 2, L)): paint(h, x, y, k)
for x in range(43, 52):                                                      # the forearm
    for y, k in zip(range(35, 40), ("802a28", "fdd7ad", "fdd7ad", "d3896c", "802a28")): paint(h, x, y - (x - 43) // 2, k)
for y, x in zip(*np.where(on(hand))): h[y - 4, x + 8] = hand[y, x]
paint(h, 52, 35, L)
write(ME, OUT, S, "iai-half", h, [gat[0] - FORWARD, gat[1]], "grip with the sword half in the sheath")
write(ME, OUT, S, "iai-home", g, [gat[0] - FORWARD, gat[1]], "grip, further forward")
