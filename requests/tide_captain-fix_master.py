#!/usr/bin/env python3
"""tide_captain only: small repairs of the read master, no new request.

    $PY -I requests/tide_captain-fix_master.py      (from the workspace; safe to run again)

Reads the untouched read art/pixel/tide_captain-redraw-t1-c64 and writes sprites/tide_captain/tide_captain.png and .json.
1 the skin a step more blue-green, so that the face stands off the white hair; the mouth one step darker
2 the hair beside the face and the braid in clear plaits (they were a chequerboard of greys)
3 the barnacles: two low mounds without an opening on the hat, light on top, dark at the lower right, on one straight base line (every opening read as a letter A), one on the shoulder
4 the anchor midway between the outer edges of the two feet (the reader takes the rear foot only)
No cell is added to or taken from the outline: the silhouette is the one that was read.
"""
import json
from pathlib import Path
import numpy as np
from PIL import Image

src, dst = Path("art/pixel/tide_captain-redraw-t1-c64"), Path("sprites/tide_captain")
a = np.array(Image.open(src / "tide_captain.png").convert("RGBA")); before = a[..., 3].copy()
INK = {"S": "cfe5dd", "s": "a3c6c0", "q": "7ba39f", "b": "3c474c", "m": "557b79",      # skin light, shade, deep; brow; mouth
       "W": "eef3ef", "L": "c3cbcb", "M": "8f9696", "D": "575e62", "T": "38281e",      # hair light, main, shade, gap; tie
       "c": "fae9bc", "d": "c5ac87", "o": "38281e", "h": "403326", "H": "4c3827",      # barnacle, its shade, its opening; hat
       "k": "437c7f", "K": "335a5d", "j": "1d393f"}                                     # coat
ROWS = {  # row: [(first column, cells; a space leaves the cell as it was read)]
    2: [(27, "HHH")], 3: [(27, "hhhh")], 4: [(26, "hhhhhh")], 5: [(26, "hhhhccd")], 6: [(25, "cdhhccccd")], 7: [(25, "ccdhcccdd")],
    9: [(22, "MssssMM")], 10: [(22, "SSSSSSMWLM")], 11: [(21, "bbSSSbbsMWWLM")], 12: [(24, "S"), (29, "sMLWLM")],
    13: [(24, "SS"), (28, "sssMLWM")], 14: [(22, "SSSSSSSsssMLM")], 15: [(22, "SSsSSSSssDLWM")], 16: [(23, "SSSSSsqDLWWLD")],
    17: [(23, "SmmSSsqDMLWWM")], 18: [(24, "SSs"), (29, " DDMLWM")], 19: [(31, "WWMDD")],
    20: [(22, "c"), (30, "WWLMD")], 21: [(21, "ccd"), (26, "s"), (30, "WLMD")], 22: [(20, "ccdd"), (29, "WDDM")],
    23: [(22, "K"), (29, "WWL")], 24: [(28, "DWL")], 25: [(28, "WWM")], 26: [(28, "TT")], 27: [(28, "WL")], 28: [(27, "LWM")], 29: [(28, "WM")], 30: [(28, "M")],
}
for y, parts in ROWS.items():
    for x0, cells in parts:
        for x, ch in enumerate(cells, x0):
            if ch == " ": continue
            assert a[y, x, 3], (x, y)
            a[y, x] = (*[int(INK[ch][i:i + 2], 16) for i in (0, 2, 4)], 255)
assert (a[..., 3] == before).all()
Image.fromarray(a, "RGBA").save(dst / "tide_captain.png")
rec = json.loads((src / "tide_captain.json").read_text())
on = a[..., 3] > 0; x = np.where(on[on.shape[0] - 7:].any(0))[0]; mid = float((x[0] + x[-1] + 1) / 2)
rec["anchorFromFeet"] = rec["anchor"]; rec["anchor"] = [mid, rec["anchor"][1]]
rec["anchorNote"] = "set by requests/tide_captain-fix_master.py: midway between the two feet (the reader takes the rear one)"
rec["palette"] = sorted({"#%02x%02x%02x" % tuple(c[:3]) for c in a[on].tolist()}); rec["colours"] = len(rec["palette"])
rec["fixedBy"] = "requests/tide_captain-fix_master.py: skin tint, braid, barnacles, foot anchor"
(dst / "tide_captain.json").write_text(json.dumps(rec, indent=1) + "\n")
print(rec["size"], "anchor", rec["anchor"], "was", rec["anchorFromFeet"], "| left", mid, "right", a.shape[1] - mid, "| colours", rec["colours"])
