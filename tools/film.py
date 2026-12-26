#!/usr/bin/env python3
"""Records the attacks into effects/ without a browser: <side>/<slug>-attack.webp, and -defeat.webp for enemies.

    .venv/bin/python tools/film.py                     # everybody
    .venv/bin/python tools/film.py ninja goblin        # only these
    .venv/bin/python tools/film.py ninja --out review/ninja-fx --enemy ogre      # somewhere else, against somebody else

A player strikes a goblin (--enemy); an enemy strikes the archer (--player), and falls to that player's blow. Lossless.
STANDIN=<folder>[,<folder>] adds characters whose drawings are not exported yet.
"""
import argparse, json, os, subprocess, sys, tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("who", nargs="*"); ap.add_argument("--out", type=Path, default=ROOT / "effects")
    ap.add_argument("--enemy", default="goblin"); ap.add_argument("--player", default="archer")
    ap.add_argument("--jobs", type=int, default=min(6, os.cpu_count() or 2))
    o = ap.parse_args()
    side = {p.parent.name: p.parent.parent.name for p in (ROOT / "game-ready").glob("*/*/manifest.json")}
    for d in filter(None, os.environ.get("STANDIN", "").split(",")):
        m = json.loads((Path(d) / "manifest.json").read_text()); side[m["slug"]] = m["side"]
    if bad := [w for w in o.who if w not in side]:
        ap.error(f"no such character in game-ready/: {bad}")
    jobs = []
    for w in o.who or sorted(side):
        jobs += [f"attack:{w}:{o.enemy}:{w}-attack"] if side[w] == "player" else [f"enemy:{o.player}:{w}:{w}-attack", f"defeat:{o.player}:{w}:{w}-defeat"]

    def record(job: str) -> str:
        with tempfile.TemporaryDirectory() as tmp:
            r = subprocess.run(["npx", "vite-node", "preview/film.ts", "--", tmp, job], cwd=ROOT, capture_output=True, text=True)
            if r.returncode or not r.stdout.strip():
                return f"NOT FILMED {job}: {r.stderr.strip()[-300:]}"
            f = json.loads(r.stdout.strip().splitlines()[-1])
            raw, size = Path(f["file"]).read_bytes(), (f["width"], f["height"])
        n = size[0] * size[1] * 4
        im = [Image.frombytes("RGBA", size, raw[i * n:(i + 1) * n]).convert("RGB") for i in range(f["frames"])]
        to = o.out / side[f["name"].rsplit("-", 1)[0]] / f"{f['name']}.webp"
        to.parent.mkdir(parents=True, exist_ok=True)
        im[0].save(to, save_all=True, append_images=im[1:], duration=[33] * (len(im) - 1) + [600], loop=0, lossless=True, quality=60, method=4, minimize_size=True)
        return f"{to}  {f['frames']} frames, impact at {f['impactMs']} ms, {to.stat().st_size // 1024} KB"

    with ThreadPoolExecutor(o.jobs) as pool:
        lines = list(pool.map(record, jobs))
    print(*lines, sep="\n")
    return int(any(x.startswith("NOT") for x in lines))


if __name__ == "__main__":
    sys.exit(main())
