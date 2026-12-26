#!/usr/bin/env python3
"""Do the specs still make the pictures in game-ready/?

    PY=.venv/bin/python
    cd <this repository>
    $PY tools/reimport_check.py                    # every character in the game (in parallel, well under a minute)
    $PY tools/reimport_check.py hacker goblin      # only these
    $PY tools/reimport_check.py hacker --command   # also print the import command that was run

For every folder in game-ready/{player,enemy}/ it takes the import command that
`character.py report` makes from specs/<spec>.json, runs it into a temporary folder (--out-root; nothing is written
into the game, review/<slug>-report.json is not touched) and compares the result with the game, file by file.

Run it BEFORE an import (does the spec still give what is in the game? if not, importing would silently change the
character) and AFTER it (does the spec give what was just imported?). Pass = every line says SAME, exit code 0.

One line per character:
    SAME                                    every png and the manifest are byte for byte the same (two allowances: an
                                            old manifest without cast.ramp equals today's "arcane"; where the pictures came from
                                            is a note, not a value: setRoot, master.path, actions.*.source)
    DIFF  manifest.json: .cast.emitters ... these manifest fields differ (spec value -> value in the game)
    DIFF  attack.png: 12 cells              this picture differs (or: size, only in the game, only from the spec)
    FAIL  ...                               no spec, or the command did not run (the last line of its error)

On DIFF the game is right: correct the spec (game.extraArgs is added after the computed arguments, so a later
--set-root / --master / --emitter wins; the tip and emitter points come from the poses and frames of the spec).
Never make the game match the spec by importing over it.

"""
from __future__ import annotations

import argparse
import contextlib
import io
import json
import os
import shlex
import shutil
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

WS = Path(__file__).resolve().parents[1]
GAME = Path(__file__).resolve().parent.parent
SPRITES = GAME / "game-ready"
# characters that are in the game without a spec (made before there were specs): their import arguments
NO_SPEC = {("player", "spellblade"): ["--set-root", "$WS/sets/spellblade-px", "--style", "melee"]}


def spec_of(side: str, slug: str) -> Path | None:
    for f in sorted((WS / "specs").glob("*.json")):
        d = json.loads(f.read_text())
        if d.get("side") == side and d.get("game", {}).get("slug", d.get("slug")) == slug:
            return f
    return None


def import_command(spec_file: Path) -> list[str]:
    """What `character.py report` prints, without letting it rewrite review/<slug>-report.json."""
    sys.path.insert(0, str(WS / "tools"))
    import character

    got: dict = {}
    write_text = Path.write_text

    def keep(path, text, *a, **kw):
        if path.name.endswith("-report.json"):
            got.update(json.loads(text))
            return len(text)
        return write_text(path, text, *a, **kw)

    Path.write_text = keep
    try:
        with contextlib.redirect_stdout(io.StringIO()):
            character.report(WS, character.load_spec(spec_file.stem))
    finally:
        Path.write_text = write_text
    return filled(shlex.split(got["import"]["command"]))


def filled(args: list[str]) -> list[str]:
    return [a.replace("$WS", str(WS)).replace("$PY", sys.executable) for a in args]


def as_the_game_reads(new: dict, old: dict) -> None:
    """Older imports wrote no cast.ramp; the game takes that as arcane (pixel/manifest.ts), which is what the importer writes today."""
    for m in (new, old):
        m.pop("setRoot", None)
        m.get("master", {}).pop("path", None)
        for a in m.get("actions", {}).values():
            if a:
                a.pop("source", None)
    if "cast" in new and "cast" in old and "ramp" not in old["cast"] and new["cast"].get("ramp") == "arcane":
        del new["cast"]["ramp"]


def json_diff(new, old, path="") -> list[str]:
    if isinstance(new, dict) and isinstance(old, dict):
        keys = list(dict.fromkeys([*new, *old]))
        return [d for k in keys for d in json_diff(new.get(k), old.get(k), f"{path}.{k}")]
    if new == old:
        return []
    short = lambda v: json.dumps(v, ensure_ascii=False)[:70]
    return [f"{path} {short(new)} -> {short(old)}"]


def png_diff(new: Path, old: Path) -> str:
    import numpy as np
    from PIL import Image

    a, b = (np.array(Image.open(p).convert("RGBA")) for p in (new, old))
    if a.shape != b.shape:
        return f"size {a.shape[1]}x{a.shape[0]} -> {b.shape[1]}x{b.shape[0]}"
    cells = int((a != b).any(axis=2).sum())
    return f"{cells} cells" if cells else "same pixels, other bytes"


def compare(new: Path, old: Path) -> list[str]:
    out = []
    a = {p.name for p in new.iterdir() if p.is_file()}
    b = {p.name for p in old.iterdir() if p.is_file() and not p.name.startswith(".")}
    out += [f"{n}: only from the spec" for n in sorted(a - b)]
    out += [f"{n}: only in the game" for n in sorted(b - a)]
    for n in sorted(a & b):
        if (new / n).read_bytes() == (old / n).read_bytes():
            continue
        if n.endswith(".json"):
            a_json, b_json = json.loads((new / n).read_text()), json.loads((old / n).read_text())
            as_the_game_reads(a_json, b_json)
            fields = json_diff(a_json, b_json)
            if fields:
                out.append(f"{n}: " + "; ".join(fields))
        else:
            out.append(f"{n}: {png_diff(new / n, old / n)}")
    return out


def one(side: str, slug: str, show: bool) -> tuple[str, str]:
    """(SAME | DIFF | FAIL, the rest of the line)"""
    spec = spec_of(side, slug)
    if spec is None and (side, slug) not in NO_SPEC:
        return "FAIL", f"no specs/*.json with side {side} and slug {slug}"
    tmp = Path(tempfile.mkdtemp(prefix=f"reimport-{slug}-"))
    try:
        if spec:
            argv = import_command(spec)
        else:
            argv = filled(["$PY", "tools/export_sprite.py", "--side", side, "--slug", slug, *NO_SPEC[side, slug]])
        if "--speck-review" in argv:  # appended last by report: keep it out of review/game
            argv[len(argv) - argv[::-1].index("--speck-review")] = str(tmp / "specks.png")
        argv += ["--out-root", str(tmp / "out")]
        if show:
            print(f"{side}/{slug}: {shlex.join(argv)}", file=sys.stderr)
        r = subprocess.run(argv, cwd=GAME, capture_output=True, text=True)
        if r.returncode:
            return "FAIL", "import: " + (r.stderr.strip().splitlines() or ["exit " + str(r.returncode)])[-1]
        diffs = compare(tmp / "out" / side / slug, SPRITES / side / slug)
        return ("DIFF", " | ".join(diffs)) if diffs else ("SAME", "")
    except (Exception, SystemExit) as e:  # one broken spec must not stop the others
        return "FAIL", f"{type(e).__name__}: {e}"
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("slugs", nargs="*", help="game slugs; default: every character in the game")
    ap.add_argument("--command", action="store_true", help="print the import command that was run (stderr)")
    ap.add_argument("--one", metavar="SIDE", help=argparse.SUPPRESS)  # worker: one character, in its own process
    o = ap.parse_args()
    if o.one:
        print(json.dumps(one(o.one, o.slugs[0], o.command)))
        return 0
    everyone = [(p.parent.name, p.name) for p in sorted(SPRITES.glob("*/*")) if (p / "manifest.json").is_file()]
    unknown = set(o.slugs) - {s for _, s in everyone}
    if unknown:
        print(f"not in the game ({SPRITES}): {', '.join(sorted(unknown))}")
        return 2
    wanted = [c for c in everyone if not o.slugs or c[1] in o.slugs]
    if not wanted:
        print(f"no characters found in {SPRITES}")
        return 2

    def child(c):
        argv = [sys.executable, __file__, c[1], "--one", c[0]] + (["--command"] if o.command else [])
        r = subprocess.run(argv, capture_output=True, text=True)
        sys.stderr.write(r.stderr if o.command else "")
        try:
            return json.loads(r.stdout.strip().splitlines()[-1])
        except (IndexError, ValueError):
            return "FAIL", (r.stderr.strip().splitlines() or ["no output"])[-1]

    with ThreadPoolExecutor(max_workers=min(8, os.cpu_count() or 4)) as pool:
        results = list(pool.map(child, wanted))
    for (side, slug), (status, rest) in zip(wanted, results):
        print(f"{status:4}  {side}/{slug}" + (f"  {rest}" if rest else ""))
    same = sum(s == "SAME" for s, _ in results)
    print(f"{same} of {len(results)} SAME")
    return 0 if same == len(results) else 1


if __name__ == "__main__":
    sys.exit(main())
