#!/usr/bin/env python3
"""ballista_engineer raise/aim/fire -> sprites/ballista_engineer-<pose>/. No request.

    $PY -I requests/ballista_engineer-fix_attack.py [folder instead of sprites]     (from the workspace)

Flow's reads hold the crossbow too far forward (the point 47 and 49 cells ahead of the feet: at 360 wide it would
touch a hellhound). The crossbow and the front hand are moved toward the body as one piece (raise 10, aim 12 cells:
37 ahead); the collar and everything above it stay in front of it. No column of the crossbow is cut.
aim and fire have no string (the effect draws it). fire = aim: the bolt's head is gone and the crossbow is 1 cell further back.
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image
sys.path.insert(0, str(Path(__file__).resolve().parent)); sys.dont_write_bytecode = True
from pose_copy import read, write

T = "requests/ballista_engineer-fix_attack.py"; OUT = sys.argv[1] if len(sys.argv) > 1 else "sprites"

def pull(src, dx, above, coat):
    """the crossbow (column 33 on, rows 18..52) dx cells left. Rows above `above` of the body stay in front; the coat
    (columns up to 35 from row `coat` down) is not part of it."""
    yy, xx = np.mgrid[:src.shape[0], :src.shape[1]]
    w = (xx >= 33) & (yy >= 18) & (yy <= 52) & ~((xx <= 35) & (yy >= coat)) & (src[..., 3] > 0)
    body = src.copy(); body[w] = 0
    moved = np.roll(np.where(w[..., None], src, 0).astype(np.uint8), -dx, 1)
    out = body.copy(); out[moved[..., 3] > 0] = moved[moved[..., 3] > 0]
    top = (yy < above) & (body[..., 3] > 0); out[top] = body[top]
    return out

aim, aat = read("ballista_engineer", "aim"); raise_, rat = read("ballista_engineer", "raise")
assert aat[0] == 0 and rat[0] == 0

# --- the drawn string off the aim: the effect (fx/effects/player/heavyBolt.ts) draws it, wound back in the charge and ringing
#     after the shot. The raise keeps it: no effect is on screen then.
STRING = [(45,26),(46,26),(44,27),(42,28),(40,29),(41,29),(38,33),(39,34),(39,35),(42,38),(43,39),(44,40),(45,41)]
def unstring(src):
    f = src.copy(); line = f[21, 48].copy()
    for x, y in STRING:                                     # over the stock the wood beside it, else nothing
        f[y, x] = f[y, x - 1] if 30 <= y <= 36 else 0
    def dark(c): return c[3] > 0 and (c[:3] == line[:3]).all()
    for y in range(25, 43):                                 # line cells left holding nothing
        for x in range(34, 48):
            if dark(f[y, x]) and not any(f[b, a][3] and not dark(f[b, a]) for a, b in ((x-1,y),(x+1,y),(x,y-1),(x,y+1))):
                f[y, x] = 0
    return f

# --- fire, drawn on the aim before it is moved
aim = unstring(aim)
f = aim.copy(); line = f[21, 48].copy()
f[28:39, 61:] = 0                                           # the head of the bolt
f[30:37, 61][f[30:37, 60][:, 3] > 0] = line                 # the end of the stock closed

write(T, OUT, "ballista_engineer", "raise", pull(raise_, 10, 34, 44), rat, "read picture, crossbow 10 cells back")
write(T, OUT, "ballista_engineer", "aim", pull(aim, 12, 30, 43), aat, "read picture, crossbow 12 cells back")
write(T, OUT, "ballista_engineer", "fire", pull(f, 13, 30, 43), aat, "the aim: no head, crossbow 1 cell further back")
