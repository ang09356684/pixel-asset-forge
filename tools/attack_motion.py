#!/usr/bin/env python3
"""How much of the body moves in a player's attack? For comparing with what was planned: how much is right
depends on the character (a fighter moves all the time, a swordsman may stand still until one cut), so there is no pass or fail.

  $PY tools/attack_motion.py [slug ...]              every player in the game, or the named ones
  $PY tools/attack_motion.py --folder DIR            drawings that are not in the game yet: DIR/*.png in order, all with the
                                                                    same canvas and the feet in the same place, one cell = one pixel
One line per character, the liveliest first:
  different   drawings that are not a copy of another one
  outline     the most the silhouette differs from the first drawing, in % of its area (an arm alone: 7-20)
  body        how far the middle of the silhouette travels sideways, in cells
  head        how far the top row travels up and down, in cells (a raised weapon counts too: look at the picture)
"""
import json, sys
from pathlib import Path
import numpy as np
from PIL import Image

ART = Path(__file__).resolve().parents[1] / 'game-ready/player'

def of_game(slug):
    a = json.loads((ART / slug / 'manifest.json').read_text())['actions']['attack']
    im = Image.open(ART / slug / Path(a['image']).name).convert('RGBA'); (w, h), c = a['cell'], a['columns']
    return [np.array(im.crop((i % c * w, i // c * h, i % c * w + w, i // c * h + h))) for i in range(a['frames'])], sum(a['durationsMs'])

def measure(frames):
    on = [f[..., 3] > 0 for f in frames]
    if len({o.shape for o in on}) != 1: raise SystemExit('the drawings do not have the same canvas')
    outline = max(100 * float((o ^ on[0]).sum()) / on[0].sum() for o in on)
    mid = [np.nonzero(o)[1].mean() for o in on]; top = [int(np.nonzero(o)[0].min()) for o in on]
    return len({f.tobytes() for f in frames}), outline, max(mid) - min(mid), max(top) - min(top)

def line(name, m, ms=''):
    print(f"{name:18} different {m[0]:2}  outline {m[1]:3.0f} %  body {m[2]:4.1f}  head {m[3]:2}  {ms}")

if __name__ == '__main__':
    if sys.argv[1:2] == ['--folder']:
        files = sorted(Path(sys.argv[2]).glob('*.png'))
        if len(files) < 2: raise SystemExit(f'{sys.argv[2]}: needs the drawings of one attack as png')
        line(Path(sys.argv[2]).name, measure([np.array(Image.open(f).convert('RGBA')) for f in files])); sys.exit()
    names = sys.argv[1:] or sorted(p.name for p in ART.iterdir() if (p / 'manifest.json').is_file())
    rows = [(measure(f), n, ms) for n in names for f, ms in [of_game(n)]]
    for m, n, ms in sorted(rows, key=lambda r: -r[0][1]): line(n, m, f'{ms} ms')
