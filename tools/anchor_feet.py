#!/usr/bin/env python3
"""The anchor of a master midway between the outer edges of the two feet (the reader takes the rear foot only). No cell changes.

    $PY -I tools/anchor_feet.py <slug> [--rows 7] [--dry-run]      (from the workspace; safe to run again; again after every `build <slug> master --force`)

Writes sprites/<slug>/<slug>.json: anchor x; anchorFromFeet (what the reader said) and anchorNote, which make the tools keep it. The ground row stays.
--rows = how many rows from the bottom count as feet (a long hem or a tail down there: fewer). Not for a floating figure (03, section 9).
In a fix_master script: sys.path.insert(0, "tools"); from anchor_feet import anchor_feet; anchor_feet(rec, a)   (rec = the json, a = the RGBA array)
"""
import argparse, json
from pathlib import Path
import numpy as np
from PIL import Image


def anchor_feet(rec, a, rows=7):
    on = a[..., 3] > 0; bottom = int(np.where(on.any(1))[0].max()) + 1
    x = np.where(on[max(0, bottom - rows):bottom].any(0))[0]; mid = float((x[0] + x[-1] + 1) / 2)
    rec.setdefault("anchorFromFeet", rec["anchor"])
    rec["anchor"] = [mid, rec["anchorFromFeet"][1]]
    rec["anchorNote"] = "midway between the outer edges of the two feet (tools/anchor_feet.py); the reader takes the rear one"
    return mid


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("slug"); ap.add_argument("--rows", type=int, default=7); ap.add_argument("--dry-run", action="store_true")
    o = ap.parse_args()
    p = Path(f"sprites/{o.slug}/{o.slug}.json"); rec = json.loads(p.read_text()); a = np.array(Image.open(p.with_suffix(".png")).convert("RGBA"))
    was = rec["anchor"]; mid = anchor_feet(rec, a, o.rows)
    print(f"{o.slug}: anchor {was} -> {rec['anchor']} (reader: {rec['anchorFromFeet']}) | left {mid:g}, right {a.shape[1] - mid:g}{' | not written' if o.dry_run else ''}")
    if not o.dry_run:
        p.write_text(json.dumps(rec, indent=1, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main()
