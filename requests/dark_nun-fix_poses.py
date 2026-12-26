#!/usr/bin/env python3
"""dark_nun only: the read casting poses -> sprites/dark_nun-<pose>/ with the cross at the master's length, and two hurt
poses made from the master alone.

    $PY -I requests/dark_nun-fix_poses.py        (from the workspace; replaces only the folders it wrote itself)

raise    two rows of the handle taken out: the cross and its bar go (0,+2)
cast     two rows of the handle taken out: the cross and its bar go (+1,+2)
release  the cross goes (+2,+1) toward the fist, then everything above row 37 leans 2 cells to the left, rows 37-46 one
hurt*    the master, its body sheared to the right row by row (the halo most, the hem not at all), eyes squeezed shut,
         mouth clenched (light) or open (heavy); the cross stays in the fist
Only colours that the master has are used.
"""
import json, shutil, sys
from pathlib import Path
import numpy as np
from PIL import Image

master = np.array(Image.open("sprites/dark_nun/dark_nun.png").convert("RGBA"))
mrec = json.loads(Path("sprites/dark_nun/dark_nun.json").read_text())
palette = {tuple(c) for c in master[master[..., 3] > 0][:, :3].tolist()}


def rgba(h):
    c = tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))
    assert c in palette, h
    return (*c, 255)


def move_piece(a, inside, dx, dy):
    """Take the cells for which inside(x, y) holds and put them down dx, dy further on, over what is there."""
    cells = [(x, y, a[y, x].copy()) for y in range(a.shape[0]) for x in range(a.shape[1]) if a[y, x, 3] and inside(x, y)]
    for x, y, _ in cells:
        a[y, x] = 0
    for x, y, c in cells:
        a[y + dy, x + dx] = c


def shear(a, shift, keep=lambda x, y: False, keep_dx=0):
    """Every row moves shift(y) cells to the right; the cells of keep() move keep_dx instead and lie on top."""
    out = np.zeros_like(a)
    kept = []
    for y in range(a.shape[0]):
        for x in range(a.shape[1]):
            if a[y, x, 3]:
                if keep(x, y):
                    kept.append((x + keep_dx, y, a[y, x]))
                else:
                    out[y, x + shift(y)] = a[y, x]
    for x, y, c in kept:
        out[y, x] = c
    return out


def steps(*rows):
    """steps((7, 3), (21, 2)): 3 cells above row 7, 2 above row 21, else 0."""
    return lambda y: next((v for r, v in rows if y < r), 0)


def fist_and_cross(x, y):
    return (21 <= y < 36 and x <= 13) or (36 <= y <= 47 and x <= 11 - (y == 37) - (y >= 41) - (y >= 46))


EYES = {(20, 15): "381018", (21, 15): "aa7772", (21, 16): "381018", (20, 17): "754448",             # squeezed shut: > <
        (24, 15): "aa7772", (25, 15): "381018", (26, 15): "381018", (24, 16): "381018", (25, 16): "ca9992",
        (25, 17): "754448", (26, 17): "754448"}
FACE = {"hurt-light": EYES | {(22, 19): "381018", (23, 19): "381018", (24, 20): "754448", (23, 18): "ca9992"},
        "hurt": EYES | {(22, 18): "381018", (23, 18): "381018", (22, 19): "661c25", (23, 19): "381018", (22, 20): "754448"}}
NOTE = {"raise": "cross 26 -> 24 cells", "cast": "cross 26 -> 24 cells",
        "release": "cross 27 -> 24 cells; head and upper body lean 2 cells to the left",
        "hurt-light": "made from the master: sheared to the right (halo 3, head 2, chest 1), eyes shut, mouth clenched",
        "hurt": "made from the master: sheared to the right (halo 7, head 5-6, chest 2-4), eyes shut, mouth open"}

for pose in NOTE:
    if pose.startswith("hurt"):
        rec = {"schema": mrec.get("schema"), "tool": "requests/dark_nun-fix_poses.py", "kind": "pose", "name": f"dark_nun-{pose}",
               "masterAt": [0, 0], "anchor": mrec["anchor"]}
        before = master.copy()
        a = before.copy()
        for (x, y), h in FACE[pose].items():
            a[y, x] = rgba(h)
        if pose == "hurt-light":
            a = shear(a, steps((7, 3), (21, 2), (35, 1)), fist_and_cross)
        else:
            a = shear(a, steps((6, 7), (12, 6), (23, 5), (27, 4), (31, 3), (37, 2), (48, 1)), fist_and_cross, 1)
    else:
        src = Path(f"art/pixel/dark_nun-{pose}-g1/dark_nun-{pose}.png")
        rec = json.loads(src.with_suffix(".json").read_text())
        before = np.array(Image.open(src).convert("RGBA"))
        a = before.copy()
        if pose == "raise":
            move_piece(a, lambda x, y: x <= 13 and y <= 11, 0, 2)
        elif pose == "cast":
            move_piece(a, lambda x, y: x <= 12 and y <= 18, 1, 2)
        else:
            move_piece(a, lambda x, y: x <= 11 and 15 <= y <= 29, 2, 1)
            a = shear(np.pad(a, ((0, 0), (2, 0), (0, 0))), lambda y: -2 if y < 37 else -1 if y < 47 else 0)
            rec["masterAt"] = [rec["masterAt"][0] + 2, rec["masterAt"][1]]
            rec["anchor"] = [rec["anchor"][0] + 2, rec["anchor"][1]]
    used = np.argwhere(a[..., 3] > 0)
    (y0, x0), (y1, x1) = used.min(0), used.max(0) + 1
    y1 = max(y1, int(rec["anchor"][1]))
    a = a[y0:y1, x0:x1]
    rec["masterAt"] = [int(rec["masterAt"][0] - x0), int(rec["masterAt"][1] - y0)]
    rec["anchor"] = [float(rec["anchor"][0] - x0), int(rec["anchor"][1] - y0)]
    rec["size"] = [int(a.shape[1]), int(a.shape[0])]
    rec["cells"] = int((a[..., 3] > 0).sum())
    rec["handFix"] = {"script": "requests/dark_nun-fix_poses.py", "what": NOTE[pose]}
    assert {tuple(c) for c in a[a[..., 3] > 0][:, :3].tolist()} <= palette, pose

    out = Path(f"sprites/dark_nun-{pose}")
    if out.exists():
        if not (out / "made-by-fix_poses").exists():
            sys.exit(f"{out} exists and is not from this script")
        shutil.rmtree(out)
    out.mkdir(parents=True)
    (out / "made-by-fix_poses").write_text("requests/dark_nun-fix_poses.py\n")
    Image.fromarray(a, "RGBA").save(out / f"dark_nun-{pose}.png")
    (out / f"dark_nun-{pose}.json").write_text(json.dumps(rec, indent=1, ensure_ascii=False) + "\n")
    print(pose, rec["size"], "masterAt", rec["masterAt"], "anchor", rec["anchor"], "|", NOTE[pose])
