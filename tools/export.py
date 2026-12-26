#!/usr/bin/env python3
"""A finished set -> game-ready/<side>/<slug>/, with the arguments the spec gives. Run it after `character.py build` and `report`.

    .venv/bin/python tools/export.py ninja            # one or more
    .venv/bin/python tools/export.py ninja --to /tmp/try       # look at it first, game-ready/ stays as it is

Then: a new character needs its name in game-ready/names.json, a row in src/playerDefs.ts or src/enemyDefs.ts, and its attack
(src/pixel/playerAttackFx.ts or enemyAttackFx.ts). What is still missing is printed.
"""
import argparse, json, subprocess, sys
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parent))
from reimport_check import WS, NO_SPEC, filled, import_command


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("slugs", nargs="+"); ap.add_argument("--to", type=Path, help="write here instead of game-ready/")
    o = ap.parse_args()
    for slug in o.slugs:
        spec = WS / f"specs/{slug}.json"
        side = next((s for s, n in NO_SPEC if n == slug), None)
        if spec.is_file():
            side, argv = json.loads(spec.read_text())["side"], import_command(spec)
        elif side:
            argv = filled(["$PY", "tools/export_sprite.py", "--side", side, "--slug", slug, *NO_SPEC[side, slug]])
        else:
            ap.error(f"no specs/{slug}.json")
        if "--speck-review" in argv:
            Path(argv[argv.index("--speck-review") + 1]).parent.mkdir(parents=True, exist_ok=True)
        if o.to:
            argv += ["--out-root", str(o.to.resolve())]
        if subprocess.run(argv, cwd=WS).returncode:
            return 1
        word = f"{slug}:" if side == "enemy" else f"'{slug}'"
        todo = [f for f, w in (("game-ready/names.json", f'"{slug}"'), (f"src/{side}Defs.ts", word), (f"src/pixel/{side}AttackFx.ts", f"{slug}:")) if w not in (WS / f).read_text()]
        made = json.loads(((o.to or WS / "game-ready") / side / slug / "manifest.json").read_text())
        if made.get("projectile"):  # the arrow is a picture: no effect to write
            todo = [f for f in todo if "AttackFx" not in f]
        if side == "enemy" and f"{slug}:" not in (WS / "src/pixel/defeat.ts").read_text():
            todo.append("src/pixel/defeat.ts")
        print(f"{slug}: exported" + (f"; not in {', '.join(todo)} yet" if todo else ""))
    return 0


if __name__ == "__main__":
    sys.exit(main())
