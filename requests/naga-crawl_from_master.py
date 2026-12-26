#!/usr/bin/env python3
"""naga only: the six drawings of a push (crawl1-6), made from the master alone (no request, no cell drawn by hand). The way of naga-standin.py / naga-crawl.py, measured again on the master.

    $PY requests/naga-crawl_from_master.py   (from the workspace, after requests/naga-anchor.py; run it again after the master is rebuilt, then `build naga walk --force`)

A push moves her D cells in N drawings. Drawings 1-3: the back of the coil lies still on the ground and the front of the belly reaches forward; 4-6: the front lies still and the coil is pulled up.
Rows down to HIP are never bent. Below, each row is pulled apart between X0 (right of the violet belly) and X1: what is left of X0 goes forward, what is right of X1 goes back, the scales between are spread.
The cloth on the right, the far hand and the tip of the tail are lifted off first (KEEP), so nothing in front of the coil is spread. While the coil is long everything above row SINK is 1 cell lower (row SINK is left out); the ends of the hair follow one drawing later."""
import json, shutil, sys
from pathlib import Path
import numpy as np
from PIL import Image

D, N, HIP, LOW, X1, SINK, L, R = 12, 6, 57, 76, 46, 72, 8, 10
DOWN, HAIR, TAIL = (0, 0, 1, 1, 1, 0), (0, 0, 0, 1, 1, 1), (1, 1, 0, -1, -1, 0)
m, rec = np.array(Image.open("sprites/naga/naga.png").convert("RGBA")), json.loads(Path("sprites/naga/naga.json").read_text()); H, W = m.shape[:2]; assert (W, H) == (63, 86)
LINE = np.array([0, 0, 0, 255], np.uint8); lum = lambda c: c[..., :3] @ np.array([.3, .59, .11])
keep = np.zeros((H, W), bool); keep[:HIP + 1] = True; keep[53:HIP + 1, 51:] = False          # all of her down to the hip but not the tail
keep[58:60, 41:51] = True; keep[58:64, 37:44] = True; keep[64:66, 40:43] = True; keep[66:68, 40:42] = True   # the far hand's fingers, the cloth on the right
keep &= m[..., 3] > 0; up, low = m.copy(), m.copy(); up[~keep] = 0; low[keep] = 0
for y in range(64, 68): low[y, 40:43][keep[y, 40:43]] = low[y, 44]                           # the coil behind the cloth: the cell to the right of it
for y in (55, 56): low[y, 50] = LINE; up[y, 51] = LINE                                       # finger and tail touch in the master; apart, each needs its outline


def beside(a):
    s = np.zeros_like(a); s[1:] |= a[:-1]; s[:-1] |= a[1:]; s[:, 1:] |= a[:, :-1]; s[:, :-1] |= a[:, 1:]
    return s


def push(k):
    t = (k + .5) / N; off = round(D * min(t, 1 - t)); o = np.zeros((H, L + W + R, 4), np.uint8); x = np.arange(-L, W + R)
    for y in range(H):
        u = float(np.clip((y - HIP) / (LOW - HIP), 0, 1)); fr = off * u * u * (3 - 2 * u); x0 = 24 if y < 66 else 22
        if y < 64:                                                                        # column and tail are apart here
            src = np.rint(np.interp(x, [-L - fr, x0 - fr, X1, X1 + 1], [-L, x0, X1, X1 + 1])).astype(int); ok = (src >= 0) & (src < X1); o[y, ok] = low[y, src[ok]]
            s = off + TAIL[k]; o[y, L + X1 + s:L + W + s][low[y, X1:, 3] > 0] = low[y, X1:][low[y, X1:, 3] > 0]
        else:
            s = off + (TAIL[k] if y < 66 else 0); src = np.rint(np.interp(x, [-L - fr, x0 - fr, X1 + s, W + R + s], [-L, x0, X1, W + R])).astype(int); ok = (src >= 0) & (src < W); o[y, ok] = low[y, src[ok]]
    on = up[..., 3] > 0; o[:, L:L + W][on] = up[on]
    if DOWN[k]: o = np.concatenate([np.zeros_like(o[:1]), o[:SINK], o[SINK + 1:]])
    if HAIR[k] != DOWN[k]:                                                                  # the ends of the hair hang one drawing behind
        h = np.zeros(o.shape[:2], bool); h[13 + DOWN[k]:36 + DOWN[k], L + 46:] = True; h &= o[..., 3] > 0; c = o.copy(); o[h] = 0; ys, xs = np.where(h); o[ys + HAIR[k] - DOWN[k], xs] = c[ys, xs]
    on = o[..., 3] > 0; bare = on & beside(~on) & (lum(o) >= 70); was = np.zeros_like(on); a0 = m[..., 3] > 0; e = beside(~a0) & a0 & (lum(m) >= 70); light = {tuple(c) for c in m[e]}
    grow = beside(bare & ~np.array([[tuple(o[y, i]) in light if bare[y, i] else False for i in range(o.shape[1])] for y in range(H)])) & ~on; grow[-1] = False; o[grow] = LINE
    return o, int(grow.sum())


P = [push(k) for k in range(N)]; e = []
for k, (o, g) in enumerate(P):
    on = o[..., 3] > 0; xs, ys = np.where(on.any(0))[0], np.where(on.any(1))[0]; x0, x1, y0 = int(xs[0]), int(xs[-1]) + 1, int(ys[0]); p = o[y0:, x0:x1]; at = [L - x0, -y0]; b = np.where(on[-3:].any(0))[0] - L; e.append((int(b[0]), int(b[-1])))
    r = {"schema": rec["schema"], "tool": "requests/naga-crawl_from_master.py", "kind": "pose", "name": f"naga-crawl{k + 1}", "masterAt": at, "anchor": [rec["anchor"][0] + at[0], rec["anchor"][1] + at[1]], "size": [int(p.shape[1]), int(p.shape[0])], "cells": int(on.sum()), "madeFrom": f"push {k + 1} of {N}"}
    out = Path(f"sprites/naga-crawl{k + 1}")
    if out.exists():
        if not (out / "made-by-naga-crawl").exists(): sys.exit(f"{out} exists and is not from this script")
        shutil.rmtree(out)
    out.mkdir(parents=True); (out / "made-by-naga-crawl").write_text("requests/naga-crawl_from_master.py\n"); Image.fromarray(p.copy(), "RGBA").save(out / f"naga-crawl{k + 1}.png"); (out / f"naga-crawl{k + 1}.json").write_text(json.dumps(r, indent=1, ensure_ascii=False) + "\n")
    f = up[:42, :41]; d = DOWN[k]; same = (o[d:42 + d, L:L + 41][f[..., 3] > 0] == f[f[..., 3] > 0]).all()
    print(f"crawl{k + 1}", r["size"], "left", r["anchor"][0], "right", r["size"][0] - r["anchor"][0], "| on the ground", e[-1], "| face, crown, armour, golden hand as in the master:", bool(same), "| line cells", g)
print("wanted", D / N, "cells a drawing | back edge planted, drawings 1-3:", [e[i][1] - e[i - 1][1] for i in (1, 2)], "| front edge planted, drawings 4-6:", [e[i][0] - e[i - 1][0] for i in (4, 5)], "| at the turns", e[3][0] - e[2][0], e[3][1] - e[2][1], "last to first", e[0][0] - e[5][0], e[0][1] - e[5][1])
# the frames folder `build naga walk` packages (the spec's compose needs the master among its frames, a push has none): two pushes = one cycle of the game
fr = json.loads(Path("frames/naga-idle-prog/frames.json").read_text()); out = Path("frames/naga-crawl"); top = 2
if out.exists():
    if not (out / "made-by-naga-crawl").exists(): sys.exit(f"{out} exists and is not from this script")
    shutil.rmtree(out)
(out / "frames").mkdir(parents=True); (out / "made-by-naga-crawl").write_text("requests/naga-crawl_from_master.py\n"); Image.fromarray(m).save(out / "sprite.png"); L2 = []
for i in range(2 * N):
    o = P[i % N][0]; q = np.zeros((H + 2 * top, o.shape[1], 4), np.uint8); q[top:top + H] = o; Image.fromarray(q).save(out / f"frames/frame_{i:03d}.png")
    L2.append({**fr["frames"][0], "index": i, "state": f"crawl{i % N + 1}", "cells": int((q[..., 3] > 0).sum())})
fr.update(source="requests/naga-crawl_from_master.py (no video: drawings made from the master)", canvas=[q.shape[1], q.shape[0]], spriteAt=[L, top], anchor=[rec["anchor"][0] + L, float(H + top)], sequence=[f["state"] for f in L2], frames=L2)
fr["clip"].update(size=fr["canvas"], frames=2 * N); fr["job"]["action"] = "walk"; [fr.pop(k, None) for k in ("breathRowTakenOut", "eyes", "lid")]; (out / "frames.json").write_text(json.dumps(fr, indent=1, ensure_ascii=False) + "\n")
print(out, 2 * N, "frames", fr["canvas"], "anchor", fr["anchor"])
