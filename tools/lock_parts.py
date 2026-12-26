#!/usr/bin/env python3
"""Put the master's own pixels back on the parts of video frames that should not change (head, chest, pauldron).

    $PY tools/lock_parts.py --frames frames/goblin-walk-noline --out frames/goblin-walk-locked \
        --master sprites/goblin/goblin.png --picks 85,88,91,94,97,100,103,106 \
        --part head:10,0,45,26:replace:0.45 --part torso:20,24,37,41:interior:0.30 \
        --part pauldron:34,15,48,29:interior:0.30 --review review/goblin-walk-lock/compare.png

Why: a walk (and any action) read from a video clip is on the master's lattice and palette, but the model redraws
every frame: the chest straps, the belt and the face change their pixels from one drawing to the next, so the walk
"changes its drawing style" next to the idle and the attack made from the master. Only the legs and the swinging
arms really move. forge's `finish --head-rows` locks the head only, and only above a fixed row.

For every picked frame and every --part (name:X0,Y0,X1,Y1 in master cells, half-open; mode; minimum share), in order:
  1. The part is the master's opaque cells in the box. The whole-pixel offset within --reach of the master's place
     (`spriteAt` of frames.json) at which most of these cells are already equal in the frame is found.
  2. If fewer than the minimum share are equal, the part is left as drawn (reported; the clip moved it too far).
  3. mode `replace` (a part at the edge of the figure, the head): forge's own head lock (forge_pixelgrid.head_lock):
     the frame's cells in the part's colours around it go, and the master's part, outline included, is pasted.
     mode `interior` (a part inside the body, the chest): only cells that are opaque in BOTH the frame and the master
     take the master's colour; the silhouette and alpha are not touched, so no line breaks and nothing is added.
Later parts are applied over earlier ones. Every colour written is one of the master's. The other frames are copied.

Writes the new frames folder (frames.json gets `partsLocked`), lock.json, and with --review a picture: for every
picked frame, before | after, each with the cells that differ from the master (aligned at the frame's best offset)
marked red — what stays red is what the clip really moves.
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

SCRIPTS = (Path(os.environ.get("FORGE_SKILLS", Path(__file__).resolve().parent.parent / "vendor/agent-sprite-forge/skills")) / "video2dsprite/scripts")
sys.path.insert(0, str(SCRIPTS))
import forge_pixelgrid as pg  # noqa: E402


def best_offset(frame: np.ndarray, master: np.ndarray, mask: np.ndarray, at, reach: int):
    hy, hx = np.nonzero(mask)
    H, W = frame.shape[:2]
    best = (-1, 0, 0)
    for dy in range(-reach, reach + 1):
        for dx in range(-reach, reach + 1):
            ys, xs = hy + at[1] + dy, hx + at[0] + dx
            if ys.min() < 0 or xs.min() < 0 or ys.max() >= H or xs.max() >= W:
                continue
            same = int(((frame[ys, xs] == master[hy, hx]).all(axis=1) & (frame[ys, xs, 3] > 0)).sum())
            if same > best[0]:
                best = (same, dx, dy)
    same, dx, dy = best
    return dx, dy, max(same, 0) / max(1, len(hy))


def best_offset_at(frame: np.ndarray, master: np.ndarray, mask: np.ndarray, at, dx: int, dy: int) -> float:
    hy, hx = np.nonzero(mask)
    ys, xs = hy + at[1] + dy, hx + at[0] + dx
    return float(((frame[ys, xs] == master[hy, hx]).all(axis=1) & (frame[ys, xs, 3] > 0)).mean())


def replace_at(frame: np.ndarray, master: np.ndarray, mask: np.ndarray, at, dx: int, dy: int, line) -> None:
    """forge_pixelgrid.head_lock's paste at a given offset (no search, no threshold): the frame's own cells in the
    part's colours around it go, stray line cells left alone with no coloured cell beside them go, the part is pasted."""
    hy, hx = np.nonzero(mask)
    H, W = frame.shape[:2]
    ys, xs = hy + at[1] + dy, hx + at[0] + dx
    lines = {tuple(int(v) for v in line)} if line is not None else set()
    colours = {tuple(int(v) for v in c) for c in master[hy, hx][:, :3]} - lines
    under = np.zeros((H, W), dtype=bool)
    under[ys, xs] = True
    bottom, left, right = int(ys.max()) - 3, max(0, int(xs.min()) - 1), min(W, int(xs.max()) + 2)
    top = max(0, int(ys.min()) - 2)
    for y in range(top, max(0, bottom)):
        for x in range(left, right):
            if frame[y, x, 3] and not under[y, x] and tuple(int(v) for v in frame[y, x, :3]) in colours:
                frame[y, x] = 0
    frame[ys, xs] = master[hy, hx]
    for y in range(top, max(0, bottom)):
        for x in range(left, right):
            if frame[y, x, 3] and not under[y, x] and tuple(int(v) for v in frame[y, x, :3]) in lines:
                near = frame[max(0, y - 1):y + 2, max(0, x - 1):x + 2].reshape(-1, 4)
                if not any(c[3] and tuple(int(v) for v in c[:3]) not in lines for c in near):
                    frame[y, x] = 0
    frame[ys, xs] = master[hy, hx]


def reference(master: np.ndarray, shape, at, base, placed_parts) -> np.ndarray:
    """The master as the frame should show it: placed at ``base`` (the body's offset), with every locked part at its
    own offset on top, in the order they were applied."""
    ref = np.zeros(shape, np.uint8)
    y0, x0 = at[1] + base[1], at[0] + base[0]
    ref[y0:y0 + master.shape[0], x0:x0 + master.shape[1]] = master
    for mask, (dx, dy) in placed_parts:
        hy, hx = np.nonzero(mask)
        ref[hy + at[1] + dy, hx + at[0] + dx] = master[hy, hx]
    return ref


def diff_mask(frame: np.ndarray, ref: np.ndarray) -> np.ndarray:
    """Cells of the frame that differ from the reference (presence or colour)."""
    fa, pa = frame[..., 3] > 0, ref[..., 3] > 0
    return (fa != pa) | (fa & pa & (frame[..., :3] != ref[..., :3]).any(axis=2))


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--frames", required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--master", required=True)
    p.add_argument("--picks", help="frame numbers a,b,c (default: every frame)")
    p.add_argument("--part", action="append", required=True,
                   help="name:X0,Y0,X1,Y1:replace|interior:min_share[:@other] (@other: use that part's offset)")
    p.add_argument("--reach", type=int, default=3)
    p.add_argument("--review")
    o = p.parse_args()
    src, out = Path(o.frames), Path(o.out)
    if out.exists():
        raise SystemExit(f"{out} exists already")
    meta = json.loads((src / "frames.json").read_text())
    at = meta["spriteAt"]
    master = np.array(Image.open(o.master).convert("RGBA"))
    master[..., 3] = np.where(master[..., 3] > 127, 255, 0)
    line = pg.outline_colour(master)
    parts = []
    for spec in o.part:
        fields = spec.split(":")
        name, box, mode, share = fields[:4]
        follow = fields[4][1:] if len(fields) > 4 and fields[4].startswith("@") else None
        x0, y0, x1, y1 = (int(v) for v in box.split(","))
        mask = np.zeros(master.shape[:2], bool)
        mask[y0:y1, x0:x1] = master[y0:y1, x0:x1, 3] > 0
        if mode not in ("replace", "interior"):
            raise SystemExit(f"mode of {name} is replace or interior")
        parts.append((name, mask, mode, float(share), follow))
    files = sorted((src / "frames").glob("frame_*.png"))
    picks = [int(v) for v in o.picks.split(",")] if o.picks else list(range(len(files)))
    shutil.copytree(src, out)
    report = {}
    pairs = []
    for i in picks:
        f = out / "frames" / f"frame_{i:03d}.png"
        frame = np.array(Image.open(f).convert("RGBA"))
        before = frame.copy()
        rec = {}
        offsets = {}
        for name, mask, mode, share, follow in parts:
            if follow is not None:
                if follow not in offsets:
                    rec[name] = {"applied": False, "why": f"{follow} was not applied"}
                    continue
                dx, dy = offsets[follow]
                sc = best_offset_at(frame, master, mask, at, dx, dy)
                if mode == "replace":
                    replace_at(frame, master, mask, at, dx, dy, line)
                    rec[name] = {"offset": [dx, dy], "share": round(sc, 3), "applied": True, "follows": follow}
                    offsets[name] = (dx, dy)
                    continue
                hy, hx = np.nonzero(mask)
                ys, xs = hy + at[1] + dy, hx + at[0] + dx
                both = frame[ys, xs, 3] > 0
                new = master[hy[both], hx[both]]
                changed = int((frame[ys[both], xs[both]] != new).any(axis=1).sum())
                frame[ys[both], xs[both]] = new
                rec[name] = {"offset": [dx, dy], "share": round(sc, 3), "applied": True, "follows": follow,
                             "cellsChanged": changed}
                offsets[name] = (dx, dy)
                continue
            if mode == "replace":
                info = pg.head_lock(frame, master, mask, at, line=line, share=share, reach=o.reach)
                rec[name] = {"offset": info["offset"], "share": info["share"], "applied": bool(info["locked"])}
                if info["locked"]:
                    offsets[name] = tuple(info["offset"])
            else:
                dx, dy, sc = best_offset(frame, master, mask, at, o.reach)
                applied = sc >= share
                changed = 0
                if applied:
                    hy, hx = np.nonzero(mask)
                    ys, xs = hy + at[1] + dy, hx + at[0] + dx
                    both = frame[ys, xs, 3] > 0
                    new = master[hy[both], hx[both]]
                    changed = int((frame[ys[both], xs[both]] != new).any(axis=1).sum())
                    frame[ys[both], xs[both]] = new
                rec[name] = {"offset": [dx, dy], "share": round(sc, 3), "applied": applied, "cellsChanged": changed}
                if applied:
                    offsets[name] = (dx, dy)
        Image.fromarray(frame, "RGBA").save(f)
        applied = [(mask, offsets[name]) for name, mask, mode, share, follow in parts if name in offsets]
        base = applied[0][1] if applied else best_offset(before, master, master[..., 3] > 0, at, o.reach)[:2]
        ref = reference(master, frame.shape, at, base, applied)
        db, da = diff_mask(before, ref), diff_mask(frame, ref)
        rec["cellsDifferingFromMaster"] = {"before": int(db.sum()), "after": int(da.sum())}
        report[i] = rec
        pairs.append((i, before, frame, db, da))
    meta["partsLocked"] = {"tool": "tools/lock_parts.py", "master": o.master, "parts": o.part, "reach": o.reach,
                           "frames": {str(k): v for k, v in report.items()}}
    (out / "frames.json").write_text(json.dumps(meta, indent=1))
    (out / "lock.json").write_text(json.dumps({str(k): v for k, v in report.items()}, indent=1))
    if o.review:
        z = 5
        ys, xs = np.nonzero(np.any([b[..., 3] > 0 for _, b, a, _, _ in pairs] + [a[..., 3] > 0 for _, b, a, _, _ in pairs], axis=0))
        bx0, by0, bx1, by1 = max(0, xs.min() - 1), max(0, ys.min() - 1), xs.max() + 2, ys.max() + 2
        w, h = (bx1 - bx0) * z, (by1 - by0) * z
        sheet = Image.new("RGBA", (len(pairs) * (w + 6), 4 * (h + 14)), (90, 92, 104, 255))
        d = ImageDraw.Draw(sheet)
        for k, (i, b, a, db, da) in enumerate(pairs):
            for r, (img, dm, lab) in enumerate(((b, None, "before"), (b, db, "before: differs"), (a, None, "after"), (a, da, "after: differs"))):
                crop = img[by0:by1, bx0:bx1].copy()
                if dm is not None:
                    g = np.zeros_like(crop)
                    g[..., :3] = 60
                    g[..., 3] = np.where(crop[..., 3] > 0, 255, 0)
                    g[dm[by0:by1, bx0:bx1]] = [255, 60, 60, 255]
                    crop = g
                im = Image.fromarray(crop, "RGBA").resize((w, h), Image.NEAREST)
                x, y = k * (w + 6), r * (h + 14)
                sheet.alpha_composite(im, (x, y + 14))
                n = "" if dm is None else f" {int(dm.sum())}"
                d.text((x + 2, y + 1), f"{i} {lab}{n}", fill=(255, 255, 0, 255))
        Path(o.review).parent.mkdir(parents=True, exist_ok=True)
        sheet.save(o.review)
    print(json.dumps({"out": str(out), "frames": {str(k): {n: (v["applied"] if isinstance(v, dict) and "applied" in v else v)
                                                        for n, v in r.items()} for k, r in report.items()}}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
