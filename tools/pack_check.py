#!/usr/bin/env python3
"""Did packaging change the drawings? Every drawing of a composed set against the same drawing before it was packaged.

    $PY -I tools/pack_check.py <slug> [<slug> ...]      (from the workspace; reads only)

`finish --closed-outline` paints the outermost cells in the line colour: a part one cell wide (bow string, antenna, cord,
ring) is all outermost and turns black (huntress, 2026-12-24). The cure is "closedOutline": false on the action in the spec,
then `character.py build <slug> <action> --force`. Cells that packaging only FILLS (an empty cell that gets a colour) are not
counted. Positions are cells of the set's clean frame. `character.py report` prints the same as "look:" lines.
"""
import json, sys
from pathlib import Path
import numpy as np
from PIL import Image


def check(root: Path, slug: str, actions: dict) -> list[str]:
    """`actions`: the spec's actions. One line per action whose drawings have cells recoloured or lost."""
    out = []
    for action, a in actions.items():
        sd = root / a.get("set", f"sets/{slug}-px/{action}")
        final = root / a.get("framesDir", f"frames/{slug}-{action}-final") / "frames"
        if a.get("kind") != "compose" or not (sd / "motion.json").is_file() or not final.is_dir():
            continue
        x0, y0 = json.loads((sd / "motion.json").read_text())["trimmedTo"][:2]
        worst, where = [], []
        for i, (f, c) in enumerate(zip(sorted(final.glob("frame_*.png")), sorted((sd / "clean").glob("frame_*.png")))):
            made = np.array(Image.open(c).convert("RGBA"))
            h, w = made.shape[:2]
            drawn = np.array(Image.open(f).convert("RGBA"))[y0:y0 + h, x0:x0 + w]
            bad = (drawn[..., 3] > 127) & ((made[..., 3] <= 127) | (drawn[..., :3] != made[..., :3]).any(2))
            worst.append(int(bad.sum()))
            if worst[-1] == max(worst):
                where = [(i, int(x), int(y)) for y, x in zip(*np.where(bad))]
        if any(worst):
            shown = " ".join(f"({x},{y})" for _, x, y in where[:8])
            out.append(f"{action}: packaging recoloured cells of the drawings (per drawing {','.join(map(str, worst))}; "
                       f"drawing {where[0][0]} at {shown}{' ...' if len(where) > 8 else ''}). Stray cells on the outline are "
                       f"normal; a thin part (string, ring) painted black needs \"closedOutline\": false on the action, "
                       f"then build it again with --force")
    return out


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    for slug in sys.argv[1:]:
        lines = check(Path("."), slug, json.loads(Path(f"specs/{slug}.json").read_text()).get("actions", {}))
        print(slug, "unchanged" if not lines else "")
        for line in lines:
            print("  " + line)
