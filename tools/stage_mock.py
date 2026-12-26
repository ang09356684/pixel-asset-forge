#!/usr/bin/env python3
"""把敵人和玩家照遊戲的實際位置放進舞台，看高度、寬度、兩者中間剩多少（還沒匯出就能看）。

用法（從 repo 根目錄跑）：
  PY=.venv/bin/python
  $PY tools/stage_mock.py <slug>                    # 起點、停下（沒有命中姿勢時，刀尖假設在身體前 10 格）
  $PY tools/stage_mock.py <slug> --hit strike       # 用命中姿勢的實際刀尖（設定檔 poses.strike.tip），多畫一格命中
  選填：--player archer  --width 335  --ahead 10  --stride 41（走路一個循環的格數；預設：設定檔的 --walk-stride，沒有就用 measure 量到的，
        走路還沒 build 就先當 40）

輸出：review/<slug>-stage-mock/stage-<寬>x185.png（重跑會蓋掉），數字印在畫面上。

位置不是估的：直接用 node 執行 src/pixel/layout.ts 與 walk.ts（敵人倍率、玩家腳底、
敵人能站的最右邊、停下的位置、走路步數；走不到的玩家會多讓幾 px 也照遊戲算）。格子大小與錨點取自 sets/<slug>-px/<動作>/（要先 build idle），
切法和匯入工具一樣（所有張的外框）；已經做好的動作都會算進「最右邊能站哪裡」。
"""
import os
import argparse
import json
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

FORGE = Path(__file__).resolve().parent.parent
GAME = Path(__file__).resolve().parent.parent / "src"
READY = Path(__file__).resolve().parent.parent / "game-ready"
STAGE_H = 185
ZOOM = 3
HEAD = 26

NODE = r"""
import fs from 'node:fs';
const q = JSON.parse(process.argv[1]);
const L = await import(q.game + '/pixel/layout.ts');
const K = await import(q.game + '/walk.ts');
const num = (file, key) => +new RegExp(key + ':\\s*([\\d.]+)').exec(fs.readFileSync(q.game + '/' + file, 'utf8'))[1];
const W = q.width, H = q.height, e = q.enemy, p = q.player, footY = H - L.PIXEL_GROUND_PX;
const scale = L.enemyScaleOf(e), PLAYER_X = num('config.ts', 'PLAYER_X'), spawnX = num('config.ts', 'ENEMY_X');
const ps = q.pscale ?? L.playerScaleFor(e.slug); // 1.5 against a large enemy
const pf = L.playerFootX(W, PLAYER_X, p.actions.idle, ps);
const pc = L.pixelBody(p, ps, pf, footY, false).centerX;
const base = L.enemyFootMaxX(e, scale, W);
// walk.ts lets the enemies of REACH_EXTRA_PX (by slug) stand further right against a player they could not walk up to otherwise
const max = q.reach === null ? base : K.walkerFootMaxX({ slug: e.slug, melee: { reach: q.reach }, walk: { cellsPerCycle: q.stride } }, scale, base, pc);
const out = { scale, footY, playerFootX: pf, playerCenterX: pc, enemyFootMaxX: max, extraPx: max - base, startFootX: Math.min(Math.round(spawnX * W), max), playerScale: ps };
const walkFrom = (max) => {
  const start = Math.min(Math.round(spawnX * W), max), step = (q.stride * scale) / 2;
  const x = K.walkerContactWithin(pc, q.reach, scale, Math.min(spawnX * W, max), step);
  const contact = Math.max(num('config.ts', 'MELEE_CONTACT_X') * W, x);
  const plan = K.planWalk(start - contact, 30000, { durationsMs: q.walkMs }, q.stride * scale, { maxBackPx: Math.max(0, max - start) });
  const contactFootX = Math.min(Math.round(contact), max);
  return { startFootX: start, contactFootX, walkPx: start - contact, steps: plan.steps.length, stepPx: plan.stepPx, startMovedPx: plan.adjustPx,
    ratios: plan.steps.map((s) => (s.fromPx - s.toPx) / plan.stepPx), inFrontPx: contactFootX - q.reach * scale - pc };
};
if (q.reach !== null) {
  Object.assign(out, walkFrom(max));
  // he strikes from where he stands: how many px further right would let him walk a step of the length the game asks for (tried with the game's own functions)
  for (let n = 1; !out.steps && !out.needPx && n <= 80; n++) {
    const r = walkFrom(base + n);
    if (r.steps && Math.min(...r.ratios) >= 1 - K.WALK_STRIDE_TOLERANCE - 1e-9) Object.assign(out, { needPx: n, needFootX: r.startFootX + r.startMovedPx });
  }
}
console.log(JSON.stringify(out));
"""


def action_cell(folder: Path) -> dict:
    """The cell and anchor the import gives this action: the box around all drawings."""
    ims = [Image.open(f).convert("RGBA") for f in sorted((folder / "clean").glob("frame_*.png"))]
    boxes = [i.getbbox() for i in ims]
    x0, y0 = min(b[0] for b in boxes), min(b[1] for b in boxes)
    x1, y1 = max(b[2] for b in boxes), max(b[3] for b in boxes)
    ax, ay = json.loads((folder / "motion.json").read_text())["anchor"]
    return {"cell": [x1 - x0, y1 - y0], "anchor": [ax - x0, ay - y0], "image": ims[0].crop((x0, y0, x1, y1))}


def walk_numbers(sets: Path, spec: dict) -> tuple[float, list[int]]:
    """Cells the feet travel in one walk cycle (as the build report counts them) and the drawings' durations."""
    walk = spec.get("actions", {}).get("walk")
    if not walk or not (sets / "walk" / "motion.json").exists():
        return 40.0, [125] * 8
    measure = FORGE / "frames" / f"{spec['slug']}-{walk['clip']}-measure" / "measure.json"
    if not measure.exists():
        return 40.0, walk["ms"]
    m = json.loads(measure.read_text())
    return round(m["cellsBackPerFrame"] * round(sum(walk["ms"]) / 1000 * m["fps"]), 1), walk["ms"]


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("slug")
    ap.add_argument("--hit", help="命中姿勢的名稱（設定檔 poses 裡要有 tip）")
    ap.add_argument("--player", default="archer")
    ap.add_argument("--width", type=int, default=335, help="舞台寬（CSS px）：390 寬的手機是 335")
    ap.add_argument("--ahead", type=float, default=10, help="沒有 --hit 時，假設刀尖在身體最前面再往前幾格")
    ap.add_argument("--stride", type=float, help="走路一個循環前進幾格")
    o = ap.parse_args()

    spec = json.loads((FORGE / "specs" / f"{o.slug}.json").read_text())
    if spec.get("side", "enemy") != "enemy" or spec["facing"] != "left":
        raise SystemExit("only enemies that face left")
    sets = FORGE / "sets" / f"{o.slug}-px"
    if not (sets / "idle" / "motion.json").exists():
        raise SystemExit(f"{sets}/idle is missing: build {o.slug} idle first")
    actions = {f.name: action_cell(f) for f in sorted(sets.iterdir()) if (f / "motion.json").exists()}
    idle = actions["idle"]
    master = Image.open(FORGE / "sprites" / o.slug / f"{o.slug}.png").convert("RGBA")

    if "game" not in spec:
        print(f"  specs/{o.slug}.json has no `game`: the defaults are used (no --walk-stride); add \"game\": {{\"style\": \"melee\"}}, references/03-skeletons.md")
    extra = spec.get("game", {}).get("extraArgs", [])
    stride, walk_ms = walk_numbers(sets, spec)
    if "--walk-stride" in extra:
        stride = float(extra[extra.index("--walk-stride") + 1])
    stride = o.stride or stride
    reach, hit = None, None
    if o.hit:
        pose = spec["poses"][o.hit]
        if "tip" not in pose:
            raise SystemExit(f"poses.{o.hit}.tip is missing in the spec")
        folder = FORGE / "sprites" / f"{o.slug}-{o.hit}"
        mx, my = json.loads((folder / f"{o.slug}-{o.hit}.json").read_text())["masterAt"]
        hit = {"image": Image.open(folder / f"{o.slug}-{o.hit}.png").convert("RGBA"), "at": (mx, my)}
        reach = idle["anchor"][0] - (pose["tip"][0] - mx)
        if spec.get("game", {}).get("style") == "wave":  # stands and throws a blade wave: nobody walks to contact
            reach = None
    elif spec["type"] == "melee":
        reach = idle["anchor"][0] + o.ahead

    manifest = json.loads((READY / "player" / o.player / "manifest.json").read_text())
    pidle = manifest["actions"]["idle"]
    pimg = Image.open(READY / "player" / o.player / "idle.png").convert("RGBA").crop((0, 0, *pidle["cell"]))
    q = {"game": str(GAME), "width": o.width, "height": STAGE_H, "stride": stride, "walkMs": walk_ms, "reach": reach,
         "enemy": {"slug": o.slug, "bodyHeightRows": master.height, "facing": "left",
                   "actions": {k: {"cell": v["cell"], "anchor": v["anchor"]} for k, v in actions.items()}},
         "player": {"bodyHeightRows": manifest["bodyHeightRows"], "facing": manifest["facing"],
                    "actions": {"idle": {"cell": pidle["cell"], "anchor": pidle["anchor"]}}}}
    r = subprocess.run(["node", "--input-type=module", "-e", NODE, json.dumps(q)], capture_output=True, text=True)
    if r.returncode:
        raise SystemExit(r.stderr)
    g = json.loads(r.stdout)
    W, H, s = o.width, STAGE_H, g["scale"]

    def layer(img: Image.Image, scale: float, left: float, top: float) -> Image.Image:
        big = img.resize((round(img.width * scale), round(img.height * scale)), Image.NEAREST)
        out = Image.new("RGBA", (W, H + 60))  # 60 px above the stage, so a raised blade is seen
        out.paste(big, (round(left), round(top) + 60))
        return out

    def background() -> Image.Image:
        bg = Image.new("RGBA", (W, H), (14, 18, 36, 255))
        for n in ("Background", "Middleground", "Foreground", "Shadow"):
            art = Image.open(FORGE / f"game-ready/scenes/forest/{n.lower()}.png").convert("RGBA").resize((640, 360), Image.NEAREST)
            x, y = round((W - 640) / 2), H - 360  # backgroundPlacement
            bg.alpha_composite(art.crop((-x, -y, -x + W, -y + H)))
        bg.alpha_composite(Image.new("RGBA", (W, H), (6, 9, 20, 97)))
        full = Image.new("RGBA", (W, H + 60), (20, 20, 28, 255))
        full.paste(bg, (0, 60))
        return full

    def enemy(foot: float, img: Image.Image, at=(0, 0)) -> Image.Image:
        # `at` = the master's top left corner in the picture
        return layer(img, s, foot - (idle["anchor"][0] + at[0]) * s, g["footY"] - (idle["anchor"][1] + at[1]) * s)

    player = layer(pimg, g["playerScale"], g["playerFootX"] - pidle["anchor"][0] * g["playerScale"],
                   g["footY"] - pidle["anchor"][1] * g["playerScale"])
    panels = [("走路起點" if reach is not None else "站的位置", enemy(g["startFootX"] + g.get("startMovedPx", 0), idle["image"]))]
    if reach is not None:
        note = "" if hit else f"（假設刀尖在身體前 {o.ahead:g} 格）"
        panels.append((f"停下{note}", enemy(g["contactFootX"], idle["image"])))
    if hit:
        panels.append((f"命中 {o.hit}", enemy(g.get("contactFootX", g["startFootX"]), hit["image"], hit["at"])))

    fonts = [Path("/System/Library/Fonts/PingFang.ttc"), Path("/System/Library/Fonts/STHeiti Medium.ttc")]
    font = ImageFont.truetype(str(next(f for f in fonts if f.exists())), 20)
    pb = player.getbbox()
    pa = player.getchannel("A").load()
    sheet = Image.new("RGB", (W * ZOOM, len(panels) * (H + 60 + HEAD) * ZOOM), (20, 20, 28))
    rows = []
    for k, (title, e) in enumerate(panels):
        eb, ea = e.getbbox(), e.getchannel("A").load()
        gap = eb[0] - pb[2]
        shared = sum(1 for y in range(H + 60) for x in range(W) if pa[x, y] and ea[x, y])
        row = {"panel": title, "enemyPx": [eb[2] - eb[0], eb[3] - eb[1]], "playerPx": [pb[2] - pb[0], pb[3] - pb[1]],
               "gapPx": gap, "gapCells": gap / s, "coveredPx": shared, "topToStagePx": eb[1] - 60, "rightToStagePx": W - eb[2]}
        rows.append(row)
        img = background()
        img.alpha_composite(player)
        img.alpha_composite(e)
        y0 = k * (H + 60 + HEAD) * ZOOM
        sheet.paste(img.convert("RGB").resize((W * ZOOM, (H + 60) * ZOOM), Image.NEAREST), (0, y0 + HEAD * ZOOM))
        d = ImageDraw.Draw(sheet)
        d.rectangle((0, y0 + (HEAD + 60) * ZOOM, W * ZOOM - 1, y0 + (HEAD + 60 + H) * ZOOM - 1), outline=(230, 230, 120))
        between = f"中間空 {gap} px＝{gap / s:g} 格" if gap >= 0 else f"左右重疊 {-gap} px＝{-gap / s:g} 格"
        d.text((8, y0 + 6), f"{title}：{o.slug} {row['enemyPx'][0]}×{row['enemyPx'][1]} px，{o.player} {row['playerPx'][0]}×{row['playerPx'][1]} px，{between}",
               font=font, fill="white")
        d.text((8, y0 + 36), f"頂端離舞台上緣 {row['topToStagePx']} px、右邊離舞台 {row['rightToStagePx']} px（黃框＝舞台 {W}×{H}）", font=font, fill="white")
    out = FORGE / "review" / f"{o.slug}-stage-mock" / f"stage-{W}x{H}.png"
    out.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out)
    print(json.dumps({"out": str(out), "reachCells": reach, "strideCells": stride, **g, "panels": rows}, ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
