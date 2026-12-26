#!/usr/bin/env python3
"""idle-low, idle-blink, hurt-light and hurt of a standing character, all made from the pixel master alone (no request).

    $PY -I tools/lean_back.py requests/<slug>-lean.json [folder instead of sprites]      (from the workspace)

Writes <folder>/<slug>-<pose>/<slug>-<pose>.png and .json. A folder that exists is replaced only if it holds the file
made-by-fix_poses (written by this tool), so read pictures of Flow's are never overwritten. Every cell is a cell of the
master or has a colour of the master (or `outline`). The character faces right and "back" is to the left; with "facing": "left"
(enemies) "back" is to the right. Numbers of `rows` and `groups` are always cells BACK.

The config. All numbers are cells of the master, x from the left, y from the top; boxes include both ends.

  slug      "ninja"
  facing    "right" (default) or "left"
  poses     which to make, default all four; an enemy that idles by program: ["hurt-light", "hurt"] (then no `sink`, no idle-blink face)
  outline   "#1e130f": close the outline where the lean laid a light cell open (enemies: their sets keep a closed outline)
  source    the master, default sprites/<slug>/<slug>.png (its .json beside it)
  sink      idle-low: everything above this row goes one cell down, the row itself is covered
  face      cells to repaint, {colour: [[x, y], ...]}:  "clear" first (all three closed-eye poses), then
            "idle-blink", "hurt-light", "hurt" (shut eyes, mouth; open mouths belong here too)
  rows      hurt-light and hurt: [[row, cells], ...] = a row above `row` goes `cells` back; below the last one, 0
  groups    parts that move differently (ponytail, pack, forward arm, weapon). The first group that holds a cell wins.
              boxes      [[x0, y0, x1, y1], ...]
              hurt-light, hurt   a number of cells, or {"by_x": [[column, cells], ...]} / {"by_y": [[row, cells], ...]}
                         (same reading as `rows`), with "cap": a number, or "rows" = never more than its row goes
              on_top     true: laid over everything else (a weapon in front of the body)
              sink_whole true: idle-low moves the whole group one cell down, also below `sink` (a long bow, a staff)

Eyes only ONE row tall (assassin; all such characters are done this way):
  idle-blink  the shut line in the eye's own row, right under the fringe, the same cells as hurt-light. A row lower
              makes the face look longer.
  hurt        eyes screwed shut as slants, outer end high, inner end low (near eye "\\", far eye "/"), each 3 cells wide
              and at most 2 rows: the eye's row and the one below, the top touching the fringe. Mouth small and open.
              Not a "> <" drawn lower down: at a large size it reads as a laugh.

Closed eyes show ONE line each (huntress, astronomer, summoner): where the open eye has a dark upper lash, "clear"
paints that lash with the skin shade, or the face seems to have two pairs of eyes.

Cells are laid from left to right, so what is further right covers what is further left. Where two neighbours of a row
go different distances and would part, the right one is drawn out to close the gap.

Example, a character with a ponytail behind and a hand stretched forward:

  {"slug": "x", "sink": 59,
   "face": {"clear": {"fed5b4": [[30, 21], [31, 21]]}, "idle-blink": {"1e1318": [[30, 22], [31, 22]]},
            "hurt-light": {"1e1318": [[30, 21], [31, 21]]}, "hurt": {"1e1318": [[31, 20], [32, 21], [31, 22]]}},
   "rows": {"hurt-light": [[32, 3], [36, 2], [50, 1]], "hurt": [[32, 5], [38, 3], [58, 1]]},
   "groups": [{"boxes": [[44, 34, 55, 43]], "hurt-light": 1, "hurt": 1},
              {"boxes": [[0, 10, 21, 37]], "hurt-light": {"by_x": [[10, 1], [16, 2], [99, 3]], "cap": "rows"},
               "hurt": {"by_x": [[10, 2], [18, 4], [99, 5]], "cap": "rows"}}]}

The master's anchor has to be midway between the feet (the forge reads only the rear foot, 12 cells off): more than 2
cells away and without "anchorNote" in the master's json, the tool stops and prints the middle. Set it before anything.

A part that moves has to take all of its cells along: a box one row short leaves the outermost cell behind, which then
touches the rest only at a corner. The tool stops when a pose has more loose bits (fewer than 5 cells joined side by
side) than the master (a thin diagonal line such as a bow string is loose in the master already), and prints where.

Look at the four at a large size afterwards, and measure the head's shift; the tool does not judge the picture.
"""
import json, shutil, sys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "requests"))
sys.dont_write_bytecode = True
from pose_copy import closed, edges

PAD = 8
FEET_ROWS = 6                      # the soles of both feet; a coat hem starts higher
POSES = ("idle-low", "idle-blink", "hurt-light", "hurt")
LOOSE = 5                          # a bit of fewer cells, joined side by side, is loose


def loose(a):
    lab, n = ndimage.label(a[..., 3] > 0)
    return [(int(xs[0]), int(ys[0])) for ys, xs in (np.where(lab == i) for i in range(1, n + 1)) if len(ys) < LOOSE]


def main():
    cfg = json.loads(Path(sys.argv[1]).read_text()); out_root = Path(sys.argv[2]) if len(sys.argv) > 2 else Path("sprites")
    slug = cfg["slug"]; src = Path(cfg.get("source", f"sprites/{slug}/{slug}.png"))
    m = np.array(Image.open(src).convert("RGBA")); m[m[..., 3] < 128] = 0; H, W = m.shape[:2]
    mrec = json.loads(src.with_suffix(".json").read_text())
    ys, xs = np.where(m[..., 3] > 0); feet = xs[ys > ys.max() - FEET_ROWS]
    middle = (int(feet.min()) + int(feet.max()) + 1) / 2
    if abs(mrec["anchor"][0] - middle) > 2 and not mrec.get("anchorNote"):
        sys.exit(f"{src.with_suffix('.json')}: anchor x {mrec['anchor'][0]:g} is not midway between the feet, which is {middle:g} "
                 f"(cells {feet.min()} to {feet.max()} in the bottom {FEET_ROWS} rows). Set \"anchor\" to it, keep the old value in "
                 f"\"anchorFromFeet\" and say why in \"anchorNote\"; if the old one is right, \"anchorNote\" alone passes.")
    palette = {tuple(c) for c in m[m[..., 3] > 0].tolist()}
    groups = cfg.get("groups", [])
    facing = cfg.get("facing", "right"); assert facing in ("right", "left"), facing
    sign = 1 if facing == "right" else -1
    wanted = [p for p in POSES if p in cfg.get("poses", POSES)]

    def group(x, y):
        return next((g for g in groups if any(x0 <= x <= x1 and y0 <= y <= y1 for x0, y0, x1, y1 in g["boxes"])), None)

    def steps(table, v):
        return next((n for r, n in table if v < r), 0)

    def back(pose, x, y):
        row = steps(cfg["rows"][pose], y); g = group(x, y)
        if g is None:
            return row
        rule = g[pose]
        if isinstance(rule, int):
            return rule
        n = steps(rule["by_x"], x) if "by_x" in rule else steps(rule["by_y"], y)
        cap = rule.get("cap")
        return n if cap is None else min(n, row if cap == "rows" else cap)

    def faced(pose):
        a = m.copy()
        for part in ("clear", pose):
            for colour, cells in cfg["face"].get(part, {}).items():
                c = (*[int(colour[i:i + 2], 16) for i in (0, 2, 4)], 255)
                assert c in palette, f"{colour} is not a colour of the master"
                for x, y in cells:
                    a[y, x] = c
        return a

    def sunk():
        n = cfg["sink"]; whole = np.array([[bool((group(x, y) or {}).get("sink_whole")) for x in range(W)] for y in range(H)])
        rest = m.copy(); rest[whole] = 0
        a = rest.copy(); a[1:n + 1] = rest[:n]; a[0] = 0
        for y, x in zip(*np.where(whole & (m[..., 3] > 0))):
            a[y + 1, x] = m[y, x]                                      # IndexError: a sink_whole group stands on the floor
        for y, x in zip(*np.where((a[..., 3] == 0) & (m[..., 3] > 0))):     # a gap the group left inside the body keeps the master's cell
            if 0 < y < H - 1 and a[y - 1, x, 3] and a[y + 1, x, 3] and whole.any():
                a[y, x] = m[y, x]
        return a

    def sheared(a, pose):
        o = np.zeros((H, W + 2 * PAD, 4), np.uint8); top = []; was = np.zeros((H, W + 2 * PAD), bool); open_ = edges(a)
        move = lambda x, y: x + PAD - sign * back(pose, x, y)
        for y in range(H):
            for x in range(W):
                if a[y, x, 3]:
                    assert abs(back(pose, x, y)) <= PAD, (pose, "more than", PAD, "cells back")
                    was[y, move(x, y)] |= open_[y, x]
                    if (group(x, y) or {}).get("on_top"):
                        top.append((y, move(x, y), a[y, x]))
                    else:
                        o[y, move(x, y)] = a[y, x]
            for x in range(W - 1):
                l, r = move(x, y), move(x + 1, y)
                if r - l > 1 and a[y, x, 3] and a[y, x + 1, 3]:
                    for t in range(l + 1, r):
                        o[y, t] = a[y, x + 1]
        for y, x, c in top:
            o[y, x] = c
        if "outline" in cfg:
            closed(o, was, (*[int(cfg["outline"][i:i + 2], 16) for i in (1, 3, 5)], 255))
        return o

    make = {"idle-low": lambda: (sunk(), 0), "idle-blink": lambda: (faced("idle-blink"), 0),
            "hurt-light": lambda: (sheared(faced("hurt-light"), "hurt-light"), PAD), "hurt": lambda: (sheared(faced("hurt"), "hurt"), PAD)}
    pictures = {p: make[p]() for p in wanted}
    for pose, (full, pad) in pictures.items():          # all four first: nothing is written when one of them is wrong
        found = loose(full)
        if len(found) > len(loose(m)):
            sys.exit(f"{slug}-{pose}: {len(found)} loose bit(s), the master has {len(loose(m))}; at x,y of the master: "
                     f"{[(x - pad, y) for x, y in found]}. A box of `groups` is probably short of a row or column.")
    for pose in wanted:
        full, pad = pictures[pose]
        ys, xs = np.where(full[..., 3] > 0); x0, y0 = int(xs.min()), int(ys.min()); a = full[y0:ys.max() + 1, x0:xs.max() + 1]
        assert ys.max() == H - 1, (pose, "the soles moved", int(ys.max()))
        allowed = palette | ({(*[int(cfg["outline"][i:i + 2], 16) for i in (1, 3, 5)], 255)} if "outline" in cfg else set())
        assert {tuple(c) for c in a[a[..., 3] > 0].tolist()} <= allowed, pose
        at = [pad - x0, -y0]; n = f"{slug}-{pose}"; d = out_root / n
        rec = {"schema": mrec["schema"], "tool": "tools/lean_back.py", "kind": "pose", "name": n, "masterAt": at,
               "anchor": [mrec["anchor"][0] + at[0], mrec["anchor"][1] + at[1]], "size": [a.shape[1], a.shape[0]],
               "cells": int((a[..., 3] > 0).sum()), "madeFrom": f"{src} by {sys.argv[1]}"}
        if d.exists():
            if not (d / "made-by-fix_poses").exists():
                sys.exit(f"{d} exists and was not made by this tool")
            shutil.rmtree(d)
        d.mkdir(parents=True); (d / "made-by-fix_poses").write_text(f"tools/lean_back.py {sys.argv[1]}\n")
        Image.fromarray(a, "RGBA").save(d / f"{n}.png"); (d / f"{n}.json").write_text(json.dumps(rec, indent=1) + "\n")
        print(f"{pose:10} {rec['size']} masterAt {at} left {rec['anchor'][0]} right {a.shape[1] - rec['anchor'][0]}")


if __name__ == "__main__":
    main()
