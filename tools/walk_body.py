#!/usr/bin/env python3
"""Walk drawings from a clip: the clip's frames, repaired with the master's own cells, as a JSON of steps says.

    $PY -I tools/walk_body.py <slug> [--config requests/<slug>-walk_body.json] [--out DIR] [--check DIR]

frames/<slug>-walk-noline -> frames/<slug>-walk-body (only a folder this tool made is replaced). --check compares every frame cell by cell with DIR
and exits 1 on a difference: use it with --out <scratch folder>.

JSON keys
  source, origin [x,y]   the frames folder; where the master's cell 0,0 is in a clip frame (default: spriteAt of frames.json)
  picks                  the frames that are repaired, by number. With `layers` they are the output numbers 0..n-1
  stride, ground, note   copied into frames.json (walkBody)
  parts                  {name: region}. A region is a name, a list of boxes [x0,y0,x1,y1] in master cells (inclusive, null = open),
                         or {"in": boxes|name, "out": boxes|name}
  layers                 optional: [{"frames": [one source frame per pick], "steps": [...]}] laid over each other in this order (legs from two moments)
  steps                  what is done to each drawing, in order. Every step may have
                         "frames": [..] or "except": [..]; "offset": [dx,dy] or {"frame": [dx,dy]} (moves its region and the pasted part)

colour = a numpy expression over r g b h(0-360) s v(0-1) lum, e.g. "(s>.5)&(h<12)"
  clear    region, colour?                   empty the cells
  paste    part, front?{colour,near_from_x}  the master's opaque cells of the part; `front`: a cell of that colour (or, from column near_from_x, beside it) stays
  only     rules [{colour, in|not_in}]       a colour outside its place: taken off from the edge inwards, the rest gets the commonest colour beside it
  specks   size                              loose pieces under `size` cells go (needs scipy)
  crumbs   passes, low?                      cells with no neighbour go; inside `low` also those with one
  thin     keep_master?                      threads one cell wide go, until none is left
  holes    min, region?, colour?             an empty cell with `min` of 4 neighbours is filled (black)
  outline  colour?, below?, keep_master?     edge cells (darker than `below`) get the one outline colour
  relight  from, from_not?, region?, not?, keep_master?, centre?
                                             inner cells, in the order of their light in the clip, get the master's colours of `from` in the same order
  bob      row?                              1 row down: everything, or only below master row `row` (that row is then there twice)
  raise    rows {"frame": [canvas rows]}     that row is taken out: what is above it goes 1 row down
  soles    row, left {"frame": x}, width, keep_all?  clears the drawn line beside the planted foot and makes its sole one dark row
"""
import argparse, collections, json, shutil, sys
from pathlib import Path
import numpy as np
from PIL import Image

F = Path(__file__).resolve().parent.parent
LUM = [.3, .59, .11]


def lum(c):
    return np.asarray(c)[..., :3].astype(float) @ LUM


def near(on):
    p = np.pad(on, 1)
    return p[:-2, 1:-1].astype(int) + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:]


def colour(expr, a):
    """the cells of `a` (any shape x 3 or 4) for which the expression holds"""
    r, g, b = (a[..., k].astype(int) for k in range(3))
    mx, mn = np.maximum(np.maximum(r, g), b), np.minimum(np.minimum(r, g), b); d = mx - mn; dd = np.where(d == 0, 1, d)
    h = np.where(mx == r, (g - b) / dd % 6, np.where(mx == g, (b - r) / dd + 2, (r - g) / dd + 4)) * 60
    env = {"r": r, "g": g, "b": b, "h": np.where(d == 0, 0, h), "s": d / np.maximum(mx, 1), "v": mx / 255, "lum": lum(a)}
    return eval(expr, {"__builtins__": {}}, env)


def rgba(hexa):
    return np.array([int(hexa.lstrip("#")[k:k + 2], 16) for k in (0, 2, 4)] + [255], np.uint8)


class Walk:
    def __init__(self, cfg, master, origin):
        self.cfg, self.M, (self.X, self.Y) = cfg, master, origin
        self.mo = master[..., 3] > 0

    def region(self, spec, x, y):
        """mask over coordinate grids x, y (master cells)"""
        if spec is None:
            return np.ones(x.shape, bool)
        if isinstance(spec, str):
            return self.region(self.cfg["parts"][spec], x, y)
        if isinstance(spec, dict):
            m = self.region(spec.get("in"), x, y)
            return m & ~self.region(spec["out"], x, y) if "out" in spec else m
        m = np.zeros(x.shape, bool)
        for x0, y0, x1, y1 in spec:
            k = np.ones(x.shape, bool)
            if x0 is not None: k &= x >= x0
            if y0 is not None: k &= y >= y0
            if x1 is not None: k &= x <= x1
            if y1 is not None: k &= y <= y1
            m |= k
        return m

    def run(self, a, steps, i, own, said):
        """steps on drawing i (number as in picks); `own` collects the cells that come from the master"""
        X, Y, M, mo = self.X, self.Y, self.M, self.mo
        my, mx = np.mgrid[:M.shape[0], :M.shape[1]]
        for s in steps:
            if i in [*s.get("except", [])] or ("frames" in s and i not in s["frames"]):
                continue
            o = s.get("offset", [0, 0]); dx, dy = o.get(str(i), [0, 0]) if isinstance(o, dict) else o
            yy, xx = np.mgrid[:a.shape[0], :a.shape[1]]; rx, ry = xx - X - dx, yy - Y - dy
            on, op = a[..., 3] > 0, s["op"]
            here = self.region(s.get("region"), rx, ry)
            if op == "clear":
                a[here & (colour(s["colour"], a) if "colour" in s else True)] = 0
            elif op == "paste":
                part, front = mo & self.region(s["part"], mx, my), s.get("front")
                for y, x in zip(*np.where(part)):
                    v, u = Y + dy + y, X + dx + x
                    if front:
                        hit = lambda q, p: bool(colour(front["colour"], a[q, p]))
                        if hit(v, u) or (a[v, u, 3] and x >= front.get("near_from_x", 10 ** 6) and any(hit(q, p) for q in range(v - 1, v + 2) for p in range(u - 1, u + 2))):
                            continue
                    a[v, u] = M[y, x]; own[v, u] = True
            elif op == "only":
                bad = np.zeros(on.shape, bool)
                for r in s["rules"]:
                    outside = self.region(r["not_in"], rx, ry) if "not_in" in r else ~self.region(r["in"], rx, ry)
                    bad |= on & colour(r["colour"], a) & outside
                while True:
                    go = bad & (near(a[..., 3] > 0) < 4)
                    if not go.any(): break
                    a[go] = 0; bad &= ~go; said["taken off"] += int(go.sum())
                for y, x in zip(*np.where(bad)):
                    c = [tuple(a[v, u]) for v in range(y - 1, y + 2) for u in range(x - 1, x + 2) if a[v, u, 3] and not bad[v, u]]
                    a[y, x] = collections.Counter(c).most_common(1)[0][0]; said["recoloured"] += 1
            elif op == "specks":
                from scipy import ndimage
                lab, _ = ndimage.label(on); size = np.bincount(lab.ravel()); a[(lab > 0) & (size[lab] < s["size"])] = 0
            elif op == "crumbs":
                low = self.region(s["low"], rx, ry) if "low" in s else np.zeros(on.shape, bool)
                for _ in range(s.get("passes", 1)):
                    on = a[..., 3] > 0; go = on & ((near(on) == 0) | (low & (near(on) == 1))); a[go] = 0; said["crumbs"] += int(go.sum())
            elif op == "thin":
                while True:
                    on = a[..., 3] > 0; go = on & (near(on) < 2) & here & (~own if s.get("keep_master") else True)
                    if not go.any(): break
                    a[go] = 0; said["thin"] += int(go.sum())
            elif op == "holes":
                hole = ~on & (near(on) >= s["min"]) & here; a[hole] = rgba(s.get("colour", "000000")); said["holes"] += int(hole.sum())
            elif op == "outline":
                e = on & (near(on) < 4) & here & (lum(a) < s.get("below", 10 ** 6)) & (~own if s.get("keep_master") else True)
                a[e] = rgba(s.get("colour", "000000"))
            elif op == "relight":
                src = mo & self.region(s["from"], mx, my) & (near(mo) == 4)
                if "from_not" in s: src &= ~colour(s["from_not"], M)
                ref = M[src]; ref = ref[np.argsort(lum(ref), kind="stable")]
                k = on & (near(on) == 4) & here & (~own if s.get("keep_master") else True)
                if "not" in s: k &= ~colour(s["not"], a)
                r, c = np.where(k)
                if len(r) and len(ref):
                    v = np.argsort(lum(a[r, c]), kind="stable")
                    at = ((np.arange(len(v)) + (.5 if s.get("centre") else 0)) * len(ref) / len(v)).astype(int)
                    a[r[v], c[v], :3] = ref[at][:, :3]
            elif op == "bob":
                b = a.copy()
                if s.get("row") is None:
                    b[1:] = a[:-1]; b[0] = 0
                else:
                    b[Y + s["row"] + 1:] = a[Y + s["row"]:-1]
                a[:] = b
                m = own.copy()
                if s.get("row") is None: own[1:] = m[:-1]
                else: own[Y + s["row"] + 1:] = m[Y + s["row"]:-1]
            elif op == "raise":
                for w in s["rows"].get(str(i), []):
                    a[:w] = a[1:w + 1].copy(); own[:w] = own[1:w + 1].copy()
            elif op == "soles":
                row, left = Y + s["row"], X + s["left"][str(i)]; right = left + s["width"]
                if i not in s.get("keep_all", []):
                    a[row:, :left - 1] = 0; a[row:, right + 1:] = 0
                for x in range(left - 1, right + 1):
                    if (a[row - 1:row + 1, x - 1:x + 2, 3] > 0).all() and lum(a[row - 1, x]) > 30:
                        a[row, x] = a[row - 1, x]
            else:
                sys.exit(f"unknown step {op!r}")
        return a


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("slug"); ap.add_argument("--config", type=Path); ap.add_argument("--out", type=Path); ap.add_argument("--check", type=Path)
    o = ap.parse_args()
    N = o.slug
    path = o.config or F / f"requests/{N}-walk_body.json"
    cfg = json.loads(path.read_text())
    src = F / cfg.get("source", f"frames/{N}-walk-noline"); out = o.out or F / f"frames/{N}-walk-body"
    j = json.loads((src / "frames.json").read_text())
    W = Walk(cfg, np.array(Image.open(F / f"sprites/{N}/{N}.png").convert("RGBA")), cfg.get("origin", j.get("spriteAt")))
    if out.exists():
        made = json.loads((out / "frames.json").read_text()).get("walkBody", {}) if (out / "frames.json").is_file() else {}
        if made.get("tool") != "tools/walk_body.py":
            sys.exit(f"{out} exists and this tool did not make it: give --out")
        shutil.rmtree(out)
    shutil.copytree(src, out)
    load = lambda i: np.array(Image.open(src / f"frames/frame_{i:03d}.png").convert("RGBA"))
    for n, i in enumerate(cfg["picks"]):
        said = collections.Counter()
        if "layers" in cfg:
            a = None
            for layer in cfg["layers"]:
                b = load(layer["frames"][n]); b = W.run(b, layer["steps"], i, np.zeros(b.shape[:2], bool), said)
                if a is None: a = np.zeros_like(b)
                a[b[..., 3] > 0] = b[b[..., 3] > 0]
        else:
            a = load(i)
        a = W.run(a, cfg.get("steps", []), i, np.zeros(a.shape[:2], bool), said)
        Image.fromarray(a).save(out / f"frames/frame_{i:03d}.png")
        rows, cols = np.where((a[..., 3] > 0).any(1))[0], np.where((a[..., 3] > 0).any(0))[0]
        print(f"{i:3d} rows {rows[0] - W.Y} to {rows[-1] - W.Y}, right of the anchor {cols[-1] - int(j['anchor'][0])}  {dict(said) or ''}")
    j["walkBody"] = {"tool": "tools/walk_body.py", "config": str(path.relative_to(F)) if path.is_relative_to(F) else path.name, "picks": cfg["picks"],
                     **{k: cfg[k] for k in ("stride", "ground", "note") if k in cfg}}
    (out / "frames.json").write_text(json.dumps(j, ensure_ascii=False, indent=2))
    if o.check:
        differ = {}
        for p in sorted((o.check / "frames").glob("*.png")):
            a, b = (np.array(Image.open(q).convert("RGBA")) for q in (p, out / "frames" / p.name))
            d = (a != b).any(-1) & ((a[..., 3] > 0) | (b[..., 3] > 0))
            if d.any(): differ[p.name] = int(d.sum())
        print(f"check against {o.check}: " + (f"DIFFERENT {differ}" if differ else "cell for cell the same"))
        sys.exit(1 if differ else 0)


if __name__ == "__main__":
    main()
