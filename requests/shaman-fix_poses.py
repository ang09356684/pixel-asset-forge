#!/usr/bin/env python3
"""shaman only: the read casting poses -> sprites/shaman-<pose>/ with the arm and the staff at the master's length, and two
hurt poses made from the master alone (no request).

    $PY -I requests/shaman-fix_poses.py [--out DIR]     (from the workspace; replaces only the folders it wrote itself)

Body, skull and horns of the read poses are the master's, cell for cell; only the front arm and the staff are moved:
raise    the shaft below the fist 9 rows shorter
cast     the front arm 6 columns shorter (fist and staff go 6 to the right), the shaft below the fist 5 rows shorter
release  the front arm 6 columns shorter, the shaft above the fist 2 cells shorter, the rear arm put back to the
         master's; then the head leans 2 cells and the chest 1 to the left, arm and staff stay
hurt*    the master sheared to the right row by row (the horns most, the legs not at all), fist and staff stay; the eye
         narrows (light) or goes out (heavy); the tips of the mane stay within the idle's rear edge
Only colours that the master has are used. All coordinates below are the master's cells.
"""
import json, shutil, sys
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(sys.argv[sys.argv.index("--out") + 1]) if "--out" in sys.argv else Path("sprites")
OX, OY, W, H = 24, 14, 96, 92                      # the master's top left corner on the working canvas
master = np.array(Image.open("sprites/shaman/shaman.png").convert("RGBA"))
mrec = json.loads(Path("sprites/shaman/shaman.json").read_text())
palette = np.array(sorted({tuple(c) for c in master[master[..., 3] > 0][:, :3].tolist()}))


def rgba(h):
    c = [int(h[i:i + 2], 16) for i in (0, 2, 4)]
    assert (palette == c).all(1).any(), h
    return (*c, 255)


def canvas(a, mx, my):
    out = np.zeros((H, W, 4), np.uint8)
    out[OY - my:OY - my + a.shape[0], OX - mx:OX - mx + a.shape[1]] = a
    return out


def move(a, *pieces):
    """pieces: (inside(x, y), dx, dy). All are lifted first, then put down in this order; the last lies on top."""
    lifted = []
    for inside, dx, dy in pieces:
        cells = [(x, y, a[y + OY, x + OX].copy()) for y in range(-OY, H - OY) for x in range(-OX, W - OX) if a[y + OY, x + OX, 3] and inside(x, y)]
        for x, y, _ in cells:
            a[y + OY, x + OX] = 0
        lifted.append((cells, dx, dy))
    for cells, dx, dy in lifted:
        for x, y, c in cells:
            a[y + dy + OY, x + dx + OX] = c


def drop(a, inside):
    for y in range(-OY, H - OY):
        for x in range(-OX, W - OX):
            if inside(x, y):
                a[y + OY, x + OX] = 0


def shorter_arm(a, rows, gone, fist):
    """Take the columns `gone` out of the arm (rows y0..y1, columns right of the fist): what is left of them moves right."""
    y0, y1 = rows
    arm = lambda x, y: y0 <= y <= y1 and x < 28 and not fist(x, y)
    drop(a, lambda x, y: arm(x, y) and x in gone)
    cols = sorted({x for x in range(-OX, 28)} - set(gone))
    pieces = [((lambda c: lambda x, y: arm(x, y) and x == c)(c), sum(g > c for g in gone), 0) for c in cols if sum(g > c for g in gone)]
    move(a, *pieces, (fist, len(gone), 0))


def raise_(a):
    drop(a, lambda x, y: x <= 9 and 28 <= y <= 36)
    move(a, (lambda x, y: x <= 9 and y >= 37, 2, -9))


def cast(a):
    low = lambda x, y: x <= 14 and 32 <= y <= 53
    drop(a, lambda x, y: low(x, y) and 38 <= y <= 42)
    move(a, (lambda x, y: low(x, y) and y >= 43, -2, -5))
    shorter_arm(a, (22, 33), (10, 11, 12, 17, 18, 19), lambda x, y: (x <= 8 and y <= 31) or low(x, y))


def release(a):
    rear = slice(44, 58)
    a[OY + 27:OY + 54, OX + 44:OX + 58] = master[27:54, rear]
    drop(a, lambda x, y: y in (23, 24) and -3 <= x <= 3)
    move(a, (lambda x, y: x <= 1 and y <= 30 and (y <= 22 or x <= -4), 2, 2))
    low = lambda x, y: 7 <= x <= 20 and 32 <= y <= 45 and x <= y - 21 and x >= y - 27
    shorter_arm(a, (22, 33), (10, 11, 12, 17, 18, 19), lambda x, y: (x <= 8 and y <= 32) or low(x, y))
    front = lambda x, y: x <= 14 or (x <= 23 and 25 <= y <= 33) or (x <= 26 and 34 <= y <= 45 and x <= y - 15 and x >= y - 21)
    stay = [(x, y, a[y + OY, x + OX].copy()) for y in range(-OY, H - OY) for x in range(-OX, 28) if a[y + OY, x + OX, 3] and front(x, y)]
    for x, y, _ in stay:
        a[y + OY, x + OX] = 0
    b = np.zeros_like(a)                           # the body leans into the thrust; arm, fist and staff stay where they are
    for y in range(-OY, H - OY):
        dx = 2 if y < 25 else 1 if y < 40 else 0
        b[y + OY] = np.roll(a[y + OY], -dx, 0)
    for x, y, c in stay:
        b[y + OY, x + OX] = c
    a[:] = b


POSES = {"raise": (raise_, "lower shaft 9 rows shorter"), "cast": (cast, "arm 6 columns and lower shaft 5 rows shorter"),
         "release": (release, "arm 6 columns and upper shaft 2 cells shorter, rear arm from the master; head leans 2 and chest 1 to the left")}


def steps(*rows):
    return lambda y: next((v for r, v in rows if y < r), 0)


def staff(x, y):                                   # fist and staff of the master
    return x <= 10 or (y >= 36 and x <= 14 and not (y <= 42 and x == 14))


def hurt(shift, face, keep_dx=0):
    a = np.zeros((H, W, 4), np.uint8)
    src = master.copy()
    for (x, y), h in face.items():
        src[y, x] = rgba(h)
    for y in range(76):
        body = [x for x in range(58) if src[y, x, 3] and not staff(x, y)]
        for x in body:                             # the tips of the mane (columns 52+) go back 1 cell only and lie on top, so that
            back = min(shift(y), 1) if x >= 52 and 18 <= y <= 35 else shift(y)     # nothing reaches further back than the idle
            a[y + OY, x + back + OX] = src[y, x]                           # (column 57): the widest drawing places the feet
        if body and 36 <= y <= 42 and body[0] == 14:                       # the wrist follows the fist: no gap between them
            for k in range(keep_dx, shift(y)):
                a[y + OY, 14 + k + OX] = src[y, 14]
    for y in range(76):
        for x in range(58):
            if src[y, x, 3] and staff(x, y):
                a[y + OY, x + keep_dx + OX] = src[y, x]
    return a


HURT = {"hurt-light": (steps((8, 3), (24, 2), (38, 1)), {(32, 13): "1e1816", (33, 13): "427874"}, 0,
                       "sheared to the right (horns 3, head 2, chest 1), eye narrowed"),
        "hurt": (steps((6, 7), (13, 6), (20, 5), (26, 4), (32, 3), (38, 2), (50, 1)), {(32, 13): "1e1816", (33, 13): "1e1816"}, 1,
                 "sheared to the right (horns 7, head 5-6, chest 2-4), eye out")}

for pose in [*POSES, *HURT]:
    if pose in POSES:
        src = Path(f"art/pixel/shaman-{pose}-g1/shaman-{pose}.png")
        rec = json.loads(src.with_suffix(".json").read_text())
        a = canvas(np.array(Image.open(src).convert("RGBA")), *rec["masterAt"])
        fix, note = POSES[pose]
        fix(a)
    else:
        shift, face, dx, note = HURT[pose]
        rec = {"schema": mrec.get("schema"), "tool": "requests/shaman-fix_poses.py", "kind": "pose", "name": f"shaman-{pose}"}
        a, note = hurt(shift, face, dx), "made from the master: " + note
    on = a[..., 3] > 0
    near = np.abs(a[on][:, None, :3].astype(int) - palette[None]).sum(-1).argmin(1)
    a[on, :3] = palette[near]
    ys, xs = np.where(on)
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), max(ys.max() + 1, OY + 76)
    a = a[y0:y1, x0:x1]
    mx, my = int(OX - x0), int(OY - y0)
    rec.update(masterAt=[mx, my], anchor=[mrec["anchor"][0] + mx, mrec["anchor"][1] + my], size=[int(a.shape[1]), int(a.shape[0])],
               cells=int((a[..., 3] > 0).sum()), handFix={"script": "requests/shaman-fix_poses.py", "what": note})
    out = ROOT / f"shaman-{pose}"
    if out.exists():
        if not (out / "made-by-fix_poses").exists():
            sys.exit(f"{out} exists and is not from this script")
        shutil.rmtree(out)
    out.mkdir(parents=True)
    (out / "made-by-fix_poses").write_text("requests/shaman-fix_poses.py\n")
    Image.fromarray(a, "RGBA").save(out / f"shaman-{pose}.png")
    (out / f"shaman-{pose}.json").write_text(json.dumps(rec, indent=1, ensure_ascii=False) + "\n")
    print(pose, rec["size"], "masterAt", rec["masterAt"], "anchor", rec["anchor"], "|", note)
