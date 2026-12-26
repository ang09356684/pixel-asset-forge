#!/usr/bin/env python3
"""Make the body taller or a hat shorter by whole rows, without a new picture: some rows are taken out, others are there twice. No cell is painted.

    $PY -I tools/move_rows.py <slug> --drop 3,6,12 --double 67,73,78 --out <new folder>      (from the workspace)

Rows are those of the MASTER (0 = its top row). Both lists are equally long, so the height and the anchor stay. Only rows without face and hands: hat,
feathers, hem, legs, boots. It reads the untouched reads (art/pixel/: the master and every pose with a take in the spec) and writes <out>/<slug>*/; it
never writes sprites/ by itself. For every touched row it says in how many cells a pose differs from the master there: more than a few = an arm or a
weapon is in that row, take another one. In a fix script (`requests/<slug>-fix_master.py`, after its other repairs):

    sys.path.insert(0, "tools"); from move_rows import move_rows
    a = move_rows(a, drop=(3, 6, 12), double=(67, 73, 78))            # a pose picture: top=masterAt[1]

Content between a dropped and a doubled row moves: measure emitters, tips and the rows of lean_back again. Done on shadowmancer (a face too low, 03 2.4).
"""
import argparse, json, sys
from pathlib import Path
import numpy as np
from PIL import Image


def move_rows(a, drop, double, top=0):
    """a: RGBA array; drop, double: rows of the master; top: where the master's row 0 is in `a` (masterAt[1] of a pose)"""
    gone, twice = {r + top for r in drop}, {r + top for r in double}
    assert len(gone) == len(twice) == len(drop) == len(double) and not gone & twice, "give equally many different rows to drop and to double"
    assert all(0 <= r < a.shape[0] for r in gone | twice), ("a row is outside the picture", sorted(gone | twice), a.shape[0])
    return a[[r for y in range(a.shape[0]) if y not in gone for r in ([y, y] if y in twice else [y])]]


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("slug"); ap.add_argument("--drop", required=True); ap.add_argument("--double", required=True); ap.add_argument("--out", required=True, type=Path)
    o = ap.parse_args()
    drop, double = ([int(v) for v in s.split(",")] for s in (o.drop, o.double))
    spec = json.loads(Path(f"specs/{o.slug}.json").read_text())
    mas = spec["master"]; read = Path(mas.get("read", f"art/pixel/{o.slug}-redraw-t{mas.get('take')}"))
    now = json.loads(Path(f"sprites/{o.slug}/{o.slug}.json").read_text())                  # the anchor as it is now (set by hand or not)
    def load(p):
        a = np.array(Image.open(p).convert("RGBA")); a[a[..., 3] < 128] = 0
        return a
    master = load(read / f"{o.slug}.png")
    pictures = [(o.slug, read / f"{o.slug}.png", read / f"{o.slug}.json", [0, 0])]
    for name, p in spec.get("poses", {}).items():
        if "take" in p:
            n = p.get("readName", f"{o.slug}-{name}"); d = Path(f"art/pixel/{n}-g{p['take']}")
            if (d / f"{n}.png").is_file():
                pictures.append((f"{o.slug}-{name}", d / f"{n}.png", d / f"{n}.json", json.loads((d / f"{n}.json").read_text())["masterAt"]))
    for name, png, rec_file, at in pictures:
        a = load(png); rec = json.loads(rec_file.read_text())
        if name != o.slug:
            differ = []
            for r in sorted(drop + double):
                row = np.zeros_like(master[r]); x0 = max(0, at[0]); part = a[r + at[1], x0:at[0] + master.shape[1]]; row[x0 - at[0]:x0 - at[0] + len(part)] = part
                differ.append(f"{r}:{int(((row[..., 3] > 0) != (master[r, :, 3] > 0)).sum())}")
            print(f"{name:24} cells that differ from the master in the touched rows  {' '.join(differ)}")
            rec["anchor"] = [now["anchor"][0] + at[0], now["anchor"][1] + at[1]]
        else:
            rec.update({k: now[k] for k in ("anchor", "anchorFromFeet", "anchorNote") if k in now})
        out = move_rows(a, drop, double, top=at[1])
        d = o.out / name
        if d.exists():
            sys.exit(f"{d} exists: give a new folder")
        d.mkdir(parents=True)
        Image.fromarray(out, "RGBA").save(d / f"{name}.png")
        rec["cells"] = int((out[..., 3] > 0).sum()); rec["movedRows"] = {"drop": drop, "double": double}
        (d / f"{name}.json").write_text(json.dumps(rec, indent=1, ensure_ascii=False) + "\n")
        print(f"  -> {d}")


if __name__ == "__main__":
    main()
