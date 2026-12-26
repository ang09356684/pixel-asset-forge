"""Shared by requests/<slug>-fix_attack.py: read a read picture, write sprites/<slug>-<pose>/."""
import json, shutil, sys
from pathlib import Path
import numpy as np
from PIL import Image

PAD = 4


def read(slug, pose):
    d = Path(f"art/pixel/{slug}-{pose}-g1"); a = np.array(Image.open(d / f"{slug}-{pose}.png").convert("RGBA")); a[a[..., 3] < 128] = 0
    return a, json.loads((d / f"{slug}-{pose}.json").read_text())["masterAt"]


def on(a): return a[..., 3] > 0


def lay(a, top): a[on(top)] = top[on(top)]


def moved(a, step):
    """step(x, y) -> cells to the right (negative: left). -> picture with PAD columns on both sides"""
    o = np.zeros((a.shape[0], a.shape[1] + 2 * PAD, 4), np.uint8)
    for y, x in zip(*np.where(on(a))):
        o[y, x + PAD + step(x, y)] = a[y, x]
        if x + 1 < a.shape[1] and a[y, x + 1, 3]:          # two neighbours that part: the right one is drawn out over the gap
            for t in range(x + step(x, y) + 1, x + 1 + step(x + 1, y)):
                o[y, t + PAD] = a[y, x + 1]
    return o


def sheared(a, box, down):
    """A forearm lowered (or raised) column by column. box = (x0, y0, x1, y1), inclusive: the arm, sleeve and hand. down(x) -> rows
    down for column x (negative: up); 0 at the elbow side, more towards the hand. What the box leaves empty stays empty."""
    x0, y0, x1, y1 = box
    piece = np.zeros_like(a); piece[y0:y1 + 1, x0:x1 + 1] = a[y0:y1 + 1, x0:x1 + 1]
    o = a.copy(); o[on(piece)] = 0
    for y, x in zip(*np.where(on(piece))):
        assert 0 <= y + down(x) < a.shape[0], ("sheared out of the picture", int(x), int(y))
        o[y + down(x), x] = a[y, x]
    return o


LINE = (0x1e, 0x13, 0x0f, 255)                                            # the usual outline colour (master.line of most specs)


def beside(m):
    """cells that touch m side by side"""
    s = np.zeros_like(m); s[1:] |= m[:-1]; s[:-1] |= m[1:]; s[:, 1:] |= m[:, :-1]; s[:, :-1] |= m[:, 1:]
    return s


def edges(a): return on(a) & beside(~on(a))


def edges_after(a, step):
    """where the edge cells of `a` are after moved(a, step): the `was` of closed()"""
    was = np.zeros((a.shape[0], a.shape[1] + 2 * PAD), bool)
    for y, x in zip(*np.where(edges(a))): was[y, x + PAD + step(x, y)] = True
    return was


def closed(a, was, line=LINE):
    """Outline beside every light cell that a change laid open. was: bool, the cells that were on an edge before (not outlined again)."""
    lum = a[..., :3] @ np.array([.3, .59, .11]); bare = edges(a) & (lum >= 40) & ~was
    a[beside(bare) & ~on(a)] = line
    return a


def write(tool, out, slug, pose, a, at, note):
    """at: where the master's x 0, y 0 sits in `a`"""
    mrec = json.loads(Path(f"sprites/{slug}/{slug}.json").read_text())
    ys, xs = np.where(on(a)); x0, y0 = int(xs.min()), int(ys.min()); a = a[y0:ys.max() + 1, x0:xs.max() + 1]
    at = [int(at[0]) - x0, int(at[1]) - y0]; n = f"{slug}-{pose}"; d = Path(out) / n
    assert a.shape[0] == mrec["size"][1] + at[1], (n, "the soles moved", a.shape, at)
    rec = {"schema": mrec["schema"], "tool": tool, "kind": "pose", "name": n, "masterAt": at,
           "anchor": [mrec["anchor"][0] + at[0], mrec["anchor"][1] + at[1]], "size": [a.shape[1], a.shape[0]], "cells": int(on(a).sum()), "madeFrom": note}
    if d.exists():
        if not (d / "made-by-fix_attack").exists(): sys.exit(f"{d} exists and is not from a fix_attack script")
        shutil.rmtree(d)
    d.mkdir(parents=True); (d / "made-by-fix_attack").write_text(tool + "\n")
    Image.fromarray(a, "RGBA").save(d / f"{n}.png"); (d / f"{n}.json").write_text(json.dumps(rec, indent=1) + "\n")
    print(f"{n:18} {rec['size']} masterAt {at} anchor {rec['anchor']}")
