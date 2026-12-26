#!/usr/bin/env python3
"""Before a wide pose is made narrower: how much room is there on the stage behind the player and in front of the nearest enemies? No request, writes nothing.

    $PY -I requests/stage_room.py <slug> <pose> [<pose> ...] [--step N]     (from the workspace; the player is in the game already, his poses are in sprites/<slug>-<pose>/)

Where the player stands depends on his IDLE drawing only (layout.ts playerFootX). The place of a pose is the anchor of its json: a pose that steps
N columns forward has its anchor N columns further left in the picture. --step N asks what N more columns forward would give.
Free columns behind him below 0 = that many columns are cut off by the edge of the stage. Enemies stand still here (idle drawing).
"""
import argparse, json, subprocess, sys
from pathlib import Path
sys.dont_write_bytecode = True; sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "tools"))
import numpy as np
from PIL import Image
import old_player as O

p = argparse.ArgumentParser(); p.add_argument("slug"); p.add_argument("poses", nargs="+"); p.add_argument("--step", type=int, default=0); a = p.parse_args()
idle = json.loads((O.READY / f"player/{a.slug}/manifest.json").read_text())["actions"]["idle"]; E = O.enemies()
q = {"game": str(O.GAME), "widths": O.WIDTHS, "height": O.H, "idle": {k: idle[k] for k in ("cell", "anchor")},
     "enemies": [{k: m[k] for k in ("slug", "bodyHeightRows", "facing", "actions")} for m, _ in E.values()]}
r = subprocess.run(["node", "--input-type=module", "-e", O.NODE, json.dumps(q)], capture_output=True, text=True)
if r.returncode: sys.exit(r.stderr)
g, ext = json.loads(r.stdout), {}
for n in a.poses:
    d = O.FORGE / f"sprites/{a.slug}-{n}"; on = np.array(Image.open(d / f"{d.name}.png").convert("RGBA"))[..., 3] > 127
    x, xs = json.loads((d / f"{d.name}.json").read_text())["anchor"][0], np.where(on.any(0))[0]
    ext[n] = (float(x - xs.min()) - a.step, float(xs.max() + 1 - x) + a.step); print(f"{n}: {ext[n][0]:g} columns behind the anchor, {ext[n][1]:g} in front")
for W in O.WIDTHS:
    for s in (2, 1.5):
        near = []
        for e, (m, im) in E.items():
            at = g[f"{W}:{e}"]; xs = np.where((np.array(im)[..., 3] > 127).any(0))[0]
            if at["playerScale"] == s: near.append((at["enemyFootX"] + (xs.min() - m["actions"]["idle"]["anchor"][0]) * at["scale"], e, at["playerFootX"]))
        for left, e, foot in sorted(near)[:2]:
            print(f"stage {W}, player x{s:g}, {e}: " + "; ".join(f"{n} free behind {foot / s - b:+.0f} columns, in front {left - foot - f * s:.0f} px" for n, (b, f) in ext.items()))
