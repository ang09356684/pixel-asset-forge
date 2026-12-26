"""How far the colours of the players' effects are from a battle scene (Lab distance, Delta E 1976). Small = hard to see.

    $PY -I tools/scene_contrast.py <folder with background/middleground/foreground/shadow.png> [<folder> ...] [--dim 0.38] [--rows 88 165]

Per scene the four layers are put together, darkened like the game does, and the rows of the art behind bodies and effects are compared with each effect colour.
Printed for each player: worst10 = one tenth of the area is closer to the colour than this; near% = share of the area closer than NEAR.
In this table only the background is compared, not the enemy's body, and only the colours below, not the outlines.
The second table is about the enemies' feet (rows 160-180 of the art, the ground): each enemy of the scene stands on it as the game draws him, at all 32
places where the ground can rest, and lost% = share of the outline of his lower part where nothing within 3 art px inwards differs by 15 or more from the
ground just outside (his boots run into the floor). Old forest: 0-13. Aim for 13 or less.
Which enemies are in which scene is read from the game (enemyDefs.ts, backgrounds/index.ts); a folder whose name is no scene gets no second table.
The effect colours are read from src/pixel/fx/color.ts, who stands where from src/enemyDefs.ts.
How to read the numbers: .claude/skills/pixel-character/references/04-battle-scene.md. A new player: add a line to SEEN.
"""
import argparse
import json
import os
import re
from collections import Counter
from pathlib import Path

import numpy as np
from PIL import Image

GAME = Path(__file__).resolve().parent.parent
COLOR_TS = GAME / 'src/pixel/fx/color.ts'
DIM = (6, 9, 20)
NEAR = 30
MIDDLE = 3  # the step of the ramp that fills most of an effect
# (what is seen, ramp)
SEEN = [('assassin', 'umbra'), ('shadowmancer', 'gloom'), ('ninja', 'steel'), ('valkyrie axe', 'steel'), ('valkyrie bolt', 'thunder'),
        ('steamwright steam', 'steam'), ('steamwright gear', 'cog'), ('arcanist', 'bone'), ('samurai', 'sakura'), ('astronomer', 'frost'),
        ('ballista_engineer', 'tension'), ('scholar', 'gauge'), ('martial_artist', 'bronze'), ('dragoon', 'scarlet'), ('sniper', 'laser'),
        ('priestess spellblade', 'holy'), ('dancer', 'silk'), ('sorceress', 'amethyst'), ('rogue necro summoner', 'arcane'),
        ('huntress', 'leaf'), ('bard', 'nature'), ('hacker', 'matrix'), ('alchemist', 'potion')]


def lab(c):
    lin = [v / 255 / 12.92 if v / 255 <= .04045 else ((v / 255 + .055) / 1.055) ** 2.4 for v in c]
    r, g, b = lin
    xyz = ((.4124 * r + .3576 * g + .1805 * b) / .9505, .2126 * r + .7152 * g + .0722 * b, (.0193 * r + .1192 * g + .9505 * b) / 1.089)
    x, y, z = [t ** (1 / 3) if t > .008856 else 7.787 * t + 16 / 116 for t in xyz]
    return 116 * y - 16, 500 * (x - y), 200 * (y - z)


def ramps():
    found = re.findall(r"(\w+): makeRamp\(\[(.*?)\]\)", COLOR_TS.read_text())
    return {n: [tuple(int(h[i:i + 2], 16) for i in (1, 3, 5)) for h in re.findall(r'#[0-9a-f]{6}', body)] for n, body in found}


def scene(folder, dim, rows):
    out = None
    for name in ('background', 'middleground', 'foreground', 'shadow'):
        layer = Image.open(Path(folder) / f'{name}.png').convert('RGBA')
        out = layer if out is None else Image.alpha_composite(out, layer)
    band = out.convert('RGB').crop((0, rows[0], out.width, rows[1]))
    return merge(band, dim)


FEET_FROM = 160          # art row where the ground of the scenes begins
FOOT_X, FOOT_Y = 200, 178  # where an enemy stands, in art px (phone width): right side, 4 CSS px above the bottom
STOPS = 32               # places where the ground comes to rest; art px each layer (background, middleground, foreground, shadow) moves per place
STEP = (10, 20, 40, 30)


def scene_enemies():
    rows = re.findall(r"^\s+(\w+):\s+\{ kind: '\w+', scene: '(\w+)' \}", (GAME / 'src/enemyDefs.ts').read_text(), re.M)
    out = {}
    for slug, scene in rows:
        out.setdefault(scene, []).append(slug)
    return out


def lab_image(a):
    c = a / 255
    c = np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
    x = c @ np.array([[.4124, .3576, .1805], [.2126, .7152, .0722], [.0193, .1192, .9505]]).T / np.array([.9505, 1, 1.089])
    f = np.where(x > .008856, np.cbrt(x), 7.787 * x + 16 / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)


def figure(slug):
    """the idle enemy at device px (DPR 2: an art px of the scene is 4), its left top corner there"""
    folder = GAME / 'game-ready/enemy' / slug
    m = json.loads((folder / 'manifest.json').read_text())
    act = m['actions']['idle']
    (cw, ch), (ax, ay) = act['cell'], act['anchor']
    im = Image.open(folder / act['image']).convert('RGBA').crop((0, 0, cw, ch))
    if m['facing'] != 'left':
        im, ax = im.transpose(Image.Transpose.FLIP_LEFT_RIGHT), cw - ax
    # as enemyScaleOf in pixel/layout.ts: 2 or 2.5 CSS px per sprite px, the one that makes him nearest to 144 CSS px high
    k = min((2, 2.5), key=lambda s: abs(m['bodyHeightRows'] * s - 144))
    k = int(2 * k)
    im = im.resize((cw * k, ch * k), Image.Resampling.NEAREST)
    return np.asarray(im).astype(float), round(FOOT_X * 4 - ax * k), round(FOOT_Y * 4 - ay * k)


def lost(on, mask, rows):
    """as measure of the outline on screenshots: points just outside the figure; how far the figure gets from them within 14 device px"""
    a = lab_image(on)
    found = []
    for flip in (False, True):
        for turn in (False, True):
            m, v, h = (mask.T, a.transpose(1, 0, 2), rows.T) if turn else (mask, a, rows)
            if flip:
                m, v, h = m[::-1], v[::-1], h[::-1]
            y, x = np.where(~m[:-15] & m[1:-14] & h[:-15])
            out, d = v[y, x], np.zeros(len(y))
            for k in range(1, 14, 2):
                q = np.sqrt(((v[y + k, x] - out) ** 2).sum(-1))
                d = np.maximum(d, np.where(m[y + k, x], q, 0))
            found.append(d)
    d = np.concatenate(found)
    return 100 * float((d < 15).mean())


def feet(folder, slug, dim):
    layers = [np.asarray(Image.open(Path(folder) / f'{n}.png').convert('RGBA')) for n in ('background', 'middleground', 'foreground', 'shadow')]
    sprite, left, top = figure(slug)
    h, w = sprite.shape[:2]
    pad = 20
    y0, x0 = FEET_FROM * 4 - pad, left - pad
    y1, x1 = min(180 * 4, top + h + pad), left + w + pad
    body = np.zeros((y1 - y0, x1 - x0, 4))
    body[max(0, top - y0):top + h - y0, pad:pad + w] = sprite[max(0, y0 - top):y1 - top]
    mask = body[..., 3] > 0
    rows = np.zeros(mask.shape, bool)
    rows[pad:] = True
    out = []
    for stop in range(STOPS):
        base = np.zeros((180, layers[0].shape[1], 3))
        for layer, step in zip(layers, STEP):
            moved = np.roll(layer, -stop * step, 1)
            base = np.where(moved[..., 3:] > 0, moved[..., :3], base)
        base = np.rint(base * (1 - dim) + np.array(DIM) * dim)
        ys, xs = np.arange(y0, y1) // 4, (np.arange(x0, x1) // 4) % base.shape[1]
        on = np.where(mask[..., None], body[..., :3], base[ys[:, None], xs[None, :]])
        out.append(lost(on, mask, rows))
    return sum(out) / len(out), max(out)


def merge(band, dim):
    count = Counter()
    for n, c in band.getcolors(1 << 24):
        count[tuple(round(v * (1 - dim) + k * dim) for v, k in zip(c, DIM))] += n
    return count


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('folders', nargs='+')
    ap.add_argument('--dim', type=float, default=.38)
    ap.add_argument('--rows', type=int, nargs=2, default=(88, 165))
    a = ap.parse_args()
    table = ramps()
    names = [Path(f).name if Path(f).name != 'layers' else Path(f).parent.name for f in a.folders]
    scenes = [[(lab(c), n) for c, n in scene(f, a.dim, a.rows).items()] for f in a.folders]
    print('worst10 / near%'.ljust(24) + ''.join(n.rjust(14) for n in names))
    for who, ramp in SEEN:
        want, cells = lab(table[ramp][MIDDLE]), []
        for colours in scenes:
            total = sum(n for _, n in colours)
            near = sorted((sum((p - q) ** 2 for p, q in zip(want, c)) ** .5, n) for c, n in colours)
            seen, worst = 0, None
            for dist, n in near:
                seen += n
                if worst is None and seen >= total / 10:
                    worst = dist
            cells.append(f'{worst:.0f} / {100 * sum(n for dist, n in near if dist < NEAR) / total:.0f}%'.rjust(14))
        print(who.ljust(24) + ''.join(cells))
    there = scene_enemies()
    for folder, name in zip(a.folders, names):
        if name not in there:
            continue
        got = {e: feet(folder, e, a.dim) for e in there[name]}
        print(f'\nfeet on the ground, {name}: lost% mean / worst place')
        for e, (mean, worst) in got.items():
            print(f'  {e.ljust(22)}{mean:5.0f} / {worst:.0f}')


if __name__ == '__main__':
    main()
