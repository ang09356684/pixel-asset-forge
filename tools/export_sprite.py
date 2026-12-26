#!/usr/bin/env python3
"""Pack a finished set (sets/<slug>-px) into game-ready/<side>/<slug>/: one sheet per action and manifest.json.

Usually run by tools/export.py <slug>, which takes the arguments from the spec.

    PY=.venv/bin/python
    $PY tools/export_sprite.py --side player --slug archer \\
        --set-root sets/archer-px

Reads every known action folder under --set-root (idle, move/walk, attack, hurt), each holding
`clean/frame_NNN.png` (all drawings on one fixed canvas) and `motion.json` (durationsMs, anchor =
middle of the feet on the ground line, loopPolicy, events). Writes

    game-ready/<side>/<slug>/<action>.png   one atlas per action (cells left-to-right,
                                                       top-to-bottom, every cell the same size)
    game-ready/<side>/<slug>/projectile.png the arrow (when the attack shows one)
    game-ready/<side>/<slug>/manifest.json

During the import:
  * stray specks are cleaned: cells whose colour is rare in the master sprite, that sit far from
    where the master has that colour and form a tiny island of it, take the colour most of their
    neighbours have (never a new colour, never partial alpha). The eye stays: it is where the
    master has it.
  * arrow continuity: attack drawings before the `hit` event that show a horizontal dark bar (the
    arrow at full draw) get one designed pixel arrow painted over the bar, all at the bar's place
    in the last such drawing. The same arrow is written as projectile.png and the manifest records
    where it sits in that drawing, so the game can spawn the flying arrow on exactly those pixels
    in the frame where the bow is empty.
  * a hurt pose (a single drawing made with pixel_look.py pose) becomes the `hurt` action when
    found (--hurt-sprite, or <forge>/sprites/<name>-hurt/<name>-hurt.png).

Only numpy, scipy and Pillow are needed.
"""
from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

REPO = Path(__file__).resolve().parent.parent
OUT_ROOT = REPO / "game-ready"
SCHEMA = "math-grid.pixel-sprite.v2"
ACTION_DIRS = {"idle": "idle", "move": "move", "walk": "move", "attack": "attack", "hurt": "hurt"}
HURT_MS = 300
# the game's colour ramps (src/pixel/fx/color.ts RAMPS)
RAMP_NAMES = ("arcane", "fire", "frost", "holy", "nature", "steel", "blood")

# ---------------------------------------------------------------------------------------- arrow
# One designed pixel arrow in the archer's own colours: dark outline all round, a one-cell wooden shaft, small grey-brown
# feathers cut aslant, a pointed dull-gold head with a lit upper edge and point. It is drawn at any angle from the same measures, so a slanted
# arrow is as thick as a level one. Shorter than the bar in the drawings it replaces: the manifest keeps the bar's length
# (projectile.timedLength) and the game times the flight with it, so the hit lands when it always did.
ARROW_LENGTH = 40
ARROW_SHAFT_ROW = 3  # the shaft's row inside the level arrow
ARROW_HEIGHT = 8
# the rows (0 = shaft, negative = up) of each column of the head, from its back to the one-cell point
ARROW_HEAD = ((-2, 2), (-2, -1, 0, 1, 2), (-1, 0, 1), (-1, 0, 1), (0,), (0,), (0,))
# the two feather vanes: distance from the shaft -> from and to where along the arrow, so both ends are cut aslant
ARROW_VANES = {1: (2.0, 8.0), 2: (0.0, 5.0)}
ARROW_COLOURS = {  # wanted colours; each is snapped to the master palette
    "O": "#19110a", "a": "#935b33", "b": "#74472d", "d": "#50311f",           # outline, wood light / mid / dark
    "f": "#b69a70", "g": "#927652", "e": "#684c3b",                           # feathers light / mid / dark
    "t": "#ecb484", "h": "#d6a458", "k": "#a17239",                           # head: the point, lit upper edge, dull gold
}

def hex_of(rgb) -> str:
    return "#%02x%02x%02x" % tuple(int(v) for v in rgb[:3])


def rgb_of(text: str) -> tuple[int, int, int]:
    text = text.lstrip("#")
    return tuple(int(text[i:i + 2], 16) for i in (0, 2, 4))  # type: ignore[return-value]


def load_rgba(path: Path) -> np.ndarray:
    a = np.array(Image.open(path).convert("RGBA"))
    alpha = a[..., 3]
    if not np.isin(alpha, (0, 255)).all():
        raise SystemExit(f"{path}: alpha must be 0 or 255 only")
    return a


def pack(rgb: np.ndarray) -> np.ndarray:
    rgb = rgb.astype(np.int64)
    return (rgb[..., 0] << 16) | (rgb[..., 1] << 8) | rgb[..., 2]


def palette_of(*images: np.ndarray) -> set[int]:
    out: set[int] = set()
    for a in images:
        out |= set(np.unique(pack(a[..., :3])[a[..., 3] > 0]).tolist())
    return out


def snap_to_palette(wanted: str, palette: list[tuple[int, int, int]]) -> str:
    w = np.array(rgb_of(wanted), dtype=np.float64)
    best = min(palette, key=lambda c: float(((np.array(c) - w) ** 2).sum()))
    return hex_of(best)


# ---------------------------------------------------------------------------------------- input
class Action:
    def __init__(self, name: str, frames: list[np.ndarray], durations: list[int], anchor: tuple[float, float],
                 loop: bool, events: list[dict], source: str):
        self.name = name
        self.frames = frames
        self.durations = durations
        self.anchor = anchor
        self.loop = loop
        self.events = events
        self.source = source

    @property
    def size(self) -> tuple[int, int]:
        h, w = self.frames[0].shape[:2]
        return w, h

    def frame_at_ms(self, at_ms: float) -> int:
        t = 0
        for i, d in enumerate(self.durations):
            if at_ms < t + d:
                return i
            t += d
        return len(self.durations) - 1


def read_action(folder: Path, name: str) -> Action:
    motion = json.loads((folder / "motion.json").read_text())
    files = sorted((folder / "clean").glob("frame_*.png"))
    if not files:
        raise SystemExit(f"{folder}/clean has no frame_*.png")
    frames = [load_rgba(f) for f in files]
    if any(f.shape != frames[0].shape for f in frames):
        raise SystemExit(f"{folder}: clean frames are not all the same size")
    durations = [int(round(d)) for d in motion["durationsMs"]]
    if len(durations) != len(frames):
        raise SystemExit(f"{folder}: {len(frames)} frames but {len(durations)} durations")
    anchor = (float(motion["anchor"][0]), float(motion["anchor"][1]))
    loop = motion.get("loopPolicy", "cycle") != "oneshot"
    # forge writes events it has no name for as "custom:<name>" (e.g. custom:cast_start): the game uses the bare name
    events = [{"name": str(e["name"]).removeprefix("custom:"), "atMs": int(round(e["atMs"]))} for e in motion.get("events", [])]
    return Action(name, frames, durations, anchor, loop, events, str(folder))


def read_hurt(png: Path, master_anchor: tuple[float, float]) -> Action:
    sprite = load_rgba(png)
    record_path = png.with_suffix(".json")
    anchor = None
    how = "boots"
    if record_path.is_file():
        record = json.loads(record_path.read_text())
        if "masterAt" in record:  # the master's cell (0, 0) inside the pose: keeps the feet where the master's are
            at = record["masterAt"]
            anchor = (at[0] + master_anchor[0], at[1] + master_anchor[1])
            how = "masterAt"
        elif "anchor" in record:
            anchor = (float(record["anchor"][0]), float(record["anchor"][1]))
            how = "record anchor"
    if anchor is None:  # middle of the lowest row's cells, on the ground line under it
        ys, xs = np.nonzero(sprite[..., 3])
        base = int(ys.max())
        row = np.nonzero(sprite[base, :, 3])[0]
        anchor = ((row.min() + row.max()) / 2 + 0.5, base + 1)
    print(f"  hurt: {png} (anchor {anchor} from {how})")
    return Action("hurt", [sprite], [HURT_MS], anchor, False, [], str(png))


# ---------------------------------------------------------------------------------------- specks
def key_leaning(c: int, key_hue: float, spread: float = 70.0, min_sat: float = 0.25) -> bool:
    """True for colours whose hue lies within `spread` degrees of the matte key's hue: what the key
    leaves behind when it mixes into dark outline or hair (dark red, dark purple for a magenta key)."""
    import colorsys
    r, g, b = ((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255
    h, _, v = colorsys.rgb_to_hsv(r, g, b)
    sat = (max(r, g, b) - min(r, g, b)) / max(1e-6, max(r, g, b))
    if sat < min_sat or v < 0.08:
        return False
    d = abs(h * 360 - key_hue) % 360
    return min(d, 360 - d) <= spread


def _lum(c: int) -> float:
    return 0.299 * ((c >> 16) & 255) + 0.587 * ((c >> 8) & 255) + 0.114 * (c & 255)


def clean_specks(action: Action, master: np.ndarray, master_anchor: tuple[float, float], *, rare_max: int,
                 near: float, island_max: int, contrast: float, key_hue: float, band_max: int = 8) -> dict:
    """Recolour stray cells (matte-key mixing mapped onto the palette). A cell is stray when its
    colour leans to the key's hue and is used at most `rare_max` times in the master, the cell is
    more than `near` cells from every master cell of that colour (frame and master lined up on
    their feet anchors), its same-colour island has at most `island_max` cells, and it stands out
    from its neighbours (RGB distance to their majority colour >= `contrast`). It takes the colour
    most of its opaque 8-neighbours have (rare colours not counted); a stray cell with no opaque
    neighbour is cleared. A bigger island of such a colour (up to `band_max` cells, e.g. a stripe
    left where the video's arrow crossed a glove) is recoloured as a whole, to the colour on its
    border that is closest in lightness (the shade the key mixed into). The eye keeps its red: the
    master has it there. Returns counts."""
    m_on = master[..., 3] > 0
    m_col = pack(master[..., :3])
    colours, counts = np.unique(m_col[m_on], return_counts=True)
    rare = {int(c) for c, n in zip(colours, counts) if n <= rare_max}
    suspects = {c for c in rare if key_leaning(c, key_hue)}
    where = {c: np.argwhere(m_on & (m_col == c)) for c in rare}  # (y, x)
    dx = action.anchor[0] - master_anchor[0]
    dy = action.anchor[1] - master_anchor[1]
    report: dict[str, int] = {}
    total = 0
    for frame in action.frames:
        on = frame[..., 3] > 0
        col = pack(frame[..., :3])
        stray = np.zeros(on.shape, bool)
        for c in suspects:
            mask = on & (col == c)
            if not mask.any():
                continue
            labels, n = ndimage.label(mask, structure=np.ones((3, 3), int))
            sizes = ndimage.sum(mask, labels, range(1, n + 1))
            for i, size in enumerate(sizes, start=1):
                cells = np.argwhere(labels == i)
                far = [np.sqrt(((where[c] - np.array([y - dy, x - dx])) ** 2).sum(axis=1)).min() > near
                       for y, x in cells]
                if size <= island_max:
                    for (y, x), f in zip(cells, far):
                        if f:
                            stray[y, x] = True
                elif size <= band_max and all(far):
                    # a whole island: its border's colour closest in lightness
                    island = labels == i
                    border = ndimage.binary_dilation(island, structure=np.ones((3, 3), bool)) & ~island & on
                    options = sorted({int(v) for v in col[border]} - rare)
                    if not options:
                        continue
                    best = min(options, key=lambda o: (abs(_lum(o) - _lum(c)), o))
                    frame[island, 0] = (best >> 16) & 255
                    frame[island, 1] = (best >> 8) & 255
                    frame[island, 2] = best & 255
                    name = hex_of(((c >> 16) & 255, (c >> 8) & 255, c & 255))
                    report[name] = report.get(name, 0) + int(size)
                    total += int(size)
                    col = pack(frame[..., :3])
        if not stray.any():
            continue
        h, w = on.shape
        new_rgb = frame[..., :3].copy()
        new_alpha = frame[..., 3].copy()
        for y, x in np.argwhere(stray):
            votes: dict[int, int] = {}
            for yy in range(max(0, y - 1), min(h, y + 2)):
                for xx in range(max(0, x - 1), min(w, x + 2)):
                    if (yy, xx) == (y, x) or not on[yy, xx] or stray[yy, xx]:
                        continue
                    c = int(col[yy, xx])
                    if c in rare:
                        continue
                    votes[c] = votes.get(c, 0) + 1
            name = hex_of(frame[y, x, :3])
            if not votes:
                report[name] = report.get(name, 0) + 1
                total += 1
                new_alpha[y, x] = 0
                continue
            best = max(sorted(votes), key=lambda c: votes[c])  # sorted -> ties resolve the same way every run
            best_rgb = np.array(((best >> 16) & 255, (best >> 8) & 255, best & 255))
            if np.sqrt(((best_rgb - frame[y, x, :3].astype(np.int64)) ** 2).sum()) < contrast:
                continue
            report[name] = report.get(name, 0) + 1
            total += 1
            new_rgb[y, x] = best_rgb
        frame[..., :3] = new_rgb
        frame[..., 3] = new_alpha
    return {"cellsChanged": total, "byColour": report}


# ---------------------------------------------------------------------------------------- arrow
def find_bar(frame: np.ndarray, line: int, min_len: int) -> dict | None:
    """The arrow at full draw: two rows of the line colour running right into empty space. Returns
    {top, x0, x1} (inclusive) or None. A short break (the bow's riser drawn over it) is bridged."""
    on = frame[..., 3] > 0
    is_line = on & (pack(frame[..., :3]) == line)
    h, w = on.shape
    best = None
    for y in range(1, h - 2):
        both = is_line[y] & is_line[y + 1]
        xs = np.nonzero(both)[0]
        if len(xs) < min_len // 2:
            continue
        # runs of `both`, bridging gaps up to 8 columns
        runs = []
        start = prev = xs[0]
        for x in xs[1:]:
            if x - prev > 9:
                runs.append((start, prev))
                start = x
            prev = x
        runs.append((start, prev))
        for x0, x1 in runs:
            if x1 - x0 + 1 < min_len:
                continue
            # the free end: right of the run is empty, and the run's last stretch has nothing above or below
            tail = slice(max(x0, x1 - 6), x1 + 1)
            if on[y - 1, tail].any() or on[y + 2, tail].any():
                continue
            # extend each row on its own while it stays line colour (the bar may be sheared by a cell)
            ext0 = [x0, x0]
            ext1 = [x1, x1]
            for r, yy in enumerate((y, y + 1)):
                while ext0[r] - 1 >= 0 and is_line[yy, ext0[r] - 1]:
                    ext0[r] -= 1
                while ext1[r] + 1 < w and is_line[yy, ext1[r] + 1]:
                    ext1[r] += 1
            cand = {"top": int(y), "x0": int(min(ext0)), "x1": int(max(ext1)), "len": int(x1 - x0 + 1)}
            if best is None or cand["len"] > best["len"]:
                best = cand
    return best


def draw_arrow(deg: float, colours: dict[str, str]) -> tuple[np.ndarray, tuple[float, float], tuple[float, float]]:
    """The designed arrow, `deg` down from pointing right. Returns (image, tail, tip), the two points in cells of the
    image. At 0 the image is ARROW_LENGTH x ARROW_HEIGHT with the shaft in row ARROW_SHAFT_ROW; else it is cropped."""
    L = ARROW_LENGTH
    ux, uy = math.cos(math.radians(deg)), math.sin(math.radians(deg))
    size = L + 16
    tx, ty = 8.5, 8.5 - min(0.0, uy) * L
    core: dict[tuple[int, int], str] = {}

    def cell(u: float, v: float) -> tuple[int, int]:
        return (int(math.floor(tx + ux * u - uy * v + 1e-6)), int(math.floor(ty + uy * u + ux * v + 1e-6)))

    for y in range(size):
        for x in range(size):
            u = (x + 0.5 - tx) * ux + (y + 0.5 - ty) * uy
            v = -(x + 0.5 - tx) * uy + (y + 0.5 - ty) * ux
            side, av = (-1 if v < 0 else 1), abs(v)
            row, k = int(math.floor(v + 0.5)), int(math.floor(u - (L - len(ARROW_HEAD)) + 0.5))
            if abs(row) in ARROW_VANES and ARROW_VANES[abs(row)][0] <= u < ARROW_VANES[abs(row)][1]:
                stripe = int(u) % 3 == 2
                core[(x, y)] = ("g" if stripe else "f") if side < 0 else ("e" if stripe else "g")
            elif 0 <= k < len(ARROW_HEAD) and row in ARROW_HEAD[k]:
                core[(x, y)] = "t" if k >= 5 else "h" if row == min(ARROW_HEAD[k]) or row < 0 else "k" if row == 0 else "b"
    # the shaft: one Bresenham line from the nock into the head, so it never doubles or breaks
    (x0, y0), (x1, y1) = cell(1, 0), cell(L - 1, 0)
    steps = max(abs(x1 - x0), abs(y1 - y0))
    for i in range(steps + 1):
        x = x0 + int(math.floor((x1 - x0) * i / steps + 0.5))
        y = y0 + int(math.floor((y1 - y0) * i / steps + 0.5))
        u = 1 + (L - 2) * i / steps
        if u >= L - len(ARROW_HEAD):
            core[(x, y)] = "t" if u >= L - 2 else "k"
        else:
            core[(x, y)] = "d" if 8.5 <= u < 10.5 else "b" if int(u) % 11 >= 7 and u > 11 else "a"
    out = np.zeros((size + int(abs(uy) * L) + 4, size + 4, 4), np.uint8)
    for (x, y), key in core.items():
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            if (x + dx, y + dy) not in core:
                out[y + dy, x + dx] = (*rgb_of(colours["O"]), 255)
    for (x, y), key in core.items():
        out[y, x] = (*rgb_of(colours[key]), 255)
    ys, xs = np.nonzero(out[..., 3])
    if deg == 0:
        x0, y0 = int(tx - 0.5), int(ty - 0.5) - ARROW_SHAFT_ROW
        out = out[y0:y0 + ARROW_HEIGHT, x0:x0 + L]
    else:
        x0, y0 = int(xs.min()), int(ys.min())
        out = out[y0:int(ys.max()) + 1, x0:int(xs.max()) + 1]
    tail = (tx - ux * 0.5 - x0, ty - uy * 0.5 - y0)
    tip = (tx + ux * (L - 0.5) - x0, ty + uy * (L - 0.5) - y0)
    return np.ascontiguousarray(out), tail, tip


def paint_arrows(attack: Action, line: int, palette: list[tuple[int, int, int]], min_len: int) -> dict | None:
    hit = next((e for e in attack.events if e["name"] == "hit"), None)
    if hit is None:
        print("  attack has no `hit` event: no arrow continuity")
        return None
    hit_frame = attack.frame_at_ms(hit["atMs"])
    bars = {i: find_bar(attack.frames[i], line, min_len) for i in range(hit_frame + 1)}
    if bars[hit_frame] is not None:
        print(f"  warning: the hit frame {hit_frame} still shows a bar")
    shown = [i for i in range(hit_frame) if bars[i] is not None]
    if not shown:
        print("  attack shows no horizontal arrow bar before the hit: no arrow continuity")
        return None
    last = shown[-1]
    if last != hit_frame - 1:
        print(f"  warning: the last bar frame ({last}) is not right before the hit frame ({hit_frame})")
    ref = bars[last]
    keep = [i for i in shown if abs(bars[i]["top"] - ref["top"]) <= 1]
    length = ref["x1"] - ref["x0"] + 1
    colours = {k: snap_to_palette(v, palette) for k, v in ARROW_COLOURS.items()}
    arrow = draw_arrow(0, colours)[0]
    ax, ay = ref["x0"], ref["top"] - ARROW_SHAFT_ROW
    ah, aw = arrow.shape[:2]
    h, w = attack.frames[0].shape[:2]
    pad_bottom = max(0, ay + ah - h)
    pad_top = max(0, -ay)
    pad_right = max(0, ax + aw - w)
    if pad_top or pad_bottom or pad_right:
        attack.frames = [np.pad(f, ((pad_top, pad_bottom), (0, pad_right), (0, 0))) for f in attack.frames]
        attack.anchor = (attack.anchor[0], attack.anchor[1] + pad_top)
        ay += pad_top
        for b in bars.values():
            if b:
                b["top"] += pad_top
    mask = arrow[..., 3] > 0
    for i in keep:
        f = attack.frames[i]
        b = bars[i]
        on = f[..., 3] > 0
        is_line = on & (pack(f[..., :3]) == line)
        # the bar's cells out in the open (nothing above or below them) are taken away first
        for x in range(b["x0"], b["x1"] + 1):
            for yy in (b["top"], b["top"] + 1):
                if is_line[yy, x] and not on[b["top"] - 1, x] and not on[b["top"] + 2, x]:
                    f[yy, x, 3] = 0
        region = f[ay:ay + ah, ax:ax + aw]
        region[mask] = arrow[mask]
    print(f"  arrow: {aw}x{ah} cells at ({ax},{ay}) of the attack canvas, painted into drawings {keep}; "
          f"released at drawing {hit_frame} ({hit['atMs']} ms)")
    return {"image": arrow, "cellPos": [ax, ay], "frame": last, "paintedFrames": keep, "colours": colours,
            "releaseFrame": hit_frame, "timedLength": length,
            "draw": lambda deg: draw_arrow(deg, colours)}


def given_projectile(attack: Action, png: Path, at: str | None, facing: str) -> dict:
    """A projectile the attack drawings already show (drawn by the artist): only recorded, not painted. The frames
    arrive here facing right (a left-facing set is mirrored by the caller), so the png and its place are mirrored
    the same way."""
    if not at:
        raise SystemExit("--projectile-png needs --projectile-at X,Y")
    hit = next((e for e in attack.events if e["name"] == "hit"), None)
    if hit is None:
        raise SystemExit("the attack has no `hit` event")
    img = load_rgba(png)
    x, y = (int(v) for v in at.split(","))
    w = attack.size[0]
    if facing == "left":
        img = np.ascontiguousarray(img[:, ::-1])
        x = w - x - img.shape[1]
    release = attack.frame_at_ms(hit["atMs"])
    last = release - 1
    region = attack.frames[last][y:y + img.shape[0], x:x + img.shape[1]]
    m = img[..., 3] > 0
    same = float((region[m] == img[m]).all(axis=1).mean()) if region.shape[:2] == img.shape[:2] else 0.0
    print(f"  projectile from {png.name}: {img.shape[1]}x{img.shape[0]} cells at ({x},{y}) of drawing {last}; "
          f"{same:.0%} of its cells match that drawing")
    if same < 0.9:
        print("  warning: the projectile does not sit on the drawing there (check --projectile-at)")
    # trail colours: the projectile's own lightest colours
    colours = sorted({int(c) for c in pack(img[m][:, :3])}, key=_lum, reverse=True)
    pick = [hex_of(((c >> 16) & 255, (c >> 8) & 255, c & 255)) for c in colours[:3]] or ["#ffffff"]
    pick += [pick[-1]] * (3 - len(pick))
    return {"image": img, "cellPos": [x, y], "frame": last, "paintedFrames": [], "releaseFrame": release,
            "colours": {"f": pick[0], "g": pick[1], "a": pick[2]}}


def _seg_dist(px: np.ndarray, py: np.ndarray, a: tuple[float, float], b: tuple[float, float]) -> np.ndarray:
    dx, dy = b[0] - a[0], b[1] - a[1]
    t = np.clip(((px - a[0]) * dx + (py - a[1]) * dy) / (dx * dx + dy * dy), 0, 1)
    return np.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy))


def paint_angled_arrows(attack: Action, arrow: np.ndarray, specs: list[str], draw=None) -> list[dict]:
    """Replace the clip's own slanted arrow in early attack drawings (the nocking moves before the full draw) with
    the designed arrow rotated to the same angle (RotSprite), tail on the drawing hand. Each spec is
    "FRAME:NOCKX,NOCKY:TIPX,TIPY" (rough, canvas cells, drawings facing right). The line is refined by a
    least-squares fit to the old arrow's cells out in the open; those cells are cleared, except where clearing would
    leave a hole next to the body; then the arrow is painted on top (in front of the bow, as in the full draw)."""
    h, w = arrow.shape[:2]
    on = arrow[..., 3] > 0
    tip_mark = np.zeros((h, w), bool)
    tip_mark[:, w - 2:] = on[:, w - 2:]
    tail_mark = np.zeros((h, w), bool)
    tail_mark[:, :2] = on[:, :2]
    done = []
    for spec in specs:
        f_s, n_s, t_s = spec.split(":")
        fi = int(f_s)
        nock = tuple(float(v) for v in n_s.split(","))
        rough_tip = tuple(float(v) for v in t_s.split(","))
        frame = attack.frames[fi]
        H, W = frame.shape[:2]
        yy, xx = np.mgrid[0:H, 0:W]
        opaque = frame[..., 3] > 0
        box = np.ones((5, 5), int)
        near0 = (_seg_dist(xx + 0.5, yy + 0.5, nock, rough_tip) <= 2.5) & opaque
        crowd0 = ndimage.convolve((opaque & ~near0).astype(int), box, mode="constant")
        pts = np.argwhere(near0 & (crowd0 <= 3))
        if len(pts) < 6:
            raise SystemExit(f"--angled-arrow {spec}: no arrow line found out in the open there")
        m, c = np.polyfit(pts[:, 1] + 0.5, pts[:, 0] + 0.5, 1)
        tip_x = float((pts[:, 1] + 1).max())
        n0 = (nock[0], m * nock[0] + c)
        t0 = (tip_x, m * tip_x + c)
        deg = math.degrees(math.atan(m))
        ux, uy = math.cos(math.radians(deg)), math.sin(math.radians(deg))
        near = (_seg_dist(xx + 0.5, yy + 0.5, n0, (t0[0] + 1.5 * ux, t0[1] + 1.5 * uy)) <= 1.8) & opaque
        crowd = ndimage.convolve((opaque & ~near).astype(int), box, mode="constant")
        if draw:
            img, tl, _ = draw(deg)
        else:
            img, (tp, tl) = rotsprite(arrow, deg, [tip_mark, tail_mark])
            dx, dy = tp[0] - tl[0], tp[1] - tl[1]
            n = math.hypot(dx, dy) or 1.0
            tl = (tl[0] - dx / n, tl[1] - dy / n)
        ox, oy = int(round(n0[0] - tl[0])), int(round(n0[1] - tl[1]))
        if oy < 0 or oy + img.shape[0] > H or ox < 0:
            raise SystemExit(f"--angled-arrow {spec}: the arrow would leave the canvas at the top, bottom or left")
        pad = max(0, ox + img.shape[1] - W)
        if pad:
            attack.frames = [np.pad(f, ((0, 0), (0, pad), (0, 0))) for f in attack.frames]
            frame = attack.frames[fi]
        mask = img[..., 3] > 0
        covered = np.zeros(frame.shape[:2], bool)
        covered[oy:oy + img.shape[0], ox:ox + img.shape[1]] = mask
        erase = np.pad(near & (crowd <= 2), ((0, 0), (0, pad)))
        keep = erase & ~covered & np.pad(crowd > 0, ((0, 0), (0, pad)))  # would be a hole next to the body
        erase &= ~keep
        frame[erase, 3] = 0
        region = frame[oy:oy + img.shape[0], ox:ox + img.shape[1]]
        region[mask] = img[mask]
        done.append({"frame": fi, "degrees": round(deg, 2), "nock": [round(n0[0], 2), round(n0[1], 2)],
                     "cleared": int(erase.sum()), "at": [ox, oy], "size": [int(img.shape[1]), int(img.shape[0])]})
        print(f"  angled arrow in drawing {fi}: {deg:.1f} deg, tail at ({n0[0]:.1f},{n0[1]:.1f}), "
              f"{int(erase.sum())} old cells cleared" + (f", canvas widened by {pad}" if pad else ""))
    return done


# ---------------------------------------------------------------------------------------- rotations
ROTATION_STEP = 6     # degrees between variants
ROTATION_MAX = 36     # steepest variant, both ways


def _same(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    return (a == b).all(axis=-1)


def scale2x(img: np.ndarray) -> np.ndarray:
    """EPX / Scale2x: doubles a sprite and rounds its diagonals without inventing colours."""
    h, w = img.shape[:2]
    p = np.pad(img, ((1, 1), (1, 1), (0, 0)), mode="edge")
    P, A, B, C, D = p[1:-1, 1:-1], p[:-2, 1:-1], p[1:-1, 2:], p[1:-1, :-2], p[2:, 1:-1]
    e0 = np.where((_same(C, A) & ~_same(C, D) & ~_same(A, B))[..., None], A, P)
    e1 = np.where((_same(A, B) & ~_same(A, C) & ~_same(B, D))[..., None], B, P)
    e2 = np.where((_same(D, C) & ~_same(D, B) & ~_same(C, A))[..., None], C, P)
    e3 = np.where((_same(B, D) & ~_same(B, A) & ~_same(D, C))[..., None], D, P)
    out = np.zeros((h * 2, w * 2, 4), img.dtype)
    out[0::2, 0::2], out[0::2, 1::2], out[1::2, 0::2], out[1::2, 1::2] = e0, e1, e2, e3
    return out


def rotsprite(img: np.ndarray, tip_down_deg: float, marks: list[np.ndarray]) -> tuple[np.ndarray, list[tuple[float, float]]]:
    """RotSprite-style rotation of a pixel sprite: Scale2x three times (8x), nearest-neighbour rotation, then the
    centre cell of every 8x8 block. Same colours, alpha 0/255 only. `marks` are boolean cell masks (e.g. the tip)
    that go through the same rotation; returns the rotated sprite (cropped) and each mark's centroid (cell
    coordinates, continuous: the centre of cell (x, y) is (x + 0.5, y + 0.5))."""
    pad = ((24, 24), (4, 4), (0, 0))
    def big(a: np.ndarray) -> np.ndarray:
        a = np.pad(a, pad)
        for _ in range(3):
            a = scale2x(a)
        return a
    def turn(a: np.ndarray) -> np.ndarray:
        r = np.array(Image.fromarray(a, "RGBA").rotate(-tip_down_deg, resample=Image.NEAREST, expand=True))
        h, w = r.shape[0] // 8, r.shape[1] // 8
        return r[4:h * 8:8, 4:w * 8:8].copy()
    out = turn(big(img))
    out[..., 3] = np.where(out[..., 3] > 127, 255, 0)
    ys, xs = np.nonzero(out[..., 3])
    y0, x0 = int(ys.min()), int(xs.min())
    out = np.ascontiguousarray(out[y0:int(ys.max()) + 1, x0:int(xs.max()) + 1])
    points = []
    for m in marks:
        mark = np.zeros(img.shape, np.uint8)
        mark[m] = (255, 255, 255, 255)
        r = turn(big(mark))
        my, mx = np.nonzero(r[..., 3] > 127)
        if len(my) == 0:
            raise SystemExit(f"rotation {tip_down_deg}: a mark vanished")
        points.append((float(mx.mean() + 0.5 - x0), float(my.mean() + 0.5 - y0)))
    return out, points


def arrow_rotations(arrow: np.ndarray, draw=None) -> dict:
    """Every variant from -ROTATION_MAX to +ROTATION_MAX degrees (positive = tip down for an arrow pointing right),
    with where its tip and tail are. 0 degrees is the arrow itself. The tip is the middle of the opaque cells in the
    last two columns, the tail the same in the first two."""
    h, w = arrow.shape[:2]
    on = arrow[..., 3] > 0
    tip = np.zeros((h, w), bool)
    tip[:, w - 2:w] = on[:, w - 2:w]
    tail = np.zeros((h, w), bool)
    tail[:, 0:2] = on[:, 0:2]
    tip_y = float(np.nonzero(tip)[0].mean() + 0.5)
    tail_y = float(np.nonzero(tail)[0].mean() + 0.5)
    variants = []
    for deg in range(-ROTATION_MAX, ROTATION_MAX + 1, ROTATION_STEP):
        if draw:
            img, tail_at, tip_at = draw(deg)
            pts = [tip_at, tail_at]
        elif deg == 0:
            img = arrow
            pts = [(float(w), tip_y), (0.0, tail_y)]
        else:
            img, pts = rotsprite(arrow, deg, [tip, tail])
            # the marks are 2x2 blocks: move from their centre out to the arrow's very tip / tail end
            (tx, ty), (lx, ly) = pts
            dx, dy = tx - lx, ty - ly
            n = math.hypot(dx, dy) or 1.0
            pts = [(tx + dx / n, ty + dy / n), (lx - dx / n, ly - dy / n)]
        if palette_of(img) - palette_of(arrow):
            raise SystemExit(f"rotation {deg}: new colours")
        variants.append({"deg": deg, "image": img, "tip": pts[0], "tail": pts[1]})
    cw = max(v["image"].shape[1] for v in variants)
    ch = max(v["image"].shape[0] for v in variants)
    return {"variants": variants, "cell": [cw, ch]}


# ---------------------------------------------------------------------------------------- attack style
def apply_events(attack: Action, specs: list[str]) -> None:
    """--event NAME:MS adds an event to the attack (or moves the one with that name)."""
    for spec in specs:
        name, _, ms = spec.partition(":")
        if not name or not ms:
            raise SystemExit(f"--event {spec}: use NAME:MS")
        attack.events = [e for e in attack.events if e["name"] != name] + [{"name": name, "atMs": int(round(float(ms)))}]
        print(f"  event {name} at {int(round(float(ms)))} ms (drawing {attack.frame_at_ms(float(ms))})")
    attack.events.sort(key=lambda e: e["atMs"])


def parse_emitters(attack: Action, specs: list[str], flag: str = "--emitter") -> dict[int, tuple[int, int]]:
    """--emitter FRAME:X,Y = the staff tip cell in that attack drawing (clean/ canvas cells, as drawn in the set).
    Also --blade (the blade tip, melee and wave)."""
    out: dict[int, tuple[int, int]] = {}
    w, h = attack.size
    for spec in specs:
        f_s, _, xy = spec.partition(":")
        try:
            fi = int(f_s)
            x, y = (int(v) for v in xy.split(","))
        except ValueError:
            raise SystemExit(f"{flag} {spec}: use FRAME:X,Y")
        if not 0 <= fi < len(attack.frames):
            raise SystemExit(f"{flag} {spec}: the attack has {len(attack.frames)} drawings")
        if not (0 <= x < w and 0 <= y < h):
            raise SystemExit(f"{flag} {spec}: outside the {w}x{h} canvas")
        on = attack.frames[fi][..., 3] > 0
        ys, xs = np.nonzero(on)
        d = float(np.sqrt((xs - x) ** 2 + (ys - y) ** 2).min()) if len(xs) else 99.0
        if d > 3:
            print(f"  warning: {flag} {spec} is {d:.1f} cells from the nearest opaque cell of drawing {fi}")
        out[fi] = (x, y)
    return out


def fill_emitters(given: dict[int, tuple[int, int]], frames: int) -> list[list[int]]:
    """One emitter per drawing: a drawing without its own takes the nearest given one (the earlier one on a tie)."""
    keys = sorted(given)
    return [list(given[min(keys, key=lambda k: (abs(k - i), k))]) for i in range(frames)]


def melee_tip(attack: Action, facing: str, given: dict[int, tuple[int, int]] | None = None) -> dict:
    """The front-most cell of the `hit` drawing (the blade tip) and how far in front of the feet anchor it is; the cell `given` for that drawing, if there is one."""
    hit = next((e for e in attack.events if e["name"] == "hit"), None)
    if hit is None:
        raise SystemExit("--style melee / wave: the attack has no `hit` event")
    fi = attack.frame_at_ms(hit["atMs"])
    ys, xs = np.nonzero(attack.frames[fi][..., 3] > 0)
    front = int(xs.max()) if facing == "right" else int(xs.min())
    rows = np.sort(ys[xs == front])
    tip = [front, int(rows[len(rows) // 2])]
    if given and fi in given:
        front, tip = given[fi][0], [int(v) for v in given[fi]]
    reach = (front + 1 - attack.anchor[0]) if facing == "right" else (attack.anchor[0] - front)
    return {"hitFrame": fi, "tip": tip, "reach": float(reach)}


# ---------------------------------------------------------------------------------------- output
def crop_union(action: Action, extra: list[tuple[int, int, int, int]] | None = None) -> tuple[int, int]:
    """Crop every frame to the union of their opaque cells; returns the (x, y) removed."""
    on = np.zeros(action.frames[0].shape[:2], bool)
    for f in action.frames:
        on |= f[..., 3] > 0
    ys, xs = np.nonzero(on)
    x0, x1, y0, y1 = int(xs.min()), int(xs.max()), int(ys.min()), int(ys.max())
    action.frames = [np.ascontiguousarray(f[y0:y1 + 1, x0:x1 + 1]) for f in action.frames]
    action.anchor = (action.anchor[0] - x0, action.anchor[1] - y0)
    return x0, y0


def write_atlas(frames: list[np.ndarray], path: Path, max_columns: int = 8) -> dict:
    h, w = frames[0].shape[:2]
    cols = min(len(frames), max_columns)
    rows = math.ceil(len(frames) / cols)
    atlas = np.zeros((rows * h, cols * w, 4), np.uint8)
    for i, f in enumerate(frames):
        r, c = divmod(i, cols)
        atlas[r * h:(r + 1) * h, c * w:(c + 1) * w] = f
    Image.fromarray(atlas, "RGBA").save(path, optimize=True)
    return {"cell": [w, h], "columns": cols, "frames": len(frames)}


def review_sheet(actions: dict[str, Action], projectile: np.ndarray | None, path: Path) -> None:
    k = 3
    bg = (22, 28, 52, 255)
    tiles = []
    for a in actions.values():
        for f in a.frames:
            tiles.append(f)
    if projectile is not None:
        tiles.append(projectile)
    cw = max(t.shape[1] for t in tiles) * k + 6
    ch = max(t.shape[0] for t in tiles) * k + 6
    cols = 8
    rows = math.ceil(len(tiles) / cols)
    sheet = Image.new("RGBA", (cols * cw, rows * ch), bg)
    for i, t in enumerate(tiles):
        r, c = divmod(i, cols)
        im = Image.fromarray(t, "RGBA").resize((t.shape[1] * k, t.shape[0] * k), Image.NEAREST)
        sheet.alpha_composite(im, (c * cw + 3, r * ch + ch - 3 - im.height))
    path.parent.mkdir(parents=True, exist_ok=True)
    sheet.convert("RGB").save(path)


def speck_review(originals: dict[str, list[np.ndarray]], actions: dict[str, Action], path: Path) -> None:
    """Every frame before and after cleaning, 6x, changed cells boxed in green."""
    from PIL import ImageDraw
    k = 6
    tiles = []
    for name, a in actions.items():
        for before, after in zip(originals[name], a.frames):
            changed = np.argwhere((before != after).any(axis=2))
            if len(changed) == 0:
                continue
            h, w = before.shape[:2]
            tile = Image.new("RGB", (w * k * 2 + 8, h * k), (22, 28, 52))
            for i, img in enumerate((before, after)):
                im = Image.fromarray(img, "RGBA").resize((w * k, h * k), Image.NEAREST)
                tile.paste(im, (i * (w * k + 8), 0), im)
            d = ImageDraw.Draw(tile)
            for y, x in changed:
                for i in range(2):
                    ox = i * (w * k + 8)
                    d.rectangle([ox + x * k - 2, y * k - 2, ox + x * k + k + 1, y * k + k + 1], outline=(0, 255, 0), width=2)
            tiles.append(tile)
    if not tiles:
        return
    width = max(t.width for t in tiles)
    sheet = Image.new("RGB", (width, sum(t.height + 8 for t in tiles)), (0, 0, 0))
    y = 0
    for t in tiles:
        sheet.paste(t, (0, y))
        y += t.height + 8
    path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(path)


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--side", required=True, choices=("player", "enemy"))
    p.add_argument("--slug", required=True, help="game slug (player type / enemy type)")
    p.add_argument("--set-root", required=True, type=Path, help="forge sets/<name>-px folder")
    p.add_argument("--master", type=Path, help="1x master sprite (default <forge>/sprites/<name>/<name>.png)")
    p.add_argument("--hurt-sprite", type=Path, help="hurt pose png (default <forge>/sprites/<name>-hurt/<name>-hurt.png if present)")
    p.add_argument("--facing", choices=("left", "right"), help="which way the drawings face (default: player right, enemy left)")
    p.add_argument("--no-arrow", action="store_true", help="do not look for an arrow bar in the attack")
    p.add_argument("--projectile-png", type=Path,
                   help="the attack already shows its own projectile: this png is that projectile (as drawn in the "
                        "set, facing the set's way); no bar is looked for or painted")
    p.add_argument("--projectile-at", help="X,Y: top-left of --projectile-png in the last attack drawing before `hit` "
                                           "(cells of the set's clean/ canvas)")
    p.add_argument("--angled-arrow", action="append", default=[], metavar="FRAME:NX,NY:TX,TY",
                   help="replace the clip's slanted arrow in this attack drawing with the designed arrow rotated to "
                        "match (rough nock and tip, canvas cells of the drawing facing right); repeatable")
    p.add_argument("--style", choices=("ranged", "cast", "melee", "wave"), default="ranged",
                   help="attack style written into the manifest: ranged (default; the hit event releases the projectile), "
                        "cast (cast_start unfolds the magic circle at the staff tip, hit releases the orb; needs "
                        "--emitter), melee (dash in, the hit drawing strikes, dash back), wave (enemy only: swings on the "
                        "spot and the hit drawing throws a crescent off the blade tip; needs --blade for the hit drawing "
                        "and --ramp). Only ranged gets a projectile")
    p.add_argument("--event", action="append", default=[], metavar="NAME:MS",
                   help="add an event to the attack (or move the one with that name), e.g. cast_start:300; repeatable")
    p.add_argument("--emitter", action="append", default=[], metavar="FRAME:X,Y",
                   help="cast: the staff tip cell in attack drawing FRAME (clean/ canvas cells, as drawn in the set); "
                        "drawings without one take the nearest given drawing's; repeatable")
    p.add_argument("--emitter-shift", metavar="FORWARDS,UP",
                   help="cast: the spell starts this many cells in front of and above the --emitter cells, not on them; it may "
                        "lie outside the drawing (astronomer 12,20: his Plough stands out in front of the telescope's mouth)")
    p.add_argument("--blade", action="append", default=[], metavar="FRAME:X,Y",
                   help="melee: the blade tip cell in attack drawing FRAME (clean/ canvas cells, as drawn); give the "
                        "drawings before, at and after `hit` to draw the slash arc through those three tips "
                        "(without them the game swings the arc from the shoulder); repeatable. A player's in the `hit` "
                        "drawing is where the blow lands (`tip`), instead of the front-most cell. wave: the tip in the "
                        "`hit` drawing is where the crescent starts (tips of other drawings are ignored)")
    p.add_argument("--ramp", choices=RAMP_NAMES,
                   help="cast: colour ramp of the magic circle, orb and impact (default arcane); wave: of the crescent and its hit spark")
    p.add_argument("--walk-stride", type=float, metavar="CELLS",
                   help="walk/move action: how far the feet travel on the ground in one walk cycle, in 1x cells "
                        "(pixel_motion measure: cellsBackPerFrame x frames of the cycle); the game moves the enemy "
                        "exactly that much per cycle so the feet do not slide")
    p.add_argument("--arrow-min-len", type=int, default=24)
    p.add_argument("--rare-max", type=int, default=2, help="a colour is rare when the master uses it at most this many times")
    p.add_argument("--near", type=float, default=4.0, help="cells: a rare colour this close to where the master has it is kept")
    p.add_argument("--island-max", type=int, default=3, help="largest same-colour island treated as a speck")
    p.add_argument("--contrast", type=float, default=48.0, help="RGB distance a speck must have to its neighbours' colour")
    p.add_argument("--key", default="#ff00ff", help="the matte key the set was cut from (forge default magenta)")
    p.add_argument("--speck-review", type=Path, help="write a picture of every frame with the changed cells marked")
    p.add_argument("--out-root", type=Path, default=OUT_ROOT)
    p.add_argument("--review", type=Path, help="write a review sheet png here")
    o = p.parse_args(argv)

    set_root: Path = o.set_root.resolve()
    if not set_root.is_dir():
        raise SystemExit(f"{set_root} is not a folder")
    name = set_root.name[:-3] if set_root.name.endswith("-px") else set_root.name
    forge = set_root.parent.parent
    master_path = o.master or forge / "sprites" / name / f"{name}.png"
    master = load_rgba(master_path)
    master_record = master_path.with_suffix(".json")
    if master_record.is_file():
        rec = json.loads(master_record.read_text())
        master_anchor = (float(rec["anchor"][0]), float(rec["anchor"][1]))
    else:
        ys, xs = np.nonzero(master[..., 3])
        master_anchor = (float(xs.mean()), float(ys.max() + 1))
    print(f"master {master_path} {master.shape[1]}x{master.shape[0]} anchor {master_anchor}")

    actions: dict[str, Action] = {}
    skipped = []
    for folder in sorted(set_root.iterdir()):
        if not folder.is_dir():
            continue
        game_name = ACTION_DIRS.get(folder.name)
        if game_name is None or not (folder / "motion.json").is_file():
            skipped.append(folder.name)
            continue
        actions[game_name] = read_action(folder, game_name)
    if skipped:
        print(f"  skipped folders: {', '.join(skipped)}")
    if "idle" not in actions or "attack" not in actions:
        raise SystemExit("a set needs at least idle and attack")
    apply_events(actions["attack"], o.event)
    attack_names = {e["name"] for e in actions["attack"].events}
    emitters_given: dict[int, tuple[int, int]] = {}
    emitter_shift = (0, 0)
    if o.style == "cast":
        if not {"cast_start", "hit"} <= attack_names:
            raise SystemExit("--style cast: the attack needs cast_start and hit events (motion.json or --event)")
        if not o.emitter:
            raise SystemExit("--style cast: give the staff tip with --emitter FRAME:X,Y (at least one)")
        emitters_given = parse_emitters(actions["attack"], o.emitter)
        if o.emitter_shift:
            try:
                emitter_shift = tuple(int(v) for v in o.emitter_shift.split(","))
                _, _ = emitter_shift
            except ValueError:
                raise SystemExit(f"--emitter-shift {o.emitter_shift}: use FORWARDS,UP")
    elif o.emitter_shift:
        raise SystemExit("--emitter-shift is only for --style cast")
    elif o.emitter:
        raise SystemExit("--emitter is only for --style cast")
    if o.style == "melee" and "hit" not in attack_names:
        raise SystemExit("--style melee: the attack needs a hit event")
    blades_given: dict[int, tuple[int, int]] = {}
    if o.blade:
        if o.style not in ("melee", "wave"):
            raise SystemExit("--blade is only for --style melee / wave")
        blades_given = parse_emitters(actions["attack"], o.blade, "--blade")
    if o.ramp and o.style not in ("cast", "wave"):
        raise SystemExit("--ramp is only for --style cast / wave")
    if o.style == "wave":
        if o.side != "enemy":
            raise SystemExit("--style wave: the game only wires it for enemies")
        front = melee_tip(actions["attack"], o.facing or "left")  # also checks that there is a hit event
        if front["hitFrame"] not in blades_given:
            raise SystemExit(f"--style wave: give the blade tip of the hit drawing with --blade {front['hitFrame']}:X,Y "
                             f"(its front-most cell is {front['tip'][0]},{front['tip'][1]}: use it only if that is the blade)")
        if not o.ramp:
            raise SystemExit("--style wave: give the crescent's colours with --ramp (dark_lord: blood)")
    if "move" in actions and not o.walk_stride:
        print("  WARNING: the set has a walk action but no --walk-stride: the game cannot move the enemy without sliding")
    if o.walk_stride and "move" not in actions:
        raise SystemExit("--walk-stride: the set has no walk/move action")
    hurt_path = o.hurt_sprite or forge / "sprites" / f"{name}-hurt" / f"{name}-hurt.png"
    if "hurt" not in actions and hurt_path.is_file():
        actions["hurt"] = read_hurt(hurt_path, master_anchor)
    elif "hurt" not in actions:
        print(f"  no hurt pose ({hurt_path} not found): the game shows the first idle drawing as the hurt reaction")

    palette_rgb = sorted({(int(c >> 16) & 255, int(c >> 8) & 255, int(c) & 255) for c in palette_of(master)})
    before = {k: palette_of(*a.frames) for k, a in actions.items()}

    # 1. specks
    import colorsys
    kr, kg, kb = rgb_of(o.key)
    key_hue = colorsys.rgb_to_hsv(kr / 255, kg / 255, kb / 255)[0] * 360
    cleaning = {}
    originals = {k: [f.copy() for f in a.frames] for k, a in actions.items()}
    for k, a in actions.items():
        cleaning[k] = clean_specks(a, master, master_anchor, rare_max=o.rare_max, near=o.near,
                                   island_max=o.island_max, contrast=o.contrast, key_hue=key_hue)
        print(f"  specks {k}: {cleaning[k]['cellsChanged']} cells changed {cleaning[k]['byColour']}")

    if o.speck_review:
        speck_review(originals, actions, o.speck_review)
        print(f"  speck review {o.speck_review}")

    # 2. arrow continuity (after cleaning, so the arrow's own colours are never touched)
    motion_line = json.loads((Path(actions["attack"].source) / "motion.json").read_text()).get("line", "#19110a")
    facing = o.facing or ("right" if o.side == "player" else "left")
    arrow = None
    if o.style != "ranged" and (o.projectile_png or o.angled_arrow):
        raise SystemExit("--projectile-png / --angled-arrow are only for --style ranged")
    if not o.no_arrow and o.style == "ranged":
        # the arrow work (finding the bar, painting, the projectile and its rotations) is done with the drawings
        # facing right; a set drawn facing left is mirrored for it and mirrored back. projectile.png always
        # points right: the game mirrors it when it flies left.
        att = actions["attack"]
        if facing == "left":
            att.frames = [np.ascontiguousarray(f[:, ::-1]) for f in att.frames]
            att.anchor = (att.size[0] - att.anchor[0], att.anchor[1])
        if o.projectile_png:
            arrow = given_projectile(att, o.projectile_png, o.projectile_at, facing)
        else:
            arrow = paint_arrows(att, int(pack(np.array(rgb_of(motion_line)))), palette_rgb, o.arrow_min_len)
        if arrow and o.angled_arrow:
            arrow["angled"] = paint_angled_arrows(att, arrow["image"], o.angled_arrow, arrow.get("draw"))
        if facing == "left":
            att.frames = [np.ascontiguousarray(f[:, ::-1]) for f in att.frames]
            att.anchor = (att.size[0] - att.anchor[0], att.anchor[1])
            if arrow:
                arrow["cellPos"] = [att.size[0] - arrow["cellPos"][0] - arrow["image"].shape[1], arrow["cellPos"][1]]

    # 3. no new colour, no partial alpha
    allowed = palette_of(master) | (palette_of(arrow["image"]) if arrow else set())
    for k, a in actions.items():
        new = palette_of(*a.frames) - allowed - before[k]
        if new:
            raise SystemExit(f"{k}: the import introduced colours {[hex_of(((c >> 16) & 255, (c >> 8) & 255, c & 255)) for c in new]}")
        for f in a.frames:
            if not np.isin(f[..., 3], (0, 255)).all():
                raise SystemExit(f"{k}: partial alpha")

    # 4. crop and write
    def rel(path) -> str:  # the manifest is bundled into the game: no absolute paths
        path = Path(path).resolve()
        try:
            return str(path.relative_to(REPO))
        except ValueError:
            return path.name

    out_dir: Path = o.out_root / o.side / o.slug
    out_dir.mkdir(parents=True, exist_ok=True)
    for old in out_dir.glob("*.png"):
        old.unlink()
    manifest_actions = {}
    style_info: dict = {}
    for k, a in actions.items():
        x0, y0 = crop_union(a)
        if k == "attack" and arrow:
            arrow["cellPos"] = [arrow["cellPos"][0] - x0, arrow["cellPos"][1] - y0]
        if k == "attack" and o.style == "cast":
            forwards, up = emitter_shift
            given = {fi: (x - x0 + (forwards if facing == "right" else -forwards), y - y0 - up) for fi, (x, y) in emitters_given.items()}
            emitters = fill_emitters(given, len(a.frames))
            style_info["cast"] = {
                "emitters": emitters, "emittersGiven": sorted(given), "ramp": o.ramp or "arcane",
                "offsetsFromAnchor": [[e[0] + 0.5 - a.anchor[0], e[1] + 0.5 - a.anchor[1]] for e in emitters],
                "note": "emitters: the staff tip cell per attack drawing, cells of the cropped attack cell as drawn "
                        "(facing the manifest's facing); offsetsFromAnchor: its centre from the feet anchor",
            }
            if o.emitter_shift:
                style_info["cast"]["emitterShift"] = [forwards, up]
                style_info["cast"]["note"] += "; emitterShift: the spell starts this many cells in front of and above that cell"
            print(f"  cast: emitters given for drawings {sorted(given)}, filled for {len(a.frames)}"
                  + (f", {forwards} cells in front of and {up} above them" if o.emitter_shift else ""))
        if k == "attack" and o.style == "melee":
            # a player's blow lands where he is told to (an axe in the floor); an enemy's is always his front-most cell
            style_info["melee"] = melee_tip(a, facing, {fi: (x - x0, y - y0) for fi, (x, y) in blades_given.items()} if o.side == "player" else None)
            if blades_given:
                style_info["melee"]["bladeTips"] = {str(fi): [x - x0, y - y0] for fi, (x, y) in sorted(blades_given.items())}
                print(f"  melee: blade tips given for drawings {sorted(blades_given)}")
            print(f"  melee: hit drawing {style_info['melee']['hitFrame']}, tip {style_info['melee']['tip']}, "
                  f"reach {style_info['melee']['reach']} cells in front of the feet")
        if k == "attack" and o.style == "wave":
            fi = melee_tip(a, facing)["hitFrame"]
            tx, ty = blades_given[fi]
            style_info["wave"] = {
                "hitFrame": fi, "tip": [tx - x0, ty - y0], "ramp": o.ramp,
                "offsetFromAnchor": [tx - x0 + 0.5 - a.anchor[0], ty - y0 + 0.5 - a.anchor[1]],
                "note": "tip: the blade tip cell of the hit drawing, cells of the cropped attack cell as drawn (facing the "
                        "manifest's facing); the crescent starts there. offsetFromAnchor: its centre from the feet anchor",
            }
            print(f"  wave: hit drawing {fi}, blade tip {style_info['wave']['tip']} "
                  f"({-style_info['wave']['offsetFromAnchor'][1]:g} cells above the ground), ramp {o.ramp}")
        atlas = write_atlas(a.frames, out_dir / f"{k}.png")
        events = [dict(e, frame=a.frame_at_ms(e["atMs"])) for e in a.events]
        manifest_actions[k] = {
            "image": f"{k}.png", **atlas, "durationsMs": a.durations, "anchor": [a.anchor[0], a.anchor[1]],
            "loop": a.loop, "events": events, "source": rel(a.source),
        }
    projectile = None
    if arrow:
        img = arrow["image"]
        Image.fromarray(img, "RGBA").save(out_dir / "projectile.png", optimize=True)
        att = actions["attack"]
        cx, cy = arrow["cellPos"]
        projectile = {
            "image": "projectile.png", "cell": [int(img.shape[1]), int(img.shape[0])], "columns": 1, "frames": 1,
            "durationsMs": [1000], "loop": True,
            "spawn": {
                "action": "attack", "event": "hit", "fromFrame": arrow["frame"], "releaseFrame": arrow["releaseFrame"],
                "cellPos": [int(cx), int(cy)],
                "offsetFromAnchor": [cx - att.anchor[0], cy - att.anchor[1]],
            },
            "paintedFrames": arrow["paintedFrames"],
            "angledArrows": arrow.get("angled", []),
            "imagePoints": "right",
            "trailColours": [arrow["colours"]["f"], arrow["colours"]["g"], arrow["colours"]["a"]],
            "colours": arrow["colours"],
        }
        if arrow.get("timedLength", img.shape[1]) != img.shape[1]:
            projectile["timedLength"] = arrow["timedLength"]  # flight is timed as if the arrow were this long
        rot = arrow_rotations(img, arrow.get("draw"))
        cw, ch = rot["cell"]
        cells = []
        for v in rot["variants"]:
            cell = np.zeros((ch, cw, 4), np.uint8)
            vi = v["image"]
            cell[:vi.shape[0], :vi.shape[1]] = vi
            cells.append(cell)
        atlas = write_atlas(cells, out_dir / "projectile-rot.png", max_columns=5)
        projectile["rotations"] = {
            "image": "projectile-rot.png", **atlas,
            "degrees": [v["deg"] for v in rot["variants"]],
            "tips": [[round(v["tip"][0], 3), round(v["tip"][1], 3)] for v in rot["variants"]],
            "tails": [[round(v["tail"][0], 3), round(v["tail"][1], 3)] for v in rot["variants"]],
            "note": "degrees: positive = tip down for the arrow pointing right; tips/tails in cell units from the cell's top-left; 0 degrees is projectile.png itself",
        }
    manifest = {
        "schema": SCHEMA,
        "slug": o.slug,
        "side": o.side,
        "facing": facing,
        "bodyHeightRows": int(master.shape[0]),
        "master": {"path": rel(master_path), "size": [int(master.shape[1]), int(master.shape[0])],
                   "anchor": list(master_anchor)},
        "actions": manifest_actions,
        "projectile": projectile,
        "attackStyle": o.style,
        **style_info,
        **({"walk": {"cellsPerCycle": o.walk_stride,
                     "note": "how far the feet travel on the ground in one cycle of the move action (1x cells)"}}
           if o.walk_stride else {}),
        "cleaning": cleaning,
        "setRoot": rel(set_root),
    }
    (out_dir / "manifest.json").write_text(json.dumps(manifest, indent=1) + "\n")
    print(f"wrote {out_dir}: {', '.join(sorted(p.name for p in out_dir.iterdir()))}")
    if o.style == "ranged" and not arrow and any(e["name"] == "hit" for e in actions["attack"].events):
        print("  WARNING: no projectile. A ranged character imported like this shoots an invisible projectile "
              "(damage still lands on time). If the attack drawings already show the arrow, export it as a png and "
              "pass --projectile-png <png> --projectile-at X,Y (its top-left in the last drawing before `hit`).")
    if o.review:
        review_sheet(actions, arrow["image"] if arrow else None, o.review)
        print(f"review {o.review}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
