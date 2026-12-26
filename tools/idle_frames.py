#!/usr/bin/env python3
"""An idle with no video: drawings made from the 1x sprite itself (breath and blink), as a `frames` folder for `finish`.

    $PY tools/idle_frames.py --sprite sprites/goblin/goblin.png --out frames/goblin-idle-prog \
        --sequence b,b,b,b,d,d,d,d,b,bk,b,b,d,d,d,d --eyes 16,14:22,15:24,14:24,15
    $PY $PM finish --frames-dir frames/goblin-idle-prog --name goblin_idle --pick 0,1,...,15 \
        --ms-list 125,...,125 --loop cycle --closed-outline --output-dir sets/goblin-px/idle

Why: a video idle of a pixel sprite is mostly the forge breath (the body one cell down and up) plus a model that
redraws the figure; `pixel_motion.py breath` gives that breath as a two-drawing set (620/520 ms). This tool gives
the same breath as a sequence of equal-length drawings (so the timing and extra details can be laid out frame by
frame) and adds a blink, and writes it as a `pixel_motion.py frames` folder so `finish` packages it like any clip
(the same clean-up, closed outline, review and package as every other set).

States in --sequence (one drawing each):
  b   the sprite as it is
  d   the forge breath: one row of the lower legs taken out, the upper part (head, arms, what is held) one cell lower
      (pixel_motion.breath_drawing; the row is the one forge picks, or --row)
  h   head lags: like d, but the head (--head-box) stays where it was (the neck stretches by one row), for a
      staggered breath b -> h -> d -> d -> h -> b ("the body sinks first, the head a drawing later")
  uN  floating: the whole sprite N cells higher (u1, u2, u3): a figure that hovers (no feet on the ground)
  any state + k: the eyes closed (bk, dk, hk, u1k ...)
--eyes X,Y:X,Y:... are the sprite cells of the open eyes; on a blink each takes --lid (default: the sprite's darkest
colour, its outline). Every drawing uses only the sprite's own colours. Output: <out>/frames/frame_NNN.png on a canvas
of the sprite plus --room cells, <out>/sprite.png, <out>/frames.json (schema video2dsprite.pixel_frames.v1, no clip:
`clip.path` null, `source` "tools/idle_frames.py"), <out>/sheet.png.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import sys
from pathlib import Path

import numpy as np
from PIL import Image

SCRIPTS = (Path(os.environ.get("FORGE_SKILLS", Path(__file__).resolve().parent.parent / "vendor/agent-sprite-forge/skills")) / "video2dsprite/scripts")
sys.path.insert(0, str(SCRIPTS))
import pixel_motion as pm  # noqa: E402


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--sprite", required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--sequence", required=True, help="b,d,bk,dk ... one state a drawing")
    p.add_argument("--eyes", default="", help="X,Y:X,Y:... open-eye cells (sprite coords) for the blink")
    p.add_argument("--lid", help="#rrggbb of a closed eye (default: the sprite's darkest colour)")
    p.add_argument("--row", type=int, help="the lower-leg row the breath takes out (default: forge's choice)")
    p.add_argument("--room", default="2,2,2,2", help="L,T,R,B empty cells around the sprite")
    p.add_argument("--head-box", help="X0,Y0,X1,Y1 (sprite cells, half-open): the head, for the h state")
    p.add_argument("--fps", default="8/1", help="the record's fps (only finish's default durations use it)")
    o = p.parse_args()
    out = Path(o.out)
    if out.exists():
        raise SystemExit(f"{out} exists already")
    sprite = np.array(Image.open(o.sprite).convert("RGBA"))
    sprite[..., 3] = np.where(sprite[..., 3] > 127, 255, 0)
    h, w = sprite.shape[:2]
    opaque = sprite[..., 3] > 0
    if o.row is None:
        _, rep = pm.breath_drawing(sprite)
        row = int(rep["rowTakenOut"])
    else:
        row = o.row
    eyes = [tuple(int(v) for v in e.split(",")) for e in o.eyes.split(":") if e]
    if o.lid:
        lid = np.array([int(o.lid[i:i + 2], 16) for i in (1, 3, 5)] + [255], np.uint8)
    else:
        rgb = sprite[opaque][:, :3].astype(int)
        lid = np.append(rgb[rgb.sum(axis=1).argmin()], 255).astype(np.uint8)
    for x, y in eyes:
        if not opaque[y, x]:
            raise SystemExit(f"eye cell {x},{y} is transparent in the sprite")
    L, T, R, B = (int(v) for v in o.room.split(","))
    W, H = w + L + R, h + T + B

    def drawing(state: str) -> np.ndarray:
        s = sprite.copy()
        if state.endswith("k"):
            for x, y in eyes:
                s[y, x] = lid
            state = state[:-1]
        up = 0
        if state == "d":
            s, _ = pm.breath_drawing(s, (row, row + 1))
        elif state == "h":
            if not o.head_box:
                raise SystemExit("the h state needs --head-box")
            hx0, hy0, hx1, hy1 = (int(v) for v in o.head_box.split(","))
            base = s.copy()
            s, _ = pm.breath_drawing(s, (row, row + 1))
            # the head goes back up: its unlowered cells are put back over the lowered drawing; the lowered drawing's
            # row under the head (the head's last row, one row down) stays, so the neck is one row longer
            head = np.zeros(base.shape[:2], bool)
            head[hy0:hy1, hx0:hx1] = base[hy0:hy1, hx0:hx1, 3] > 0
            s[head] = base[head]
        elif state.startswith("u") and state[1:].isdigit():
            up = int(state[1:])
        elif state != "b":
            raise SystemExit(f"unknown state {state!r} (b, d, h, uN, each with an optional k)")
        canvas = np.zeros((H, W, 4), np.uint8)
        if up > T:
            raise SystemExit(f"u{up} needs at least {up} cells of room above (--room)")
        canvas[T - up:T - up + h, L:L + w] = s
        return canvas

    states = [v.strip() for v in o.sequence.split(",") if v.strip()]
    (out / "frames").mkdir(parents=True)
    Image.fromarray(sprite, "RGBA").save(out / "sprite.png")
    records = []
    for n, st in enumerate(states):
        c = drawing(st)
        Image.fromarray(c, "RGBA").save(out / "frames" / f"frame_{n:03d}.png")
        records.append({"index": n, "state": st, "shift": [0, 0], "cells": int((c[..., 3] > 0).sum()), "notFlat": 0,
                        "keyMixed": 0, "touchesEdge": False, "drift": 0.0})
    meta_sprite = json.loads(Path(o.sprite).with_suffix(".json").read_text()) if Path(o.sprite).with_suffix(".json").exists() else {}
    ax, ay = meta_sprite.get("anchor", [w / 2, h])
    rec = {
        "schema": "video2dsprite.pixel_frames.v1",
        "tool": {"name": "pixel_motion", "version": "0.7.0"},
        "source": "tools/idle_frames.py (no video: drawings made from the sprite)",
        "clip": {"path": None, "sha256": None, "size": [W, H], "fps": o.fps, "frames": len(states)},
        "job": {"path": None, "sha256": None, "action": "idle", "actionKind": "loop"},
        "sprite": {"path": "sprite.png", "size": [w, h], "colours": int(len({tuple(c) for c in sprite[opaque][:, :3]})),
                   "keyTintedCells": 0, "sha256": hashlib.sha256((out / "sprite.png").read_bytes()).hexdigest()},
        "scale": 1, "canvas": [W, H], "spriteAt": [L, T], "anchor": [L + float(ax), T + float(ay)],
        "key": [255, 0, 255], "keyColor": "magenta", "lattice": "the sprite's own (no video)",
        "breathRowTakenOut": row, "eyes": [list(e) for e in eyes], "lid": "#%02x%02x%02x" % tuple(int(v) for v in lid[:3]),
        "sequence": states, "frames": records, "warnings": [],
    }
    (out / "frames.json").write_text(json.dumps(rec, indent=1))
    z = 6
    sheet = Image.new("RGBA", (W * z * len(states), H * z), (90, 92, 104, 255))
    for n in range(len(states)):
        im = Image.open(out / "frames" / f"frame_{n:03d}.png").resize((W * z, H * z), Image.NEAREST)
        sheet.alpha_composite(im, (n * W * z, 0))
    sheet.save(out / "sheet.png")
    print(json.dumps({"out": str(out), "drawings": len(states), "breathRow": row, "lid": rec["lid"], "canvas": [W, H],
                      "anchor": rec["anchor"]}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
