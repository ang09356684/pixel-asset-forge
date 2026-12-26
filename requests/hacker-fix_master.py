#!/usr/bin/env python3
"""hacker only: the aerial 3 rows shorter and the hair 1 row lower, so the master is 86 rows (89 ran past the top of the stage).

    $PY -I requests/hacker-fix_master.py      (from the workspace; safe to run again)

Reads the untouched read art/pixel/hacker-redraw-t1 and writes sprites/hacker/hacker.png and .json. Only cells above the
goggles change. The 3 empty rows on top are cut off, so the anchor's y and every y of the master go up by 3 (requests/
hacker-lean.json is written in the new cells).
"""
import json
from pathlib import Path
import numpy as np
from PIL import Image

CUT = 3
src, dst = Path("art/pixel/hacker-redraw-t1"), Path("sprites/hacker")
read = np.array(Image.open(src / "hacker.png").convert("RGBA")); a = read.copy()

# aerial: the knob (rows 0-2) goes 3 down and 1 right, onto the lower part of the rod
knob = read[0:3, 12:17].copy(); a[0:6, 12:17] = 0
a[3:6, 13:18][knob[..., 3] > 0] = knob[knob[..., 3] > 0]
# hair: row 5 goes, the rows above it come one down (the crown keeps its round top and outline)
a[1:6, 18:45] = read[0:5, 18:45]; a[0, 18:45] = 0

assert not a[:CUT].any()
a = a[CUT:]
Image.fromarray(a, "RGBA").save(dst / "hacker.png")
rec = json.loads((src / "hacker.json").read_text())
rec["size"] = [a.shape[1], a.shape[0]]
rec["anchor"] = [rec["anchor"][0], rec["anchor"][1] - CUT]
rec["feet"]["row"] -= CUT
rec["cells"] = int((a[..., 3] > 0).sum())
rec["fixedBy"] = "requests/hacker-fix_master.py: aerial and hair lowered, 3 rows cut off the top"
(dst / "hacker.json").write_text(json.dumps(rec, indent=1) + "\n")
print(rec["size"], rec["anchor"])
