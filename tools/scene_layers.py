#!/usr/bin/env python3
"""One flat painted strip (Flow, 4:1) -> the four 320x180 layers of a battle scene, and pictures to judge them by.

    PY=.venv/bin/python
    $PY -I tools/scene_layers.py requests/scene-graveyard.json            # layers/*.png, preview/*.png, and the checks
    $PY -I tools/scene_layers.py requests/scene-graveyard.json --colours  # only: how much of the painting each source colour takes

The painting has a colour of its own for every depth, so the depths are told apart by colour:
  1. every pixel of the painting takes the nearest of `classes` (then `regions`: [box or polygon, from, to] in painting px, "drop" = as if it were not there),
  2. a layer keeps its own classes (`behind`: the ones one sees past it); what stood in front of it is filled in with the nearest thing of the layer itself, and a layer is solid below its top
     edge (`solid`), so that nothing shows through when the layers move at different speeds (`over`: which
     classes that may cover); `fill` only fills in,
  3. every cell (`cell` painting px, or [across, down]) takes the class that covers most of it; `boost` helps the thin ones (branches, railings),
  4. the strip is wider than 320 cells: the rest lies over the other end, and the join runs where both ends look the same,
  5. the visible strip is the lowest 93 rows (the stage is 185 px high at 2x); above it the sky goes on,
     `copy` puts a thing there once more, `roll` moves the whole layer sideways (every stop must show a thing that tells the place),
  6. our own colours, a grass edge (`edge`), a stone floor (`slabs`), a light side (`rim`), a shaded disc (`round`) and the low flat
     lenses in front: mist, blown snow, wet sand, smoke, firelight (`mist`).
Alpha is 0 or 255. The checks: size, alpha, colours, the join, how far colours that touch are apart on the stage.
How far the scene is from the players' effects: tools/scene_contrast.py. How to make a new scene: .claude/skills/pixel-character/references/04-battle-scene.md.
"""
from __future__ import annotations

import argparse
import json
import random
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

ROOT = Path(__file__).resolve().parent.parent
W, H, SEEN = 320, 180, 93
NONE = -1
ORDER = ("background", "middleground", "foreground", "shadow")  # far to near: the names the game reads


def rgb(h: str) -> tuple[int, int, int]:
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))  # type: ignore[return-value]


def vote(idx: np.ndarray, cell: tuple[float, float], n: int, boost: dict[int, float]) -> np.ndarray:
    rows, cols = int(idx.shape[0] / cell[1]), int(idx.shape[1] / cell[0])
    ys = np.minimum((np.arange(idx.shape[0]) / cell[1]).astype(int), rows)
    xs = np.minimum((np.arange(idx.shape[1]) / cell[0]).astype(int), cols)
    out = np.zeros((n + 1, rows + 1, cols + 1))
    np.add.at(out, (idx, ys[:, None], xs[None, :]), 1)  # class -1 is the last row: nothing there
    for c, k in boost.items():
        out[c] *= k
    best = out[:, :rows, :cols].argmax(0)
    return np.where(best == n, NONE, best)


def join(a: np.ndarray) -> tuple[np.ndarray, int]:
    """cells wider than 320 -> 320 that follow on from themselves; and how many cells along the join do not agree"""
    extra = a.shape[1] - W
    if extra <= 2:  # the painting repeats by itself (`cell` chosen so that 320 cells are whole repeats)
        return a[:, :W], 0
    left, right = a[:, :extra], a[:, W:W + extra]
    cost = (left != right).astype(float)
    cost[:, 1:] += cost[:, :-1] * 0.5
    total = cost.copy()
    for y in range(1, total.shape[0]):
        p = np.pad(total[y - 1], 1, constant_values=1e9)
        total[y] += np.minimum(np.minimum(p[:-2] + 0.3, p[1:-1]), p[2:] + 0.3)
    x, cut = int(total[-1].argmin()), []
    for y in range(total.shape[0] - 1, -1, -1):
        cut.append(x)
        if y:
            near = range(max(0, x - 1), min(extra, x + 2))
            x = min(near, key=lambda i: total[y - 1, i] + 0.3 * (i != x))
    out = a[:, :W].copy()
    for y, c in enumerate(reversed(cut)):
        out[y, :c] = right[y, :c]
    bad = sum(int(left[y, min(c, extra - 1)] != right[y, min(c, extra - 1)]) for y, c in enumerate(reversed(cut)))
    return out, bad


def build(spec: dict) -> dict[str, np.ndarray]:
    names = list(spec["classes"])
    src = np.asarray(Image.open(ROOT / spec["raw"]).convert("RGB")).astype(int)
    pal = np.array([rgb(spec["classes"][n]) for n in names])
    idx = np.stack([((src - p) ** 2).sum(2) for p in pal]).argmin(0)

    def repaint(todo: list) -> None:
        for shape, a, b in todo:  # a box, or the corners of a polygon
            if b != "drop" and b not in names:
                names.append(b)
            inside = Image.new("1", (idx.shape[1], idx.shape[0]))
            draw = ImageDraw.Draw(inside)
            draw.rectangle(shape, fill=1) if len(shape) == 4 else draw.polygon(shape, fill=1)
            hit = np.asarray(inside) & (True if a == "*" else np.isin(idx, [names.index(n) for n in a.split(",")]))
            idx[hit] = 999 if b == "drop" else names.index(b)

    repaint(spec.get("regions", []))
    for only, left, k in spec.get("thinner", []):  # a stream k px narrower on both sides: its classes, what is there instead
        kind = np.isin(idx, [names.index(n) for n in only.split(",")])
        idx[kind & ~ndimage.binary_erosion(kind, np.ones((1, 2 * k + 1)), border_value=1)] = names.index(left)
    for body, core, points in spec.get("streams", []):  # a lava stream down a slope: its classes, [x, y, width] from the top to the foot
        for (x0, y0, w0), (x1, y1, w1) in zip(points, points[1:]):
            for f in np.linspace(0, 1, 60):
                x, y, w = x0 + (x1 - x0) * f, y0 + (y1 - y0) * f, (w0 + (w1 - w0) * f) / 2
                box = np.s_[int(y) - 7:int(y) + 8, int(x - w):int(x + w) + 1]
                idx[box] = np.where(idx[box] == names.index(core), idx[box], names.index(body))
                if w > 14:
                    idx[int(y) - 7:int(y) + 8, int(x) - 6:int(x) + 6] = names.index(core)
    print("share of the painting:", {n: f"{(idx == i).mean() * 100:.1f}%" for i, n in enumerate(names)})
    n, layers = len(names), {}
    for layer, o in spec["layers"].items():
        own = [names.index(c) for c in o["classes"]]
        farther = [names.index(c) for c in o.get("behind", [])]  # this layer is not there, one sees past it
        lay = np.where(np.isin(idx, own), idx, NONE)
        if o.get("solid") or o.get("fill"):
            # what stands in front, with the soft edge the painting has there, is filled in from beside it
            hidden = ndimage.binary_dilation(~np.isin(idx, own + farther), iterations=o.get("fringe", 7))
            near = ndimage.distance_transform_edt(hidden, sampling=(6, 1), return_distances=False, return_indices=True)
            lay = lay[near[0], near[1]]
        if o.get("solid"):
            # the bank itself: from its upper edge down there are no holes. Edges of near things (narrow and low) and things that stand on it
            # (narrow and high) do not count for the edge
            top = names.index(o["solid"])
            rows = np.arange(idx.shape[0])[:, None]
            last = np.where(np.isin(idx, farther) & ~hidden, rows + 1, 0).max(0) if farther else np.where(ndimage.binary_opening(lay == top, np.ones((31, 9))), rows, idx.shape[0]).min(0)
            bank = ndimage.grey_opening(last.astype(float), o.get("thin", 90), mode="nearest")
            bank = ndimage.grey_closing(bank, o.get("narrow", 260), mode="nearest")
            bank = np.minimum(ndimage.uniform_filter1d(bank, 45, mode="nearest"), o.get("lowest", idx.shape[0]))
            bank = np.maximum(bank, o.get("highest", 0))  # things that stand on it do not lift it
            over = np.ones(lay.shape, bool) if "over" not in o else np.isin(lay, [names.index(c) for c in o["over"]] + [NONE])
            lay = np.where((rows >= bank[None, :]) & over, top, lay)
        boost = {names.index(c): k for c, k in o.get("boost", {}).items()}
        cells = vote(lay, tuple(spec["cell"]) if isinstance(spec["cell"], list) else (spec["cell"],) * 2, n, boost)[:SEEN]
        # lone cells
        same = sum((np.roll(cells, s, a) == cells).astype(int) for s in (1, -1) for a in (0, 1))
        around = np.stack([np.roll(cells, s, a) for s in (1, -1) for a in (0, 1)])
        for y, x in zip(*np.nonzero(same == 0)):
            v, k = np.unique(around[:, y, x], return_counts=True)
            cells[y, x] = v[k.argmax()]
        # bits that float beside a thing (a branch or a wall that got too thin for a cell)
        for c in {names.index(n) for n in o.get("things", [])}:
            parts, k = ndimage.label(cells == c, np.ones((3, 3)))
            for i in np.flatnonzero(ndimage.sum_labels(np.ones(cells.shape), parts, range(1, k + 1)) < o.get("float", 12)) + 1:
                bit = parts == i
                ring = cells[ndimage.binary_dilation(bit) & ~bit]
                v, m = np.unique(ring, return_counts=True)
                cells[bit] = v[m.argmax()]
        for name, (dx, dy, left) in o.get("move", {}).items():  # one thing [cells right, cells down, what is left behind]
            at = cells == names.index(name)
            cells[at] = names.index(left)
            cells[np.roll(at, (dy, dx), (0, 1))] = names.index(name)
        cells, bad = join(cells)
        print(f"{layer}: the join has {bad} cells that do not agree")
        for only, x0, y0, x1, y1, x, y, flip in o.get("copy", []):  # a thing once more: its classes, its box, the new left top corner (cells), mirrored
            bit = cells[y0:y1, x0:x1][:, ::-1 if flip else 1].copy()
            kind = [names.index(c) for c in only.split(",")]
            ys, xs = np.nonzero(np.isin(bit, kind) & ~np.isin(cells[y:y + y1 - y0, np.arange(x, x + x1 - x0) % W], kind))  # behind what stands there
            cells[ys + y, (xs + x) % W] = bit[ys, xs]
        if o.get("rise"):  # the whole layer higher up; its lowest row goes on below (behind the nearer layers)
            cells = np.vstack([cells[o["rise"]:], np.repeat(cells[-1:], o["rise"], 0)])
        cells = np.roll(cells, o.get("roll", 0), 1)  # where the layer starts: what stands where at the first stop
        layers[layer] = cells
    spec["names"] = names
    return layers


def paint(spec: dict, layers: dict[str, np.ndarray]) -> dict[str, Image.Image]:
    names, out = spec["names"], {}
    for layer, cells in layers.items():
        a = np.zeros((H, W, 4), np.uint8)
        up = H - SEEN
        for i, n in enumerate(names):
            if n in spec["colours"]:
                a[up:][cells == i] = (*rgb(spec["colours"][n]), 255)
        o = spec["layers"][layer]
        if "sky" in o:  # level stripes: [first visible row, colour]; the first goes on up
            sky = np.isin(cells, [names.index(c) for c in o["skyClasses"]])
            for y in range(H):
                c = [c for r, c in o["sky"] if r <= y - up] or [o["sky"][0][1]]
                a[y][sky[y - up] if y >= up else slice(None)] = (*rgb(c[-1]), 255)
        for x, y, seed, steps in o.get("glow", []):  # light over a crater, no circle: uneven, with a checkered edge; [{class: colour}, half width, height], widest first
            yy, xx = np.mgrid[:SEEN, :W]
            dx, dy = (xx - x + W // 2) % W - W // 2, yy - y
            turn = np.arctan2(dy, dx)
            uneven = 1 + 0.12 * np.sin(2 * turn + seed) + 0.07 * np.sin(5 * turn + 2 * seed)
            for colours, rx, ry in steps:
                r = np.hypot(dx / rx, dy / ry) / uneven
                hit = (r <= 1) | ((r <= 1 + 3.2 / rx) & ((xx + yy) % 2 == 0))
                for c, colour in colours.items():
                    a[up:][hit & (cells == names.index(c))] = (*rgb(colour), 255)
        if "up" in o:  # above the visible strip: a colour, or the top row again (columns)
            a[:up] = a[up] if o["up"] == "repeat" else (*rgb(o["up"]), 255)
        for c, k in o.get("round", {}).items():  # a disc (moon, sun): light from the upper left, two steps darker, and spots [x, y, half width, half height] in radii
            ys, xs = np.nonzero(cells == names.index(c))
            r = (np.ptp(xs) + 1) / 2
            dx, dy = (xs - xs.min() + 0.5 - r) / r, (ys - ys.min() + 0.5 - r) / r
            for colour, off, size in k["steps"]:
                hit = (dx + off) ** 2 + (dy + off) ** 2 > size ** 2
                a[ys[hit] + up, xs[hit]] = (*rgb(colour), 255)
            for sx, sy, rx, ry in k.get("spots", []):
                hit = ((dx - sx) / rx) ** 2 + ((dy - sy) / ry) ** 2 <= 1
                a[ys[hit] + up, xs[hit]] = (*rgb(k["steps"][0][0]), 255)
        rnd = random.Random(o.get("seed", 3))
        if "rim" in o:  # one side is lighter, where it stands against the open
            side, colour, frm, to = o["rim"]
            solid = a[..., 3] > 0
            lit = solid & ~np.roll(solid, side, 1) & np.roll(solid, -side, 1) & np.roll(solid, -2 * side, 1)  # not on thin posts
            lit[:up + frm] = lit[up + to:] = False
            a[lit] = (*rgb(colour), 255)
        if "edge" in o:  # the ground: level, a short grass edge, lighter in patches
            row, colour = o["edge"]
            body = tuple(rgb(o["ground"])) + (255,)
            y0 = up + row
            kept = np.isin(cells[row:], [names.index(c) for c in o.get("keep", [])])  # painted things that lie on the ground
            a[y0:, :] = np.where(kept[..., None], a[y0:], np.array(body, np.uint8))
            patch, x = [0.0] * W, 0
            while x < W:
                w = rnd.randrange(14, 40)
                k = rnd.choice([0, 0.25, 0.8])
                for i in range(x, min(W, x + w)):
                    patch[i] = k * min(1, (i - x + 1) / 6, (x + w - i) / 6)
                x += w
            for x in range(W):
                h = rnd.choice(o.get("tufts", [0, 0, 1, 1, 2]))
                a[y0 - h:y0, x] = body
                if rnd.random() < patch[x]:
                    a[y0 - h, x] = (*rgb(colour), 255)
                for d in range(1, 6):
                    if (x + d) % 2 == 0 and rnd.random() < patch[x] * (1 - d / 6):
                        a[y0 + d - 1, x] = (*rgb(o["ground2"]), 255)
        if "slabs" in o:  # a stone floor: level joints at `rows`, slanted ones between them every so many cells
            k = o["slabs"]
            for i, (y, end) in enumerate(zip(k["rows"], k["rows"][1:] + [SEEN])):
                if i:
                    a[up + y, :] = (*rgb(k["colour"]), 255)
                for x in range(k["first"][i], k["first"][i] + W, k["every"][i]):
                    for d in range(end - y):
                        a[up + y + d, (x - d * k.get("slant", 1)) % W] = (*rgb(k["colour"]), 255)
        out[layer] = Image.fromarray(a, "RGBA")
    front = np.zeros((H, W, 4), np.uint8)
    for x0, y, w, h, colour in spec.get("mist", []):  # flat lenses: left end, row, length, thickness
        for i in range(w):
            t = min(1.0, min(i, w - 1 - i) / (w * 0.22))
            k = max(1, round(h * t ** 0.6))
            top = H - SEEN + y - k // 2
            front[top:top + k, (x0 + i) % W] = (*rgb(colour), 255)
    out["shadow"] = Image.fromarray(front, "RGBA")
    return out


def stack(imgs: dict[str, Image.Image], shift=(0, 0, 0, 0)) -> Image.Image:
    s = Image.new("RGBA", (W, H))
    for (n, im), d in zip([(k, imgs[k]) for k in ORDER], shift):
        s.alpha_composite(Image.fromarray(np.roll(np.asarray(im), -d, 1)))
    return s


def lab(c: tuple) -> np.ndarray:
    v = np.array(c[:3]) * 0.62 + np.array((6, 9, 20)) * 0.38  # as dark as the game makes it
    v = np.where(v / 255 > 0.04045, ((v / 255 + 0.055) / 1.055) ** 2.4, v / 255 / 12.92)
    x = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]]) @ v / (0.9505, 1, 1.089)
    f = np.where(x > 0.008856, np.cbrt(x), 7.787 * x + 16 / 116)
    return np.array([116 * f[1] - 16, 500 * (f[0] - f[1]), 200 * (f[1] - f[2])])


def neighbours(spec: dict, layer: str, im: Image.Image) -> str:
    """how far colours that touch in a layer are apart on the stage: under 12 one cannot tell them apart (15 for a mountain against the sky)"""
    a, called = np.asarray(im)[H - SEEN:], {rgb(v): k for k, v in spec["colours"].items()}
    pairs: dict[tuple, int] = {}
    for p, q in ((a[:, 1:], a[:, :-1]), (a[1:], a[:-1])):
        for i, j in zip(*np.nonzero((p != q).any(2) & (p[..., 3] > 0) & (q[..., 3] > 0))):
            k = tuple(sorted((tuple(p[i, j, :3].tolist()), tuple(q[i, j, :3].tolist()))))
            pairs[k] = pairs.get(k, 0) + 1
    far = sorted((float(np.linalg.norm(lab(p) - lab(q))), called.get(p, "#%02x%02x%02x" % p), called.get(q, "#%02x%02x%02x" % q)) for (p, q), n in pairs.items() if n >= 25)
    return "  ".join(f"{p}/{q} {d:.0f}" for d, p, q in far)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("spec", type=Path)
    ap.add_argument("--colours", action="store_true")
    o = ap.parse_args()
    spec = json.loads(o.spec.read_text())
    layers = build(spec)
    if o.colours:
        return
    imgs = paint(spec, layers)
    out = ROOT / "backgrounds/scenes" / spec["scene"]
    (out / "layers").mkdir(parents=True, exist_ok=True)
    (out / "preview").mkdir(exist_ok=True)
    ok = True
    for n, im in imgs.items():
        a = np.asarray(im)
        alphas = set(np.unique(a[..., 3]).tolist())
        cols = len({tuple(c) for c in a[a[..., 3] > 0][:, :3].tolist()})
        good = im.size == (W, H) and alphas <= {0, 255} and (n != "background" or alphas == {255})
        ok &= good
        # the last column against the first, compared with what is usual between neighbours
        wrap = (a[:, -1] != a[:, 0]).any(1).sum()
        usual = np.percentile((a[:, 1:] != a[:, :-1]).any(2).sum(0), 95)
        print(f"{'ok  ' if good else 'FAIL'} {n:12} {im.size} alpha {sorted(alphas)} colours {cols} opaque {(a[..., 3] > 0).mean() * 100:.0f}%  join: {wrap} rows change (95 % of neighbours: {usual:.0f})")
        im.save(out / "layers" / f"{n}.png")
        if n != "shadow":
            print("     apart on the stage:", neighbours(spec, n, im))
    sheet = Image.new("RGB", (W * 3, SEEN * 6 + 10), (200, 0, 200))
    for i, n in enumerate(ORDER):
        for k in range(3):
            t = Image.new("RGBA", (W, H), (128, 128, 128, 255))
            t.alpha_composite(imgs[n])
            sheet.paste(t.crop((0, H - SEEN, W, H)).convert("RGB"), (k * W, i * (SEEN + 2)))
    for r, at in enumerate(((0, 0, 0, 0), (45, 90, 180, 135))):
        for k in range(3):
            sheet.paste(stack(imgs, at).crop((0, H - SEEN, W, H)).convert("RGB"), (k * W, (4 + r) * (SEEN + 2)))
    sheet.resize((sheet.width * 2, sheet.height * 2), 0).save(out / "preview" / "tiles.png")
    stack(imgs).convert("RGB").save(out / "preview" / "scene.png")
    print(out / "preview" / "tiles.png")
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
