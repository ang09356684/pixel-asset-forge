#!/usr/bin/env python3
"""priestess only: the read casting poses -> sprites/priestess-<pose>/ with the master's head, the master's ring and a staff
of the master's length, and two hurt poses made from the master alone (no request).

    $PY -I requests/priestess-fix_poses.py [--out DIR]     (from the workspace; replaces only the folders it wrote itself)

The body of the read poses is the master's, cell for cell; the front arm (and in release the rear arm) is the model's.
all      head, veil and crown are the master's cells; the ring is the master's (centre RING below), 56 cells of staff below it
raise    the model's lower shaft stays, ring and neck are the master's
cast     ring 2 further ahead and 5 lower than drawn (the spell circle stays under the stage's top edge), the staff redrawn as one straight line through the fist
release  the ring was square and 43 ahead: now 40 ahead; the staff redrawn less steep; what the old staff covered comes from
         the master (robe) and from the cast pose (sleeve, same place); the rear arm and the flying hair lose 5 columns, so
         that the hand stays on the stage; head and shoulders lean 2 cells, the chest 1, into the thrust
idle-low the forge breath: row 60 of the lower legs taken out, everything above it one cell lower (the same cells as idle_frames.py's state d)
idle-blink the shut line lies in the row of the upper iris, one row under the lid of the open eye: left at the lid it looks like a second pair of eyebrows
hurt*    the master moved backwards row by row (head most, hem not at all), the front sleeve stretched, fist and staff stay;
         the tips of the hair go back 1 cell at most; eyes and mouth by hand
Only colours that the master has are used. All coordinates are the master's cells.
"""
import json, math, shutil, sys
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(sys.argv[sys.argv.index("--out") + 1]) if "--out" in sys.argv else Path("sprites")
OX, OY, W, H = 20, 14, 110, 97                     # the master's top left corner on the working canvas, and its size
LINE = "2a1b14"
load = lambda p: np.array(Image.open(p).convert("RGBA"))
master, mrec = load("sprites/priestess/priestess.png"), json.loads(Path("sprites/priestess/priestess.json").read_text())
palette = np.array(sorted({tuple(c) for c in master[master[..., 3] > 0][:, :3].tolist()}))


def rgba(h):
    c = [int(h[i:i + 2], 16) for i in (0, 2, 4)]
    assert (palette == c).all(1).any(), h
    return (*c, 255)


class Canvas:
    """a[x, y] in the master's cells; None = empty."""
    def __init__(self, img=None, at=(0, 0)):
        self.p = np.zeros((H, W, 4), np.uint8)
        if img is not None:
            self.p[OY - at[1]:OY - at[1] + img.shape[0], OX - at[0]:OX - at[0] + img.shape[1]] = img
            on = self.p[..., 3] > 0
            self.p[on, :3] = palette[np.abs(self.p[on][:, None, :3].astype(int) - palette[None]).sum(-1).argmin(1)]

    def __getitem__(self, k):
        c = self.p[k[1] + OY, k[0] + OX]
        return tuple(int(v) for v in c) if c[3] else None

    def __setitem__(self, k, c):
        self.p[k[1] + OY, k[0] + OX] = 0 if c is None else rgba(c) if isinstance(c, str) else c

    def cells(self):
        return [(int(x) - OX, int(y) - OY) for y, x in np.argwhere(self.p[..., 3] > 0)]


M = Canvas(master)
RC = (54, 13)                                      # the master's ring centre
ringcells = {}                                     # the ring with its cross; the row under it is the mirror of the row above it
for y in range(5, 19):
    for x in range(46, 63):
        if M[x, y] and abs(x - 54) + abs(y - 13) <= 12:
            ringcells[x - 54, y - 13] = M[x, y]
for x in range(-7, 8):
    if (x, -6) in ringcells and (x, 6) not in ringcells:
        ringcells[x, 6] = rgba(LINE)
# along the staff, in rows below the ring's centre: the colours of the master's own staff
SHAFT = {**{t: "8e5d39" for t in range(12, 15)}, 15: "ac7847", 16: "533424", 17: "9e6b3c", **{t: "7c5136" for t in range(18, 23)},
         **{t: "9e6b3c" for t in range(23, 28)}, 28: "d8a962", 29: "d8a962", 30: "d8a962", 31: "e4bb75", 32: "e4bb75", 33: "e4bb75", 34: "e4bb75",
         35: "bb874d", 36: "d8a962", 37: "d8a962", 38: "d8a962", 39: "d8a962", 40: "d8a962", 41: "bb874d", **{t: "ac7847" for t in range(42, 52)}}
WIDE = {9: ("6e472f", "d49e47", "6e472f"), 10: ("9e6b3c", "f1cf85", "9e6b3c"), 11: ("8e5d39", "f1cf85", "bb874d")}
END = {52: ("d8a962", "c5945c"), 53: ("6e472f", "8e5d39"), 54: ("8e5d39",)}


def staff(a, ring, slope, hand, start=6.2, stop=54, shaft=SHAFT, end=END):
    """ring centre, columns per row, cells of the hand that lie on top"""
    cos = 1 / math.hypot(1, slope)
    gold = {}
    for y in range(ring[1], ring[1] + 60):
        t = (y - ring[1]) / cos
        if not start <= t <= stop + .49:
            continue
        k, ax = round(t), ring[0] - slope * (y - ring[1])
        row = WIDE.get(k) or end.get(k) or (shaft.get(k, "d49e47"),)
        x0 = round(ax - (len(row) - 1) / 2)
        for i, c in enumerate(row):
            gold[x0 + i, y] = c
    keys = sorted(gold, key=lambda q: q[1])
    for (x, y) in keys:                            # no break where the line steps by two
        for (u, v) in keys:
            if v == y + 1 and gold[x, y] and abs(u - x) == 2 and not any((w, y) in gold or (w, y + 1) in gold for w in ((u + x) // 2,)):
                gold[(u + x) // 2, y] = gold[x, y]
    edge = {(x + i, y + j) for x, y in gold for i, j in ((1, 0), (-1, 0), (0, 1), (0, -1))} - set(gold)
    ringat = {(ring[0] + x, ring[1] + y): c for (x, y), c in ringcells.items()}
    for q in edge:
        if q not in hand and q not in ringat and math.hypot(q[0] - ring[0], q[1] - ring[1]) > 5.6:
            a[q] = LINE
    for q, c in gold.items():
        if q not in hand:
            a[q] = c
    for q, c in ringat.items():
        if q not in gold or math.hypot(q[0] - ring[0], q[1] - ring[1]) < 5.7:
            a[q] = c


def head(a, dx=0):
    """the master's crown, veil, hair and face"""
    inside = lambda x, y: (y <= 26 and x <= 34) or (y <= 33 and x <= 8)
    keep = {(x + dx, y): M[x, y] for x, y in M.cells() if inside(x, y)}
    for x, y in a.cells():
        if inside(x - dx, y):
            a[x, y] = None
    for q, c in keep.items():
        a[q] = c


def raise_(a):
    for x, y in a.cells():
        if x >= 38 and y <= 21:
            a[x, y] = None
    hand = {q for q in a.cells() if q[0] >= 43 and 22 <= q[1] <= 27}
    staff(a, RING["raise"], 0, hand, stop=19)
    head(a)


def cast(a):
    hand = {q for q in a.cells() if q[0] >= 47 and 28 <= q[1] <= 32}
    for x, y in a.cells():
        if (x, y) not in hand and ((x >= 40 and y <= 27) or (x >= 49 and y >= 28) or (y >= 40 and x >= 47) or (y >= 50 and x >= 42 and y <= 66)):
            a[x, y] = None
    staff(a, RING["cast"], SLOPE["cast"], hand)
    head(a)


def release(a):
    like = Canvas(load("art/pixel/priestess-cast-g1/priestess-cast.png"))
    hand = {q: a[q] for q in a.cells() if 48 <= q[0] <= 55 and 28 <= q[1] <= 33}
    for x, y in a.cells():
        if x >= 53 and y <= 27:
            a[x, y] = None
    old = [(x, y) for x, y in a.cells() if 33 <= y <= 60 and (abs(x - (82 - y)) <= 1 or (y >= 55 and 21 <= x <= 28)) and (x, y) not in hand]
    for x, y in old:                               # what the old staff covered
        a[x, y] = M[x, y] if x < 35 else like[x, y] if x < 47 else None
    for y in range(47, 62):                        # the rest of its outline on the robe
        for x in range(22, 35):
            a[x, y] = M[x, y]
    for q in hand:
        a[q] = None
    # the rear arm and the flying hair, five columns less
    gone = (-4, -1, 0, 8, 10)
    lift = {(x, y): a[x, y] for x, y in a.cells() if x <= 12 and 34 <= y <= 58}
    for q in lift:
        a[q] = None
    for (x, y), c in lift.items():
        if x not in gone:
            a[x + sum(g > x for g in gone), y] = c
    # the lean: the front arm stays where it is and lies on top
    arm = lambda x, y: x >= 36 + max(0, y - 38) and 27 <= y <= 50
    front = {q: a[q] for q in a.cells() if arm(*q)}
    for q in front:
        a[q] = None
    b = Canvas()
    for x, y in a.cells():
        b[x + lean(y), y] = a[x, y]
    for q, c in front.items():
        b[q] = c
    a.p[:] = b.p
    head(a, 2)
    bright = {**SHAFT, **{t: "e4bb75" if t % 4 else "f1cf85" for t in range(26, 52)}}         # in front of the robe: lighter, to be seen
    staff(a, RING["release"], SLOPE["release"], hand, shaft=bright, end={51: ("d8a962", "f1cf85", "c5945c"), 52: ("d8a962", "e4bb75", "9e6b3c"), 53: ("8e5d39", "ac7847")})
    for q, c in hand.items():
        a[q] = c


lean = lambda y: 2 if y < 32 else 1 if y < 44 else 0
RING = {"raise": (47, 3), "cast": (60, 14), "release": (64, 15)}
SLOPE = {"cast": .36, "release": .78}


def steps(*rows):
    return lambda y: next((v for r, v in rows if y < r), 0)


def hurt(back, face):
    src = Canvas(master)
    for q, c in face.items():
        src[q] = c
    a = Canvas()
    still = lambda x, y: x >= 47 or (x == 46 and y <= 20) or (y >= 47 and x >= 45 and y <= 69)      # fist and staff
    tips = lambda x, y: x <= 3 and 34 <= y <= 60
    more = (37, 39, 41, 43, 35, 36)                 # columns of the front sleeve that are drawn twice
    for y in range(83):
        s = back(y)
        for x in range(63):
            c = src[x, y]
            if not c or still(x, y) or tips(x, y):
                continue
            wide = sorted(more[:s]) if 28 <= y <= 57 else []
            if wide and x >= wide[0]:
                n = s - sum(w < x for w in wide)
                a[x - n, y] = c
                if x in wide:
                    a[x - n + 1, y] = c
            else:
                a[x - s, y] = c
    for x, y in src.cells():
        if tips(x, y):
            a[x - min(1, back(y)), y] = src[x, y]
        elif still(x, y):
            a[x, y] = src[x, y]
    return a


LID, SKIN, LASH = "fbddb6", "fce2bf", "2a1b14"
SHUT = {(21, 17): LID, (22, 17): LID, (23, 17): LID, (21, 18): LASH, (22, 18): LASH, (23, 18): LASH, (21, 19): SKIN, (22, 19): SKIN, (23, 19): SKIN,
        (27, 17): LID, (28, 17): LID, (26, 18): LASH, (27, 18): LASH, (28, 18): LASH, (26, 19): SKIN, (27, 19): SKIN, (28, 19): LID,
        (20, 18): "8e5d39", (26, 17): "bb874d"}         # hair that the open eyes' lids cover
HURT = {"hurt-light": (steps((27, 3), (36, 2), (50, 1)), {**SHUT, (23, 23): "8e5d39", (24, 23): "8e5d39"},
                       "moved to the left (head 3, chest 2, belt 1), eyes shut, mouth clenched"),
        "hurt": (steps((4, 6), (27, 5), (33, 4), (39, 3), (46, 2), (56, 1)),
                 {**SHUT, (21, 17): LASH, (21, 18): LID, (23, 18): LASH, (28, 17): LASH, (28, 18): LID, (23, 22): "603b27", (24, 22): "603b27", (23, 23): "cb9271", (24, 23): "cb9271"},
                 "moved to the left (crown 6, head 5, chest 3-4, belt 1-2), eyes squeezed shut, mouth open")}


SHUT_LINE, LOW_ROW = "1c110c", 60
BLINK = {**{(x, 17): LID for x in (21, 22, 23, 27, 28)}, (26, 17): "bb874d", **{(x, 18): SHUT_LINE for x in (20, 21, 22, 23, 26, 27, 28)}, **{(x, 19): SKIN for x in (21, 22, 23, 26, 27, 28)}}


def idle(pose):
    a = Canvas(master)
    if pose == "idle-blink":
        for q, c in BLINK.items():
            a[q] = c
    else:
        a.p[OY + 1:OY + LOW_ROW + 1] = a.p[OY:OY + LOW_ROW].copy()
        a.p[OY] = 0
    return a


def outline(a, ring):
    """a dark cell on the silhouette's edge takes the line colour, a lighter one gets a line cell outside it"""
    on = a.p[..., 3] > 0
    yy, xx = np.mgrid[0:H, 0:W]
    hole = np.hypot(xx - OX - ring[0], yy - OY - ring[1]) < 5.7

    def beside(m):
        s = np.zeros_like(m); s[1:] |= m[:-1]; s[:-1] |= m[1:]; s[:, 1:] |= m[:, :-1]; s[:, :-1] |= m[:, 1:]
        return s
    floor = yy - OY >= 82
    rim = on & (beside(~on)) & ~hole
    lum = a.p[..., :3] @ np.array([.3, .59, .11])
    n = int((rim & (lum < 96) & (lum > 32)).sum())
    a.p[rim & (lum < 96)] = rgba(LINE)
    add = beside(rim & (lum >= 96)) & ~on & ~hole & (yy - OY < 83)
    a.p[add] = rgba(LINE)
    return n, int(add.sum())


POSES = {"raise": (raise_, "ring and neck of the master, head from the master"), "cast": (cast, "ring 2 further ahead and 5 lower, staff redrawn straight, head from the master"),
         "release": (release, "round ring of the master 40 ahead, staff redrawn, rear arm 5 columns shorter, head leans 2 and chest 1 to the right, head from the master")}
IDLE = {"idle-low": "the forge breath: one row of the lower legs out, the rest one cell lower", "idle-blink": "the eyes shut, one row under the open lid"}
for pose in [*POSES, *HURT, *IDLE]:
    if pose in POSES:
        src = Path(f"art/pixel/priestess-{pose}-g1/priestess-{pose}.png")
        rec = json.loads(src.with_suffix(".json").read_text())
        a = Canvas(load(src), rec["masterAt"])
        fix, note = POSES[pose]
        fix(a)
        ring = RING[pose]
    elif pose in IDLE:
        rec = {"schema": mrec.get("schema"), "tool": "requests/priestess-fix_poses.py", "kind": "pose", "name": f"priestess-{pose}"}
        a, note, ring = idle(pose), "made from the master: " + IDLE[pose], (RC[0], RC[1] + (pose == "idle-low"))
    else:
        shift, face, note = HURT[pose]
        rec = {"schema": mrec.get("schema"), "tool": "requests/priestess-fix_poses.py", "kind": "pose", "name": f"priestess-{pose}"}
        a, note, ring = hurt(shift, face), "made from the master: " + note, RC
    dark, added = (0, 0) if pose in IDLE else outline(a, ring)
    on = a.p[..., 3] > 0
    assert all((palette == c).all(1).any() for c in {tuple(v) for v in a.p[on][:, :3].tolist()})
    ys, xs = np.where(on)
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), OY + 83
    assert ys.max() + 1 == y1, "the soles moved"
    p = a.p[y0:y1, x0:x1]
    mx, my = int(OX - x0), int(OY - y0)
    rec.update(masterAt=[mx, my], anchor=[mrec["anchor"][0] + mx, mrec["anchor"][1] + my], size=[int(p.shape[1]), int(p.shape[0])], cells=int(on.sum()),
               ring=[ring[0] + mx, ring[1] + my], anchorNote="the master's: the middle of both boots", handFix={"script": "requests/priestess-fix_poses.py", "what": note})
    out = ROOT / f"priestess-{pose}"
    if out.exists():
        if not (out / "made-by-fix_poses").exists():
            sys.exit(f"{out} exists and is not from this script")
        shutil.rmtree(out)
    out.mkdir(parents=True)
    (out / "made-by-fix_poses").write_text("requests/priestess-fix_poses.py\n")
    Image.fromarray(p, "RGBA").save(out / f"priestess-{pose}.png")
    (out / f"priestess-{pose}.json").write_text(json.dumps(rec, indent=1, ensure_ascii=False) + "\n")
    print(pose, rec["size"], "masterAt", rec["masterAt"], "anchor", rec["anchor"], "ring", rec["ring"], "= ahead", ring[0] - 24, "high", 83 - ring[1] - .5,
          "| left edge", -mx, "right", int(x1 - OX - 1), "top row above soles", int(83 + my), "| rim darkened", dark, "added", added)
