"""A stand-in (old or unfinished drawings with a manifest.json) before the preview tools and the tests use it: is it whole, and cut as the importer cuts.
  python standin.py <standin dir>              what is wrong with it; ends with an error if anything is
  python standin.py <standin dir> <new dir>    the same, and writes a copy without the empty columns at the sides
Making one from the old drawings: tools/old_player.py standin <slug> in the forge workspace. It gives every drawing the same wide cell; the importer
cuts each action to what is drawn, and the game places and walks a player by that cell, so with an uncut stand-in the distances to the enemies are wrong.
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.dont_write_bytecode = True


def frames(a: dict, sheet: Image.Image) -> list:
    (w, h), cols = a['cell'], a['columns']
    return [sheet.crop((i % cols * w, i // cols * h, i % cols * w + w, i // cols * h + h)) for i in range(a['frames'])]


def faults(m: dict, name: str, a: dict, sheet: Image.Image, copying: bool) -> list:
    out, (w, h) = [], a['cell']
    if sheet.width < w * min(a['frames'], a['columns']) or sheet.height < h * -(-a['frames'] // a['columns']):
        return [f'the sheet is {sheet.width}x{sheet.height}, too small for {a["frames"]} cells of {w}x{h}']
    alpha = np.array(sheet)[..., 3]
    if ((alpha > 0) & (alpha < 255)).any():
        out.append('half transparent pixels (only 0 or 255)')
    boxes = [f.getbbox() for f in frames(a, sheet)]
    empty = [i for i, b in enumerate(boxes) if not b]
    if empty:
        return out + [f'nothing drawn in {empty}']
    left, right = min(b[0] for b in boxes), w - max(b[2] for b in boxes)
    if (left or right) and not copying:
        out.append(f'{left} empty columns left, {right} right (write a cut copy: standin.py <dir> <new dir>)')
    ax, ay = a['anchor']
    if not (0 <= ax <= w and 0 < ay <= h):
        out.append(f'anchor {ax},{ay} outside the cell {w}x{h}')
    elif abs(boxes[0][3] - ay) > 1:
        out.append(f'the feet of drawing 0 end in row {boxes[0][3]}, the anchor is in row {ay}')
    if len(a['durationsMs']) != a['frames']:
        out.append(f'{len(a["durationsMs"])} durations for {a["frames"]} drawings')
    starts = np.cumsum([0, *a['durationsMs']]).tolist()
    for e in a.get('events', []):
        if e['frame'] >= a['frames'] or e['atMs'] != starts[e['frame']]:
            out.append(f'{e["name"]} at {e["atMs"]} ms, but drawing {e["frame"]} begins at {starts[min(e["frame"], a["frames"])]}')
    if name == 'attack':
        need = ('cast_start', 'hit') if m.get('cast') else ('hit',)
        out += [f'no {n} event' for n in need if n not in [e['name'] for e in a.get('events', [])]]
        points = (m.get('cast') or {}).get('emitters')
        if points is not None and len(points) != a['frames']:
            out.append(f'{len(points)} emitters for {a["frames"]} drawings')
    return out


def main() -> int:
    if len(sys.argv) not in (2, 3):
        raise SystemExit(__doc__)
    src, dst = Path(sys.argv[1]), Path(sys.argv[2]) if len(sys.argv) == 3 else None
    if dst and dst.resolve() == src.resolve():
        raise SystemExit('the copy needs a folder of its own')
    m = json.loads((src / 'manifest.json').read_text())
    bad = [f'no {n} action' for n in ('idle', 'attack') if n not in m['actions']]
    if dst:
        dst.mkdir(parents=True, exist_ok=True)
    for name, a in m['actions'].items():
        sheet = Image.open(src / a['image']).convert('RGBA')
        wrong = faults(m, name, a, sheet, bool(dst))
        bad += [f'{name}: {f}' for f in wrong]
        if not dst or wrong:
            continue
        cells = frames(a, sheet)
        boxes = [c.getbbox() for c in cells]
        l, r, (w, h) = min(b[0] for b in boxes), max(b[2] for b in boxes), a['cell']
        out = Image.new('RGBA', ((r - l) * len(cells), h))
        for i, c in enumerate(cells):
            out.paste(c.crop((l, 0, r, h)), (i * (r - l), 0))
        out.save(dst / a['image'])
        a.update(cell=[r - l, h], columns=len(cells), anchor=[a['anchor'][0] - l, a['anchor'][1]])
        if name == 'attack' and m.get('cast'):
            m['cast']['emitters'] = [[x - l, y] for x, y in m['cast']['emitters']]
        print(f'{name}: {w}x{h} -> {r - l}x{h}, anchor {a["anchor"]}')
    print(m['slug'], 'WRONG:' if bad else 'whole and cut to what is drawn')
    for b in bad:
        print('  ' + b)
    if dst and not bad:
        (dst / 'manifest.json').write_text(json.dumps(m, indent=1))
    return 1 if bad else 0


if __name__ == '__main__':
    raise SystemExit(main())
