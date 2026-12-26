#!/usr/bin/env python3
"""Put the master's own face back into frames where a video model redrew it (free, deterministic).

    $PY tools/restore_face.py --frames frames/goblin_archer-attack2 --out frames/goblin_archer-attack2-face \
        --master sprites/goblin_archer/goblin_archer.png --head-box 9,0,38,27 --face-box 13,11,28,25 \
        --picks 9,12,14,... [--search 3] [--min-score 0.6]

Works on a folder made by `pixel_motion.py frames` (the frames are on the master's lattice and palette, the master's
top-left cell sits at `spriteAt` of frames.json), so the result is packaged by `pixel_motion.py finish` as usual.
For every picked frame:

1. Where is the head?  The master is tried at every whole-pixel offset within --search cells of its place. The score
   is the share of the master's opaque head cells (the --head-box minus the --face-box: hood, ears, outline) that the
   frame shows in the same colour (sum of |dRGB| < 60). The best offset wins.
2. Too poor (score < --min-score): the head turned or moved too far; the frame is left alone and reported.
3. Something in front of the face (an arm, a bow, a string): long horizontal runs (>= 4 cells) of dark outline cells
   inside the face box where the master has no dark cell. The rows from the first to the last such run are left as the
   frame has them, and their outline rows too; only the face rows above and below are restored.
4. The face: every face-box cell that is opaque in BOTH the frame and the master (at the found offset) takes the
   master's colour. Nothing is added outside the frame's silhouette and alpha is not touched (binary as before);
   every colour written is one of the master's own.

Writes the new folder (a copy with the restored frames), restore.json (per frame: offset, score, applied, rows kept,
cells changed) and review.png (before | after of each picked frame's head, enlarged).
"""
from __future__ import annotations

import argparse
import json
import shutil
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

EQUAL = 60          # sum of |dRGB| under which two cells count as the same colour
DARK = 45           # luminance of an outline cell
RUN = 4             # a horizontal run of foreign dark cells this long is an occluder edge


def lum(a: np.ndarray) -> np.ndarray:
    return a[..., 0] * 0.299 + a[..., 1] * 0.587 + a[..., 2] * 0.114


def box(text: str) -> tuple[int, int, int, int]:
    x0, y0, x1, y1 = (int(v) for v in text.split(","))
    return x0, y0, x1, y1


def score_at(frame: np.ndarray, master: np.ndarray, ring: np.ndarray, ox: int, oy: int) -> float:
    """Share of the master's ring cells (master coords, boolean mask) that the frame shows equal at offset ox, oy."""
    ys, xs = np.where(ring)
    fy, fx = ys + oy, xs + ox
    inside = (fy >= 0) & (fy < frame.shape[0]) & (fx >= 0) & (fx < frame.shape[1])
    if not inside.any():
        return 0.0
    f = frame[fy[inside], fx[inside]].astype(int)
    m = master[ys[inside], xs[inside]].astype(int)
    ok = (f[:, 3] > 0) & (np.abs(f[:, :3] - m[:, :3]).sum(axis=1) < EQUAL)
    return float(ok.sum()) / float(len(ys))


def occluded_rows(frame: np.ndarray, master: np.ndarray, face: tuple, ox: int, oy: int) -> tuple[int, int] | None:
    """Rows (master coords, inclusive) of the face box covered by something in front, or None."""
    x0, y0, x1, y1 = face
    rows = []
    for y in range(y0, y1):
        run = 0
        for x in range(x0, x1):
            fy, fx = y + oy, x + ox
            if not (0 <= fy < frame.shape[0] and 0 <= fx < frame.shape[1]):
                run = 0
                continue
            fd = frame[fy, fx]
            md = master[y, x]
            foreign = fd[3] > 0 and lum(fd[None, :3].astype(float))[0] < DARK and (md[3] == 0 or lum(md[None, :3].astype(float))[0] >= DARK + 15)
            run = run + 1 if foreign else 0
            if run >= RUN:
                rows.append(y)
                break
    if not rows:
        return None
    return min(rows), max(rows)


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--frames", required=True, help="a folder made by pixel_motion.py frames")
    p.add_argument("--out", required=True, help="new folder")
    p.add_argument("--master", required=True)
    p.add_argument("--head-box", required=True, help="X0,Y0,X1,Y1 in master pixels (half-open): hood, ears, face")
    p.add_argument("--face-box", required=True, help="X0,Y0,X1,Y1 in master pixels (half-open): eye, brow, nose, mouth")
    p.add_argument("--picks", required=True, help="a,b,c: the frames to restore")
    p.add_argument("--search", type=int, default=3)
    p.add_argument("--min-score", type=float, default=0.6)
    o = p.parse_args()
    src, out = Path(o.frames), Path(o.out)
    if out.exists():
        raise SystemExit(f"{out} exists already")
    meta = json.loads((src / "frames.json").read_text())
    ax, ay = meta["spriteAt"]
    master = np.asarray(Image.open(o.master).convert("RGBA"))
    hx0, hy0, hx1, hy1 = box(o.head_box)
    face = box(o.face_box)
    fx0, fy0, fx1, fy1 = face
    ring = np.zeros(master.shape[:2], bool)
    ring[hy0:hy1, hx0:hx1] = master[hy0:hy1, hx0:hx1, 3] > 0
    ring[fy0:fy1, fx0:fx1] = False
    picks = [int(v) for v in o.picks.split(",")]
    shutil.copytree(src, out)
    report, pairs = [], []
    for i in dict.fromkeys(picks):
        path = src / "frames" / f"frame_{i:03d}.png"
        frame = np.asarray(Image.open(path).convert("RGBA")).copy()
        best = (-1.0, 0, 0)
        for dy in range(-o.search, o.search + 1):
            for dx in range(-o.search, o.search + 1):
                s = score_at(frame, master, ring, ax + dx, ay + dy)
                if s > best[0] + 1e-9 or (abs(s - best[0]) < 1e-9 and abs(dx) + abs(dy) < abs(best[1]) + abs(best[2])):
                    best = (s, dx, dy)
        score, dx, dy = best
        ox, oy = ax + dx, ay + dy
        rec = {"frame": i, "offset": [dx, dy], "score": round(score, 3), "applied": False, "cellsChanged": 0,
               "rowsKeptFromFrame": None}
        before = frame.copy()
        if score < o.min_score:
            rec["why"] = "head moved, turned or redrawn too far: left alone"
        else:
            occ = occluded_rows(frame, master, face, ox, oy)
            keep = set()
            if occ:
                lo, hi = max(fy0, occ[0] - 1), min(fy1 - 1, occ[1] + 1)
                keep = set(range(lo, hi + 1))
                rec["rowsKeptFromFrame"] = [lo, hi]
            changed = 0
            for y in range(fy0, fy1):
                if y in keep:
                    continue
                for x in range(fx0, fx1):
                    ty, tx = y + oy, x + ox
                    if not (0 <= ty < frame.shape[0] and 0 <= tx < frame.shape[1]):
                        continue
                    if master[y, x, 3] == 0 or frame[ty, tx, 3] == 0:
                        continue
                    if (frame[ty, tx, :3] != master[y, x, :3]).any():
                        frame[ty, tx, :3] = master[y, x, :3]
                        changed += 1
            rec.update({"applied": True, "cellsChanged": changed})
            Image.fromarray(frame, "RGBA").save(out / "frames" / f"frame_{i:03d}.png")
        report.append(rec)
        pairs.append((i, before, frame, (ox, oy), rec))
    # review: the head region of every picked frame, before | after, 8x
    s, pad = 8, 6
    w, h = (hx1 - hx0 + 2 * pad), (hy1 - hy0 + 2 * pad)
    cols = 2
    sheet = Image.new("RGB", (cols * 2 * w * s + (cols - 1) * 20, len(pairs[::cols]) * (h * s + 18)), (24, 26, 32))
    draw = ImageDraw.Draw(sheet)
    for k, (i, b, a, (ox, oy), rec) in enumerate(pairs):
        cx, cy = (k % cols) * (2 * w * s + 20), (k // cols) * (h * s + 18)
        for j, img in enumerate((b, a)):
            crop = np.zeros((h, w, 4), np.uint8)
            x0, y0 = ox + hx0 - pad, oy + hy0 - pad
            for yy in range(h):
                for xx in range(w):
                    sy, sx = y0 + yy, x0 + xx
                    if 0 <= sy < img.shape[0] and 0 <= sx < img.shape[1]:
                        crop[yy, xx] = img[sy, sx]
            tile = Image.new("RGBA", (w, h), (90, 90, 102, 255))
            tile.alpha_composite(Image.fromarray(crop, "RGBA"))
            tile = tile.resize((w * s, h * s), Image.NEAREST)
            d2 = ImageDraw.Draw(tile)
            d2.rectangle([(pad + fx0 - hx0) * s, (pad + fy0 - hy0) * s, (pad + fx1 - hx0) * s - 1, (pad + fy1 - hy0) * s - 1],
                         outline=(255, 220, 0) if rec["applied"] else (255, 60, 60))
            sheet.paste(tile.convert("RGB"), (cx + j * w * s, cy + 18))
        tag = (f"frame {i}  score {rec['score']}  offset {rec['offset']}  "
               + (f"restored {rec['cellsChanged']} cells" if rec["applied"] else "LEFT ALONE")
               + (f"  rows {rec['rowsKeptFromFrame']} kept (occluded)" if rec["rowsKeptFromFrame"] else ""))
        draw.text((cx + 4, cy + 3), tag, fill=(255, 255, 255))
    sheet.save(out / "restore-review.png")
    (out / "restore.json").write_text(json.dumps({"master": o.master, "headBox": o.head_box, "faceBox": o.face_box,
                                                  "search": o.search, "minScore": o.min_score, "frames": report}, indent=1))
    meta["note"] = (meta.get("note", "") + " | " if meta.get("note") else "") + \
        f"tools/restore_face.py: master face {o.face_box} put back on frames {o.picks} (see restore.json)"
    (out / "frames.json").write_text(json.dumps(meta, indent=1))
    for r in report:
        print(json.dumps(r))
    print("review:", out / "restore-review.png")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
