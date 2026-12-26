#!/usr/bin/env python3
"""A pose in which the whole body moves (a lunge, a crouch, a jump): the request and the reading, with the master as a ruler.

    $PY tools/pose_beside.py ask  --master sprites/x/x.png --pose "<text>" --lift 12 --top 89 --key green --output-dir <new>
    $PY tools/pose_beside.py read --image <picture on the key colour> --request <the folder of ask> --name x-leap \
        --lift 12 --top 89 --x 3 --head 14,0,44,26 --output-dir <new>
    character.py calls both for a pose with "how": "beside" (specs/README.md, section 6).

Why: `ask-pose` / tools/pose_relaxed.py find the pose by the master's own cells. That is right for an arm that moves. A body
that moves as a whole is pulled back to the master's place without a word (1 to 4 cells off the ground) or refused (8 and more).
Here the master stands at the left of a wide picture and is only the RULER: it gives the size of a cell and the ground line. The
same character in the new pose is drawn at its right and read on its own lattice (pixel_look.py's `second_figure`, the reading of
every pixel master), so any pose can be read and its height above the ground is known.

Heights are cells above the ground line, the lower edge of the master's lowest cell (so the stance itself has lift 0 and top = its rows;
the row of its anchor can be one higher). The LOWEST cell of the pose counts, however narrow: a dancer on the tip of her toes stands on the
ground (pixel_look's `solesBelowMasters` looks for a row at least 6 cells wide and would call her 1 to 3 cells off it).
  lift   the lowest cell of the pose (0 = stands on the ground, 12 = jumps)
  top    the highest cell of the pose, hair, cloth and weapon included (a crouch is lower than the stance)
What the picture shows is measured and compared with these two. More than --tolerance (2) cells off is an ERROR: nothing is
moved in silence. Up to 2 cells are kept as drawn and printed; `--move N` lifts the figure N cells by hand and is written down.

Left and right mean nothing in the picture (the two figures stand beside each other), so the place is given: --x = how many cells
in FRONT of the middle of the stance's feet the middle of the pose's feet stands (negative = behind). `front` and `back` in the
record are the pose's reach from the middle of the stance's feet.

The model draws the whole figure again, the face too. With --head (a box of the master's cells, both ends included; --without
takes parts out of it that swing, such as ribbon ends) the master's own head is found in the pose, turned with it and laid over it.
What is left of the drawn head within 2 cells around it goes, except where something hangs on it (a braid, a ribbon).
"""
from __future__ import annotations

import argparse
import json
import math
import os
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

SCRIPTS = (Path(os.environ.get("FORGE_SKILLS", Path(__file__).resolve().parent.parent / "vendor/agent-sprite-forge/skills")) / "generate2dsprite/scripts")
sys.path.insert(0, str(SCRIPTS))
import pixel_look as pl  # noqa: E402
import forge_pixelgrid as pg  # noqa: E402

KIND = "beside"
CELL = 8                # px of the 1536 wide request, as for every pixel master; 192 x 128 cells
FLOOR = 3               # empty rows under the ground line
SLOT = 3                # each pose of a character stands this much higher, so that intake can tell the pictures apart
SLOTS = 5
CLEAR = ("Everything outside the outlines of the two figures, including the gaps between their arms, legs and bodies, is fully transparent: "
         "the output is a PNG with a real alpha channel, with no colour, no shadow and nothing else in the picture.")


def anchor_of(sprite: str, master: np.ndarray) -> tuple[float, int]:
    """The master's anchor (cells from its top left): the one of its json, which may have been set by hand, else its feet."""
    j = Path(sprite).with_suffix(".json")
    if j.is_file():
        a = json.loads(j.read_text(encoding="utf-8")).get("anchor")
        if a:
            return float(a[0]), int(round(a[1]))
    mid, base = pg.boots(master)
    return mid + 0.5, int(base) + 1


def feet_middle(figure: np.ndarray) -> float:
    """The middle between the outer edges of the feet, in columns from the left. One foot often stands a few rows higher than the other
    (it is farther away) and pixel_look's `boots` then sees only the lower one, so the lowest 7 rows count here. A foot is a run of columns at
    least 3 wide that carries a leg: a blade's tip near the ground is thin or low. The master and the pose are measured alike."""
    on = figure[..., 3] > 0
    base = int(np.where(on.any(1))[0].max())
    band = on[max(0, base - 6):base + 1]
    need = max(8, round(0.12 * on.shape[0]))

    def tall(x: int) -> int:
        y = base - 6 + int(np.where(band[:, x])[0].max()) if base >= 6 else int(np.where(band[:, x])[0].max())
        gap = np.where(~on[:y + 1, x])[0]
        return y - (int(gap.max()) if len(gap) else -1)
    runs, start = [], None
    for x, here in enumerate([*band.any(0), False]):
        if here and start is None:
            start = x
        elif not here and start is not None:
            runs.append((start, x))
            start = None
    feet = [a for a in runs if a[1] - a[0] >= 3 and max(tall(x) for x in range(*a)) >= need] or [max(runs, key=lambda a: a[1] - a[0])]
    return (feet[0][0] + feet[-1][1]) / 2


# ------------------------------------------------------------------------------------------------ ask

def prompt(o: argparse.Namespace, cell: int, rows: int, ground: int, height: int, columns_free: int) -> str:
    key = pl.KEYS[o.key][1]
    clear = o.background == "transparent"
    pct = lambda n: max(1, round(100 * n / rows))
    low = height - o.top
    if abs(low) <= 1:
        tall = "the highest point of the whole second figure (hair, cloth and everything it holds included) is as high as the highest point of the first figure"
    else:
        tall = (f"the highest point of the whole second figure (hair, cloth and everything it holds included) is about {abs(low)} squares "
                f"{'LOWER' if low > 0 else 'HIGHER'} than the highest point of the first figure, about {pct(ground - o.top)} percent of the picture's "
                f"height below the top edge; that comes ONLY from the pose, the second figure is not {'smaller' if low > 0 else 'larger'} than the first")
    if o.lift > 0:
        stands = (f"The second figure is IN THE AIR: its lowest point is {o.lift} squares ABOVE the ground line, so an empty strip of about "
                  f"{pct(o.lift)} percent of the picture's height lies between them, nothing of it touches the ground line, and there is no shadow under it")
    else:
        stands = "The second figure stands on the SAME ground line: its lowest sole is exactly on that line, and nothing of it lies below the line"
    parts = [
        "Create exactly ONE wide landscape image (3:2)" + (" with a fully transparent background" if clear else "") + ", the same size and layout as the attached image.",
        f"One image is attached: at its left stands a pixel-art game sprite on a flat {key} background, shown enlarged. Every square of {cell} px in it is "
        "one pixel of the sprite. The rest of the picture, to the right of it, is empty.",
        "Reproduce the attached image: the same figure at the left, at exactly the same size and in the same place, the same pixel art on the same coarse, "
        f"regular square pixel grid, one flat colour per pixel, hard edges, {pl.SAME_EDGE['rule']}, the same colours. The framing is kept: nothing is zoomed "
        f"in, cropped or moved to the middle, the first figure stays small at the lower LEFT, the upper {pct(ground - max(o.top, height)) - 2} percent of the "
        "picture stays completely empty, and the first figure keeps exactly the pose it has now.",
        "THE ONLY CHANGE: in the empty area to the right, add a SECOND figure: the SAME character in ANOTHER pose, the next drawing of the same "
        "character's movement. " + pl._sentence(o.pose[0].upper() + o.pose[1:]),
        "The second figure is drawn by the same pixel artist on the same pixel grid: every square of it is "
        f"{cell} px wide, exactly as large as in the first figure, never a block of {2 * cell} px. It is the same body: the head, the hands, the chest, the arms, "
        "the legs and the feet have exactly the same size in squares as on the first figure, only their places and angles are different. It has the same "
        f"colours, {pl.KIND_OF_EDGE['rule']}, the same calm flat areas of colour and the same kind of shading, and it is not more detailed than the first figure.",
        f"The ground line is the horizontal line under the soles of the first figure, about {pct(rows - ground)} percent of the picture's height above the bottom "
        f"edge; it is not drawn. {stands}; {tall}. The second figure is {f'about {o.wide}' if o.wide else f'at most {columns_free}'} squares wide, everything included, and is seen whole.",
    ]
    if o.swing:
        parts.append("These loose parts swing with the movement. Each of them keeps EXACTLY the length and the width it has on the first figure, and only its "
                     "direction changes: " + pl._sentence(o.swing))
    if o.detail:
        parts.append("In the second figure: " + " ".join(pl._sentence(d) for d in o.detail))
    parts.append("The two figures stand well apart and do not touch. " +
                 (f"The flat background of the attached image is removed. {CLEAR}" if clear else
                  f"The background stays the same flat pure {key} everywhere, with no shadow, no floor, no text and nothing else in the picture."))
    return "\n\n".join(parts) + "\n"


def cmd_ask(o: argparse.Namespace) -> dict:
    master = pl._sprite(o.master, "master")
    whole = Image.open(o.master).size
    if whole != (master.shape[1], master.shape[0]):
        raise pl.LookError(f"{o.master} has empty rows or columns around the figure ({whole[0]}x{whole[1]}): cut them off first")
    h, w = master.shape[:2]
    ax, ay = anchor_of(o.master, master)
    cols, rows = pl.WIDE[0] // CELL, pl.WIDE[1] // CELL
    up = FLOOR + SLOT * (o.slot % SLOTS)
    at = (2, rows - up - h)
    free = cols - at[0] - w - 8
    if at[1] < 2 or rows - up - o.top < 2:
        raise pl.LookError(f"{max(h, o.top)} rows do not fit into a picture of {rows} rows")
    if o.wide and o.wide > free:
        raise pl.LookError(f"the pose is {o.wide} cells wide, only {free} are free beside the master")
    key = o.key = o.key if o.key != "auto" else pl.far_key(master[master[..., 3] > 0][:, :3])
    o.outline = "rule"
    text = prompt(o, CELL, rows, rows - up, h, free - 4)
    return pl._ask_common(o, KIND, pl.WIDE, CELL, at, text, master, key,
                          {"pose": o.pose, "lift": o.lift, "top": o.top, "anchor": [ax, ay], "ground": h, "facing": o.facing,
                           "next": "tools/character.py requests / intake / build; the reading is tools/pose_beside.py read"})


# ------------------------------------------------------------------------------------------------ the head

def boxes(texts: list[str]) -> list[list[int]]:
    out = []
    for t in texts:
        v = [int(x) for x in t.split(",")]
        if len(v) != 4 or v[0] > v[2] or v[1] > v[3]:
            raise pl.LookError(f"a box is x0,y0,x1,y1 (both ends included), not {t}")
        out.append(v)
    return out


def head_cells(master: np.ndarray, head: str, without: list[str]) -> tuple[np.ndarray, np.ndarray]:
    """The master's head: its cells (x, y) and their colours."""
    mask = np.zeros(master.shape[:2], bool)
    x0, y0, x1, y1 = boxes([head])[0]
    mask[y0:y1 + 1, x0:x1 + 1] = True
    for x0, y0, x1, y1 in boxes(without):
        mask[y0:y1 + 1, x0:x1 + 1] = False
    ys, xs = np.where(mask & (master[..., 3] > 0))
    if len(xs) < 60:
        raise pl.LookError(f"the head box holds only {len(xs)} cells of the master")
    return np.stack([xs, ys], 1), master[ys, xs, :3].astype(int)


def turned(cells: np.ndarray, degrees: float) -> np.ndarray:
    """The cells turned about their bottom middle (clockwise on the screen) by three shears: every cell stays one cell."""
    if not degrees:
        return cells.copy()
    t = math.radians(degrees)
    px, py = (cells[:, 0].min() + cells[:, 0].max()) / 2, cells[:, 1].max()
    x, y = cells[:, 0] - px, cells[:, 1] - float(py)
    x = x + np.round(-math.tan(t / 2) * y)
    y = y + np.round(math.sin(t) * x)
    x = x + np.round(-math.tan(t / 2) * y)
    return np.stack([np.round(x + px), np.round(y + py)], 1).astype(int)


def find_head(pose: np.ndarray, cells: np.ndarray, colours: np.ndarray, turns: list[float]) -> tuple[float, float, int, int]:
    """(likeness 0..1, degrees, dx, dy): where the master's head lies best on the drawn one. A cell counts by how near its colour is."""
    h, w = pose.shape[:2]
    pad = 12
    field = np.full((h + 2 * pad, w + 2 * pad, 3), -1000, int)
    on = pose[..., 3] > 0
    field[pad:pad + h, pad:pad + w][on] = pose[on][:, :3]
    best = (-9.0, 0.0, 0, 0)
    for turn in turns:
        c = turned(cells, turn)
        lo, hi = c.min(0), c.max(0)
        for y in range(pad - 4, pad + h - (hi[1] - lo[1]) + 1):
            xs = np.arange(pad - 8, pad + w - (hi[0] - lo[0]) + 8)
            if len(xs) == 0 or y + hi[1] - lo[1] >= field.shape[0]:
                continue
            xs = xs[(xs >= 0) & (xs + hi[0] - lo[0] < field.shape[1])]
            got = field[(y + c[:, 1] - lo[1])[None, :], xs[:, None] + (c[:, 0] - lo[0])[None, :]]
            like = 1 - np.minimum(np.abs(got - colours[None]).sum(2), 240).mean(1) / 240 - 0.0004 * abs(turn)
            k = int(like.argmax())
            if like[k] > best[0]:
                best = (float(like[k]), turn, int(xs[k]) - pad - int(lo[0]), y - pad - int(lo[1]))
    return best


def lay_head(pose: np.ndarray, cells: np.ndarray, colours: np.ndarray, turn: float, dx: int, dy: int) -> tuple[np.ndarray, np.ndarray, tuple[int, int], int]:
    """The master's head over the drawn one. Returns the picture (grown if needed), the mask of the head, how far it grew at the left and
    the top, and how many cells of the drawn head around it were cleared."""
    c = turned(cells, turn) + [dx, dy]
    left, top = max(0, -int(c[:, 0].min())), max(0, -int(c[:, 1].min()))
    w = max(pose.shape[1], int(c[:, 0].max()) + 1) + left
    h = max(pose.shape[0], int(c[:, 1].max()) + 1) + top
    out = np.zeros((h, w, 4), np.uint8)
    out[top:top + pose.shape[0], left:left + pose.shape[1]] = pose
    c = c + [left, top]
    head = np.zeros((h, w), bool)
    head[c[:, 1], c[:, 0]] = True
    around = head.copy()
    for _ in range(2):
        g = np.pad(around, 1)
        around = g[1:-1, 1:-1] | g[:-2, 1:-1] | g[2:, 1:-1] | g[1:-1, :-2] | g[1:-1, 2:]
    neck = int(c[:, 1].max()) - 2                                      # the lowest rows sit on the collar: nothing goes there
    on = out[..., 3] > 0
    rim = around & ~head & on
    rim[neck:] = False
    above = np.zeros_like(on)
    above[:neck] = True
    kept = np.zeros_like(on)
    for group in pg.components(on & ~around & above):                  # what hangs on the head goes on to it
        if len(group) < 6:
            continue
        g = np.zeros((h + 2, w + 2), bool)
        for j, i in group:
            g[j + 1, i + 1] = True
        for _ in range(2):
            g[1:-1, 1:-1] |= rim & (g[:-2, 1:-1] | g[2:, 1:-1] | g[1:-1, :-2] | g[1:-1, 2:] | g[:-2, :-2] | g[:-2, 2:] | g[2:, :-2] | g[2:, 2:])
        kept |= g[1:-1, 1:-1]
    gone = rim & ~kept
    out[gone] = 0
    out[c[:, 1], c[:, 0], :3] = colours
    out[c[:, 1], c[:, 0], 3] = 255
    return out, head, (left, top), int(gone.sum())


# ------------------------------------------------------------------------------------------------ read

def review(path: Path, source: Path, master: np.ndarray, anchor, before: np.ndarray, sprite: np.ndarray, off_before, off, z: int = 5) -> None:
    """The picture as it came; under it the pose as read and with the master's head, each on the ground line over the stance (pale)."""
    m, room = 8, []
    for pic, o in ((before, off_before), (sprite, off)):
        room.append((min(0, o[0]), min(0, o[1]), max(master.shape[1], o[0] + pic.shape[1]), max(int(anchor[1]), o[1] + pic.shape[0])))
    x0, y0, x1, y1 = (min(r[0] for r in room) - m, min(r[1] for r in room) - m, max(r[2] for r in room) + m, max(r[3] for r in room) + 4)
    w, h = (x1 - x0) * z, (y1 - y0) * z
    page = Image.new("RGB", (2 * w + 12, h), (24, 26, 32))
    ghost = master.copy()
    ghost[..., 3] = (ghost[..., 3] > 0) * 70
    for i, (pic, o) in enumerate(((before, off_before), (sprite, off))):
        cell = Image.new("RGBA", (x1 - x0, y1 - y0), (112, 118, 130, 255))
        cell.alpha_composite(Image.fromarray(ghost, "RGBA"), (-x0, -y0))
        cell.alpha_composite(Image.fromarray(pic, "RGBA"), (o[0] - x0, o[1] - y0))
        big = cell.convert("RGB").resize((w, h), Image.NEAREST)
        d = ImageDraw.Draw(big)
        d.line([(0, (int(anchor[1]) - y0) * z), (w, (int(anchor[1]) - y0) * z)], fill=(255, 220, 90))
        d.line([(int((anchor[0] - x0) * z), h - 12), (int((anchor[0] - x0) * z), h)], fill=(255, 220, 90))
        page.paste(big, (i * (w + 12), 0))
    shown = Image.open(source).convert("RGB")
    shown = shown.resize((page.width, max(1, round(shown.height * page.width / shown.width))), Image.LANCZOS)
    both = Image.new("RGB", (page.width, shown.height + 8 + page.height), (24, 26, 32))
    both.paste(shown, (0, 0))
    both.paste(page, (0, shown.height + 8))
    both.save(path)


def cmd_read(o: argparse.Namespace) -> dict:
    request, master, _ = pl._request(o.request, KIND)
    source = Path(o.image)
    if not source.is_file():
        raise pl.LookError(f"{source} does not exist")
    picture = np.asarray(Image.open(source).convert("RGB"))
    drawn, read = pl.second_figure(picture, request, master)
    ax, ay = request["anchor"]
    line = request.get("ground", master.shape[0])
    # ---- the heights, before anything is changed: rows of the picture against the master's ground line
    first = read["top"] - line                                         # the first row of the pose, from the ground line (negative = above)
    top = -first
    lift = -(first + drawn.shape[0])
    lift_, top_ = round(float(lift), 2) + 0.0, round(float(top), 2) + 0.0
    off = []
    # whole cells count, as in the sprite: the figure's own lattice lies up to half a cell beside the ruler's
    if abs(round(float(lift)) - o.lift) > o.tolerance:
        off.append(f"its lowest cell is {lift_:g} cells above the ground line, the spec says {o.lift}")
    if abs(round(float(top)) - o.top) > o.tolerance:
        off.append(f"its highest cell is {top_:g} cells above the ground line, the spec says {o.top}")
    if off:
        raise pl.LookError(f"the pose is not where it was asked (more than {o.tolerance:g} cells): {'; '.join(off)}. Nothing was moved. Look at {source.name}: "
                           "send it again, or, if the drawing is good, write the measured numbers in `stand`")
    row = int(round(first)) - o.move                                   # the pose's first row, from the ground line
    on = drawn[..., 3] > 0
    colours, new_colours = pg.to_palette(drawn[on][:, :3], pg.palette_of(master), extra=o.new_colours)
    drawn[on, :3] = colours
    pg.remove_islands(drawn, 4)
    before = drawn.copy()
    foot, stance = feet_middle(drawn), feet_middle(master)             # columns from the left of each
    # ---- the master's head
    head_record, grew, protect = None, (0, 0), None
    out = drawn
    sign = 1 if request.get("facing", "right") == "right" else -1
    if o.head:
        cells, tint = head_cells(master, o.head, o.without)
        turns = [sign * o.turn] if o.turn is not None else [float(t) for t in range(-30, 31, 5)]
        like, turn, dx, dy = find_head(drawn, cells, tint, turns)
        if o.head_at:
            dx, dy = (int(v) for v in o.head_at.split(","))
        elif like < o.min_head:
            raise pl.LookError(f"the master's head was not found in the pose (likeness {like:.2f}, at least {o.min_head}): look at the picture; give "
                               "stand.head `turn` and `at` by hand, or \"stand\": {\"head\": false}")
        out, protect, grew, gone = lay_head(drawn, cells, tint, turn, dx, dy)
        head_record = {"box": o.head, "without": o.without, "likeness": round(like, 3), "turnForward": sign * turn, "at": [dx, dy],
                       "byHand": bool(o.head_at or o.turn is not None), "clearedAround": gone}
    only = (out[..., 3] > 0) & (~protect if protect is not None else True)
    sprite, outline = pl.close_outline(np.ascontiguousarray(out), pg.outline_colour(master), request.get("outline", "rule"), only=only)
    ys, xs = np.where(sprite[..., 3] > 0)
    cut = (int(xs.min()), int(ys.min()))
    sprite = np.ascontiguousarray(sprite[cut[1]:ys.max() + 1, cut[0]:xs.max() + 1])
    # ---- its place on the master's cells
    left = int(math.floor(stance + sign * o.x - foot + 0.5))           # the drawn figure's left column
    at0 = (left, line + row)
    at = (at0[0] - grew[0] - outline["offset"][0] + cut[0], at0[1] - grew[1] - outline["offset"][1] + cut[1])
    base = line - (at[1] + sprite.shape[0])
    reach = [at[0] - stance, at[0] + sprite.shape[1] - stance]
    front, back = (reach[1], -reach[0]) if sign > 0 else (-reach[0], reach[1])
    out_dir = pl._new_dir(o.output_dir)
    Image.fromarray(sprite, "RGBA").save(out_dir / f"{o.name}.png")
    review(out_dir / f"{o.name}-review.png", source, master, (stance, line), before, sprite, at0, at)
    record = pl._sprite_record(sprite, o.name, "pose")
    record["anchor"] = [round(ax - at[0], 2), int(ay) - at[1]]         # the stance's anchor, on this sprite's cells
    record.update({"change": request.get("pose"), "masterAt": [-at[0], -at[1]], "lattice": read["lattice"], "ownLattice": read["ownLattice"],
                   "stand": {"asked": {"lift": o.lift, "top": o.top}, "measured": {"lift": lift_, "top": top_}, "x": o.x, "movedByHand": o.move, "feetMiddle": {"stance": stance, "pose": foot},
                             "front": front, "back": back, "topCell": line - at[1], "lowestCell": base},
                   "head": head_record, "newColours": new_colours, "edge": read["edge"], "outline": outline,
                   "source": {"image": str(source), "sha256": pl._sha256(source)},
                   "files": {"sprite": f"{o.name}.png", "review": f"{o.name}-review.png"},
                   "reader": {"tool": "tools/pose_beside.py", "tolerance": o.tolerance}})
    pl._write_json(out_dir / f"{o.name}.json", record)
    return {"status": "ok", "sprite": str(out_dir / f"{o.name}.png"), "size": record["size"], "masterAt": record["masterAt"],
            "rulerEqualShare": read["lattice"]["share"], "lift": lift_, "top": top_, "asked": [o.lift, o.top], "front": front, "back": back,
            "head": head_record, "review": str(out_dir / f"{o.name}-review.png"), "record": str(out_dir / f"{o.name}.json")}


def main() -> int:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    a = sub.add_parser("ask")
    a.add_argument("--master", required=True)
    a.add_argument("--pose", required=True, help="what the body does: steps, weight, trunk, arms, head")
    a.add_argument("--swing", default="", help="the loose parts that swing and keep their length")
    a.add_argument("--detail", action="append", default=[], help="one more sentence about the second figure (repeatable)")
    a.add_argument("--wide", type=int, help="how many cells wide the pose is planned: refused when it does not fit")
    a.add_argument("--slot", type=int, default=0, help="0, 1, 2 ...: another height in the picture for each pose of a character")
    a.add_argument("--key", default="auto", choices=("auto", *pl.KEYS))
    a.add_argument("--background", default="transparent", choices=("transparent", "key"))
    a.add_argument("--facing", default="right", choices=("right", "left"))
    r = sub.add_parser("read")
    r.add_argument("--image", required=True)
    r.add_argument("--request", required=True)
    r.add_argument("--name", required=True)
    r.add_argument("--x", type=float, default=0, help="the middle of its feet, cells in front of the middle of the stance's feet")
    r.add_argument("--move", type=int, default=0, help="cells UP, by hand (recorded)")
    r.add_argument("--tolerance", type=float, default=2)
    r.add_argument("--head", help="x0,y0,x1,y1 of the master: its head")
    r.add_argument("--without", action="append", default=[], help="a box of the head box that is not the head (repeatable)")
    r.add_argument("--turn", type=float, help="degrees the head leans FORWARD, by hand (default: measured, steps of 5)")
    r.add_argument("--head-at", help="dx,dy by hand: the head's place, from the master's cells to the cells of the pose as drawn")
    r.add_argument("--min-head", type=float, default=0.5)
    r.add_argument("--new-colours", type=int, default=8)
    for q in (a, r):
        q.add_argument("--lift", type=int, required=True)
        q.add_argument("--top", type=int, required=True)
        q.add_argument("--output-dir", required=True)
    o = p.parse_args()
    if o.top <= o.lift or o.lift < 0:
        p.error("--lift is 0 or more and --top is above it")
    try:
        print(json.dumps(pl._staged(cmd_ask if o.cmd == "ask" else cmd_read, o)))
    except pl.LookError as e:
        print("error:", e, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
