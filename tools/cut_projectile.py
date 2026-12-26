#!/usr/bin/env python3
"""Cut a projectile (an arrow already drawn into an attack drawing) out of that drawing, cell for cell.

    PY=.venv/bin/python
    $PY tools/cut_projectile.py --frame <forge>/sets/goblin_archer-px/attack/clean/frame_003.png \\
        --cells "25:1-37,24:2-37,26:2-36,23:4-6,27:4-6,23:34-37,27:33-37,28:34-36" --exclude "26:12-14" \\
        --out art/parts/goblin_archer-arrow.png --review /tmp/arrow-review.png

--cells / --exclude are row spans "y:x0-x1" (inclusive) in the drawing's own canvas. The png keeps the drawing's
colours and direction; the script prints its top-left, which is what import_forge_sprite.py --projectile-at wants.
--review writes the drawing with the cut cells boxed, the arrow alone on dark and light grounds, and (with
--compare <the hit drawing>) the arrow pasted over the hit drawing, i.e. the first flight frame.
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw


def spans(text: str, shape: tuple[int, int]) -> np.ndarray:
    mask = np.zeros(shape, bool)
    for part in filter(None, (p.strip() for p in text.split(","))):
        y, xs = part.split(":")
        x0, x1 = (int(v) for v in xs.split("-")) if "-" in xs else (int(xs), int(xs))
        mask[int(y), x0:x1 + 1] = True
    return mask


def panel(img: np.ndarray, ground: tuple[int, int, int, int], k: int) -> Image.Image:
    bg = Image.new("RGBA", (img.shape[1] * k, img.shape[0] * k), ground)
    bg.alpha_composite(Image.fromarray(img, "RGBA").resize((img.shape[1] * k, img.shape[0] * k), Image.NEAREST))
    return bg


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--frame", required=True, type=Path)
    p.add_argument("--cells", required=True)
    p.add_argument("--exclude", default="")
    p.add_argument("--out", required=True, type=Path)
    p.add_argument("--compare", type=Path, help="the hit drawing (arrow gone), for the review")
    p.add_argument("--review", type=Path)
    o = p.parse_args(argv)
    frame = np.array(Image.open(o.frame).convert("RGBA"))
    mask = spans(o.cells, frame.shape[:2]) & ~spans(o.exclude, frame.shape[:2]) & (frame[..., 3] > 0)
    ys, xs = np.nonzero(mask)
    x0, y0 = int(xs.min()), int(ys.min())
    arrow = np.zeros((int(ys.max()) - y0 + 1, int(xs.max()) - x0 + 1, 4), np.uint8)
    arrow[ys - y0, xs - x0] = frame[ys, xs]
    o.out.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(arrow, "RGBA").save(o.out)
    print(f"{o.out}: {arrow.shape[1]}x{arrow.shape[0]} cells, {int(mask.sum())} opaque; --projectile-at {x0},{y0}")
    if o.review:
        k = 16
        pad = 4
        vx0, vy0 = max(0, x0 - pad), max(0, y0 - pad)
        vx1, vy1 = min(frame.shape[1], x0 + arrow.shape[1] + pad), min(frame.shape[0], y0 + arrow.shape[0] + pad)
        light, dark = (200, 200, 215, 255), (22, 28, 52, 255)
        shown = panel(frame[vy0:vy1, vx0:vx1], light, k)
        d = ImageDraw.Draw(shown)
        for y, x in np.argwhere(mask[vy0:vy1, vx0:vx1]):
            d.rectangle([x * k, y * k, x * k + k - 1, y * k + k - 1], outline=(255, 0, 255))
        panels = [shown, panel(frame[vy0:vy1, vx0:vx1], light, k)]
        if o.compare:
            hit = np.array(Image.open(o.compare).convert("RGBA"))
            region = hit[y0:y0 + arrow.shape[0], x0:x0 + arrow.shape[1]]
            on = arrow[..., 3] > 0
            region[on] = arrow[on]
            panels.append(panel(hit[vy0:vy1, vx0:vx1], light, k))
        panels += [panel(arrow, dark, k), panel(arrow, light, k)]
        sheet = Image.new("RGB", (max(q.width for q in panels), sum(q.height + 10 for q in panels)), (0, 0, 0))
        y = 0
        for q in panels:
            sheet.paste(q, (0, y))
            y += q.height + 10
        o.review.parent.mkdir(parents=True, exist_ok=True)
        sheet.save(o.review)
        print(f"review {o.review}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
