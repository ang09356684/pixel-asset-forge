#!/usr/bin/env python3
"""Draw the bar of a straight long weapon (rule, staff, spear, blade) again with the master's measures; the hands and the body stay Flow's.

    $PY tools/long_weapon.py --pose art/pixel/scholar-raise-g1/scholar-raise.png --out OUT.png --start 22.3,37.2 --degrees 0 --length 27.6 \\
        --bands "-2.25:#1e130f,-1.2:#d8b072,-0.15:#f8ead0,4.5:#c79e64,5.55:#1e130f,6.6" \
        --clear "34-43:38-59,36-42:23-37" --tip "34-42:53-59>-4,0" --in-front "35:23-37,35-41:13-22,34-38:39-44,39-43:37-44" --ticks "#f8ead0,1.5,3,4,1,3,#422c1f"

Why: Flow draws the hands, sleeves and forearms on a long weapon well, but the weapon itself comes back thinner, longer or with other marks than the
master's (scholar 2026-12-24: 1-2 cells thinner, 2-4 cells longer), and turning the master's weapon on this machine gives a stepped edge.

How: the bar is a set of parallel bands along one line, so every pose gets the same width, colours and marks whatever its slope.
  --start     x,y of the point where the bar begins, on the upper inner edge (cells of the picture; fractions allowed)
  --degrees   slope: 0 level, + down to the right, - up to the right
  --length    cells along the bar
  --bands     across the bar, from above: where each band begins : its colour, and last where the bar ends
  --clear     cells to empty first (Flow's own bar), as rows:columns, e.g. "34-43:38-59,36-42:23-37"
  --tip       cells of Flow's tip and the whole cells to move it, e.g. "34-43:53-59>-4,0"
  --in-front  cells of the picture (hands, cuffs) that are laid on top again at the end
  --ticks     dark marks on the upper edge of one band: its colour,first,every,every how many a long one,short,long,colour, e.g. "#f8ead0,1.5,3,4,1,3,#422c1f"
Measure --bands once on the master (its weapon at its own slope) and use the same line for every pose. The json of the pose is copied with `barRedrawn` added.
In a script: import across, bar, ticks (see requests/scholar-fix_poses.py)."""
from __future__ import annotations
import argparse, json, sys
from pathlib import Path
import numpy as np
from PIL import Image


def across(shape, start, degrees):
    """for every cell: how far along the bar (t) and how far below its upper inner edge (v)"""
    yy, xx = np.mgrid[:shape[0], :shape[1]]; th = np.deg2rad(degrees); dx, dy = xx + .5 - start[0], yy + .5 - start[1]
    return dx * np.cos(th) + dy * np.sin(th), -dx * np.sin(th) + dy * np.cos(th)


def bar(cells, start, degrees, t0, t1, bands):
    """paint the bands [(from, to, rgba), ...] on `cells`, from t0 to t1 along the bar"""
    t, v = across(cells.shape, start, degrees); k = (t >= t0) & (t < t1)
    for a, b, c in bands: cells[k & (v >= a) & (v < b)] = c


def ticks(cells, face, start, degrees, ends, ink, first=1.5, every=3, long_every=4, short=1, long=3):
    """dark marks on the upper edge of `face` (a mask); a mark whose edge is hidden (by a hand) is left out. returns how many were drawn"""
    th = np.deg2rad(degrees); n = k = 0; q = ends[0] + first
    while q < ends[1]:
        x = int(np.floor(start[0] + q * np.cos(th))); top = start[1] + (x + .5 - start[0]) * np.tan(th); size = long if k % long_every == 0 else short
        if 0 <= x < cells.shape[1]:
            y = [r for r in np.where(face[:, x])[0] if r + .5 - top <= size + .5]
            if y and y[0] - top < 1: cells[y[:size], x, :3] = ink[:3]; n += 1
        q += every; k += 1
    return n


def colour(s): s = s.strip().lstrip("#"); return tuple(int(s[i:i + 2], 16) for i in (0, 2, 4)) + (255,)
def span(s): a, _, b = s.partition("-"); return int(a), int(b or a)
def area(text, shape):
    m = np.zeros(shape[:2], bool)
    for part in filter(None, (text or "").split(",")):
        r, c = part.split(":"); (a, b), (x, z) = span(r), span(c); m[a:b + 1, x:z + 1] = True
    return m


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    for n, must in (("pose", 1), ("out", 1), ("start", 1), ("degrees", 1), ("length", 1), ("bands", 1), ("clear", 0), ("tip", 0), ("in-front", 0), ("ticks", 0)): p.add_argument("--" + n, required=bool(must))
    argv = sys.argv[1:]; args = []                                     # values such as -28 or "-2.25:..." begin with a minus sign
    while argv: a = argv.pop(0); args.append(a + "=" + argv.pop(0) if a.startswith("--") and "=" not in a and a != "--help" and argv else a)
    o = p.parse_args(args); src = Path(o.pose); out = Path(o.out)
    if out.resolve() == src.resolve(): sys.exit("--out must be another file than --pose")
    was = np.array(Image.open(src).convert("RGBA")); was[was[..., 3] < 128] = 0; pad = 12; a = np.pad(was, ((pad, pad), (pad, pad), (0, 0)))
    big = lambda text: np.pad(area(text, was.shape), pad); start = tuple(float(v) + pad for v in o.start.split(",")); deg, length = float(o.degrees), float(o.length)
    parts = o.bands.split(","); edges = [float(b.split(":")[0]) for b in parts]; bands = [(edges[i], edges[i + 1], colour(parts[i].split(":")[1])) for i in range(len(parts) - 1)]
    keep = a.copy(); a[big(o.clear)] = 0
    if o.tip: where, by = o.tip.split(">"); dx, dy = map(int, by.split(",")); tip = big(where) & (keep[..., 3] > 0); a[tip] = 0
    bar(a, start, deg, 0, length, bands); n = 0
    if o.ticks:
        c, *num, ink = o.ticks.split(","); first, every, le, sh, lo = float(num[0]), *map(int, num[1:]); n = ticks(a, (a == colour(c)).all(-1) & (across(a.shape, start, deg)[0] < length), start, deg, (0, length), colour(ink), first, every, le, sh, lo)
    if o.tip: ys, xs = np.where(tip); a[ys + dy, xs + dx] = keep[ys, xs]
    front = big(o.in_front) & (keep[..., 3] > 0); a[front] = keep[front]
    ys, xs = np.where(a[..., 3] > 0); y0, x0 = ys.min(), xs.min(); a = a[y0:ys.max() + 1, x0:xs.max() + 1]; mx, my = int(pad - x0), int(pad - y0)
    j = src.with_suffix(".json"); d = json.loads(j.read_text()) if j.exists() else {}
    for k in ("masterAt", "anchor"):
        if d.get(k): d[k] = [d[k][0] + mx, d[k][1] + my]
    d.update(size=[a.shape[1], a.shape[0]], barRedrawn={"tool": "tools/long_weapon.py", "from": str(src), "start": o.start, "degrees": deg, "length": length, "bands": o.bands, "tip": o.tip, "ticks": o.ticks})
    out.parent.mkdir(parents=True, exist_ok=True); Image.fromarray(a, "RGBA").save(out); out.with_suffix(".json").write_text(json.dumps(d, indent=1, ensure_ascii=False) + "\n"); print(out, d["size"], "ticks", n)


if __name__ == "__main__": main()
