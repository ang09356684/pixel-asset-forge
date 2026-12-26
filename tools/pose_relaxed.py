#!/usr/bin/env python3
"""`pixel_look.py pose` for a whole-body pose (a flinch, a lean): the same reading, two things relaxed.

    $PY tools/pose_relaxed.py --image <take> --request <ask-pose dir> --name archer-hurt --output-dir <new> [--min-share 0.45]

Why: forge's `pose` is made for one change (a weapon, an arm). It refuses a picture in which fewer than 60 percent of
the master's cells come back equal, and a body that leans back moves far more than that (a hurt pose came back 55
percent equal, with the legs, cloak and bow on the lattice). It also crashes computing `masterKeptShare` when the pose
is lower than the master (the head drops: the master's top row lies above the pose's crop). This wrapper lowers the
threshold (`--min-share`, default 0.45) and computes the kept share on a padded canvas. Everything else is forge's own
code (imported, not edited): the lattice fit, the changed-part rule, the key cleaning, the palette and the outline.

`--take groups` (12/22): forge only takes the new part outside the silhouette and the differing cells that TOUCH it. When
an arm moves from the hip to shoulder height, the place it left does not touch the place it reaches, so the old arm (or a
second blade) stays in the sprite, and so does a closed mouth that the picture opened. With `groups`, every differing
group of at least `--smallest` cells is taken as well. The default stays `linked`, so older poses read back the same.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

import numpy as np
from PIL import Image

SCRIPTS = (Path(os.environ.get("FORGE_SKILLS", Path(__file__).resolve().parent.parent / "vendor/agent-sprite-forge/skills")) / "generate2dsprite/scripts")
sys.path.insert(0, str(SCRIPTS))
import pixel_look as pl  # noqa: E402
import forge_pixelgrid as pg  # noqa: E402


def take_groups(cells: np.ndarray, on: np.ndarray, full: np.ndarray, smallest: int):
    """forge's take_change plus every other differing group of at least ``smallest`` cells."""
    out, region, taken = pl.take_change(cells, on, full, smallest)
    m_on = full[..., 3] > 0
    dist = np.abs(cells - full[..., :3].astype(np.float32)).sum(axis=2)
    differs = (m_on ^ on) | (m_on & on & (dist >= pg.EQUAL))
    extra = []
    for group in pg.components(differs & ~region):
        if len(group) < smallest:
            continue
        cellset = [(int(j), int(i)) for j, i in group]
        extra.append({"cells": len(cellset), "emptied": sum(1 for j, i in cellset if m_on[j, i] and not on[j, i]),
                      "box": [min(i for _, i in cellset), min(j for j, _ in cellset),
                              max(i for _, i in cellset) + 1, max(j for j, _ in cellset) + 1]})
        for j, i in cellset:
            region[j, i] = True
    out = full.copy()
    take = region & on
    out[take, :3] = np.round(cells[take])
    out[take, 3] = 255
    out[region & ~on, 3] = 0
    taken.update({"how": taken["how"] + f"; and every other differing group of {smallest} cells or more",
                  "cellsTaken": int(region.sum()), "newCells": int((take & ~m_on).sum()),
                  "cellsEmptied": int((region & ~on & m_on).sum()), "extraGroups": extra})
    return out, region, taken


def cmd_pose(o: argparse.Namespace) -> dict:
    request, master, _ = pl._request(o.request, "pose")
    source = Path(o.image)
    if not source.is_file():
        raise pl.LookError(f"{source} does not exist")
    picture = np.asarray(Image.open(source).convert("RGB"))
    fit, cols, rows = pl._fit(picture, request, master)
    cells = pg.read_lattice(picture, fit["cell"], fit["offset"], cols, rows)
    key = pg.measure_key(picture.astype(np.float32))
    on = np.sqrt(((cells - key) ** 2).sum(axis=2)) >= pg.KEY_DISTANCE
    at = request["masterAt"]
    mh, mw = master.shape[:2]
    full = np.zeros((rows, cols, 4), dtype=np.uint8)
    full[at[1]:at[1] + mh, at[0]:at[0] + mw] = master
    reader = take_groups if o.take == "groups" else pl.take_change
    out, region, taken = reader(cells, on, full, o.smallest)
    if not region.any():
        raise pl.LookError("the picture shows no change")
    mode = request.get("outline", "rule")
    cleaned = out.copy()
    edge = pl.clean_edge(cleaned, key, mode)
    out[region] = cleaned[region]
    opaque = out[..., 3] > 0
    take = region & opaque
    new_colours = 0
    if take.any():
        colours, new_colours = pg.to_palette(out[take][:, :3], pg.palette_of(master), extra=o.new_colours)
        out[take, :3] = colours
    pg.remove_islands(out, 4)
    opaque = out[..., 3] > 0
    ys, xs = np.where(opaque)
    x0, y0 = int(xs.min()), int(ys.min())
    cropped = np.ascontiguousarray(out[y0:int(ys.max()) + 1, x0:int(xs.max()) + 1])
    only = np.ascontiguousarray((region & opaque)[y0:int(ys.max()) + 1, x0:int(xs.max()) + 1])
    sprite, outline = pl.close_outline(cropped, pg.outline_colour(master), mode, only=only)
    where = [at[0] - x0 + outline["offset"][0], at[1] - y0 + outline["offset"][1]]
    # kept share on a padded canvas (the fix): the master's box may reach outside the pose's crop
    pad = max(mh, mw)
    big = np.zeros((sprite.shape[0] + 2 * pad, sprite.shape[1] + 2 * pad, 4), np.uint8)
    big[pad:pad + sprite.shape[0], pad:pad + sprite.shape[1]] = sprite
    part = big[pad + where[1]:pad + where[1] + mh, pad + where[0]:pad + where[0] + mw]
    kept = int(((master[..., 3] > 0) & (part[..., 3] > 0) & (part[..., :3] == master[..., :3]).all(axis=2)).sum())
    total = int((master[..., 3] > 0).sum())
    out_dir = pl._new_dir(o.output_dir)
    name = o.name
    Image.fromarray(sprite, "RGBA").save(out_dir / f"{name}.png")
    k = max(1, min(12, 600 // max(sprite.shape[0], mh)))
    left = Image.fromarray(pg.enlarge(master, k, pl.GREY, margin=2), "RGB")
    right = Image.fromarray(pg.enlarge(sprite, k, pl.GREY, margin=2), "RGB")
    review = Image.new("RGB", (left.width + 12 + right.width, max(left.height, right.height)), (24, 26, 32))
    review.paste(left, (0, review.height - left.height))
    review.paste(right, (left.width + 12, review.height - right.height))
    review.save(out_dir / f"{name}-review.png")
    record = pl._sprite_record(sprite, name, "pose")
    record.update({"change": request.get("change"), "masterAt": where, "lattice": fit, "taken": taken,
                   "masterCellsKept": kept, "masterCells": total, "masterKeptShare": round(kept / float(max(1, total)), 4),
                   "newColours": new_colours, "edge": edge, "outline": outline,
                   "source": {"image": str(source), "sha256": pl._sha256(source)},
                   "files": {"sprite": f"{name}.png", "review": f"{name}-review.png"},
                   "reader": {"tool": "tools/pose_relaxed.py", "minShare": pl.SHOWS_MASTER}})
    pl._write_json(out_dir / f"{name}.json", record)
    return {"status": "ok", "sprite": str(out_dir / f"{name}.png"), "size": record["size"], "masterAt": where,
            "pictureEqualShare": fit["share"], "cellsTaken": taken["cellsTaken"], "masterKeptShare": record["masterKeptShare"],
            "review": str(out_dir / f"{name}-review.png"), "record": str(out_dir / f"{name}.json")}


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--image", required=True)
    p.add_argument("--request", required=True)
    p.add_argument("--name", default="pose")
    p.add_argument("--smallest", type=int, default=10)
    p.add_argument("--new-colours", type=int, default=8)
    p.add_argument("--min-share", type=float, default=0.45)
    p.add_argument("--take", choices=("linked", "groups"), default="linked")
    p.add_argument("--output-dir", required=True)
    o = p.parse_args()
    pl.SHOWS_MASTER = o.min_share
    try:
        print(json.dumps(pl._staged(cmd_pose, o)))
    except pl.LookError as e:
        print("error:", e, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
