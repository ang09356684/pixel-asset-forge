#!/usr/bin/env python3
"""summoner only: the feather above the head made short, so the master is 86 rows (95 ran past the top of the stage).

    $PY -I requests/summoner-fix_master.py      (from the workspace; safe to run again)

Reads the untouched read art/pixel/summoner-redraw-t1 and writes sprites/summoner/summoner.png and .json. Only cells of the
feather change; the 9 empty rows on top are cut off, so the anchor's y and every y of the master go up by 9 (requests/
summoner-lean.json is written in the new cells). Every colour is one of the master's.
"""
import json
from pathlib import Path
import numpy as np
from PIL import Image

CUT = 9
src, dst = Path("art/pixel/summoner-redraw-t1"), Path("sprites/summoner")
a = np.array(Image.open(src / "summoner.png").convert("RGBA"))
palette = {tuple(c) for c in a[a[..., 3] > 0].tolist()}
INK = {"O": "1e1318", "W": "faedd8", "w": "ffe4c8", "P": "a272be", "p": "966ab3", "m": "795da3", "d": "573e64", "D": "3a2b44"}

a[:13, :20] = 0                       # the free part of the old feather
a[13, 11:18] = 0
FEATHER = {  # row of the read master: (first column, cells); swept back to the left so that it stays long in 5 rows
    9: (6, "OOO"),
    10: (5, "OWwdOO"),
    11: (6, "OwWWPdOO"),
    12: (7, "OOdPWPpmdOO"),
    13: (10, "OODmpPdDD"),
}
for y, (x0, cells) in FEATHER.items():
    for x, ch in enumerate(cells, x0):
        colour = (*[int(INK[ch][i:i + 2], 16) for i in (0, 2, 4)], 255)
        assert colour in palette, ch
        a[y, x] = colour
assert not a[:CUT].any()
a = a[CUT:]
Image.fromarray(a, "RGBA").save(dst / "summoner.png")
rec = json.loads((src / "summoner.json").read_text())
rec["size"] = [a.shape[1], a.shape[0]]
rec["anchor"] = [rec["anchor"][0], rec["anchor"][1] - CUT]
rec["feet"]["row"] -= CUT
rec["cells"] = int((a[..., 3] > 0).sum())
rec["fixedBy"] = "requests/summoner-fix_master.py: feather shortened, 9 rows cut off the top"
(dst / "summoner.json").write_text(json.dumps(rec, indent=1) + "\n")
print(rec["size"], rec["anchor"])
