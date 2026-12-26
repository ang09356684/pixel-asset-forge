#!/usr/bin/env python3
"""frost_witch only: the read casting poses -> sprites/frost_witch-<pose>/ with one and the same ice gauntlet, and two hurt
poses made from the master alone (no request).

    $PY -I requests/frost_witch-fix_poses.py [--out DIR]     (from the workspace; replaces only the folders it wrote itself)

Hood, face, braids, belt, skirt, boots and the whole rear of the cloak are the master's, cell for cell. From the read
poses come only the front edge of the cloak and the dark opening behind the raised arm. The gauntlet is the master's own:
cast     its pixels moved 6 to the left and 9 up; the emitter is the palm (master cell 7,36)
release  its pixels moved 11 to the left and 10 up, on a piece of sleeve; hood 2, chest 1 to the left
raise    turned upright and cleaned by hand, in front of the chin, clear of the hood; same five ice colours
hurt*    the master sheared to the right row by row (hood most, skirt and boots not at all), gauntlet stays; the eyes go
         dark (light) or out (heavy); nothing reaches further back than the idle
Only colours that the master has are used. All coordinates below are the master's cells.
"""
import json, shutil, sys
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(sys.argv[sys.argv.index("--out") + 1]) if "--out" in sys.argv else Path("sprites")
OX, OY, W, H = 24, 10, 100, 92                     # the master's top left corner on the working canvas
master = np.array(Image.open("sprites/frost_witch/frost_witch.png").convert("RGBA"))
mrec = json.loads(Path("sprites/frost_witch/frost_witch.json").read_text())
MH, MW = master.shape[:2]
palette = np.array(sorted({tuple(c) for c in master[master[..., 3] > 0][:, :3].tolist()}))
INK = {"K": "101528", "n": "212a4d", "j": "2c3761", "i": "42508b", "h": "51639c", "1": "f0fbfd", "2": "c1e4f2", "3": "92c6e2",
       "4": "639cc8", "5": "3d6a9c", "w": "e0e2e2", "v": "b7b7b8", "u": "808086"}


def rgba(h):
    c = [int(h[i:i + 2], 16) for i in (0, 2, 4)]
    assert (palette == c).all(1).any(), h
    return (*c, 255)


def read(pose):
    p = Path(f"art/pixel/frost_witch-{pose}-g1/frost_witch-{pose}.png")
    rec = json.loads(p.with_suffix(".json").read_text())
    a, (mx, my) = np.array(Image.open(p).convert("RGBA")), rec["masterAt"]
    out = np.zeros((H, W, 4), np.uint8)
    out[OY - my:OY - my + a.shape[0], OX - mx:OX - mx + a.shape[1]] = a
    return out, rec


def draw(a, x0, y0, rows):
    for y, row in enumerate(rows):
        for x, c in enumerate(row):
            if c != ".":
                a[y0 + y + OY, x0 + x + OX] = rgba(INK[c]) if c != "_" else 0


def body(a, edge):
    """The master everywhere but in front of `edge(y)`; there the read pose without its arm (see the callers)."""
    for y in range(MH):
        for x in range(-OX, W - OX):
            if x >= edge(y):
                a[y + OY, x + OX] = master[y, x] if 0 <= x < MW else 0


def under_cuff(a):
    """What is left of the read cuff (white fur, right of the new one and below it) becomes the dark opening of the cloak."""
    a[OY + 32:OY + 35, OX + 13:OX + 21] = a[OY + 35, OX + 13:OX + 21]
    part = a[OY + 22:OY + 32, OX + 11:OX + 18]
    light = part[..., :3].astype(int)
    part[(light.min(-1) > 110) & (part[..., 3] > 0)] = rgba(INK["K"])


def wipe(a, rows):
    """rows: {y: x}: empties row y from the left up to and including column x."""
    for y, x in rows.items():
        a[y + OY, :x + OX + 1] = 0


CUFF = {31: 16, 32: 18, 33: 19, 34: 19, 35: 20, 36: 20, 37: 21, 38: 21, 39: 21, 40: 21}


def gauntlet(x, y):                                # gauntlet of the master with its fur cuff
    return 29 <= y <= 43 and x <= CUFF.get(y, 12)


RIM = [(15, 30), (16, 30), (17, 31), (18, 31), (19, 32), (20, 33), (20, 34), (21, 35), (21, 36)] + [(x, 41) for x in range(12, 22)]


def put_gauntlet(a, dx, dy):
    """The master's gauntlet, pixel for pixel, moved by dx, dy; RIM closes its outline where the master has cloak around it."""
    for x, y in RIM:
        a[y + dy + OY, x + dx + OX] = rgba(INK["K"])
    for y in range(29, 44):
        for x in range(22):
            if gauntlet(x, y) and master[y, x, 3]:
                a[y + dy + OY, x + dx + OX] = master[y, x]


HAND_UP = (".....K...K.........",                      # raise: x -2, y 14: the master's gauntlet turned upright (claws up, the
           "....K1K.K1K........",                      # single claw on the outer side, light still from the upper left) and
           "....K12KK12K..K....",                      # cleaned by hand; claws 2-3, forearm 9-10 cells wide like the master's
           "....K122K123KK1K...",
           ".K...K123K123K12K..",
           "K1KK.K122K122K12K..",
           "K112KK1223122312K..",
           ".K1123K122232223K..",
           "..K2211222233334K..",
           "...K43222333445K...",
           "....KK444444455K...",
           ".....KK55555555K...",
           ".....K111223345K...",
           "......K1122124445K.",
           "......Kw212144345K.",
           ".....Kwww2443344vK.",
           ".....Kvwwww3344wvvK",
           "......KvwwwwwwwwvvK",
           "......KuvvwwwwvvuuK",
           ".......KKuvvvvuuuK.",
           ".........KKKKKKKK..")
SLEEVE = ("hhhhhihh", "hhhihhhi", "hhihhihi", "hiihhiii", "iiijiiij", "jiijijji", "jjijjjjj", "jjnjjnjj", "KnjnnnjK", ".KKKnnnK", "....KKKK")


def raise_(a):
    body(a, lambda y: (20 if y < 20 else 21) if 18 <= y <= 43 else -OX)
    wipe(a, {y: 15 for y in range(12, 28)} | {y: 16 for y in range(28, 31)} | {y: 12 for y in range(31, 44)})
    low = read("cast")[0]                          # the dark opening of the cloak below the arm, free of the read cuff
    a[OY + 34:OY + 44, OX + 12:OX + 21] = low[OY + 34:OY + 44, OX + 12:OX + 21]
    for y in range(28, 35):                        # what is left of the read cuff becomes the dark inside of the sleeve
        a[y + OY, OX + 13:OX + 17], a[y + OY, OX + 17:OX + 19] = rgba(INK["K"]), rgba(INK["n"])
    draw(a, -2, 14, HAND_UP)


def cast(a):
    body(a, lambda y: (20 if y < 20 else 21) if 18 <= y <= 43 else -OX)
    wipe(a, {y: 10 for y in range(18, 34)} | {y: 12 for y in range(30, 44)})
    under_cuff(a)
    put_gauntlet(a, -6, -9)


def release(a):
    body(a, lambda y: (20 if y < 20 else 21) if 18 <= y <= 43 else -OX)
    wipe(a, {y: 10 for y in range(15, 34)} | {y: 12 for y in range(30, 44)})
    under_cuff(a)
    b = np.zeros_like(a)                           # the body leans into the push
    for y in range(-OY, H - OY):
        b[y + OY] = np.roll(a[y + OY], -(2 if y < 20 else 1 if y < 40 else 0), 0)
    a[:] = b
    draw(a, 8, 22, SLEEVE)
    put_gauntlet(a, -11, -10)


POSES = {"raise": (raise_, "the master's gauntlet turned upright, steps cleaned by hand; body from the master"),
         "cast": (cast, "the master's gauntlet, 6 left and 9 up; body from the master"),
         "release": (release, "the master's gauntlet, 11 left and 10 up; body from the master, hood 2 and chest 1 to the left")}


def steps(*rows):
    return lambda y: next((v for r, v in rows if y < r), 0)


def hurt(shift, eyes):
    a = np.zeros((H, W, 4), np.uint8)
    src = master.copy()
    for (x, y), h in eyes.items():
        src[y, x] = rgba(h)
    for y in range(MH):
        cells = [x for x in range(MW) if src[y, x, 3] and not gauntlet(x, y)]
        for x in cells:
            a[y + OY, x + shift(y) + OX] = src[y, x]
        if cells and y in CUFF:                    # the sleeve follows the cuff: no gap between them
            a[y + OY, cells[0] + OX:cells[0] + shift(y) + OX] = src[y, cells[0]]
    for y in range(MH):
        for x in range(MW):
            if src[y, x, 3] and gauntlet(x, y):
                a[y + OY, x + OX] = src[y, x]
    return a


EYES = ((26, 11), (30, 11), (31, 11))
HURT = {"hurt-light": (steps((20, 3), (28, 2), (38, 1)), {e: "3d6a9c" for e in EYES},
                       "sheared to the right (hood 3 in one piece, shoulders 1-2), eyes dark"),
        "hurt": (steps((20, 5), (24, 4), (30, 3), (37, 2), (46, 1)), {e: "212a4d" for e in EYES},
                 "sheared to the right (hood 5 in one piece, shoulders 2-4, waist 1), eyes out")}

for pose in [*POSES, *HURT]:
    if pose in POSES:
        a, rec = read(pose)
        fix, note = POSES[pose]
        fix(a)
    else:
        shift, eyes, note = HURT[pose]
        rec = {"schema": mrec.get("schema"), "tool": "requests/frost_witch-fix_poses.py", "kind": "pose", "name": f"frost_witch-{pose}"}
        a, note = hurt(shift, eyes), "made from the master: " + note
    on = a[..., 3] > 0
    near = np.abs(a[on][:, None, :3].astype(int) - palette[None]).sum(-1).argmin(1)
    a[on, :3] = palette[near]
    ys, xs = np.where(on)
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), max(ys.max() + 1, OY + MH)
    a = a[y0:y1, x0:x1]
    mx, my = int(OX - x0), int(OY - y0)
    rec.update(masterAt=[mx, my], anchor=[mrec["anchor"][0] + mx, mrec["anchor"][1] + my], size=[int(a.shape[1]), int(a.shape[0])],
               cells=int((a[..., 3] > 0).sum()), handFix={"script": "requests/frost_witch-fix_poses.py", "what": note})
    out = ROOT / f"frost_witch-{pose}"
    if out.exists() and "--out" not in sys.argv:
        if not (out / "made-by-fix_poses").exists():
            sys.exit(f"{out} exists and is not from this script")
        shutil.rmtree(out)
    out.mkdir(parents=True, exist_ok=True)
    (out / "made-by-fix_poses").write_text("requests/frost_witch-fix_poses.py\n")
    Image.fromarray(a, "RGBA").save(out / f"frost_witch-{pose}.png")
    (out / f"frost_witch-{pose}.json").write_text(json.dumps(rec, indent=1, ensure_ascii=False) + "\n")
    print(pose, rec["size"], "masterAt", rec["masterAt"], "anchor", rec["anchor"], "|", note)
