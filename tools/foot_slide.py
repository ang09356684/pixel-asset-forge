#!/usr/bin/env python3
"""Does the planted foot of a walking enemy stay on its spot? The game moves the body by the stride; the drawings have to take the foot back as far.

    $PY -I tools/foot_slide.py <slug> [--stride N]                 # the built walk sets/<slug>-px/walk, stride of game.extraArgs of the spec
    $PY -I tools/foot_slide.py <slug> --from <folder>              # manifest.json + move.png: a trial import, or <game>/game-ready/enemy/<slug>
    $PY -I tools/foot_slide.py <slug> --clip [folder] [--range 20-60]   # BEFORE picking: the clip's frames (default frames/<slug>-walk-noline)
    ... --marks "0:9,1:14,2:19;4:14,5:19,6:23" [--strip out.png]   # feet marked by eye: what the player sees; this one decides

--clip prints for every clip frame the two lowest rows: each run of cells as left..right from the anchor (sprite cells). Follow one planted foot down
the list: cells back per frame = how far it moves; pick frames where that x grows evenly.
--marks: "drawing:x" = the x of one planted foot (toe, or heel where the toe is hidden) in that drawing's cells, read from the enlarged drawing;
";" separates the steps (the game plays half a cycle per step: mark a foot in each half). Printed per step: how far that foot moves on the screen,
CSS px, while the body walks at the game's speed (cells x 2 or 2.5, as enemyScaleOf does). --strip writes the drawings laid out on fixed ground
with a red line at the foot's first spot. Pass, from five enemies marked on 2026-12-24 (death_knight 2 px, hellhound 2, boar 4, ogre 4,
skeleton_knight 6, all taken): up to 6 OK, to 10 watch, over that wrong.

For every pair of neighbouring drawings the lowest 6 rows of a foot on the ground are searched in the next drawing: it must be stride x ms / total cells
further back (to the right; enemies face left). slide = the mean of |found - wanted| in cells, without the two worst pairs (the feet change there).

It also prints the stride the drawings themselves make (found / wanted x stride): a stride in the spec that is off shows there first.

Pass marks, from the 14 walking enemies of the game with feet (2026-12-24; a figure without feet, naga, cannot be measured):
  slide            0.10 to 0.88 cells in 13, ogre 1.40 (taken: heavy stomping)   -> up to 1.0 OK, to 1.5 watch, over that wrong
  drawings' stride within 6 % of the spec's in 11; boar +11 %, skeleton_knight -16 %, hellhound -17 % (taken)   -> up to 10 % OK, to 20 % watch, over that wrong
"watch" = look at the clip at the real speed. The worse of the two counts. WITHOUT --marks THIS IS A SCREEN ONLY: the tool picks feet by itself and takes a swinging or far one, mostly on four
legs (it gave hellhound -17 % and boar +11 %; the marked feet of both move 4 px or less). Anything but OK: mark the feet.
"""
import argparse, json, os, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

SLIDE, STRIDE = (1.0, 1.5), (0.10, 0.20)          # (OK up to, watch up to)


def find(a, b, v, band=6):
    """cells to the right that the foot of `a` on the ground moved to `b`: the best matching patch of all feet there"""
    low = int(np.where(a[..., 3].max(1) > 0)[0].max()); xs = np.where(a[low - 2:low + 1, :, 3].max(0) > 0)[0]
    runs = []
    for x in xs:
        if runs and x - runs[-1][1] <= 1: runs[-1][1] = x
        else: runs.append([x, x])
    best = None
    for x0, x1 in runs:
        if x1 - x0 < 2: continue
        left = max(0, x0 - 1); p = a[low - band + 1:low + 1, left:x1 + 2]; w = p.shape[1]
        for dy in (-1, 0, 1):
            if low + dy >= b.shape[0]: continue
            for dx in range(-3, int(2 * v) + 5):
                if left + dx < 0 or left + dx + w > b.shape[1]: continue
                q = b[low + dy - band + 1:low + dy + 1, left + dx:left + dx + w]; on = (p[..., 3] > 0) | (q[..., 3] > 0)
                differ = ((p[..., 3] > 0) != (q[..., 3] > 0)) | (np.abs(p[..., :3] - q[..., :3]).sum(2) > 60)
                score = (differ & on).sum() / max(1, on.sum()) + 0.02 * abs(dy)
                if best is None or score < best[0]: best = (score, dx)
    return best[1] if best else None


def marked(o, frames, ms, stride, rows):
    """drift of the feet marked by eye, in CSS px, one figure per step; --strip draws them on fixed ground"""
    scale = min((2, 2.5), key=lambda k: abs(rows * k - 144)); t = np.cumsum([0] + list(ms)); v = stride / sum(ms)
    steps = [{int(k): float(x) for k, x in (m.split(":") for m in part.split(","))} for part in o.marks.split(";")]
    cols, worst = [], 0
    for n, tr in enumerate(steps):
        a = min(tr); d = {k: ((x - tr[a]) - v * (t[k] - t[a])) * scale for k, x in tr.items()}
        rng = max(d.values()) - min(d.values()); worst = max(worst, rng)
        print(f"  step {n + 1}: " + "  ".join(f"{k}:{d[k]:+.0f}" for k in sorted(tr)) + f"  -> the foot moves {rng:.0f} px")
        if not o.strip:
            continue
        z, pad = 4, 45                                  # image px per CSS px; CSS px kept left of the foot
        h, w = frames[0].shape[:2]; cell = int(22 * scale * z); col = Image.new("RGB", (110 * z, (max(tr) - a + 1) * (cell + 4) + 20), (120, 140, 120))
        draw = ImageDraw.Draw(col); draw.text((4, 4), f"{o.slug} step {n + 1}: {rng:.0f} px", fill=(0, 0, 0))
        for i, k in enumerate(range(a, max(tr) + 1)):
            y = 20 + i * (cell + 4); shift = v * (t[k] - t[a]) * scale; left = tr[a] * scale - pad
            im = Image.fromarray(frames[k][h - 22:].astype(np.uint8)).resize((int(w * scale * z), cell), Image.NEAREST)
            col.paste(im, (round((-shift - left) * z), y), im); draw.line((pad * z, y, pad * z, y + cell), fill=(255, 40, 40), width=2)
            if k in tr:
                x = round((tr[k] * scale - shift - left) * z); draw.polygon([(x, y + cell - 12), (x - 6, y + cell), (x + 6, y + cell)], fill=(60, 200, 255))
            draw.text((4, y + 4), f"{k} " + (f"{d[k]:+.0f} px" if k in tr else ""), fill=(0, 0, 0))
        cols.append(col)
    if cols:
        out = Image.new("RGB", (sum(c.width + 6 for c in cols), max(c.height for c in cols)), (40, 40, 40))
        for n, c in enumerate(cols):
            out.paste(c, (n * (c.width + 6), 0))
        o.strip.parent.mkdir(parents=True, exist_ok=True); out.save(o.strip)
    print(f"  marked feet: at most {worst:.0f} px a step -> " + ("OK", "WATCH the clip at the real speed", "WRONG: stride or drawings")[int(np.searchsorted((6.0, 10.0), worst))])


def ends(folder, span):
    """the left and right end of every run of cells on the two lowest rows of each clip frame, from the anchor"""
    ax = int(round(float(json.loads((folder / "frames.json").read_text())["anchor"][0])))
    lo, hi = (int(x) for x in span.split("-")) if span else (0, 10 ** 6)
    for f in sorted((folder / "frames").glob("frame_*.png")):
        i = int(f.stem.split("_")[-1])
        if not lo <= i <= hi:
            continue
        on = np.array(Image.open(f).convert("RGBA"))[..., 3] > 0; low = int(np.where(on.any(1))[0].max()); out = []
        for y in (low, low - 1):
            x = np.where(on[y])[0]; parts = np.split(x, np.where(np.diff(x) > 1)[0] + 1)
            out.append(f"row {y}: " + " ".join(f"{p[0] - ax}..{p[-1] - ax}" for p in parts if len(p)))
        print(f"  {i:3d}  " + "   |   ".join(out))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("slug"); ap.add_argument("--stride", type=float); ap.add_argument("--from", dest="folder", type=Path)
    ap.add_argument("--clip", nargs="?", const="", metavar="FOLDER"); ap.add_argument("--range")
    ap.add_argument("--marks"); ap.add_argument("--strip", type=Path)
    o = ap.parse_args()
    load = lambda p: np.array(Image.open(p).convert("RGBA")).astype(int)
    if o.clip is not None:
        return ends(Path(o.clip or f"frames/{o.slug}-walk-noline"), o.range)
    stride = o.stride
    if o.folder:
        m = json.loads((o.folder / "manifest.json").read_text()); w = m["actions"]["move"]; cw, ch = w["cell"]; s = load(o.folder / w["image"])
        frames = [s[i // w["columns"] * ch:(i // w["columns"] + 1) * ch, i % w["columns"] * cw:(i % w["columns"] + 1) * cw] for i in range(w["frames"])]
        ms = w["durationsMs"]; stride = stride or m.get("walk", {}).get("cellsPerCycle"); source = o.folder
    else:
        source = Path(f"sets/{o.slug}-px/walk")
        if not (source / "motion.json").is_file():
            sys.exit(f"{source} is not built yet: `character.py build {o.slug} walk`, or --from a folder with manifest.json and move.png")
        ms = json.loads((source / "motion.json").read_text())["durationsMs"]; frames = [load(p) for p in sorted((source / "clean").glob("*.png"))]
        x = json.loads(Path(f"specs/{o.slug}.json").read_text()).get("game", {}).get("extraArgs", [])
        stride = stride or (float(x[x.index("--walk-stride") + 1]) if "--walk-stride" in x else None)
    if not stride:
        sys.exit("no stride: give --stride, or --walk-stride in game.extraArgs of the spec")
    assert len(frames) == len(ms), (len(frames), len(ms))
    if o.marks:
        rows = m["bodyHeightRows"] if o.folder else int(np.ptp(np.where(frames[0][..., 3].max(1) > 0)[0])) + 1
        print(f"{o.slug} ({source}): stride {stride:g}, {len(frames)} drawings, feet marked by hand")
        return marked(o, frames, ms, stride, rows)
    got = []
    for k in range(len(frames)):
        want = stride * ms[k] / sum(ms); dx = find(frames[k], frames[(k + 1) % len(frames)], want)
        got.append((k, dx, want, abs(dx - want) if dx is not None else float("inf")))
    kept = sorted(got, key=lambda g: g[3])[:-2]; slide = float(np.mean([g[3] for g in kept]))
    own = stride * sum(g[1] for g in kept) / sum(g[2] for g in kept)          # the stride the drawings themselves make
    print(f"{o.slug} ({source}): stride {stride:g}, {len(frames)} drawings")
    print("  found/wanted cells back, drawing k to the next: " + "  ".join(f"{k}:{dx}/{want:.1f}{'' if (k, dx, want, e) in kept else '*'}" for k, dx, want, e in got))
    print(f"  slide {slide:.2f} cells (* left out) ")

    off = own / stride - 1
    worst = max(int(np.searchsorted(SLIDE, slide)), int(np.searchsorted(STRIDE, abs(off))))
    print(f"  the drawings walk {own:.0f} a cycle, {off:+.0%} from the stride -> " + ("OK", "not sure: mark the feet (--marks)", "not sure: mark the feet (--marks)")[worst])


if __name__ == "__main__":
    main()
