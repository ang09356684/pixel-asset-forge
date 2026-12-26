#!/usr/bin/env python3
"""Does the figure stand at the same height when he walks as when he stands? Measured on the imported sheets (the game's, or a trial import).

  PY=.venv/bin/python      (run from the forge folder)
  $PY tools/walk_level.py <slug> [<slug> ...] [--from review/<slug>/trial-import/enemy] [--upper 0.45]

For every drawing of idle and walk, in cells (1 cell = 2 px in the game):
  body   how far the upper body sits lower (+) or higher (-) than in the first idle drawing: that part of the drawing (from --upper of the body
         height to the top) is laid over the first idle drawing, moved up to 4 cells up or down and 8 to the side, and the move with the least colour difference counts
  top    the highest cell above the ground line. A raised weapon or a plume that swings counts too: trust `body` first
  sole   how far the lowest cell reaches below the ground line (0 = on it)
What it means: `body` 0 or -1..1 like the breathing of idle = he does not sink. `sole` 1 with `body` 0 = only the sole of the standing foot is a cell lower, which
is not seen in the game (skeleton_soldier_1 / 2, checked on 390 and 360 on 2026-12-24: review/skeleton-walk-level/stand-walk.png).
  on average   the mean of `body` in the walk minus the mean in the idle
Exit code 1 = on average 1.5 cells or more off, or some walk drawing 2 cells or more away from every idle drawing.
"""
import os
import argparse, json, sys
from pathlib import Path
import numpy as np
from PIL import Image

GAME = Path(__file__).resolve().parent.parent / "game-ready/enemy"
GROUND, H, W, X = 170, 210, 300, 150                       # every drawing is laid on one canvas: the ground line under row 169, the anchor at column 150


def drawings(folder, action):
    m = json.loads((folder / 'manifest.json').read_text()); a = m['actions'][action]; im = np.asarray(Image.open(folder / f'{action}.png').convert('RGBA')).astype(int)
    (cw, ch), (ax, ay) = a['cell'], a['anchor']; col = a.get('columns') or im.shape[1] // cw; out = []
    for f in range(len(a['durationsMs'])):
        c = im[(f // col) * ch:(f // col + 1) * ch, (f % col) * cw:(f % col + 1) * cw]; g = np.zeros((H, W, 4), int); y, x = GROUND - int(round(ay)), X - int(round(ax)); g[y:y + ch, x:x + cw] = c; out.append(g)
    return out, m['bodyHeightRows']


def moved(first, g, top, bottom):
    """rows down (+) of g against `first`, judged on the rows top..bottom above the ground"""
    ink = lambda p: p[..., :3] * (p[..., 3:] > 0); a = first[GROUND - top:GROUND - bottom]; best = []
    for dy in range(-4, 5):
        for dx in range(-8, 9): best.append((np.abs(ink(a) - ink(np.roll(g, (-dy, -dx), (0, 1))[GROUND - top:GROUND - bottom])).sum(), abs(dy), dy))
    return min(best)[2]


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('slugs', nargs='+'); ap.add_argument('--from', dest='src', type=Path, default=GAME); ap.add_argument('--upper', type=float, default=.45); o = ap.parse_args(); bad = 0
    for slug in o.slugs:
        idle, rows = drawings(o.src / slug, 'idle'); walk, _ = drawings(o.src / slug, 'move'); got = {}
        for n, L in (('idle', idle), ('walk', walk)):
            ys = [np.nonzero(g[..., 3].any(1))[0] for g in L]; got[n] = [moved(idle[0], g, rows + 4, int(rows * o.upper)) for g in L]
            print(f"{slug:20s} {n}: body {got[n]} | top {[int(GROUND - y.min()) for y in ys]} | sole {[int(max(0, y.max() - GROUND + 1)) for y in ys]}")
        far = [k for k, v in enumerate(got['walk']) if v > max(got['idle']) + 1 or v < min(got['idle']) - 1]; mean = np.mean(got['walk']) - np.mean(got['idle']); off = bool(far) or abs(mean) >= 1.5; bad += off
        print(f"{slug:20s} {'NOT LEVEL' if off else 'level'}: on average the walk is {abs(mean):.1f} cells {'lower' if mean > 0 else 'higher'} than the idle{f', most in the drawings {far} (counted from 0)' if far else ''}")
    return 1 if bad else 0


if __name__ == '__main__': sys.exit(main())
