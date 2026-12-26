#!/usr/bin/env python3
"""第 0 段：玩家還沒有設定稿之前，用來源圖做三件事（取代每個角色各寫一份的 *-ref.py、*-stage_est.py、*-key.py）。

用法（從 forge 工作區跑）：
  PY=.venv/bin/python
  $PY -I tools/old_player.py ref <slug>      # art/refs/<slug>-rest-ref.png：來源圖站姿，去白邊、補小洞、放大 5 倍，不重畫
  $PY -I tools/old_player.py stage <slug>    # review/<slug>/stage0-<307|335>.png：來源圖當替身放進舞台，印每個敵人的間距
  $PY -I tools/old_player.py key <slug>      # 身上顏色離三種去背底色多遠，邊緣模糊時會多出或掉幾格
  $PY -I tools/old_player.py standin <slug>  # review/<slug>/standin/：來源圖當替身的一整套素材，給 player_attacks.ts 的 standin=（特效先做時用）

來源圖放在 art/source/（不進 git），檔名見 tools/old_art.py。

設定檔 requests/<slug>-stage0.json：
  rows      母圖要幾列高（頭髮或頭飾頂到腳底）
  ref       站姿用哪一張：{"frame": 1, "clear": [[[x,y],...]]}（clear：要拿掉的特效，來源圖像素的多邊形）
  poses     {"<姿勢>": {"frame": 5, "top": 26, "clear": [...], "point": [x,y]}}，第一個是站姿
            cover（ref 也可以用）：把露出的皮膚補成布料，[{"area": [[x,y],...], "cloth": ["#暗",...,"#亮"]}]，只換多邊形裡膚色的格子
            lines：在來源圖上畫直線當替身的刀，[[x0,y0,x1,y1,寬,"#rrggbb"],...]（來源圖空手、新圖要拿刀時用；只進 stage、standin，不進 ref）
            top：這張圖裡頭頂的列，用它換算大小（弓或手高過頭時才不會縮錯）；point：發射點，來源圖像素
  plan      {"名稱": "#rrggbb"}：預定的顏色，另外量
  attack    standin 用：攻擊依序是哪張姿勢、停幾 ms、那一刻的事件，例 [["stand",60],["aim",380,"cast_start"],["fire",160,"hit"]]
            有事件的姿勢要有 point；沒有 point 的用下一張的（最後幾張用前一張的）
  style     standin 用：cast（不寫就是）或 melee。melee 只要 hit 一個事件，那張的 point 是刀尖

站位、倍率不是抄的：用 node 執行遊戲的 src/pixel/layout.ts。
"""
import os
import importlib.util
import json
import subprocess
import sys
from pathlib import Path

import numpy as np
import scipy.ndimage as nd
from PIL import Image, ImageDraw

sys.dont_write_bytecode = True
FORGE = Path(__file__).resolve().parent.parent
sys.path.append(str(FORGE / "tools"))
from old_art import NOT_HERE, OLD_ART
GAME = Path(__file__).resolve().parent.parent / "src"
READY = Path(__file__).resolve().parent.parent / "game-ready"
LOOK = (Path(os.environ.get("FORGE_SKILLS", Path(__file__).resolve().parent.parent / "vendor/agent-sprite-forge/skills")) / "generate2dsprite/scripts/pixel_look.py")
H, UP = 185, 40            # the stage, and how far a player may stick out above it
WIDTHS = (307, 335)        # a 360 and a 390 px wide phone

NODE = r"""
import fs from 'node:fs';
const q = JSON.parse(process.argv[1]), L = await import(q.game + '/pixel/layout.ts');
const X = +/PLAYER_X:\s*([\d.]+)/.exec(fs.readFileSync(q.game + '/config.ts', 'utf8'))[1];
const out = {};
for (const W of q.widths) for (const e of q.enemies) {
  const s = L.enemyScaleOf(e), ps = L.playerScaleFor(e.slug);
  out[W + ':' + e.slug] = { scale: s, playerScale: ps, playerFootX: L.playerFootX(W, X, q.idle, ps), enemyFootX: L.enemyFootMaxX(e, s, W), footY: q.height - L.PIXEL_GROUND_PX };
}
console.log(JSON.stringify(out));
"""


def config(slug: str) -> dict:
    return json.loads((FORGE / "requests" / f"{slug}-stage0.json").read_text())


def old(slug: str, frame: int, clear=(), cover=()) -> Image.Image:
    """One old drawing at its own size: effects (polygons) and the pale cut-out fringe away, pinholes filled, binary alpha.
    cover: inside each polygon the skin colours become the cloth colours given (dark to light), by lightness."""
    a = np.array(Image.open(OLD_ART / f"player/{slug}/character/frame_{frame:02d}.png").convert("RGBA")).astype(int)
    a[a[..., 3] < 200] = 0
    for poly in clear:
        m = Image.new("L", (a.shape[1], a.shape[0]), 0)
        ImageDraw.Draw(m).polygon([tuple(p) for p in poly], fill=255)
        a[np.array(m) > 0] = 0
    for _ in range(2):
        on = a[..., 3] > 0
        edge = on & ~nd.binary_erosion(on)
        a[edge & (a[..., :3].min(-1) > 170) & (np.ptp(a[..., :3], -1) < 50)] = 0
    lab, n = nd.label(a[..., 3] > 0, np.ones((3, 3)))
    a[lab != np.argmax(nd.sum(a[..., 3] > 0, lab, range(1, n + 1))) + 1] = 0
    holes, k = nd.label(a[..., 3] == 0)
    size = nd.sum(a[..., 3] == 0, holes, range(k + 1))
    small = (holes > 0) & (size[holes] < 12)
    iy, ix = nd.distance_transform_edt(a[..., 3] == 0, return_distances=False, return_indices=True)
    a[small] = a[iy[small], ix[small]]
    a[..., 3] = 255 * (a[..., 3] > 0)
    for area in cover:
        m = Image.new("L", (a.shape[1], a.shape[0]), 0)
        ImageDraw.Draw(m).polygon([tuple(q) for q in area["area"]], fill=255)
        r, g, b = a[..., 0], a[..., 1], a[..., 2]
        skin = (np.array(m) > 0) & (a[..., 3] > 0) & (r > 105) & (r > g + 12) & ((g >= b - 6) | ((b < r - 12) & (r + g + b > 420)))
        ramp = np.array([[int(h[i:i + 2], 16) for i in (1, 3, 5)] for h in area["cloth"]])
        light = np.clip((a[..., :3].mean(-1) - 80) / 150, 0, 0.999)
        a[skin, :3] = ramp[(light[skin] * len(ramp)).astype(int)]
    return Image.fromarray(a.astype(np.uint8))


def ref(slug: str) -> None:
    c = config(slug)["ref"]
    i = old(slug, c["frame"], c.get("clear", ()), c.get("cover", ()))
    i = i.crop(i.getbbox())
    size = i.size
    i = i.resize((i.width * 5, i.height * 5), 0)
    o = Image.new("RGB", (i.width + 80, i.height + 80), (255, 255, 255))
    o.paste(i, (40, 40), i)
    out = FORGE / f"art/refs/{slug}-rest-ref.png"
    o.save(out)
    print(f"{out.relative_to(FORGE)} {o.size}, old frame {c['frame']}, {size} px of it")


def cells(slug: str) -> dict:
    """Every pose of the config in cells: picture, anchor (between the feet, on the ground), launch point."""
    c, out = config(slug), {}
    for name, p in c["poses"].items():
        i = old(slug, p["frame"], p.get("clear", ()), p.get("cover", ()))
        on = np.array(i)[..., 3] > 0          # the feet and the size are the figure's, without the lines
        ys, xs = np.where(on)
        ground = ys.max() + 1
        feet = xs[ys >= ground - 8]
        mid = (feet.min() + feet.max() + 1) / 2
        k = c["rows"] / (ground - p["top"])
        for ax0, ay0, ax1, ay1, wide, colour in p.get("lines", ()):
            ImageDraw.Draw(i).line((ax0, ay0, ax1, ay1), fill=colour, width=wide)
        ys, xs = np.where(np.array(i)[..., 3] > 0)
        x0, y0 = xs.min(), ys.min()
        box = i.crop((x0, y0, xs.max() + 1, ground))
        w, h = round(box.width * k), round(box.height * k)
        s = np.array(box.resize((w, h), Image.BOX))
        s[..., 3] = 255 * (s[..., 3] > 127)
        s[s[..., 3] == 0] = 0
        ax = (mid - x0) * k
        r = {"image": Image.fromarray(s), "anchor": [round(ax * 2) / 2, h]}
        if "point" in p:
            r["point"] = ((p["point"][0] - mid) * k, (ground - p["point"][1]) * k)   # forward, high
        out[name] = r
    return out


def enemies() -> dict:
    out = {}
    for f in sorted((READY / "enemy").glob("*/manifest.json")):
        m = json.loads(f.read_text())
        i = m["actions"]["idle"]
        im = Image.open(f.parent / i["image"]).convert("RGBA").crop((0, 0, *i["cell"]))
        out[m["slug"]] = (m, im)
    return out


def put(o: np.ndarray, im: Image.Image, scale: float, anchor, foot: float, ground: int) -> int:
    """The drawing on the stage with its anchor at (foot, ground); returns how many px fall outside left or right."""
    im = im.resize((round(im.width * scale), round(im.height * scale)), 0)
    s = np.array(im)
    y, x = np.where(s[..., 3] > 0)
    Y, X = y + UP + ground - round(anchor[1] * scale), x + round(foot - anchor[0] * scale)
    k = (Y >= 0) & (Y < o.shape[0]) & (X >= 0) & (X < o.shape[1])
    o[Y[k], X[k]] = s[y[k], x[k]]
    return int(((X < 0) | (X >= o.shape[1])).sum())


def stage(slug: str) -> None:
    P, E = cells(slug), enemies()
    names = list(P)
    stand = P[names[0]]
    for n, p in P.items():
        w, h = p["image"].size
        at = "" if "point" not in p else f", launch point {p['point'][0]:.1f} forward, {p['point'][1]:.1f} high"
        print(f"{n}: {w}x{h} cells, {p['anchor'][0]:.1f} behind the feet, {w - p['anchor'][0]:.1f} in front{at}")
    idle = {"cell": list(stand["image"].size), "anchor": stand["anchor"]}
    q = {"game": str(GAME), "widths": WIDTHS, "height": H, "idle": idle,
         "enemies": [{k: m[k] for k in ("slug", "bodyHeightRows", "facing", "actions")} for m, _ in E.values()]}
    r = subprocess.run(["node", "--input-type=module", "-e", NODE, json.dumps(q)], capture_output=True, text=True)
    if r.returncode:
        raise SystemExit(r.stderr)
    g, out = json.loads(r.stdout), FORGE / "review" / slug
    out.mkdir(parents=True, exist_ok=True)
    for W in WIDTHS:
        rows = []
        for e, (m, im) in E.items():
            at = g[f"{W}:{e}"]
            left = at["enemyFootX"] - m["actions"]["idle"]["anchor"][0] * at["scale"]
            gap, lost, front = [], [], []
            for p in P.values():
                o = np.zeros((H + UP, W, 4), np.uint8)
                lost.append(put(o, p["image"], at["playerScale"], p["anchor"], at["playerFootX"], at["footY"]))
                gap.append(round(left - np.where(o[..., 3].any(0))[0][-1] - 1))
                front.append(None if "point" not in p else round(left - at["playerFootX"] - p["point"][0] * at["playerScale"]))
            rows.append((min(gap), e, at, gap, front, lost))
        rows.sort(key=lambda t: t[0])
        print(f"stage {W}: px between the player and the enemy's left edge at {' / '.join(names)}; from the launch point; px of the player off the stage")
        for _, e, at, gap, front, lost in rows:
            print(f"  {e:19s} player x{at['playerScale']} foot {at['playerFootX']:3.0f} | {' '.join(f'{v:4d}' for v in gap)} | "
                  f"{' '.join('   -' if v is None else f'{v:4d}' for v in front)} | {' '.join(map(str, lost))}")
        # the two tightest, the tightest large enemy, the one furthest away
        Z, show = 2, []
        for t in (rows[0], rows[1], next(t for t in rows if t[2]["playerScale"] != 2), rows[2], rows[-1]):
            if len(show) < 4 and all(t[1] != u[1] for u in show):
                show.append(t)
        o = Image.new("RGB", (len(P) * (W * Z + 10), len(show) * ((H + UP) * Z + 22)), (16, 17, 24))
        d = ImageDraw.Draw(o)
        for j, (_, e, at, gap, front, _) in enumerate(show):
            m, im = E[e]
            for i, (n, p) in enumerate(P.items()):
                s = np.zeros((H + UP, W, 4), np.uint8)
                s[:] = (16, 17, 24, 255)
                s[UP:] = (38, 60, 60, 255)
                put(s, im, at["scale"], m["actions"]["idle"]["anchor"], at["enemyFootX"], at["footY"])
                put(s, p["image"], at["playerScale"], p["anchor"], at["playerFootX"], at["footY"])
                X, Y = i * (W * Z + 10), j * ((H + UP) * Z + 22)
                o.paste(Image.fromarray(s).convert("RGB").resize((W * Z, (H + UP) * Z), 0), (X, Y + 20))
                if "point" in p:
                    x = X + (at["playerFootX"] + p["point"][0] * at["playerScale"]) * Z
                    y = Y + 20 + (UP + at["footY"] - p["point"][1] * at["playerScale"]) * Z
                    d.line((x - 7, y, x + 7, y), fill="white")
                    d.line((x, y - 7, x, y + 7), fill="white")
                d.text((X + 4, Y + 4), f"stage {W}, {e}, {n} (old art): gap {gap[i]} px", fill="white")
        o.save(out / f"stage0-{W}.png")
        print(f"  review/{slug}/stage0-{W}.png {o.size}")


def standin(slug: str) -> None:
    """The old drawings as an importable character: attack, idle and hurt sheets with a manifest. Each action is cut to what its own poses
    draw, like the importer does: the game places the player by the cell of the idle drawing."""
    P, steps = cells(slug), config(slug)["attack"]
    points = [P[s[0]].get("point") for s in steps]
    for i in reversed(range(len(points) - 1)):
        points[i] = points[i] or points[i + 1]
    for i in range(1, len(points)):
        points[i] = points[i] or points[i - 1]
    out = FORGE / "review" / slug / "standin"
    out.mkdir(parents=True, exist_ok=True)
    actions, emitters = {}, []
    for action, seq in (("attack", steps), ("idle", [[steps[0][0], 1000]]), ("hurt", [[steps[0][0], 300]])):
        used = [P[s[0]] for s in seq]
        ax = max(round(p["anchor"][0]) for p in used)
        w = ax + max(p["image"].width - round(p["anchor"][0]) for p in used)
        h = max(p["image"].height for p in used)
        if action == "attack":
            emitters = [[int(ax + x), int(h - 1 - y)] for x, y in points]
        sheet, at, events = Image.new("RGBA", (w * len(seq), h)), 0, []
        for i, (name, ms, *event) in enumerate(seq):
            p = P[name]
            sheet.paste(p["image"], (i * w + ax - round(p["anchor"][0]), h - p["image"].height))
            events += [{"name": e, "atMs": at, "frame": i} for e in event]
            at += ms
        sheet.save(out / f"{action}.png")
        actions[action] = {"image": f"{action}.png", "cell": [w, h], "columns": len(seq), "frames": len(seq), "durationsMs": [s[1] for s in seq],
                           "anchor": [ax, h], "loop": action == "idle", "events": events}
    a = actions["attack"]
    if config(slug).get("style", "cast") == "melee":
        hit = next(e["frame"] for e in a["events"] if e["name"] == "hit")
        how = {"attackStyle": "melee", "melee": {"hitFrame": hit, "tip": emitters[hit], "reach": emitters[hit][0] + 1 - a["anchor"][0]}}
    else:
        how = {"attackStyle": "cast", "cast": {"emitters": emitters, "ramp": "steel"}}
    (out / "manifest.json").write_text(json.dumps({"schema": "math-grid.pixel-sprite.v2", "slug": slug, "side": "player", "facing": "right",
        "bodyHeightRows": config(slug)["rows"], "projectile": None, **how, "actions": actions}, indent=1))
    print(f"{out.relative_to(FORGE)}: " + ", ".join(f"{k} {v['cell'][0]}x{v['cell'][1]} anchor {v['anchor'][0]}" for k, v in actions.items()) + "; "
          + "; ".join(f"{s[0]} {s[1]} ms launch {e[0] - a['anchor'][0]} forward {a['cell'][1] - e[1]} high" for s, e in zip(steps, emitters)))


def key(slug: str) -> None:
    sys.path.insert(0, str(LOOK.parent))
    sp = importlib.util.spec_from_file_location("pixel_look", LOOK)
    pl = importlib.util.module_from_spec(sp)
    sp.loader.exec_module(pl)
    plan = {n: np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], float) for n, h in config(slug).get("plan", {}).items()}
    P = cells(slug)
    print(f"distance to the key colour (cut-out limit {pl.pg.KEY_DISTANCE}); blurred edge: cells lost / extra")
    for name, (rgb, _, _) in pl.KEYS.items():
        k = np.array(rgb, float)
        near = sorted((float(np.linalg.norm(v - k)), n) for n, v in plan.items())[:3]
        print(f"{name:8s} planned colours, nearest: " + ", ".join(f"{n} {v:.0f}" for v, n in near))
        for n, p in P.items():
            s = np.pad(np.array(p["image"]), ((2, 2), (2, 2), (0, 0)))
            on, col = s[..., 3] > 127, s[..., :3].astype(float)
            dist, r = np.linalg.norm(col[on] - k, axis=-1), []
            h, w = on.shape
            for blur in (0, 2.0, 3.5):
                big = np.kron(np.where(on[..., None], col, k), np.ones((10, 10, 1)))
                if blur:
                    big = np.stack([nd.gaussian_filter(big[..., i], blur) for i in range(3)], -1)
                cell = np.median(big.reshape(h, 10, w, 10, 3).transpose(0, 2, 1, 3, 4).reshape(h, w, 100, 3), 2)
                t = np.zeros((h, w, 4), np.uint8)
                t[..., :3] = np.clip(cell, 0, 255)
                t[..., 3] = 255 * (np.linalg.norm(cell - k, axis=-1) >= pl.pg.KEY_DISTANCE)
                pl.clean_edge(t, k, "drawn")
                got = t[..., 3] > 0
                r.append(f"blur {blur}: {int((on & ~got).sum())}/{int((~on & got).sum())}")
            print(f"   {n:8s} nearest {dist.min():.0f}, 2nd percentile {np.percentile(dist, 2):.0f} | " + ", ".join(r))


if __name__ == "__main__":
    if len(sys.argv) != 3 or sys.argv[1] not in ("ref", "stage", "key", "standin"):
        raise SystemExit(__doc__)
    if not OLD_ART.is_dir():
        raise SystemExit(NOT_HERE)
    if not (OLD_ART / "player" / sys.argv[2]).is_dir():
        print(f"there is no old player picture of {sys.argv[2]}: leave this step out (forge skill pixel-character, 02, 沒有來源圖時)")
        raise SystemExit(0)
    {"ref": ref, "stage": stage, "key": key, "standin": standin}[sys.argv[1]](sys.argv[2])
