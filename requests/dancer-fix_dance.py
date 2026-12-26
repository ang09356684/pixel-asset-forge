#!/usr/bin/env python3
"""dancer: the poses of her dance, from the pictures that tools/pose_beside.py read -> sprites/dancer-dance-<pose>/. No request.

    $PY -I requests/dancer-fix_dance.py [folder instead of sprites]     (from the workspace; replaces only folders it wrote itself)

She travels forward while she dances: `STEP` columns, so that the open skirt and the ponytail fit on the stage behind her (26 columns);
into the turn she hops: `HOP` rows off the ground, so that the standing foot does not slide.
knee       the second pink bow (rear wrist) is taken away, the ankles get the shoes' brown instead of skin
knee-up    the same, everything above the belt one row higher: she stretches before she turns
turn       the raised arm is the one of `knee`: as read, the hand touched the comb and looked like something worn on the head
turn-left  the same drawing seen from the other side; the flower sits on the other side of her head, so it is not seen
back       seen from behind; the raised arm is the one of `knee` too (as read, only a hand stood on the hair); the stretched sleeve two columns shorter, so that the arm is as long as in `turn`
back-left  the same drawing seen from the other side
throw      as it was read; its front foot stands near the foot she turned on
hold       the same, the body one row lower: the weight sinks into the front knee
dip        `raise`, which she already has, three rows lower in the knees: before the knee goes up; dip-back is the same on the way home
"""
import json, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent)); sys.dont_write_bytecode = True
import numpy as np
from PIL import Image
from pose_copy import LINE, beside, on, write

ME, S, OUT = "requests/dancer-fix_dance.py", "dancer", sys.argv[1] if len(sys.argv) > 1 else "sprites"
STEP = {"dip": 2, "knee": 4, "knee-up": 4, "turn-left": 7, "back-left": 9, "back": 9, "turn": 9, "throw": 2, "hold": 2, "dip-back": 1}
HOP = {"turn-left": 2, "back-left": 2}
M = np.array(Image.open(f"sprites/{S}/{S}.png").convert("RGBA")); OWN = np.unique(M[M[..., 3] > 0][:, :3], axis=0).astype(int)
FEET = json.loads(Path(f"sprites/{S}/{S}.json").read_text())["anchor"][0]


def magenta(c): return (c[..., 0] - c[..., 1] > 85) & (c[..., 2] - c[..., 1] > 60)      # the light of the front panel: it stays one, not a lilac


def read(pose):
    d = Path(f"art/pixel/{S}-{pose}-b1"); a = np.array(Image.open(d / f"{S}-{pose}.png").convert("RGBA")); a[a[..., 3] < 128] = 0
    for y, x in zip(*np.where(on(a))):                      # the package lets only the master's own colours through
        c = a[y, x, :3].astype(int); a[y, x, :3] = OWN[(((OWN - c) ** 2).sum(1) + 9999 * (magenta(c) & ~magenta(OWN))).argmin()]
    return a, json.loads((d / f"{S}-{pose}.json").read_text())["masterAt"]


def paint(a, x, y, colours):
    """cells of a row from x on; '-' is empty, '.' stays"""
    for i, c in enumerate(colours.split()):
        if c != ".": a[y, x + i] = 0 if c == "-" else (*bytes.fromhex(c), 255)


def out(pose, a, at, note):
    hop = HOP.get(pose, 0); n = f"{S}-dance-{pose}"
    write(ME, OUT, S, f"dance-{pose}", a, [at[0] - STEP[pose], at[1]], f"{note}; {STEP[pose]} columns forward" + (f", {hop} rows off the ground" if hop else ""))
    if hop:                                                # write() wants the soles on the ground; the lift is only in the place, not in the picture
        p = Path(OUT) / n / f"{n}.json"; r = json.loads(p.read_text()); r["masterAt"][1] += hop; r["anchor"][1] += hop; p.write_text(json.dumps(r, indent=1) + "\n")


L, D, B, T, G = "1e130f", "422020", "613429", "884b38", "e3a858"      # outline, the shoes' dark, middle, light, the gold straps

a, at = read("knee")
for y, row in {19: "- - - - - - . . . .", 20: "- - - - - - 1e130f . . .", 21: "- - - - - - - 1e130f . .", 22: "- - - - - - 1e130f a374a7 . .", 23: "- - - - - - 1e130f a374a7 . .",
               24: "- - - - - - - 1e130f . .", 25: "- - - - - - - 1e130f 1e130f .", 26: "- - . . . . . . . ."}.items(): paint(a, 0, y, row)
for y, row in {61: f"{B} {T}", 62: f"{G} {G}", 63: f"{B} {B}", 64: f"{D} {B}", 65: f"{D} {B}"}.items(): paint(a, 41, y, row)
paint(a, 26, 77, f"{D} {B} {B}"); paint(a, 27, 78, f"{G} {G} {T}")
out("knee", a, at, "knee, take 1")
# her raised arm, row: first and last column of hand, wrist and sleeve; it ends at the ribbon on her shoulder
ARM = {9: (8, 8), 10: (8, 9), 11: (7, 9), 12: (7, 8), 13: (6, 10), 14: (6, 9), 15: (6, 8), 16: (6, 8), 17: (6, 8), 18: (7, 9), 19: (7, 10), 20: (8, 12), 21: (8, 12), 22: (7, 13),
       23: (7, 13), 24: (8, 14), 25: (9, 16), 26: (10, 17), 27: (11, 17), 28: (13, 17), 29: (15, 17)}
KNEE = a.copy()


def raised_arm(a, dx, dy, end):
    """lays it on `a`, in front of the hair, with its own outline; nothing at or right of column `end` changes"""
    arm = np.zeros(a.shape[:2], bool)
    for y, (x0, x1) in ARM.items():
        for x in range(x0, x1 + 1):
            if x + dx < end: a[y + dy, x + dx] = KNEE[y, x]; arm[y + dy, x + dx] = True
    ring = beside(arm) & ~arm; ring[:, end:] = False; a[ring] = LINE


BELT = 46; up = np.zeros((a.shape[0] + 1, *a.shape[1:]), a.dtype); up[1:] = a; up[:BELT] = a[:BELT]; up[BELT] = a[BELT - 1]
out("knee-up", up, [at[0], at[1] + 1], "knee, take 1, the upper body one row higher")

a, at = read("turn"); tail, _ = read("back")                            # her hair where the old arm was: the tail of `back`, two columns further right
for y in range(1, 26):
    for x in range(13 if y > 12 else 9, 23):
        if y < 8 or x < (21 if y < 10 else 20 if y < 14 else 21 if y < 21 else 23): a[y, x] = tail[y, x - 2] if 12 < y < 18 else (*bytes.fromhex("422020"), 255) if y > 17 else 0
for y, row in {1: "- - -", 2: "- - - -", 3: "- - - - L", 4: "- - - L h", 5: "- - - L h", 6: "- - - L h", 7: "- - - L h", 8: "- - L h h", 9: "- L h h", 10: "L h", 11: "L h", 12: "h"}.items():
    paint(a, 19, y, row.replace("L", L).replace("h", B))
paint(a, 13, 12, " ".join([L] * 5 + [B]))
raised_arm(a, 5, -4, 23)
out("turn", a, at, "turn, take 1, with the raised arm of knee")
b = a.copy(); hair = ["613429", "4f2a23", "613429", "764132"]
for y in range(9, 15):
    for x in range(26, 31):
        r, g, bl = (int(v) for v in b[y, x, :3])
        if on(b)[y, x] and (bl > g + 25 or (r > 200 and g > 140)): paint(b, x, y, hair[(x + 2 * y) % 4])


def mirrored(a, at): return a[:, ::-1], [a.shape[1] - 1 - (at[0] + FEET) - FEET, at[1]]      # about the feet's middle column


out("turn-left", *mirrored(b, at), "turn, take 1, mirrored, without the flower")

a, at = read("back")
arm = a[25:36, 48:].copy(); a[25:32, 46:] = 0; a[32:36, 50:] = 0                              # the ribbon's loose end below the sleeve stays
for y in range(arm.shape[0]):
    for x in np.where(arm[y, :, 3] > 0)[0]:
        if y < 7 or x >= 2: a[25 + y, 46 + x] = arm[y, x]
a[1:12, 9:17] = 0; a[12, 9:14] = 0; a[10:14, 4:7] = 0; raised_arm(a, 1, -4, 19)
paint(a, 35, 64, B)                                                    # a lilac cell on the lifted shoe
out("back", a, at, "back, take 1, the stretched sleeve 2 columns shorter")
out("back-left", *mirrored(a, at), "back, take 1, mirrored")

a, at = read("throw")
out("throw", a, at, "throw, take 1")
LOW = 66; b = np.zeros_like(a); b[1:LOW + 1] = a[:LOW]; b[LOW + 1:] = a[LOW + 1:]
out("hold", b, at, "throw, take 1, the body one row lower")

d = json.loads(Path(f"sprites/{S}-raise/{S}-raise.json").read_text()); r = np.array(Image.open(f"sprites/{S}-raise/{S}-raise.png").convert("RGBA")); r[r[..., 3] < 128] = 0
b = np.zeros_like(r); b[50:] = r[50:]; b[3:50] = r[:47]
out("dip", b, d["masterAt"], "raise, the body three rows lower")
out("dip-back", b, d["masterAt"], "raise, the body three rows lower")
