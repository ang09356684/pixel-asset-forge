#!/usr/bin/env python3
"""rogue raise/cast/release -> sprites/rogue-<pose>/. No request.

    $PY -I requests/rogue-fix_attack.py [folder instead of sprites]     (from the workspace)

cast, release  Flow's read pictures as they are (the anchor is the master's hand-set one, not the read's).  raise  = cast.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent)); sys.dont_write_bytecode = True
from pose_copy import read, write

T = "requests/rogue-fix_attack.py"; OUT = sys.argv[1] if len(sys.argv) > 1 else "sprites"
cast, cat = read("rogue", "cast"); release, rat = read("rogue", "release")
write(T, OUT, "rogue", "raise", cast, cat, "the cast, as the passing drawing")
write(T, OUT, "rogue", "cast", cast, cat, "read picture")
write(T, OUT, "rogue", "release", release, rat, "read picture")
