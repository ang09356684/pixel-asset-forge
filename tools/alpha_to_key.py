#!/usr/bin/env python3
"""A picture with a real transparent background -> the same picture on the request's flat key colour, for the forge readers.

    $PY tools/alpha_to_key.py --image art/inbox/x-strike-take1.png --request art/pixel/x-ask-strike --out art/inbox/x-strike-take1-onkey.png

Why: since 12/22 the image requests ask Flow for a transparent background, so nothing has to be cut out. The forge
readers (pixel_look.py redraw / pose, tools/pose_relaxed.py) find the figure by a flat key colour and drop the alpha
channel (what lies under it is grey, and about a fifth of the outline then reads wrong). This puts the key back where
the picture is transparent: alpha >= 128 is the figure, everything else exactly the key of request.json. Measured on
two Flow pictures of a known sprite: 0 of 1345 cells differ from the sprite's silhouette.

A picture without transparency (Flow kept the flat background) is written unchanged: the reader keys it as before.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image

KEY_RGB = {"magenta": (255, 0, 255), "green": (0, 255, 0), "blue": (0, 0, 255)}


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--image", required=True)
    p.add_argument("--request", required=True, help="the ask-pose / ask-redraw folder (its request.json names the key)")
    p.add_argument("--out", required=True)
    o = p.parse_args()
    key = json.loads((Path(o.request) / "request.json").read_text())["key"]
    a = np.asarray(Image.open(o.image).convert("RGBA"))
    alpha = a[..., 3]
    clear = float((alpha < 128).mean())
    if clear < 0.05:
        out, how = a[..., :3], "no transparent background in this picture: left as it is, the reader keys it"
    else:
        out = np.where((alpha >= 128)[..., None], a[..., :3], np.array(KEY_RGB[key], np.uint8)).astype(np.uint8)
        how = f"transparent background filled with {key}"
    Image.fromarray(out, "RGB").save(o.out)
    print(json.dumps({"status": "ok", "how": how, "transparentShare": round(clear, 4),
                      "halfTransparentShare": round(float(((alpha > 0) & (alpha < 255)).mean()), 4), "output": o.out}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
