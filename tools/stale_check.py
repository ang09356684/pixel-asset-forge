#!/usr/bin/env python3
"""Which built actions no longer match what they were built from? (`character.py build` keeps outputs that exist.)

Used by character.py: `build` says so for every step it keeps, `report` fails a set that is out of date. File times only
pick the suspects (an input newer than the output); a suspect is then made again in a temporary folder and compared cell by
cell (and anchor, size, durations). Only a real difference counts, and so does an input that is itself out of date. A source
written again with the same cells is therefore fine. `build <slug> <action> --force` settles a stale one.
"""
import json, os, subprocess, tempfile
from pathlib import Path
import numpy as np
from PIL import Image

FACTS = {"frames.json": ("canvas", "spriteAt", "anchor"), "motion.json": ("anchor", "frameSize", "durationsMs", "loopPolicy")}


def newest(path: Path) -> float:
    if path.is_file():
        return path.stat().st_mtime
    return max((os.path.getmtime(os.path.join(d, f)) for d, _, files in os.walk(path) for f in files if f != ".DS_Store"),
               default=0.0)


def content(folder: Path) -> dict:
    """What a frames folder or a set holds that the game sees: the cells of every drawing and a few numbers."""
    out: dict = {}
    for sub in ("frames", "clean"):
        for f in sorted((folder / sub).glob("*.png")):
            a = np.array(Image.open(f).convert("RGBA"))
            a[a[..., 3] == 0] = 0
            out[f"{sub}/{f.name}"] = (a.shape, a.tobytes())
    for name, keys in FACTS.items():
        if (folder / name).is_file():
            rec = json.loads((folder / name).read_text())
            out[name] = {k: rec.get(k) for k in keys}
    return out


def same_made_again(root: Path, st) -> bool:
    """Run the step into a temporary folder and compare. False when it cannot be run that way: then the times decide."""
    try:                                              # compose steps know their arguments only when they run
        args = st.lazy_argv(root) if st.lazy_argv is not None else st.argv
    except (SystemExit, OSError):
        return False
    if not args or len(st.outputs) != 1 or st.outputs[0] not in args:
        return False
    with tempfile.TemporaryDirectory() as tmp:
        again = Path(tmp) / "again"
        argv = [str(again) if x == st.outputs[0] else str(x) for x in args]
        run = subprocess.run(argv, cwd=root, capture_output=True)
        if run.returncode not in st.ok_codes:
            return False
        new = content(again)
        return bool(new) and new == content(root / st.outputs[0])


def stale(root: Path, steps, actions) -> dict[str, list[str]]:
    """{output of a stale step: the inputs behind it}, for the steps of the actions (plan() gives them in order)."""
    out: dict[str, list[str]] = {}
    for st in steps:
        if st.stage not in actions or not all((root / o).exists() for o in st.outputs):
            continue
        made = min(newest(root / o) for o in st.outputs)
        why = [i for i in st.inputs if i in out]
        if not why:
            why = [i for i in st.inputs if (root / i).exists() and newest(root / i) > made + 1]
            if why and same_made_again(root, st):
                why = []
        if why:
            out.update({o: why for o in st.outputs})
    return out
