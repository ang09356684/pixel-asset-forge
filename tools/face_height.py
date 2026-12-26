#!/usr/bin/env python3
"""Does the face of a PLAYER stand high enough? A hat or feathers that are too tall push it down to where the enemies' blows are. (Enemies: no such rule.)

    $PY -I tools/face_height.py <slug>                          # the master sprites/<slug>/ (or the game's idle drawing when she or he is in it)
    $PY -I tools/face_height.py <slug> --face TOP,BOTTOM        # the face by hand: brow row and the row UNDER the mouth, cells of the picture
    $PY -I tools/face_height.py --design IMAGE --chin Y [--height 83]   # estimate from a design still: Y = px row under the mouth

Face box = from the row of the brows to the row of the mouth; no beard, no fringe. chin / brow = cells from the soles up to the bottom / top of that box.
The face is found by skin colour, as preview/face_box.ts of the game does; a box in OWN_BOX of face_measure.ts wins for a character of the game.

Where the two limits come from (2026-12-24, 21 players x 23 enemies of the game): every blow and cast on the real stage, the face box of each player moved
up and down on her or his own body, the most of it any enemy hides. The lowest chin with every enemy at 12 % or less was 54 to 58 cells (median 56),
depending on the width and place of the face. At 53 and lower all 21 fail; at 54 16 fail, at 55 12, at 56 7, at 57 2, at 58 none (most 9 %).
Measure again when the enemies' effects change. The real check is face_cover*.test.ts of the game after the import.
"""
import argparse, json, os, re, statistics, sys
from pathlib import Path
import numpy as np
from PIL import Image

SAFE, LOW = 58, 54
F = Path(__file__).resolve().parent.parent
GAME = Path(__file__).resolve().parent.parent
SPRITES = GAME / "game-ready/player"


def own_boxes():
    f = GAME / "preview/face_measure.ts"
    line = next((l for l in f.read_text().splitlines() if l.startswith("const OWN_BOX")), "") if f.is_file() else ""
    return {s: [int(v) for v in b.split(",")] for s, b in re.findall(r"(\w+): \[([\d, ]+)\]", line)}


def find(a, anchor_y, rows):
    """(brow row, row under the mouth) or None: the largest patch of light peach in the upper 40 % of the figure"""
    r, g, b, al = (a[..., i].astype(int) for i in range(4))
    skin = (al > 0) & (r >= 235) & (r - g >= 15) & (r - g <= 45) & (g - b >= 12) & (g - b <= 50) & (b >= 155)
    top = max(0, round(anchor_y - rows))
    skin[:top] = False; skin[int(top + rows * 0.4) + 1:] = False
    left, best = set(zip(*np.nonzero(skin))), []
    while left:
        todo = [left.pop()]; patch = []
        while todo:
            y, x = todo.pop(); patch.append((y, x))
            for n in ((y + dy, x + dx) for dy in (-1, 0, 1) for dx in (-1, 0, 1)):
                if n in left:
                    left.remove(n); todo.append(n)
        best = max(best, patch, key=len)
    if len(best) < 15:
        return None
    ys, xs = [p[0] for p in best], [p[1] for p in best]
    if any(not 5 <= n <= 13 for n in (max(ys) + 1 - min(ys), max(xs) + 1 - min(xs))):
        return None
    return int(min(ys)) - 2, int(max(ys)) + 1          # the rows of eyes and brows lie above the patch, under a fringe


def in_game(slug, boxes):
    """-> (chin, brow, how) of a character of the game, or None when no face is found"""
    m = json.loads((SPRITES / slug / "manifest.json").read_text())
    idle = m["actions"]["idle"]; ay = idle["anchor"][1]; w, h = idle["cell"]
    if slug in boxes:
        y0, y1 = boxes[slug][1], boxes[slug][3]; how = "OWN_BOX"
    else:
        got = find(np.array(Image.open(SPRITES / slug / idle["image"]).convert("RGBA").crop((0, 0, w, h))), ay, m["bodyHeightRows"])
        if not got:
            return None
        (y0, y1), how = got, "found"
    return round(ay - y1), round(ay - y0), how


def verdict(chin):
    if chin >= SAFE:
        return f"OK: {SAFE} or more, every player passed there"
    if chin >= LOW:
        return f"CLOSE: {LOW} to {SAFE - 1} passes only for some faces; run face_cover*.test.ts after a trial import, or raise the face now"
    return f"TOO LOW: under {LOW} the blows hide more than 12 %; raise the face (references/03, 2.4)"


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("slug", nargs="?"); ap.add_argument("--face"); ap.add_argument("--design"); ap.add_argument("--chin", type=float)
    ap.add_argument("--height", type=int, default=83)
    o = ap.parse_args()
    boxes = own_boxes()
    roster = {}
    for d in sorted(SPRITES.iterdir()) if SPRITES.is_dir() else []:
        if d.name != o.slug and (d / "manifest.json").is_file() and (got := in_game(d.name, boxes)):
            roster[d.name] = got
    if o.design:
        if o.chin is None:
            sys.exit("--design needs --chin Y (px row of the picture just under the mouth)")
        a = np.array(Image.open(o.design).convert("RGBA")).astype(int)
        on = a[..., 3] > 127
        if on.all():
            on = np.abs(a[..., :3] - a[0, 0, :3]).sum(axis=2) > 90
        ys = np.nonzero(on.sum(axis=1) > 2)[0]
        chin = round((ys[-1] + 1 - o.chin) / (ys[-1] + 1 - ys[0]) * o.height)
        print(f"{o.design}: figure px rows {ys[0]}-{ys[-1]}, chin about {chin} cells above the ground at {o.height} rows (an estimate, measure the master again)")
    else:
        if not o.slug:
            sys.exit("give a slug or --design")
        master = F / f"sprites/{o.slug}/{o.slug}.png"
        if (SPRITES / o.slug / "manifest.json").is_file() and not o.face:
            got = in_game(o.slug, boxes)
        else:
            a = np.array(Image.open(master).convert("RGBA")); ay = json.loads(master.with_suffix(".json").read_text())["anchor"][1]
            rows = [int(v) for v in o.face.split(",")] if o.face else find(a, ay, a.shape[0])
            got = (round(ay - rows[1]), round(ay - rows[0]), "by hand" if o.face else "found") if rows else None
        if not got:
            sys.exit(f"{o.slug}: no face found by colour: give the brow row and the row under the mouth, --face TOP,BOTTOM")
        chin, brow = got[:2]
        print(f"{o.slug}: chin {chin}, brow {brow} cells above the ground (face {got[2]})")
    if roster:
        for i, name in enumerate(("chin", "brow")):
            v = {s: r[i] for s, r in roster.items()}
            print(f"  {len(v)} players of the game: {name} lowest {min(v.values())} ({min(v, key=v.get)}), median {statistics.median(v.values()):g}")
    print(f"  {verdict(chin)}")


main()
