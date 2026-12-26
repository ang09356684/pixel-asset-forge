#!/usr/bin/env python3
"""Enlarge chosen frames of a `pixel_motion.py frames` folder side by side on grey, cropped to their common box.

    $PY tools/peek_frames.py frames/spellblade-raise 0,14,17,20,23 out.png [--k 3] [--cols 8]
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

def main():
    d, picks, out = Path(sys.argv[1]), [int(v) for v in sys.argv[2].split(',')], sys.argv[3]
    k = int(sys.argv[sys.argv.index('--k') + 1]) if '--k' in sys.argv else 3
    cols = int(sys.argv[sys.argv.index('--cols') + 1]) if '--cols' in sys.argv else len(picks)
    ims = [Image.open(d / 'frames' / f'frame_{i:03d}.png').convert('RGBA') for i in picks]
    a = np.zeros(ims[0].size[::-1], bool)
    for im in ims: a |= np.asarray(im)[..., 3] > 0
    ys, xs = np.where(a)
    box = (max(0, xs.min() - 2), max(0, ys.min() - 2), xs.max() + 3, ys.max() + 3)
    ims = [im.crop(box) for im in ims]
    w, h = ims[0].size
    rows = (len(ims) + cols - 1) // cols
    S = Image.new('RGBA', (cols * w * k, rows * (h * k + 14)), (80, 82, 96, 255))
    dr = ImageDraw.Draw(S)
    for n, (i, im) in enumerate(zip(picks, ims)):
        x, y = (n % cols) * w * k, (n // cols) * (h * k + 14)
        S.alpha_composite(im.resize((w * k, h * k), Image.NEAREST), (x, y + 14))
        dr.text((x + 3, y + 1), str(i), fill=(255, 255, 0, 255))
    S.save(out)
    print(out, S.size, 'box', box)

if __name__ == '__main__':
    main()
